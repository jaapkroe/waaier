// Keeps the app on the device, so a ride alone works without a network. The
// network goes first: a new version shows at the next visit.
const CACHE = 'waaier-1';
const FILES = ['/', '/css/app.css', '/fonts/Overpass-ExtraBold.woff2', '/fonts/Overpass-Regular.woff2', '/fonts/Overpass-SemiBold.woff2', '/icon.svg', '/js/ble/parse.js', '/js/ble/sensors.js', '/js/call.js', '/js/dial.js', '/js/endurain.js', '/js/engine/actors.js', '/js/engine/club.js', '/js/engine/backup.js', '/js/engine/bake.js', '/js/engine/company.js', '/js/engine/fit.js', '/js/engine/follow.js', '/js/engine/geom.js', '/js/engine/group.js', '/js/engine/herds.js', '/js/engine/mesh.js', '/js/engine/history.js', '/js/engine/junction.js', '/js/engine/lands.js', '/js/engine/lines.js', '/js/engine/looks.js', '/js/engine/parquet.js', '/js/engine/paving.js', '/js/engine/physics.js', '/js/engine/profile.js', '/js/engine/png.js', '/js/engine/race.js', '/js/engine/recorder.js', '/js/engine/ride.js', '/js/engine/route.js', '/js/engine/scenery.js', '/js/engine/schedule.js', '/js/engine/sky.js', '/js/engine/things.js', '/js/engine/tiles.js', '/js/engine/workfile.js', '/js/engine/workout.js', '/js/engine/wkb.js', '/js/engine/xml.js', '/js/engine/zstd.js', '/js/intervals.js', '/js/main.js', '/js/net.js', '/js/roads.js', '/js/screens/coach.js', '/js/screens/editor.js', '/js/screens/graphs.js', '/js/screens/help.js', '/js/screens/home.js', '/js/screens/links.js', '/js/screens/lobby.js', '/js/screens/map.js', '/js/screens/mate.js', '/js/screens/me.js', '/js/screens/picture.js', '/js/screens/ride.js', '/js/screens/rides.js', '/js/session.js', '/js/store.js', '/js/strava.js', '/js/ui.js', '/js/view/street.js', '/js/view/course.js', '/js/view/light.js', '/js/view/loading.js', '/js/view/meter.js', '/js/view/rider3d.js', '/js/view/scenery-worker.js', '/js/view/shaders/boards.js', '/js/view/shaders/ground.js', '/js/view/shaders/riders.js', '/js/view/shaders/scene.js', '/js/view/shaders/sky.js', '/js/view/shaders/trees.js', '/js/view/shadows.js', '/js/view/signs3d.js', '/js/view/trees3d.js', '/js/view/world.js', '/js/view/world3d.js', '/js/where.js', '/js/words.js', '/js/worlds.js', '/manifest.webmanifest', '/routes.json', '/vendor/clipper2.js', '/vendor/earcut.js'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/ws') return;
  const key = e.request.mode === 'navigate' && !u.pathname.includes('.') ? '/' : e.request;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
    return r;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
