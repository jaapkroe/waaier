// The call: sound and video between the riders, straight from device to
// device (WebRTC, one connection for every two). From jannie's call.js; the
// server keeps who is in the call and passes the descriptions on.
import { PEERS, peers as pairs } from './engine/mesh.js';
import { net, where } from './net.js';
import { store } from './store.js';
import { T, note } from './ui.js';

const GATHER_MS = 2500;   // waited for the addresses before a description goes out
const CONNECT_MS = 20000; // a connection not up by then has failed
const LOST_MS = 8000;     // a connection that drops may come back within this
const RETRIES = 5;
const RESEND_MS = 4000;
const UPLINK = 1800000;   // bit/s of video, shared by everyone we send to
// A fan is the loudest thing in the room.
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 }, facingMode: 'user' };

let me = null;     // our session: {id, sentAt}
let mic = null;
let cam = null;
let micOn = false;
let camOn = false;
let busy = false;
let far = 0;       // in the call, but past what a phone connects to (mesh.js)
let told = false;  // ... and that was said
let changed = () => {};
const peers = new Map(); // session id → {id, rider, offerer, pc, audio, video, up, failed, tries, timer, cam}
const self = video(true);

function video(muted) {
  const v = document.createElement('video');
  Object.assign(v, { autoplay: true, playsInline: true, muted });
  v.setAttribute('playsinline', '');
  return v;
}

export const call = {
  get in() { return !!me; },
  get mic() { return micOn; },
  get cam() { return camOn; },
  get busy() { return busy; },
  supported: () => !!window.RTCPeerConnection,
  onchange(fn) { changed = fn; },

  // Into the call, with microphone and camera as last chosen: on, the first time.
  join() {
    if (me || !call.supported()) return;
    me = { id: newId(), sentAt: 0 };
    tell();
    const p = store.get('call') || { mic: true, cam: true };
    if (p.mic || p.cam) devices(p);
    else changed();
  },
  toggle(what) { devices({ [what]: what === 'mic' ? !micOn : !camOn }); },
  hangup(say = true) {
    if (!me) return;
    for (const p of [...peers.values()]) close(p);
    mic?.stop();
    cam?.stop();
    mic = cam = me = null;
    micOn = camOn = busy = told = false;
    self.srcObject = null;
    if (say) net.send({ t: 'call', id: '' });
    changed();
  },

  // After the room was (re)joined: the server ended the old session.
  joined() {
    if (!me) return;
    for (const p of [...peers.values()]) close(p);
    me.id = newId();
    tell();
  },

  // Every state of the room decides the connections, and in the ride every
  // pack: with everyone, or with more than a phone can take, with whom each
  // picks (mesh.js). Every phone has the same of both, in the same order.
  state(room) {
    const mine = room.riders.find(r => r.id === net.you)?.call;
    if (me && (!mine || mine.id !== me.id || mine.mic !== micOn || mine.cam !== camOn) && Date.now() - me.sentAt > RESEND_MS) tell();
    const want = new Map();
    far = 0;
    if (me && mine?.id === me.id) {
      const ins = room.riders.filter(r => r.call && r.on);
      const up = new Set([...peers.values()].filter(p => p.up).map(p => p.rider));
      const near = pairs(ins.map(r => r.id), net.you, { coach: room.coach, at: room.phase === 'ride' ? where : () => undefined, up: id => up.has(id) });
      for (const r of ins) {
        if (r.id === net.you) continue;
        if (near.has(r.id)) want.set(r.call.id, r);
        else far++;
      }
    }
    if (far && !told) {
      told = true;
      note(T(`Je ziet en hoort er ${far} niet: met meer dan ${PEERS} tegelijk bellen is te veel voor een telefoon. Je hebt de coach, en wie het dichtst bij je rijdt.`,
        `You do not see or hear ${far} of them: calling more than ${PEERS} at once is too much for a phone. You have the coach, and whoever rides nearest to you.`,
        `${far} davon siehst und hörst du nicht: Mit mehr als ${PEERS} gleichzeitig zu telefonieren ist zu viel für ein Handy. Du hast den Coach und wer dir am `
          + 'nächsten fährt.',
        `Tu n’en vois et n’en entends pas ${far} : un appel à plus de ${PEERS} à la fois, c’est trop pour un téléphone. Tu as le coach, et ceux qui `
          + 'roulent le plus près de toi.'), { ms: 8000 });
    }
    for (const [id, p] of [...peers]) if (!want.has(id)) close(p);
    for (const [id, r] of want) {
      const p = peers.get(id) || add(id, r.id);
      p.cam = r.call.cam;
    }
  },

  // The video to show for a rider, or null.
  video(id) {
    if (id === net.you) return me && camOn ? self : null;
    for (const p of peers.values()) if (p.rider === id && p.cam && p.up && p.video.srcObject) return p.video;
    return null;
  },
  lost: id => [...peers.values()].some(p => p.rider === id && p.failed),
  // How many in the call this phone does not connect to: too many.
  get far() { return far; },
  // How many connections are up.
  get up() { return [...peers.values()].filter(p => p.up).length; },
  // How loud the loudest of the others is now, 0 to 1; undefined where the
  // browser does not say. The sounds of the ride give way to them (sound.js).
  get level() {
    let top;
    for (const p of peers.values()) for (const r of p.pc?.getReceivers() || []) {
      const x = r.track?.kind === 'audio' ? r.getSynchronizationSources?.()[0]?.audioLevel : undefined;
      if (x !== undefined) top = Math.max(top || 0, x);
    }
    return top;
  },
  // The safety code with each rider the call is up with: [{rider, code}].
  async codes() {
    const up = [...peers.values()].filter(p => p.up && p.pc);
    return (await Promise.all(up.map(async p => ({ rider: p.rider, code: await safety(p.pc) })))).filter(x => x.code);
  },

  async rtc(m) {
    const p = peers.get(m.from);
    if (!me || !p || !m.desc) return;
    let pc = p.pc;
    try {
      if (m.desc.type === 'offer' && !p.offerer) {
        pc = fresh(p); // every offer starts afresh
        p.failed = false;
        await pc.setRemoteDescription(m.desc);
        for (const t of pc.getTransceivers()) t.direction = 'sendrecv';
        attach(p);
        await pc.setLocalDescription(await pc.createAnswer());
        limit();
        await gathered(pc);
        if (p.pc === pc) signal(p, pc.localDescription);
      } else if (m.desc.type === 'answer' && p.offerer && pc?.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(m.desc);
        limit();
      }
    } catch {
      failed(p, pc);
    }
  },
};

// A code from the keys of both ends (the DTLS fingerprints in the two
// descriptions), the same on both devices. Said aloud and equal, nobody sits
// in between: not the server that passed the descriptions on, nor its admin.
// Sixteen digits, 53 bits: such a server sees the second key before it passes
// its own on for the first, and could try keys until both codes match. Some
// 10^16 tries do not fit in the CONNECT_MS a connection may take.
async function safety(pc) {
  const key = d => /^a=fingerprint:(.+)$/m.exec(d?.sdp || '')?.[1].trim().toUpperCase();
  const a = key(pc.localDescription), b = key(pc.remoteDescription);
  if (!a || !b || !crypto.subtle) return '';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([a, b].sort().join(' ')));
  return String(new DataView(hash).getBigUint64(0) % 10n ** 16n).padStart(16, '0').replace(/\d{4}(?=\d)/g, '$& ');
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
function tell() { me.sentAt = Date.now(); net.send({ t: 'call', id: me.id, mic: micOn, cam: camOn }); }

async function devices(want) {
  const cur = me;
  if (!cur || busy) return;
  busy = true;
  changed();
  const need = { audio: want.mic && mic?.readyState !== 'live' && AUDIO, video: want.cam && cam?.readyState !== 'live' && VIDEO };
  const got = [];
  let error = '';
  const ask = async o => {
    try { got.push(...(await navigator.mediaDevices.getUserMedia(o)).getTracks()); return true; } catch (e) { error = e?.name || 'Error'; return false; }
  };
  // Both in one question; refused, each on its own, as one may be allowed.
  if ((need.audio || need.video) && !(await ask(need)) && need.audio && need.video && error !== 'NotAllowedError') {
    await ask({ audio: need.audio });
    await ask({ video: need.video });
  }
  busy = false;
  if (me !== cur) { got.forEach(t => t.stop()); return; }
  for (const t of got) {
    if (t.kind === 'audio') mic = t; else cam = t;
    t.addEventListener('ended', () => { if (t === mic) { mic = null; micOn = false; } if (t === cam) { cam = null; camOn = false; } sync(); });
  }
  if (error) {
    note(error === 'NotAllowedError' ? T('Geen toegang tot camera of microfoon. Sta dat toe bij het slotje in de adresbalk.',
      'No access to the camera or microphone. Allow it at the lock in the address bar.',
      'Kein Zugriff auf Kamera oder Mikrofon. Erlaube ihn beim Schloss in der Adressleiste.',
      'Pas d’accès à la caméra ou au micro. Autorise-le via le cadenas dans la barre d’adresse.')
      : error === 'NotFoundError' ? T('Geen camera of microfoon gevonden.', 'No camera or microphone found.',
        'Keine Kamera und kein Mikrofon gefunden.', 'Ni caméra ni micro trouvés.')
        : T('Camera of microfoon is in gebruik door een andere app.', 'Another app is using the camera or microphone.',
          'Eine andere App benutzt gerade die Kamera oder das Mikrofon.',
          'Une autre application utilise la caméra ou le micro.'), { ms: 6000, kind: 'bad' });
  }
  if (want.cam === false && cam) { cam.stop(); cam = null; }
  if (want.mic !== undefined) { micOn = !!want.mic && !!mic; if (mic) mic.enabled = micOn; }
  camOn = !!cam;
  if (!error) store.set('call', { mic: micOn, cam: camOn });
  sync();
}

function sync() {
  for (const p of peers.values()) attach(p);
  if (cam && self.srcObject?.getVideoTracks()[0] !== cam) self.srcObject = new MediaStream([cam]);
  if (!cam) self.srcObject = null;
  if (me) tell();
  changed();
}

// ---------- connections ----------

function add(id, rider) {
  const p = { id, rider, offerer: me.id < id, pc: null, up: false, failed: false, tries: 0, timer: 0, audio: new Audio(), video: video(true) };
  p.audio.autoplay = true;
  peers.set(id, p);
  if (p.offerer) offer(p);
  else wait(p, null);
  return p;
}

function close(p) {
  clearTimeout(p.timer);
  p.pc?.close();
  p.pc = null;
  p.audio.srcObject = p.video.srcObject = null;
  peers.delete(p.id);
  changed();
}

function fresh(p) {
  p.pc?.close();
  const pc = (p.pc = new RTCPeerConnection({ iceServers: net.ice }));
  p.up = false;
  pc.ontrack = e => {
    const el = e.track.kind === 'audio' ? p.audio : p.video;
    el.srcObject = new MediaStream([e.track]);
    el.play()?.catch(() => addEventListener('pointerup', () => el.play(), { once: true }));
    changed();
  };
  pc.onconnectionstatechange = () => {
    if (p.pc !== pc) return;
    const st = pc.connectionState;
    if (st === 'connected') { clearTimeout(p.timer); p.up = true; p.failed = false; p.tries = 0; limit(); }
    else if (st === 'failed') failed(p, pc);
    else if (st === 'disconnected') { clearTimeout(p.timer); p.timer = setTimeout(() => { if (p.pc === pc && pc.connectionState !== 'connected') failed(p, pc); }, LOST_MS); }
    changed();
  };
  wait(p, pc);
  return pc;
}

function wait(p, pc) {
  clearTimeout(p.timer);
  p.timer = setTimeout(() => { if (p.pc === pc && !p.up) failed(p, pc); }, CONNECT_MS);
}

// The lower session id offers, so the two never offer at once. Switching
// the microphone or camera later only swaps tracks.
async function offer(p) {
  const pc = fresh(p);
  try {
    pc.addTransceiver('audio', { direction: 'sendrecv' });
    pc.addTransceiver('video', { direction: 'sendrecv' });
    attach(p);
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    if (p.pc === pc) signal(p, pc.localDescription);
  } catch {
    failed(p, pc);
  }
}

function attach(p) {
  for (const t of p.pc?.getTransceivers() || []) {
    const kind = t.receiver.track?.kind;
    const track = kind === 'audio' ? (micOn ? mic : null) : cam;
    if (t.sender.track !== track) t.sender.replaceTrack(track).catch(() => {});
  }
}

// Everyone gets an equal part of the uplink.
function limit() {
  const each = Math.min(600000, Math.round(UPLINK / Math.max(1, peers.size)));
  for (const p of peers.values()) {
    for (const t of p.pc?.getTransceivers() || []) {
      if (t.receiver.track?.kind !== 'video') continue;
      const prm = t.sender.getParameters();
      if (!prm.encodings?.length || prm.encodings[0].maxBitrate === each) continue;
      prm.encodings[0].maxBitrate = each;
      t.sender.setParameters(prm).catch(() => {});
    }
  }
}

const signal = (p, desc) => net.send({ t: 'rtc', to: p.id, desc: { type: desc.type, sdp: desc.sdp } });

function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(done => {
    const timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); done(); } });
  });
}

function failed(p, pc) {
  if (p.pc !== pc || !peers.has(p.id)) return;
  clearTimeout(p.timer);
  pc?.close();
  p.pc = null;
  p.up = false;
  if (p.offerer && p.tries < RETRIES) p.timer = setTimeout(() => { if (peers.get(p.id) === p && !p.pc) offer(p); }, 2000 * ++p.tries);
  else p.failed = true;
  changed();
}
