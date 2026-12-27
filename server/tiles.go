package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// tiles is the map under the road of a ride: GET /api/tiles/{z}/{x}/{y}.png.
// The browser loads nothing from another site, so the server asks a tile
// host, CyclOSM (OpenStreetMap's bike map) unless TILE_URL names another,
// and serves the tile as its own. The host sees this server and which tiles
// it asks for, not who looks at them. As the hosts' usage policies ask, each
// tile is kept on disk for some weeks, the server names itself, and it asks
// few at once and not too many for one address: nobody can use it to pull
// a whole country.
type tiles struct {
	what   string // what they are, for the log
	lo, hi int    // the zooms that may be asked for
	end    string // how a tile's address here ends
	src    string // TILE_URL: {z}, {x}, {y}, and {s} for a, b or c
	credit string // TILE_CREDIT: the source's name, after OpenStreetMap's
	root   string // TILE_DIR
	dir    string // root/<the source's own folder>: another TILE_URL starts afresh
	most   int64  // bytes the kept tiles may take, TILE_CACHE_MB
	get    *http.Client
	who    func(*http.Request) string // the address asking (clientIP)
	free   bool                       // no allowance per address: the heights, which only the runner asks for
	slots  chan struct{}              // fetches from the tile host under way

	mu       sync.Mutex
	left     map[string]allowance // per address, an IPv6 /64 and its /56: what it may still have fetched
	size     int64                // bytes kept, as last counted and added to since
	sweeping bool
	swept    time.Time
}

// The map shows a ride whole, from a long day out to a lap round the block:
// zoom 3 to 17 (web/js/engine/tiles.js). A tile is fetched again after four
// weeks. 4 fetches at once of everyone; a request waits for one 10 s at
// most. One address may have 120 tiles fetched at once and one more each
// 3 s, an IPv6 /56 twice that; a tile already kept does not count.
const (
	tileMinZoom = 3
	tileMaxZoom = 17
	tileKeep    = 28 * 24 * time.Hour
	tileFetches = 4
	tileBurst   = 120
	tileEvery   = 3 * time.Second
	tileBytes   = 1 << 20 // one tile, at most
	tileMB      = 256     // TILE_CACHE_MB when it is not set
	cyclosm     = "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png"
	tileAgent   = "Waaier/%s (+https://github.com/jaapkroe/waaier)"
)

var (
	tileWait = 10 * time.Second // a var: a test waits less
	tileNum  = regexp.MustCompile(`^(0|[1-9][0-9]{0,6})$`)
	tileSrc  = regexp.MustCompile(`^[0-9a-f]{12}$`) // a source's folder: the start of its address's SHA-256
)

// tileSource: TILE_URL, or CyclOSM's when it is not set; "" with TILES=off
// or an address that will not do.
func tileSource(onOff, v string) string {
	if off(onOff) {
		return ""
	}
	if v = strings.TrimSpace(v); v == "" {
		return cyclosm
	}
	u, err := url.Parse(strings.NewReplacer("{s}", "a", "{z}", "1", "{x}", "2", "{y}", "3").Replace(v))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil ||
		!strings.Contains(v, "{z}") || !strings.Contains(v, "{x}") || !strings.Contains(v, "{y}") {
		log.Printf("TILE_URL: %q is no http(s) address with {z}, {x} and {y}; no map tiles", v)
		return ""
	}
	return v
}

// tileDir: TILE_DIR, else this user's cache folder (the image sets /cache).
func tileDir(v string) string {
	if v = strings.TrimSpace(v); v != "" {
		return v
	}
	if d, err := os.UserCacheDir(); err == nil {
		return filepath.Join(d, "waaier", "tiles")
	}
	return filepath.Join(os.TempDir(), "waaier-tiles")
}

// tileSize: TILE_CACHE_MB, 256 when it is not set; 16 at least.
func tileSize(v string) int64 {
	if v = strings.TrimSpace(v); v == "" {
		return tileMB
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 16 {
		log.Printf("TILE_CACHE_MB: %q is not a number of 16 or more; %d it is", v, tileMB)
		n = tileMB
	}
	return int64(n)
}

// newTiles: nil when the map has no tiles, as without a source, or when
// they cannot be kept: a host is asked for each tile once in some weeks, not
// for every look.
func newTiles(c config, who func(*http.Request) string) *tiles {
	if c.TileURL == "" {
		return nil
	}
	return openTiles("map tiles", c.TileURL, c.TileCredit, c.TileDir, c.TileMB, tileMinZoom, tileMaxZoom, who)
}

// openTiles: tiles of a source, kept in a folder of their own in root. The
// map's, and the heights the server bakes a world with (newHeights).
func openTiles(what, src, credit, root string, mb int64, lo, hi int, who func(*http.Request) string) *tiles {
	sum := sha256.Sum256([]byte(src))
	t := &tiles{what: what, lo: lo, hi: hi, end: ".png", src: src, credit: credit, root: root, dir: filepath.Join(root, hex.EncodeToString(sum[:6])),
		most: mb << 20, get: &http.Client{Timeout: 20 * time.Second}, who: who, slots: make(chan struct{}, tileFetches), left: map[string]allowance{}}
	if t.who == nil {
		t.who = peer
	}
	if t.most <= 0 {
		t.most = tileMB << 20
	}
	err := os.MkdirAll(t.dir, 0o755)
	if err == nil {
		var f *os.File
		if f, err = os.CreateTemp(t.dir, ".tmp-"); err == nil {
			f.Close()
			os.Remove(f.Name())
		}
	}
	if err != nil {
		log.Printf("TILE_DIR: %v; no %s (TILE_DIR: a folder this server may write)", err, what)
		return nil
	}
	log.Printf("%s from %s, kept in %s, %d MB at most", what, t.about().(map[string]string)["host"], t.dir, t.most>>20)
	go t.clean(time.Now())
	return t
}

func (t *tiles) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/tiles/{z}/{x}/{y}", t.serve)
}

// about: what GET /api/config says of the map, nil without tiles.
func (t *tiles) about() any {
	if t == nil {
		return nil
	}
	host := t.src
	if u, err := url.Parse(strings.NewReplacer("{s}.", "", "{s}", "a", "{z}", "1", "{x}", "2", "{y}", "3").Replace(t.src)); err == nil {
		host = u.Hostname()
	}
	return map[string]string{"credit": t.credit, "host": host}
}

// tileOf: z, x and y of a tile that may be asked for: numbers, y with end
// after it, the zoom from lo to hi, x and y within the world at that zoom.
func tileOf(zs, xs, ys, end string, lo, hi int) (z, x, y int, ok bool) {
	ys, ends := strings.CutSuffix(ys, end)
	if !ends || !tileNum.MatchString(zs) || !tileNum.MatchString(xs) || !tileNum.MatchString(ys) {
		return
	}
	z, _ = strconv.Atoi(zs)
	x, _ = strconv.Atoi(xs)
	y, _ = strconv.Atoi(ys)
	n := 1 << min(z, 30)
	return z, x, y, z >= lo && z <= hi && x < n && y < n
}

func (t *tiles) serve(w http.ResponseWriter, r *http.Request) {
	z, x, y, ok := tileOf(r.PathValue("z"), r.PathValue("x"), r.PathValue("y"), t.end, t.lo, t.hi)
	if !ok {
		http.NotFound(w, r)
		return
	}
	b, status := t.tile(r, z, x, y)
	if b != nil {
		send(w, b)
		return
	}
	if status == http.StatusTooManyRequests || status == http.StatusServiceUnavailable {
		w.Header().Set("Retry-After", "30")
	}
	http.Error(w, http.StatusText(status), status)
}

// tile: z/x/y as kept, or fetched for r and kept; nil and why without it.
func (t *tiles) tile(r *http.Request, z, x, y int) ([]byte, int) {
	file := filepath.Join(t.dir, strconv.Itoa(z), strconv.Itoa(x), strconv.Itoa(y))
	old, at := t.kept(file)
	if old != nil && time.Since(at) < tileKeep {
		return old, http.StatusOK
	}
	b, status := t.fetch(r, z, x, y)
	switch {
	case b != nil:
		t.keep(file, b, len(old))
		return b, http.StatusOK
	case old != nil && status != http.StatusNotFound: // an old one beats none
		return old, http.StatusOK
	}
	return nil, status
}

// send: a tile, which the browser may keep a week.
func send(w http.ResponseWriter, b []byte) {
	w.Header().Set("Content-Type", http.DetectContentType(b))
	w.Header().Set("Cache-Control", "public, max-age=604800")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Write(b)
}

// picture: a PNG, JPEG or WebP, and not too big.
func picture(b []byte) bool {
	return len(b) <= tileBytes && slices.Contains([]string{"image/png", "image/jpeg", "image/webp"}, http.DetectContentType(b))
}

// kept: a tile on disk, and when it was fetched; nil for none.
func (t *tiles) kept(file string) ([]byte, time.Time) {
	f, err := os.Open(file)
	if err != nil {
		return nil, time.Time{}
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.Size() > tileBytes {
		return nil, time.Time{}
	}
	b, err := io.ReadAll(f)
	if err != nil || !picture(b) {
		return nil, time.Time{}
	}
	return b, info.ModTime()
}

// fetch asks the tile host, as Waaier and with nothing of the rider: once
// the address may, and there is room among the fetches under way. A
// status of its own without a tile.
func (t *tiles) fetch(r *http.Request, z, x, y int) ([]byte, int) {
	if !t.free && !t.take(t.who(r)) {
		return nil, http.StatusTooManyRequests
	}
	wait := time.NewTimer(tileWait)
	defer wait.Stop()
	select {
	case t.slots <- struct{}{}:
		defer func() { <-t.slots }()
	case <-wait.C:
		return nil, http.StatusServiceUnavailable
	case <-r.Context().Done():
		return nil, http.StatusServiceUnavailable
	}
	to := strings.NewReplacer("{z}", strconv.Itoa(z), "{x}", strconv.Itoa(x), "{y}", strconv.Itoa(y), "{s}", string("abc"[(x+y)%3])).Replace(t.src)
	req, err := http.NewRequestWithContext(r.Context(), "GET", to, nil)
	if err != nil {
		return nil, http.StatusBadGateway
	}
	req.Header.Set("User-Agent", fmt.Sprintf(tileAgent, version))
	req.Header.Set("Accept", "image/png,image/*;q=0.8")
	res, err := t.get.Do(req)
	if err != nil {
		return nil, http.StatusBadGateway
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotFound {
		return nil, http.StatusNotFound
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, tileBytes+1))
	if res.StatusCode != http.StatusOK || err != nil || !picture(b) {
		return nil, http.StatusBadGateway
	}
	return b, http.StatusOK
}

// keep puts a tile on disk, in its place at once: a file half written is
// never read. Past the cap, the oldest go.
func (t *tiles) keep(file string, b []byte, was int) {
	dir := filepath.Dir(file)
	if os.MkdirAll(dir, 0o755) != nil {
		return
	}
	f, err := os.CreateTemp(dir, ".tmp-")
	if err != nil {
		return
	}
	_, err = f.Write(b)
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), file)
	}
	if err != nil {
		os.Remove(f.Name())
		return
	}
	t.mu.Lock()
	t.size += int64(len(b) - was)
	over := t.size > t.most && !t.sweeping
	t.mu.Unlock()
	if over {
		go t.clean(time.Now())
	}
}

// clean counts what is kept, and takes away the tiles of more than four
// weeks (of another TILE_URL too), the bits of a file that was never
// finished, and past the cap the oldest tiles, to three quarters of it.
// Only what the server put there (tileFile): TILE_DIR may hold more.
func (t *tiles) clean(now time.Time) {
	t.mu.Lock()
	if t.sweeping {
		t.mu.Unlock()
		return
	}
	t.sweeping = true
	t.mu.Unlock()
	type file struct {
		path string
		size int64
		at   time.Time
	}
	var all []file
	var size int64
	filepath.WalkDir(t.root, func(p string, d fs.DirEntry, err error) error {
		rel, _ := filepath.Rel(t.root, p)
		half, tile, dir := tileFile(rel)
		switch {
		case err != nil || p == t.root:
			return nil
		case d.IsDir() && !dir:
			return fs.SkipDir // not the server's: left alone
		case d.IsDir() || !half && !tile:
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return nil
		}
		age := now.Sub(info.ModTime())
		if half && age > time.Minute || !half && age > tileKeep {
			os.Remove(p)
			os.Remove(filepath.Dir(p)) // when it is empty now
			return nil
		}
		all = append(all, file{p, info.Size(), info.ModTime()})
		size += info.Size()
		return nil
	})
	if size > t.most {
		slices.SortFunc(all, func(a, b file) int { return a.at.Compare(b.at) })
		for _, f := range all {
			if size <= t.most*3/4 {
				break
			}
			if os.Remove(f.path) == nil {
				size -= f.size
				os.Remove(filepath.Dir(f.path))
			}
		}
	}
	t.mu.Lock()
	t.size, t.sweeping, t.swept = size, false, now
	t.mu.Unlock()
}

// tileFile: what a path in TILE_DIR is to the server. Its own are a
// source's folder (12 hex digits), in it z/x/y of numbers, and .tmp- files
// in the source's folder or in a z/x one; anything else it leaves alone.
func tileFile(rel string) (half, tile, dir bool) {
	part := strings.Split(filepath.ToSlash(rel), "/")
	if !tileSrc.MatchString(part[0]) {
		return
	}
	for _, q := range part[1:min(len(part), 3)] {
		if !tileNum.MatchString(q) {
			if len(part) == 2 {
				half = strings.HasPrefix(q, ".tmp-")
			}
			return
		}
	}
	last := part[len(part)-1]
	switch len(part) {
	case 1, 2, 3:
		dir = true
	case 4:
		half, tile = strings.HasPrefix(last, ".tmp-"), tileNum.MatchString(last)
	}
	return
}

// take counts a tile to fetch for an address: false when it had too many
// of late.
func (t *tiles) take(ip string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	one, home := netOf(ip, 32, 64), netOf(ip, 32, 56)
	a, b := t.fill(one, tileBurst, tileEvery, now), t.fill(home, 2*tileBurst, tileEvery/2, now)
	if a.n < 1 || b.n < 1 {
		return false
	}
	t.left[one] = allowance{a.n - 1, now}
	if home != one {
		t.left[home] = allowance{b.n - 1, now}
	}
	return true
}

// fill: what this address or network may still have fetched, now.
func (t *tiles) fill(k string, most float64, every time.Duration, now time.Time) allowance {
	a, ok := t.left[k]
	if !ok {
		return allowance{most, now}
	}
	a.n = min(most, a.n+now.Sub(a.at).Seconds()/every.Seconds())
	t.left[k] = a
	return a
}

// tidy, once a minute (hub.tidy): who has all again is not kept; once an
// hour the disk is swept.
func (t *tiles) tidy(now time.Time) {
	t.mu.Lock()
	for k, a := range t.left {
		if now.Sub(a.at) > tileBurst*tileEvery {
			delete(t.left, k)
		}
	}
	sweep := now.Sub(t.swept) > time.Hour && !t.sweeping
	t.mu.Unlock()
	if sweep {
		go t.clean(now)
	}
}
