// The page inside streetview.html: Google's panorama, told where to look by
// the ride (street.js, Google).
const tell = live => parent.postMessage({ live }, location.origin);
let want = null;
let pano = null;
let busy = false;

window.gm_authFailure = () => tell(false);
window.ready = () => {
  const finder = new google.maps.StreetViewService();
  pano = new google.maps.StreetViewPanorama(document.getElementById('v'),
    { disableDefaultUI: true, clickToGo: false, scrollwheel: false, showRoadLabels: false, motionTracking: false, zoom: 0.6 });
  const go = async () => {
    if (!want || busy) return;
    busy = true;
    const w = want;
    want = null;
    try {
      const { data } = await finder.getPanorama({ location: { lat: w.lat, lng: w.lon }, radius: 25, source: google.maps.StreetViewSource.OUTDOOR });
      if (pano.getPano() !== data.location.pano) pano.setPano(data.location.pano);
      pano.setPov({ heading: w.dir, pitch: 0 });
      tell(true);
    } catch {
      tell(false);
    }
    busy = false;
    go();
  };
  window.go = go;
  go();
};
addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== parent) return;
  want = e.data;
  window.go?.();
});
const s = document.createElement('script');
s.src = `https://maps.googleapis.com/maps/api/js?key=${location.hash.slice(1)}&callback=ready&loading=async`;
s.onerror = () => tell(false);
document.head.append(s);
