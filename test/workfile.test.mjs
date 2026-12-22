import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../web/js/engine/workout.js';
import * as F from '../web/js/engine/workfile.js';
import { crc, workoutFit } from '../web/js/engine/fit.js';

const ZWO = `<workout_file>
  <author>Joris</author>
  <name>Joris VO2 &amp; Sweetspot Mix</name>
  <description>Test: warmup, ramp, intervals with cadence, free ride, max effort, cooldown.</description>
  <sportType>bike</sportType>
  <workout>
    <Warmup Duration="600" PowerLow="0.40" PowerHigh="0.75" pace="0"/>
    <SteadyState Duration="300" Power="0.88" Cadence="90">
      <textevent timeoffset="10" message="Sweetspot, rustig ademen"/>
    </SteadyState>
    <IntervalsT Repeat="5" OnDuration="120" OffDuration="120" OnPower="1.18" OffPower="0.50" Cadence="100" CadenceResting="85">
      <textevent timeoffset="250" message="Nummer twee"/>
    </IntervalsT>
    <Ramp Duration="300" PowerLow="0.60" PowerHigh="0.95"/>
    <FreeRide Duration="300" FlatRoad="1"/>
    <MaxEffort Duration="20"/>
    <IntervalsT Repeat="3" OnDuration="60" OffDuration="60" PowerOnLow="1.0" PowerOnHigh="1.3" PowerOffLow="0.5" PowerOffHigh="0.5"/>
    <Cooldown Duration="480" PowerLow="0.35" PowerHigh="0.70"/>
  </workout>
</workout_file>`;

test('a Zwift workout file, all of it', () => {
  const w = F.fromZwo(ZWO);
  assert.equal(w.name, 'Joris VO2 & Sweetspot Mix');
  assert.match(w.about, /^Test: warmup/, 'the description is kept');
  assert.deepEqual(w.steps[0], { s: 600, p: [0.4, 0.75] }, 'a warm-up goes up');
  assert.deepEqual(w.steps[1], { s: 300, p: 0.88, rpm: 90, say: [[10, 'Sweetspot, rustig ademen']] });
  assert.deepEqual(w.steps.slice(2, 4), [{ s: 120, p: 1.18, rpm: 100 }, { s: 120, p: 0.5, rpm: 85 }]);
  assert.deepEqual(w.steps[4].say, [[10, 'Nummer twee']], 'words in a block of intervals go to the repeat they fall in');
  assert.deepEqual(w.steps[12], { s: 300, p: [0.6, 0.95] }, 'a ramp');
  assert.deepEqual(w.steps[13], { s: 300, p: 0.6, free: true }, 'free: no target');
  assert.deepEqual(w.steps[14], { s: 20, p: 1.5, max: true }, 'all you have');
  assert.deepEqual(w.steps[15], { s: 60, p: [1, 1.3] }, 'intervals that go up stay ramps');
  assert.deepEqual(w.steps.at(-1), { s: 480, p: [0.7, 0.35] }, 'a cool-down goes down, however the file has it');
  assert.equal(W.length(w), 600 + 300 + 1200 + 300 + 300 + 20 + 360 + 480);
  assert.ok(W.valid(w));
  assert.ok(W.loose(w.steps[13]) && W.loose(w.steps[14]) && !W.loose(w.steps[1]));
  assert.equal(W.intervals(w).length, 8, 'five, all you have straight into three; free riding is none');
  assert.deepEqual(W.words(w, 600, 615), ['Sweetspot, rustig ademen']);
  assert.deepEqual(W.words(w, 610, 615), [], 'said once');
  assert.equal(F.fromZwo('<html>'), null);
  assert.equal(F.fromZwo('<workout_file><workout></workout></workout_file>'), null, 'no steps, no workout');
  assert.equal(F.fromZwo('<workout_file><workout><SteadyState Duration="60" Power="0.5"/></workout></workout_file>', { name: 'dinsdag.zwo' }).name, 'dinsdag');
  assert.equal(F.fromZwo(ZWO.replace('<sportType>bike', '<sportType>run')), null, 'a run is no ride');
  assert.equal(F.fromFile(ZWO.replace('<sportType>bike', '<sportType> Run ')), null);
  assert.ok(F.fromZwo(ZWO.replace('<sportType>bike', '<sportType>Bike')), 'bike, however written');
});

test('a workout file stays a workout file: words short, no markup', () => {
  const long = 'x'.repeat(500);
  const w = F.fromZwo(`<workout_file><name><![CDATA[<b>Vet</b> &#233;]]></name><description>${long}</description><workout>
    <SteadyState Duration="60" Power="0.5">${Array.from({ length: 14 }, (_, i) => `<textevent timeoffset="${i}" message="${long}"/>`).join('')}</SteadyState>
    </workout></workout_file>`);
  assert.equal(w.name, '<b>Vet</b> é', 'shown as text, never as markup');
  assert.equal(w.about.length, W.ABOUT);
  assert.equal(w.steps[0].say.length, W.SAYS);
  assert.equal(w.steps[0].say[0][1].length, W.WORDS);
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5, say: [[70, 'na het eind']] }] }));
  // In all, no more than goes to a group in one message: the first ones stay.
  const wordy = Array.from({ length: 300 }, () => ({ s: 600, p: 1, say: Array.from({ length: 10 }, (_, k) => [k, 'x'.repeat(200)]) }));
  assert.ok(!W.valid({ steps: wordy }));
  const zwo = `<workout_file><workout>${wordy.map(() => `<SteadyState Duration="600" Power="1">${
    Array.from({ length: 10 }, (_, k) => `<textevent timeoffset="${k}" message="${'x'.repeat(200)}"/>`).join('')}</SteadyState>`).join('')}</workout></workout_file>`;
  const kept = F.fromZwo(zwo).steps.flatMap(st => st.say || []);
  assert.deepEqual([kept.length, kept.reduce((a, x) => a + x[1].length, 0)], [W.TALK / 200, W.TALK]);
  assert.equal(JSON.stringify(F.fromZwo(zwo)).length < 64 << 10, true, 'to the group in one message');
  assert.deepEqual(F.fromZwo('<workout_file><name>a&#1;b</name><workout><SteadyState Duration="60" Power="0.5"/></workout></workout_file>').name, 'a b',
    'no control characters');
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5, free: 'ja' }] }));
  assert.ok(!W.valid({ steps: [{ s: 60, p: 0.5 }], about: { nl: 'x' } }));
});

test('.erg in watts of the file’s FTP, .mrc in percent', () => {
  const erg = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Kort en fel
FILE NAME = kort.erg
FTP = 250
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0.00 125
5.00 125
5.00 250
8.00 250
8.00 100
10.00 200
[END COURSE DATA]
[COURSE TEXT]
330\tVolhouden!\t10
[END COURSE TEXT]`;
  const w = F.fromFile(erg, { name: 'kort.erg', ftp: 200 });
  assert.equal(w.name, 'kort');
  assert.equal(w.about, 'Kort en fel');
  assert.deepEqual(w.steps, [{ s: 300, p: 0.5 }, { s: 180, p: 1, say: [[30, 'Volhouden!']] }, { s: 120, p: [0.4, 0.8] }]);
  // Without an FTP in the file: the rider's.
  assert.equal(F.ergFtp(erg), 250);
  const bare = erg.replace('FTP = 250\n', '').replace(/\[COURSE TEXT\][\s\S]*/, '').replace('8.00 100\n10.00 200\n', '');
  assert.equal(F.ergFtp(bare), 0);
  assert.deepEqual(F.fromFile(bare, { name: 'kort.erg', ftp: 250 }).steps, [{ s: 300, p: 0.5 }, { s: 180, p: 1 }]);
  assert.equal(F.fromErg(bare, { name: 'kort.erg' }), null, 'watts, but of no FTP at all');
  const mrc = `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0\t50\n10\t75\n10\t100\n13.5\t100\n[END COURSE DATA]`;
  assert.deepEqual(F.fromFile(mrc, { name: 'opbouw.mrc' }), { name: 'opbouw', steps: [{ s: 600, p: [0.5, 0.75] }, { s: 210, p: 1 }] });
  assert.equal(F.fromFile('just text'), null);
  assert.ok(F.needsFtp('[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 100\n1 100\n[END COURSE DATA]'));
  assert.ok(!F.needsFtp('[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n1 50\n[END COURSE DATA]'));
  // The units are those over the columns, not a word in the description.
  const said = erg.replace('Kort en fel', '3x8 min at 105 percent of FTP').replace('FILE NAME = kort.erg', 'FILE NAME = percent.erg');
  assert.deepEqual(F.fromFile(said, { name: 'kort.erg' }).steps.map(x => x.p), [0.5, 1, [0.4, 0.8]]);
  assert.ok(F.needsFtp(said.replace('FTP = 250\n', '')));
  assert.deepEqual(F.fromFile(mrc.replace('MINUTES PERCENT\n', ''), { name: 'opbouw.mrc' }).steps, [{ s: 600, p: [0.5, 0.75] }, { s: 210, p: 1 }],
    'an .mrc without the line is in percent');
});

test('out as .zwo, and in again the same', () => {
  const zwo = F.fromZwo(ZWO);
  for (const w of [...W.WORKOUTS, zwo]) {
    const text = F.toZwo({ ...w, name: [w.name].flat()[0], about: [w.about].flat()[0] });
    const back = F.fromZwo(text);
    assert.deepEqual(back.steps, w.steps, w.id || w.name);
    assert.equal(back.name, [w.name].flat()[0]);
  }
  const vo2 = F.toZwo({ ...W.WORKOUTS.find(x => x.id === 'vo2'), name: 'VO2 & co' });
  assert.match(vo2, /<IntervalsT Repeat="4" OnDuration="180" OffDuration="180" OnPower="1.15" OffPower="0.45" Cadence="95"\/>/);
  assert.match(vo2, /<name>VO2 &amp; co<\/name>/);
  assert.match(F.toZwo({ name: 'x', steps: zwo.steps }), /<FreeRide Duration="300"\/>\n {4}<MaxEffort Duration="20"\/>/);
});

// A FIT file read back: {global, fields: {number: value}} for each message.
function readFit(bytes) {
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), '.FIT');
  assert.equal(crc(bytes), 0, 'the CRC adds up');
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  const end = 14 + v.getUint32(4, true);
  const defs = [];
  const out = [];
  for (let i = 14; i < end;) {
    const head = bytes[i++];
    if (head & 0x40) {
      const n = bytes[i + 4];
      defs[head & 15] = { global: v.getUint16(i + 2, true), fields: Array.from({ length: n }, (_, k) => [bytes[i + 5 + 3 * k], bytes[i + 6 + 3 * k], bytes[i + 7 + 3 * k]]) };
      i += 5 + 3 * n;
      continue;
    }
    const d = defs[head & 15];
    const fields = {};
    for (const [num, size, type] of d.fields) {
      const b = bytes.slice(i, i + size);
      fields[num] = type === 0x07 ? new TextDecoder().decode(b.slice(0, b.indexOf(0)))
        : size === 1 ? b[0] : size === 2 ? v.getUint16(i, true) : v.getUint32(i, true);
      i += size;
    }
    out.push({ global: d.global, fields });
  }
  return out;
}

test('a workout as a FIT workout file, for a Garmin', () => {
  const vo2 = W.WORKOUTS.find(x => x.id === 'vo2');
  const msgs = readFit(workoutFit({ ...vo2, name: 'VO2max 5×3' }, { now: Date.UTC(2026, 11, 14) }));
  const [id, wkt, ...steps] = msgs;
  assert.deepEqual([id.global, id.fields[0]], [0, 5], 'file_id of a workout');
  assert.equal(id.fields[4], Date.UTC(2026, 11, 14) / 1000 - 631065600);
  assert.deepEqual([wkt.global, wkt.fields[4], wkt.fields[8]], [26, 2, 'VO2max 5×3'], 'cycling, with its name');
  assert.equal(wkt.fields[6], steps.length);
  assert.ok(steps.every((s, k) => s.global === 27 && s.fields[254] === k));
  // Warm-up, on and off, four times over, the last on, cool-down.
  const f = steps.map(s => s.fields);
  assert.deepEqual([f[0][1], f[0][2], f[0][3], f[0][5], f[0][6], f[0][7]], [0, 600000, 4, 45, 72, 2], 'a warm-up: 45 to 72% of FTP');
  assert.deepEqual([f[1][2], f[1][5], f[1][6], f[1][19], f[1][21], f[1][22], f[1][7]], [180000, 109, 121, 3, 90, 100, 0], '115% within 5%, cadence 95');
  assert.deepEqual([f[2][5], f[2][6], f[2][7]], [43, 47, 1], 'rest');
  assert.deepEqual([f[3][1], f[3][2], f[3][4]], [6, 1, 4], 'back to step 1, four times in all');
  assert.deepEqual([f[4][5], f[5][7], f.length], [109, 3, 6]);
  // What has no target is open; all you have says so.
  const loose = readFit(workoutFit({ name: 'x', steps: [{ s: 300, p: 0.6, free: true }, { s: 20, p: 1.5, max: true, say: [[0, 'Gaan!']] }] }, { allOut: 'Alles' }))
    .slice(2).map(s => s.fields);
  assert.deepEqual(loose.map(s => [s[3], s[5], s[0], s[8]]), [[2, 0xffffffff, undefined, undefined], [2, 0xffffffff, 'Alles', 'Gaan!']]);
  // More kinds of message than FIT has room for at once: still read right.
  const many = { name: 'x', steps: Array.from({ length: 40 }, (_, i) => ({ s: 60 + i, p: 0.5 + i / 100, say: [[0, 'w'.repeat(i + 1)]] })) };
  const back = readFit(workoutFit(many)).slice(2);
  assert.deepEqual(back.map(s => s.fields[8].length), many.steps.map((_, i) => i + 1));
});

test('a crafted file is read at once: no line or element is looked for again to the end', async () => {
  const { parseGpx } = await import('../web/js/engine/route.js');
  // Of work, not on the clock, which also counts the wait for a processor on a busy machine.
  const quick = (what, f) => {
    const t0 = process.cpuUsage();
    f();
    const t = process.cpuUsage(t0), ms = (t.user + t.system) / 1000;
    assert.ok(ms < 100, `${what}: ${Math.round(ms)} ms`);
  };
  // 100 000 empty lines in the header: each line start once over them all, before.
  const erg = '[COURSE HEADER]' + '\n'.repeat(100000) + '[END COURSE HEADER]\n[COURSE DATA]\n0 100\n10 200\n[END COURSE DATA]';
  quick('empty lines', () => assert.ok(F.fromFile(erg, { name: 'x.erg', ftp: 200 })));
  quick('empty lines, the FTP', () => F.needsFtp(erg, 'x.erg'));
  quick('starts without an end', () => F.fromFile('[COURSE DATA]'.repeat(50000), { ftp: 200 }));
  // Elements that do not close, a lot of them.
  quick('open steps', () => F.fromFile('<workout_file><workout>' + '<SteadyState Duration="60" Power="0.5">'.repeat(20000) + '</workout></workout_file>'));
  quick('open points', () => parseGpx('<gpx><trk><trkseg>' + '<trkpt lat="1" lon="2">'.repeat(30000) + '</trkseg></trk></gpx>'));
  quick('tracks without a name', () => parseGpx('<gpx>' + '<trk>'.repeat(100000)));
  // Opening tags that never reach a '>': each ran on to the end, before.
  quick('points without an end', () => parseGpx('<gpx>' + '<trkpt '.repeat(50000)));
  quick('steps without an end', () => F.fromFile('<workout_file><workout>' + '<Ramp '.repeat(50000) + '</workout></workout_file>', { name: 'x.zwo' }));
  quick('words without an end', () => F.fromFile('<workout_file><workout><SteadyState Duration="60" Power="0.5">' + '<textevent '.repeat(50000)
    + '</SteadyState></workout></workout_file>', { name: 'x.zwo' }));
  quick('a > at the very end', () => parseGpx('<gpx>' + '<trkpt '.repeat(50000) + '>'));
  // Words of an .mrc with a long run of spaces in them: each step of a lazy
  // group went over the run again, before (a 78 KB line: 6 s).
  const mrc = '[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n10 50\n[END COURSE DATA]\n[COURSE TEXT]\n'
    + '60 a' + ' '.repeat(200000) + 'b  \n[END COURSE TEXT]\n';
  quick('words with a run of spaces', () => assert.deepEqual(F.fromFile(mrc, { name: 'x.mrc' }).steps[0].say, [[60, 'a b']]));
  // As before: one not closed is left out, the rest read.
  const w = F.fromZwo('<workout_file><workout><SteadyState Duration="60" Power="0.5"><SteadyState Duration="30" Power="0.8"/>'
    + '<Warmup Duration="120" PowerLow="0.4" PowerHigh="0.6"><textevent timeoffset="10" message="Rustig"/></Warmup></workout></workout_file>');
  assert.deepEqual(w.steps.map(s => [s.s, s.p]), [[30, 0.8], [120, [0.4, 0.6]]]);
  assert.deepEqual(w.steps[1].say, [[10, 'Rustig']]);
  // Words that do not close themselves count as well.
  const v = F.fromZwo('<workout_file><workout><SteadyState Duration="60" Power="0.5"><textevent timeoffset="5" message="Op"></textevent>'
    + '<textevent timeoffset="20" message="Door"/></SteadyState></workout></workout_file>');
  assert.deepEqual(v.steps[0].say, [[5, 'Op'], [20, 'Door']]);
  const g = parseGpx('<gpx><metadata><name>Kaart</name></metadata><trk><name>Van huis</name><trkseg><gpx:trkpt lat="51.8" lon="5.9"><ele>10</ele></gpx:trkpt>'
    + '<trkpt lat="51.81" lon="5.91"/><trkpt lat="9" lon="9"></trkseg></trk></gpx>');
  assert.deepEqual([g.name, g.points.length, g.points[0].ele], ['Van huis', 2, 10]);
});
