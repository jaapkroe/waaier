package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"
)

// A tile: a PNG as far as anyone looks, of n bytes.
func fakeTile(n int) []byte {
	return append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, n-8)...)
}

// tileHost plays a tile host: CyclOSM's paths, a tile for each, but 404 for
// zoom 16 and a web page for zoom 15. What it was asked, and how, it keeps.
type tileHost struct {
	*httptest.Server
	mu    sync.Mutex
	asked []*http.Request
	hold  chan struct{} // when set, each answer waits for it
	now   atomic.Int32  // answers under way
	most  atomic.Int32  // ... at most
}

func newTileHost(t *testing.T) *tileHost {
	h := &tileHost{}
	h.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.mu.Lock()
		h.asked = append(h.asked, r)
		hold := h.hold
		h.mu.Unlock()
		if n := h.now.Add(1); n > h.most.Load() {
			h.most.Store(n)
		}
		defer h.now.Add(-1)
		if hold != nil {
			<-hold
		}
		switch strings.Split(r.URL.Path, "/")[2] { // /{s}/{z}/{x}/{y}.png
		case "16":
			http.NotFound(w, r)
		case "15":
			w.Write([]byte("<!doctype html><title>no</title>"))
		default:
			w.Header().Set("Content-Type", "image/png")
			w.Write(fakeTile(1000))
		}
	}))
	t.Cleanup(h.Close)
	return h
}

func (h *tileHost) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.asked)
}

// serveTiles: the server's routes with tiles from this host, kept in dir.
func serveTiles(t *testing.T, host *tileHost, dir string, who func(*http.Request) string) (*httptest.Server, *tiles) {
	tl := newTiles(config{TileURL: host.URL + "/{s}/{z}/{x}/{y}.png", TileCredit: "Proef", TileDir: dir, TileMB: 16}, who)
	if tl == nil {
		t.Fatal("no tiles")
	}
	mux := http.NewServeMux()
	tl.routes(mux)
	s := httptest.NewServer(mux)
	t.Cleanup(s.Close)
	return s, tl
}

// settled: the sweep at the start done, and none under way.
func settled(tl *tiles) {
	for i := 0; i < 500; i++ {
		tl.mu.Lock()
		done := !tl.sweeping && !tl.swept.IsZero()
		tl.mu.Unlock()
		if done {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func getTile(t *testing.T, s *httptest.Server, path string) (int, []byte, http.Header) {
	t.Helper()
	res, err := http.Get(s.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, b, res.Header
}

// A tile is asked of the host once, as Indoor Tourist and without the rider's
// address, kept, and asked again only when it is four weeks old; when the
// host is gone, the old one still does. What is no tile is not kept.
func TestTilesKept(t *testing.T) {
	host := newTileHost(t)
	dir := t.TempDir()
	s, tl := serveTiles(t, host, dir, func(*http.Request) string { return "198.51.100.7" })
	status, b, head := getTile(t, s, "/api/tiles/12/2114/1365.png")
	if status != 200 || head.Get("Content-Type") != "image/png" || string(b) != string(fakeTile(1000)) || !strings.Contains(head.Get("Cache-Control"), "max-age") {
		t.Fatalf("a tile: %d %q %v", status, b[:min(len(b), 20)], head)
	}
	if host.count() != 1 {
		t.Fatalf("asked %d times", host.count())
	}
	r := host.asked[0]
	if r.URL.Path != "/c/12/2114/1365.png" { // {s}: a, b or c, by x and y
		t.Errorf("asked for %s", r.URL.Path)
	}
	if ua := r.Header.Get("User-Agent"); !strings.HasPrefix(ua, "IndoorTourist/") || !strings.Contains(ua, "https://github.com/jaapkroe/waaier") {
		t.Errorf("User-Agent %q", ua)
	}
	for _, k := range []string{"X-Forwarded-For", "X-Real-Ip", "Forwarded", "Referer", "Cookie"} {
		if r.Header.Get(k) != "" {
			t.Errorf("the host got %s", k)
		}
	}
	file := filepath.Join(tl.dir, "12", "2114", "1365")
	if k, _ := os.ReadFile(file); string(k) != string(fakeTile(1000)) {
		t.Errorf("not kept on disk: %q", k)
	}
	getTile(t, s, "/api/tiles/12/2114/1365.png")
	if host.count() != 1 {
		t.Errorf("a kept tile asked again: %d", host.count())
	}
	// Four weeks on: asked again.
	old := time.Now().Add(-tileKeep - time.Hour)
	os.Chtimes(file, old, old)
	getTile(t, s, "/api/tiles/12/2114/1365.png")
	if host.count() != 2 {
		t.Errorf("an old tile not asked again: %d", host.count())
	}
	// The host gone: the old tile rather than none.
	os.Chtimes(file, old, old)
	host.Close()
	if status, b, _ := getTile(t, s, "/api/tiles/12/2114/1365.png"); status != 200 || len(b) != 1000 {
		t.Errorf("the host gone, an old tile: %d", status)
	}
	if status, _, _ := getTile(t, s, "/api/tiles/12/2114/1366.png"); status != 502 {
		t.Errorf("the host gone, a new tile: %d", status)
	}

	// No tile at the host, or no picture: not kept, and said so.
	host2 := newTileHost(t)
	s2, tl2 := serveTiles(t, host2, t.TempDir(), nil)
	for path, want := range map[string]int{"/api/tiles/16/33000/21000.png": 404, "/api/tiles/15/16000/10000.png": 502} {
		if status, _, _ := getTile(t, s2, path); status != want {
			t.Errorf("%s: %d, not %d", path, status, want)
		}
	}
	filepath.WalkDir(tl2.dir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			t.Errorf("kept %s", p)
		}
		return nil
	})
}

// Only a tile the map may ask for: numbers, zoom 3 to 17, x and y within
// the world at that zoom, .png. Anything else is a 404, and the host is not
// asked.
func TestTilesChecked(t *testing.T) {
	host := newTileHost(t)
	s, _ := serveTiles(t, host, t.TempDir(), nil)
	for _, path := range []string{"/api/tiles/2/1/1.png", "/api/tiles/18/1/1.png", "/api/tiles/12/4096/1.png", "/api/tiles/12/1/4096.png",
		"/api/tiles/12/-1/1.png", "/api/tiles/12/01/1.png", "/api/tiles/12/1/1", "/api/tiles/12/1/1.jpg", "/api/tiles/12/1/.png",
		"/api/tiles/12/1/a.png", "/api/tiles/x/1/1.png", "/api/tiles/12/1/1.png/x", "/api/tiles/12/1/%2e%2e.png", "/api/tiles/99999999/1/1.png",
		"/api/tiles/12/1/1.png.png", "/api/tiles/1e1/1/1.png", "/api/tiles/12/+1/1.png"} {
		if status, _, _ := getTile(t, s, path); status != 404 {
			t.Errorf("%s: %d", path, status)
		}
	}
	if host.count() != 0 {
		t.Errorf("the host was asked %d times", host.count())
	}
	for _, path := range []string{"/api/tiles/3/0/0.png", "/api/tiles/3/7/7.png", "/api/tiles/17/131071/131071.png"} {
		if status, _, _ := getTile(t, s, path); status != 200 {
			t.Errorf("%s: %d", path, status)
		}
	}
}

// One address has 120 tiles fetched at once, an IPv6 /64 counts as one,
// and then one more each 3 s; another address is not held up. A tile
// already kept does not count. And 4 fetches at most are under way, of
// everyone; who waits too long hears 503.
func TestTilesHeldIn(t *testing.T) {
	host := newTileHost(t)
	from := "2001:db8:1:2::7"
	s, tl := serveTiles(t, host, t.TempDir(), func(*http.Request) string { return from })
	for i := range tileBurst {
		if status, _, _ := getTile(t, s, fmt.Sprintf("/api/tiles/14/%d/5000.png", i)); status != 200 {
			t.Fatalf("tile %d: %d", i, status)
		}
	}
	from = "2001:db8:1:2::8" // the same /64
	status, _, head := getTile(t, s, "/api/tiles/14/9999/5000.png")
	if status != 429 || head.Get("Retry-After") == "" {
		t.Errorf("past the limit: %d %v", status, head)
	}
	if status, _, _ := getTile(t, s, "/api/tiles/14/7/5000.png"); status != 200 {
		t.Errorf("a kept tile, past the limit: %d", status)
	}
	if host.count() != tileBurst {
		t.Errorf("the host was asked %d times", host.count())
	}
	from = "198.51.100.9"
	if status, _, _ := getTile(t, s, "/api/tiles/14/9999/5000.png"); status != 200 {
		t.Errorf("another address: %d", status)
	}
	// Some time on, one more.
	tl.mu.Lock()
	for k, a := range tl.left {
		tl.left[k] = allowance{a.n, a.at.Add(-tileEvery)}
	}
	tl.mu.Unlock()
	from = "2001:db8:1:2::7"
	if status, _, _ := getTile(t, s, "/api/tiles/14/9998/5000.png"); status != 200 {
		t.Errorf("3 s on: %d", status)
	}
	// Who has all again is forgotten.
	tl.tidy(time.Now().Add(tileBurst*tileEvery + time.Minute))
	if len(tl.left) != 0 {
		t.Errorf("still kept: %v", tl.left)
	}

	// At once: 4 at the host, the rest waits; too long is a 503.
	defer func(w time.Duration) { tileWait = w }(tileWait)
	tileWait = 300 * time.Millisecond
	host.mu.Lock()
	host.hold = make(chan struct{})
	host.mu.Unlock()
	var wg sync.WaitGroup
	got := make(chan int, 8)
	for i := range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			status, _, _ := getTile(t, s, fmt.Sprintf("/api/tiles/13/%d/100.png", i))
			got <- status
		}()
	}
	time.Sleep(tileWait + 200*time.Millisecond)
	close(host.hold)
	wg.Wait()
	close(got)
	n := map[int]int{}
	for x := range got {
		n[x]++
	}
	if host.most.Load() != tileFetches || n[200] != tileFetches || n[503] != 8-tileFetches {
		t.Errorf("at once at the host %d; answers %v", host.most.Load(), n)
	}
}

// Past the cap the oldest tiles go, to three quarters of it; tiles of more
// than four weeks go, of another source too, and so does what was never
// finished. What else is in TILE_DIR stays, however old.
func TestTilesSwept(t *testing.T) {
	host := newTileHost(t)
	dir := t.TempDir()
	s, tl := serveTiles(t, host, dir, nil)
	settled(tl)
	tl.most = 1 << 40 // none go while they come in
	for i := range 10 {
		getTile(t, s, fmt.Sprintf("/api/tiles/10/%d/300.png", i))
		at := time.Now().Add(time.Duration(i-10) * time.Hour)
		os.Chtimes(filepath.Join(tl.dir, "10", fmt.Sprint(i), "300"), at, at)
	}
	other := filepath.Join(dir, "0123456789ab", "5", "1", "1")
	old := time.Now().Add(-tileKeep - time.Hour)
	theirs := []string{filepath.Join(dir, "games", "2026-01.jsonl"), filepath.Join(dir, "notes.txt"), filepath.Join(dir, "0123456789ab", "5", "1", "notes"),
		filepath.Join(dir, "0123456789ab", "5", "x", "1"), filepath.Join(dir, "0123456789ab", "5", "2", "1", "2"), filepath.Join(dir, "0123456789abc", "5", "1", "1")}
	for _, f := range append([]string{other}, theirs...) {
		os.MkdirAll(filepath.Dir(f), 0o755)
		os.WriteFile(f, fakeTile(1000), 0o644)
		os.Chtimes(f, old, old)
	}
	half := filepath.Join(tl.dir, ".tmp-123")
	os.WriteFile(half, []byte("x"), 0o644)
	os.Chtimes(half, time.Now().Add(-time.Hour), time.Now().Add(-time.Hour))
	tl.most = 5000
	tl.clean(time.Now())
	var left []string
	filepath.WalkDir(tl.dir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			left = append(left, strings.TrimPrefix(p, tl.dir+"/"))
		}
		return nil
	})
	if strings.Join(left, " ") != "10/7/300 10/8/300 10/9/300" || tl.size != 3000 {
		t.Errorf("left %v, %d bytes", left, tl.size)
	}
	for _, f := range theirs {
		if _, err := os.Stat(f); err != nil {
			t.Errorf("not the server's, but gone: %s", f)
		}
	}
	if _, err := os.Stat(other); err == nil {
		t.Error("an old tile of another source stays")
	}
	if _, err := os.Stat(filepath.Join(tl.dir, "10", "0")); err == nil {
		t.Error("an empty folder stays")
	}
	// A new one past the cap: swept by itself.
	tl.most = 3500
	getTile(t, s, "/api/tiles/10/20/300.png")
	for i := 0; i < 100; i++ {
		tl.mu.Lock()
		busy := tl.sweeping || tl.size > 3500
		tl.mu.Unlock()
		if !busy {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	tl.mu.Lock()
	defer tl.mu.Unlock()
	if tl.size > 3500*3/4 {
		t.Errorf("not swept: %d bytes", tl.size)
	}
}

// TILES=off, a TILE_URL that will not do, or a TILE_DIR that cannot be
// written: no tiles, and GET /api/config says so. Else what it says is the
// source's name and host.
func TestTilesConfig(t *testing.T) {
	for _, c := range []struct{ tiles, url, want string }{
		{"", "", osm},
		{"on", "", osm},
		{"off", "", ""},
		{"0", "https://tile.example.org/{z}/{x}/{y}.png", ""},
		{"", "https://tile.example.org/{z}/{x}/{y}.png", "https://tile.example.org/{z}/{x}/{y}.png"},
		{"", "https://tile.example.org/{z}/{x}.png", ""},
		{"", "ftp://tile.example.org/{z}/{x}/{y}.png", ""},
		{"", "https://me:pw@tile.example.org/{z}/{x}/{y}.png", ""},
		{"", "/{z}/{x}/{y}.png", ""},
	} {
		if got := tileSource(c.tiles, c.url); got != c.want {
			t.Errorf("TILES=%q TILE_URL=%q: %q", c.tiles, c.url, got)
		}
	}
	t.Setenv("TILES", "")
	t.Setenv("TILE_URL", "")
	t.Setenv("TILE_CREDIT", "")
	t.Setenv("TILE_DIR", "/somewhere")
	t.Setenv("TILE_CACHE_MB", "")
	if c := fromEnv(); c.TileURL != osm || c.TileCredit != "" || c.TileDir != "/somewhere" || c.TileMB != 256 {
		t.Errorf("by default: %q %q %q %d", c.TileURL, c.TileCredit, c.TileDir, c.TileMB)
	}
	t.Setenv("TILE_URL", "https://tile.example.org/{z}/{x}/{y}.png")
	t.Setenv("TILE_CREDIT", "Example")
	t.Setenv("TILE_CACHE_MB", "64")
	if c := fromEnv(); c.TileCredit != "Example" || c.TileMB != 64 {
		t.Errorf("another source: %q %d", c.TileCredit, c.TileMB)
	}

	ask := func(c config) (any, int) {
		s := httptest.NewServer(routes(newHub(c), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
		defer s.Close()
		var got struct{ Tiles any }
		res, _ := http.Get(s.URL + "/api/config")
		json.NewDecoder(res.Body).Decode(&got)
		tile, _ := http.Get(s.URL + "/api/tiles/12/2114/1365.png")
		return got.Tiles, tile.StatusCode
	}
	if got, status := ask(config{}); got != nil || status != 404 {
		t.Errorf("off: %v, a tile %d", got, status)
	}
	blocked := filepath.Join(t.TempDir(), "a file")
	os.WriteFile(blocked, nil, 0o644)
	if got, status := ask(config{TileURL: osm, TileDir: blocked, TileMB: 16}); got != nil || status != 404 {
		t.Errorf("no place to keep them: %v, a tile %d", got, status)
	}
	host := newTileHost(t)
	got, status := ask(config{TileURL: host.URL + "/{s}/{z}/{x}/{y}.png", TileCredit: "CyclOSM", TileDir: t.TempDir(), TileMB: 16})
	if fmt.Sprint(got) != "map[credit:CyclOSM host:127.0.0.1]" || status != 200 {
		t.Errorf("on: %v, a tile %d", got, status)
	}
	if about := (&tiles{src: osm}).about(); fmt.Sprint(about) != "map[credit: host:tile.openstreetmap.org]" {
		t.Errorf("OpenStreetMap's host: %v", about)
	}
}

// The heights of a bake: Mapterhorn's tiles as they are, .webp here too, at
// its zooms only, and 404 where it has none, by which a bake knows to take
// what Mapterhorn has of all the earth. No address has an allowance of them.
func TestHeights(t *testing.T) {
	tl := newHeights(config{TileDir: t.TempDir(), TileMB: 16})
	if tl == nil {
		t.Fatal("no heights")
	}
	host := newTileHost(t)
	tl.src = host.URL + "/h/{z}/{x}/{y}.webp"
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/dem/{z}/{x}/{y}", tl.serve)
	s := httptest.NewServer(mux)
	t.Cleanup(s.Close)
	for path, want := range map[string]int{"/api/dem/14/8459/5410.webp": 200, "/api/dem/9/264/170.webp": 200, "/api/dem/14/8459/5410.png": 404,
		"/api/dem/8/132/85.webp": 404, "/api/dem/15/16918/10820.webp": 404} {
		if status, _, _ := getTile(t, s, path); status != want {
			t.Errorf("%s: %d, want %d", path, status, want)
		}
	}
	tl.src = host.URL + "/h/16/{z}/{x}/{y}.webp" // the host's "none here"
	if status, _, _ := getTile(t, s, "/api/dem/14/8460/5410.webp"); status != 404 {
		t.Errorf("no such tile: %d", status)
	}
	for range tileBurst + 5 {
		tl.take("127.0.0.1")
	}
	tl.src = host.URL + "/h/{z}/{x}/{y}.webp"
	if status, _, _ := getTile(t, s, "/api/dem/14/8461/5410.webp"); status != 200 {
		t.Errorf("past an address's allowance: %d", status)
	}
}
