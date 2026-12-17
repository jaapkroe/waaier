package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"log"
	"math"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// worlds bakes the 3D world of a rider's own route on this server, and
// keeps it for everyone who rides that route (a prototype: docs/server.md,
// "Worlds of one's own"). POST /api/worlds takes the route's points and
// queues a bake; GET /api/worlds/{key} says how it goes and which pieces
// there are; GET /api/worlds/{key}/{i}.bin is a piece, once baked. A bake
// is routes/bake.mjs under Node, the code of web/js/engine: in pieces of
// some 5 km along the route, so that what it holds does not grow with the
// route's length, and with hard limits from outside: a heap for Node, the
// child's memory watched and it killed past BAKE_MB, a time limit, one bake
// at a time (BAKE_JOBS), a queue of a few, and a few bakes an hour per
// address. It reads Overture's bytes from S3 itself; its plans (overture.go)
// and heights (newHeights) it asks of this server over loopback, which lets
// only it in, by a token made at the start.
type worlds struct {
	cfg    bakeConf
	dir    string // TILE_DIR/worlds: <key>/<i>.bin and index.json
	chunks string // TILE_DIR/overture/<release>/chunks: Overture's bytes the runner keeps
	runner string // BAKE_DIR/routes/bake.mjs
	base   string // this server over loopback, for the runner
	token  string // what the runner shows to be let in
	who    func(*http.Request) string
	asks   *limit         // bakes an address may start
	start  func(*bakeJob) // run, or a test's
	ov     *overture      // the plans
	dem    *tiles         // the heights

	mu    sync.Mutex
	jobs  map[string]*bakeJob // queued, baking, or failed of late, by key
	queue []*bakeJob
	busy  int
	swept time.Time
}

// bakeConf: the settings of the bakes (deploy/waaier.env.example).
type bakeConf struct {
	On                      bool   // BAKE, unless off
	Node, Dir               string // BAKE_NODE, BAKE_DIR
	Jobs, MB, Secs, CacheMB int    // BAKE_JOBS, BAKE_MB, BAKE_SECS, WORLD_CACHE_MB
	Days                    int    // WORLD_DAYS
}

// A route may be 400 km long and have 40,000 points; its JSON 4 MB. Eight
// wait at most. An address may start 3 bakes at once and one more each
// 20 minutes, an IPv6 /56 twice that. A failed bake is told for an hour.
// The runner keeps 1 GB of Overture's bytes at most, and a bake's index
// and status say when a world was last fetched once an hour at most.
const (
	worldMostKm     = 400
	worldMostPts    = 40000
	worldBody       = 4 << 20
	worldQueue      = 8
	worldAsks       = 3
	worldAskEvery   = 20 * time.Minute
	worldFailed     = time.Hour
	worldChunksMB   = 1024
	worldTouch      = time.Hour
	worldMostPieces = 10000 // what a bake says it will bake: more is no plan
)

var (
	worldKeyRe   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	worldPieceRe = regexp.MustCompile(`^(0|[1-9][0-9]{0,4})\.bin$`)
)

// bakeOf reads the settings: each number within its bounds, else its
// default, said in the log.
func bakeOf(get func(string) string) bakeConf {
	num := func(name string, def, lo, hi int) int {
		v := strings.TrimSpace(get(name))
		if v == "" {
			return def
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < lo || n > hi {
			log.Printf("%s: %q is not %d to %d; %d it is", name, v, lo, hi, def)
			return def
		}
		return n
	}
	c := bakeConf{On: !off(get("BAKE")), Node: strings.TrimSpace(get("BAKE_NODE")), Dir: strings.TrimSpace(get("BAKE_DIR")),
		Jobs: num("BAKE_JOBS", 1, 1, 8), MB: num("BAKE_MB", 768, 256, 16384), Secs: num("BAKE_SECS", 1800, 60, 86400),
		CacheMB: num("WORLD_CACHE_MB", 1024, 16, 1<<20), Days: num("WORLD_DAYS", 56, 1, 3650)}
	if c.Node == "" {
		c.Node = "node"
	}
	if c.Dir == "" {
		c.Dir = "."
	}
	return c
}

// loopback: this server at its port over loopback, where it listens there
// too; "" where it does not (another address alone).
func loopback(addr string) string {
	host, port, err := net.SplitHostPort(addr)
	if err != nil || port == "" {
		return ""
	}
	switch a, err := netip.ParseAddr(host); {
	case host == "" || host == "localhost" || err == nil && a.Is4() && (a.IsUnspecified() || a.IsLoopback()):
		return "http://127.0.0.1:" + port
	case err == nil && (a.IsUnspecified() || a.IsLoopback()):
		return "http://[::1]:" + port
	}
	return ""
}

// newWorlds: nil with BAKE=off, or when it cannot bake: no Node, no
// runner, no folder of its own, no way to reach itself. Says why.
func newWorlds(c config, who func(*http.Request) string) *worlds {
	b := c.Bake
	if !b.On {
		return nil
	}
	why := ""
	runner, _ := filepath.Abs(filepath.Join(b.Dir, "routes", "bake.mjs"))
	base := loopback(c.Addr)
	node, err := exec.LookPath(b.Node)
	switch {
	case err != nil:
		why = fmt.Sprintf("BAKE_NODE: no %s to run", b.Node)
	case !isFile(runner):
		why = fmt.Sprintf("BAKE_DIR: no %s", runner)
	case base == "":
		why = fmt.Sprintf("the server listens on %s alone, where a bake cannot reach it", c.Addr)
	}
	dir := filepath.Join(c.TileDir, "worlds")
	if why == "" {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			why = fmt.Sprintf("TILE_DIR: %v", err)
		}
	}
	var dem *tiles
	if why == "" {
		if dem = newHeights(c); dem == nil {
			why = "TILE_DIR: no room for the heights"
		}
	}
	if why != "" {
		log.Printf("worlds: %s; no 3D worlds of one's own (BAKE=off says so quietly)", why)
		return nil
	}
	tok := make([]byte, 32)
	rand.Read(tok)
	ov := newOverture(c)
	w := &worlds{cfg: b, dir: dir, chunks: filepath.Join(ov.dir, "chunks"), runner: runner, base: base, token: hex.EncodeToString(tok),
		who: who, ov: ov, dem: dem, jobs: map[string]*bakeJob{}, asks: bakeAsks()}
	w.cfg.Node = node
	w.start = w.run
	if w.who == nil {
		w.who = peer
	}
	// What a bake left half made when the server stopped, and what is old.
	if parts, err := filepath.Glob(filepath.Join(dir, "*.part")); err == nil {
		for _, p := range parts {
			os.RemoveAll(p)
		}
	}
	go w.clean(time.Now())
	log.Printf("worlds: baked by %s %s, %d at once, %d MB and %d s each at most; kept in %s, %d MB and %d days at most",
		node, runner, b.Jobs, b.MB, b.Secs, dir, b.CacheMB, b.Days)
	return w
}

// bakeAsks: the bakes an address may start; none is long under way.
func bakeAsks() *limit {
	return &limit{burst: worldAsks, every: worldAskEvery, busy: math.MaxInt32, busyIP: math.MaxInt32}
}

func isFile(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.Mode().IsRegular()
}

func (w *worlds) routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/worlds", w.post)
	mux.HandleFunc("GET /api/worlds/{key}", w.status)
	mux.HandleFunc("GET /api/worlds/{key}/{file}", w.piece)
	mux.HandleFunc("GET /api/overture/plan", w.only(w.ov.plan))
	mux.HandleFunc("GET /api/dem/{z}/{x}/{y}", w.only(w.dem.serve))
}

// only lets the runner in: from this machine, with the token it was given.
// To anyone else the address is not there.
func (w *worlds) only(next http.HandlerFunc) http.HandlerFunc {
	return func(rw http.ResponseWriter, r *http.Request) {
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		a, err := netip.ParseAddr(host)
		if err != nil || !a.Unmap().IsLoopback() || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Bake-Token")), []byte(w.token)) != 1 {
			http.NotFound(rw, r)
			return
		}
		next(rw, r)
	}
}

// worldKey: the hex SHA-256 of the route's points as JSON, [[lat, lon],
// ...], each rounded to 6 decimals and written as JavaScript writes a
// number: a browser's crypto.subtle gives the same of the same points.
func worldKey(points [][]float64) string {
	var b strings.Builder
	b.WriteByte('[')
	for i, p := range points {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString("[" + jsNumber(round6(p[0])) + "," + jsNumber(round6(p[1])) + "]")
	}
	b.WriteByte(']')
	sum := sha256.Sum256([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}

// round6 as JavaScript's Math.round(v * 1e6) / 1e6: a half up.
func round6(v float64) float64 {
	x := v * 1e6
	r := math.Floor(x)
	if x-r >= 0.5 {
		r++
	}
	return r / 1e6
}

// jsNumber: v as JavaScript's String(v) writes a number of a route (from
// 1e-6 to 180, where it writes no exponent): the fewest digits that give it
// back, and 0 for −0.
func jsNumber(v float64) string {
	if v == 0 {
		return "0"
	}
	return strconv.FormatFloat(v, 'f', -1, 64)
}

// routeOK: why the points will not do as a route, or "".
func routeOK(points [][]float64) string {
	if len(points) < 2 || len(points) > worldMostPts {
		return fmt.Sprintf("points: 2 to %d", worldMostPts)
	}
	km := 0.0
	for i, p := range points {
		if len(p) < 2 || len(p) > 3 || math.Abs(p[0]) > 90 || math.Abs(p[1]) > 180 || slices.ContainsFunc(p, func(v float64) bool {
			return math.IsNaN(v) || math.IsInf(v, 0)
		}) {
			return "points: each [lat, lon] or [lat, lon, ele], in degrees and metres"
		}
		if i > 0 {
			km += haversine(points[i-1][0], points[i-1][1], p[0], p[1]) / 1000
		}
	}
	if km > worldMostKm {
		return fmt.Sprintf("the route is %.0f km long, more than %d", km, worldMostKm)
	}
	return ""
}

// haversine: metres between two points, as route.js's meters.
func haversine(aLat, aLon, bLat, bLon float64) float64 {
	const r, rad = 6371008.8, math.Pi / 180
	x := math.Pow(math.Sin((bLat-aLat)*rad/2), 2) + math.Cos(aLat*rad)*math.Cos(bLat*rad)*math.Pow(math.Sin((bLon-aLon)*rad/2), 2)
	return 2 * r * math.Asin(math.Min(1, math.Sqrt(x)))
}

// bakeJob: a bake asked for, until it is done (then its folder is all) or
// has failed a while.
type bakeJob struct {
	key    string
	points [][]float64 // until it starts
	state  string      // queued, baking, failed
	piece  int         // being baked, of pieces
	pieces int
	index  []worldPiece // while baking: all its pieces, those baked with their file
	err    string
	ended  time.Time
}

// worldStats: a bake's numbers, as the runner writes them in index.json;
// peakMB and cpu are the server's own reading of the child.
type worldStats struct {
	Secs      float64 `json:"secs"`
	CPU       float64 `json:"cpu"`
	MB        float64 `json:"mb"`
	PeakMB    int     `json:"peakMB"`
	WorldKB   int     `json:"worldKB"`
	LargestKB int     `json:"largestKB"`
	Hits      int     `json:"hits"`
	HitMB     float64 `json:"hitMB"`
}

type worldIndex struct {
	V      int          `json:"v"`
	Pieces []worldPiece `json:"pieces"`
	Stats  worldStats   `json:"stats"`
}

// worldPiece: a piece in the index, the metres along the route it covers
// and the number of its first point in the route as posted.
type worldPiece struct {
	From float64 `json:"from"`
	To   float64 `json:"to"`
	At   int     `json:"at"`
	File string  `json:"file,omitempty"`
}

// What GET /api/worlds/{key} says (docs/server.md).
type worldState struct {
	Key    string       `json:"key"`
	State  string       `json:"state"`
	Queue  int          `json:"queue,omitempty"`
	Piece  int          `json:"piece,omitempty"`
	Pieces int          `json:"pieces,omitempty"`
	Error  string       `json:"error,omitempty"`
	Stats  *worldStats  `json:"stats,omitempty"`
	Index  []worldPiece `json:"index,omitempty"`
}

// posted: what POST /api/worlds answers, the state and, of a route posted
// without heights, the height of each point.
type posted struct {
	worldState
	Ele []float64 `json:"ele,omitempty"`
}

// post answers POST /api/worlds: the route's key and how its world is,
// and a bake queued unless the world is there or being made. A route
// without heights gets them from the height map, for the bake and in the
// answer, also when the bake is refused.
func (w *worlds) post(rw http.ResponseWriter, r *http.Request) {
	var in struct {
		Name   string      `json:"name"`
		Points [][]float64 `json:"points"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(rw, r.Body, worldBody)).Decode(&in); err != nil {
		http.Error(rw, "a route: {name, points: [[lat, lon, ele?], ...]}", http.StatusBadRequest)
		return
	}
	if why := routeOK(in.Points); why != "" {
		http.Error(rw, why, http.StatusBadRequest)
		return
	}
	key := worldKey(in.Points)
	var ele []float64
	if !slices.ContainsFunc(in.Points, func(p []float64) bool { return len(p) > 2 }) {
		if ele = w.heightsOf(r, in.Points); ele != nil {
			for i, p := range in.Points {
				in.Points[i] = []float64{p[0], p[1], ele[i]}
			}
		}
	}
	refuse := func(code int, after time.Duration, why string) {
		h := rw.Header()
		h.Set("Retry-After", strconv.Itoa(int(after.Seconds())))
		h.Set("Content-Type", "application/json")
		h.Set("Cache-Control", "no-store")
		rw.WriteHeader(code)
		json.NewEncoder(rw).Encode(posted{worldState{Key: key, State: "refused", Error: why}, ele})
	}
	if s, ok := w.state(key); ok {
		writeJSON(rw, posted{s, ele})
		return
	}
	w.mu.Lock()
	if j := w.jobs[key]; j != nil && j.state != "failed" {
		s := w.stateOf(j)
		w.mu.Unlock()
		writeJSON(rw, posted{s, ele})
		return
	}
	if len(w.queue) >= worldQueue {
		w.mu.Unlock()
		refuse(http.StatusServiceUnavailable, time.Minute, "too many worlds are being made: later")
		return
	}
	ip := w.who(r)
	if !w.asks.take(ip) {
		w.mu.Unlock()
		refuse(http.StatusTooManyRequests, worldAskEvery, "too many worlds of late")
		return
	}
	w.asks.done(ip)
	j := &bakeJob{key: key, points: in.Points, state: "queued"}
	w.jobs[key] = j
	w.queue = append(w.queue, j)
	w.next()
	s := w.stateOf(j)
	w.mu.Unlock()
	writeJSON(rw, posted{s, ele})
}

// heightsOf: the height of each point, as bake.js reads its heights: from
// Terrarium at zoom 14, bilinear between the pixels' centres, here to 0.1 m.
// The tiles are this server's own (newHeights), fetched as many at once as
// it fetches; nil if one cannot be had.
func (w *worlds) heightsOf(r *http.Request, points [][]float64) []float64 {
	if w.dem == nil {
		return nil
	}
	const z = 14
	t0, side := time.Now(), 256<<z // pixels round the world
	type spot struct {
		c, r   int // the pixel up and left of the point
		fx, fy float64
	}
	spots := make([]spot, len(points))
	need := map[[2]int][]int32{} // of each tile, the corners (point*4 + k) in it
	for i, p := range points {
		lat := math.Max(-85.05, math.Min(85.05, p[0])) * math.Pi / 180
		x := (p[1]+180)/360*float64(side) - 0.5
		y := (1-math.Asinh(math.Tan(lat))/math.Pi)/2*float64(side) - 0.5
		c, r := min(max(int(math.Floor(x)), 0), side-2), min(max(int(math.Floor(y)), 0), side-2)
		spots[i] = spot{c, r, min(max(x-float64(c), 0), 1), min(max(y-float64(r), 0), 1)}
		for k := range 4 {
			t := [2]int{(c + k%2) >> 8, (r + k/2) >> 8}
			need[t] = append(need[t], int32(i*4+k))
		}
	}
	px := make([]float64, 4*len(points))
	tiles := make(chan [2]int)
	var bad atomic.Bool
	var wg sync.WaitGroup
	for range tileFetches {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for t := range tiles {
				if bad.Load() {
					continue
				}
				var b []byte
				for try := 0; b == nil && try < 3 && r.Context().Err() == nil; try++ {
					b, _ = w.dem.tile(r, z, t[0], t[1])
				}
				im, err := png.Decode(bytes.NewReader(b))
				if err != nil || im.Bounds() != image.Rect(0, 0, 256, 256) {
					bad.Store(true)
					continue
				}
				for _, at := range need[t] {
					s, k := spots[at/4], int(at%4)
					R, G, B, _ := im.At((s.c+k%2)%256, (s.r+k/2)%256).RGBA()
					px[at] = float64(R>>8)*256 + float64(G>>8) + float64(B>>8)/256 - 32768
				}
			}
		}()
	}
	for t := range need {
		tiles <- t
	}
	close(tiles)
	wg.Wait()
	if bad.Load() {
		log.Printf("worlds: no heights for a route of %d points: a tile of the heights could not be had", len(points))
		return nil
	}
	ele := make([]float64, len(points))
	for i, s := range spots {
		p := px[4*i:]
		h := p[0]*(1-s.fx)*(1-s.fy) + p[1]*s.fx*(1-s.fy) + p[2]*(1-s.fx)*s.fy + p[3]*s.fx*s.fy
		ele[i] = math.Round(h*10) / 10
	}
	log.Printf("worlds: heights of %d points from %d tiles in %.1f s", len(points), len(need), time.Since(t0).Seconds())
	return ele
}

// next starts what may start. Under mu.
func (w *worlds) next() {
	for w.busy < w.cfg.Jobs && len(w.queue) > 0 {
		j := w.queue[0]
		w.queue = w.queue[1:]
		w.busy++
		j.state = "baking"
		go w.start(j)
	}
}

// stateOf: a job's state. Under mu.
func (w *worlds) stateOf(j *bakeJob) worldState {
	s := worldState{Key: j.key, State: j.state, Piece: j.piece, Pieces: j.pieces, Error: j.err, Index: slices.Clone(j.index)}
	if k := slices.Index(w.queue, j); k >= 0 {
		s.Queue = k + 1
	}
	return s
}

// baked: whether piece file of key is baked while the rest is being baked.
func (w *worlds) baked(key, file string) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	j := w.jobs[key]
	return j != nil && j.state == "baking" && slices.ContainsFunc(j.index, func(p worldPiece) bool { return p.File == file })
}

// state: the world of key as its folder has it, once done; false if none.
// What is fetched counts as used (touch).
func (w *worlds) state(key string) (worldState, bool) {
	dir := filepath.Join(w.dir, key)
	b, err := os.ReadFile(filepath.Join(dir, "index.json"))
	var idx worldIndex
	if err != nil || json.Unmarshal(b, &idx) != nil {
		return worldState{}, false
	}
	touch(dir)
	return worldState{Key: key, State: "done", Piece: len(idx.Pieces), Pieces: len(idx.Pieces), Stats: &idx.Stats, Index: idx.Pieces}, true
}

// touch marks a world used now, once an hour at most: the oldest go first.
func touch(dir string) {
	if st, err := os.Stat(dir); err == nil && time.Since(st.ModTime()) > worldTouch {
		now := time.Now()
		os.Chtimes(dir, now, now)
	}
}

// status answers GET /api/worlds/{key}.
func (w *worlds) status(rw http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	if !worldKeyRe.MatchString(key) {
		http.NotFound(rw, r)
		return
	}
	w.mu.Lock()
	j := w.jobs[key]
	var s worldState
	if j != nil {
		s = w.stateOf(j)
	}
	w.mu.Unlock()
	if j == nil {
		var ok bool
		if s, ok = w.state(key); !ok {
			http.NotFound(rw, r)
			return
		}
	}
	writeJSON(rw, s)
}

// piece answers GET /api/worlds/{key}/{i}.bin: the gzip of a piece as
// web/worlds/<id>.bin, which never changes. One baked while the rest is
// being baked lies in the bake's own folder (<key>.part) until the whole is.
func (w *worlds) piece(rw http.ResponseWriter, r *http.Request) {
	key, name := r.PathValue("key"), r.PathValue("file")
	if !worldKeyRe.MatchString(key) || !worldPieceRe.MatchString(name) {
		http.NotFound(rw, r)
		return
	}
	dir := filepath.Join(w.dir, key)
	f, err := os.Open(filepath.Join(dir, name))
	if err != nil && w.baked(key, name) {
		if f, err = os.Open(filepath.Join(dir+".part", name)); err != nil {
			f, err = os.Open(filepath.Join(dir, name)) // whole meanwhile
		}
	}
	if err != nil {
		http.NotFound(rw, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.NotFound(rw, r)
		return
	}
	touch(dir)
	h := rw.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Cache-Control", "public, max-age=31536000, immutable")
	h.Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(rw, r, "", st.ModTime(), f)
}

// run bakes a job, then starts the next.
func (w *worlds) run(j *bakeJob) {
	err := w.bake(j)
	w.mu.Lock()
	w.busy--
	if err != nil {
		j.state, j.err, j.ended, j.index = "failed", err.Error(), time.Now(), nil
		log.Printf("worlds: %s… failed: %v", j.key[:12], err)
	} else {
		delete(w.jobs, j.key) // its folder says the rest
	}
	w.next()
	w.mu.Unlock()
	if err == nil {
		w.clean(time.Now())
	}
}

// bake runs the runner for a job: the route on its stdin, its progress on
// its stdout (the pieces it will bake, the piece and stage it is at, each
// piece once written), its error the last line on its stderr. Its memory is read
// twice a second (Linux's /proc) and it is killed past BAKE_MB, or after
// BAKE_SECS. What it leaves half made goes.
func (w *worlds) bake(j *bakeJob) error {
	out := filepath.Join(w.dir, j.key)
	defer os.RemoveAll(out + ".part")
	w.mu.Lock()
	in, _ := json.Marshal(map[string]any{"key": j.key, "points": j.points})
	j.points = nil
	w.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(w.cfg.Secs)*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, w.cfg.Node, fmt.Sprintf("--max-old-space-size=%d", w.cfg.MB*3/4), w.runner,
		"--pieces", out, "--server", w.base, "--cache", w.chunks, "--cache-mb", strconv.Itoa(worldChunksMB), "-")
	cmd.Stdin = bytes.NewReader(in)
	cmd.Env = w.env()
	var stderr tail
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	t0 := time.Now()
	if err := cmd.Start(); err != nil {
		return err
	}
	var mu sync.Mutex
	peak, killed := 0, ""
	stop := make(chan struct{})
	watched := make(chan struct{})
	go func() {
		defer close(watched)
		tick := time.NewTicker(500 * time.Millisecond)
		defer tick.Stop()
		for {
			select {
			case <-stop:
				return
			case <-tick.C:
			}
			rss, hwm := memoryOf(cmd.Process.Pid)
			mu.Lock()
			peak = max(peak, rss, hwm)
			if rss > w.cfg.MB<<10 && killed == "" {
				killed = fmt.Sprintf("it took more than %d MB of memory", w.cfg.MB)
				cmd.Process.Kill()
			}
			mu.Unlock()
		}
	}()
	finished := false
	lines := bufio.NewScanner(stdout)
	for lines.Scan() {
		var p struct {
			Piece, Pieces int
			Plan          []worldPiece
			Made          *int
			Done          bool
		}
		if json.Unmarshal(lines.Bytes(), &p) != nil {
			continue
		}
		w.mu.Lock()
		if p.Piece > 0 {
			j.piece, j.pieces = p.Piece, p.Pieces
		}
		if n := len(p.Plan); n > 0 && n <= worldMostPieces {
			j.index, j.pieces = p.Plan, n
			for k := range j.index {
				j.index[k].File = ""
			}
		}
		if p.Made != nil && *p.Made >= 0 && *p.Made < len(j.index) {
			j.index[*p.Made].File = strconv.Itoa(*p.Made) + ".bin"
		}
		w.mu.Unlock()
		finished = finished || p.Done
	}
	err = cmd.Wait()
	close(stop)
	<-watched
	mu.Lock()
	defer mu.Unlock()
	switch {
	case killed != "":
		return errors.New(killed)
	case ctx.Err() != nil:
		return fmt.Errorf("it took more than %d s", w.cfg.Secs)
	case err != nil || !finished:
		return fmt.Errorf("the bake: %s", stderr.last())
	}
	// The server's own numbers of the child into its index.
	p := filepath.Join(out, "index.json")
	b, err := os.ReadFile(p)
	var idx worldIndex
	if err != nil || json.Unmarshal(b, &idx) != nil {
		return fmt.Errorf("the bake left no index: %v", err)
	}
	if peak > 0 {
		idx.Stats.PeakMB = (peak + 512) >> 10
	}
	cpu := cmd.ProcessState.UserTime() + cmd.ProcessState.SystemTime()
	idx.Stats.CPU, idx.Stats.Secs = math.Round(cpu.Seconds()*10)/10, math.Round(time.Since(t0).Seconds()*10)/10
	b, _ = json.Marshal(idx)
	if os.WriteFile(p+".tmp", b, 0o644) == nil {
		os.Rename(p+".tmp", p)
	}
	log.Printf("worlds: %s… baked: %d pieces, %d kB, %.0f s, CPU %.0f s, %.0f MB from S3, %d MB of memory at most",
		j.key[:12], len(idx.Pieces), idx.Stats.WorldKB, idx.Stats.Secs, idx.Stats.CPU, idx.Stats.MB, idx.Stats.PeakMB)
	return nil
}

// env: what the runner needs of the server's environment, and its token;
// not the server's keys and secrets.
func (w *worlds) env() []string {
	out := []string{"WAAIER_BAKE_TOKEN=" + w.token}
	for _, k := range []string{"PATH", "HOME", "TMPDIR", "TZ", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy",
		"NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR"} {
		if v, ok := os.LookupEnv(k); ok {
			out = append(out, k+"="+v)
		}
	}
	return out
}

// memoryOf: a process's resident memory now and at most so far, in kB,
// from /proc/<pid>/status; 0 where there is none (not Linux, or gone).
func memoryOf(pid int) (rss, hwm int) {
	b, err := os.ReadFile(fmt.Sprintf("/proc/%d/status", pid))
	if err != nil {
		return 0, 0
	}
	for _, line := range strings.Split(string(b), "\n") {
		name, v, _ := strings.Cut(line, ":")
		n, _ := strconv.Atoi(strings.TrimSuffix(strings.TrimSpace(v), " kB"))
		switch name {
		case "VmRSS":
			rss = n
		case "VmHWM":
			hwm = n
		}
	}
	return rss, hwm
}

// tail keeps the last 4 kB written to it.
type tail struct {
	mu sync.Mutex
	b  []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.b = append(t.b, p...)
	if len(t.b) > 4096 {
		t.b = t.b[len(t.b)-4096:]
	}
	return len(p), nil
}

// last: the last line written, 300 bytes at most.
func (t *tail) last() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	s := strings.TrimSpace(string(t.b))
	if i := strings.LastIndexByte(s, '\n'); i >= 0 {
		s = s[i+1:]
	}
	if len(s) > 300 {
		s = s[:300]
	}
	if s == "" {
		return "it stopped"
	}
	return s
}

// tidy, once a minute (hub.tidy): the allowances, the failed bakes of more
// than an hour ago, and once an hour the disk.
func (w *worlds) tidy(now time.Time) {
	w.asks.tidy(now)
	w.mu.Lock()
	for k, j := range w.jobs {
		if j.state == "failed" && now.Sub(j.ended) > worldFailed {
			delete(w.jobs, k)
		}
	}
	sweep := now.Sub(w.swept) > time.Hour
	w.mu.Unlock()
	if sweep {
		go w.clean(now)
	}
}

// clean takes away the worlds not fetched in WORLD_DAYS, and past
// WORLD_CACHE_MB the least recently fetched. Only the server's own: a
// folder named by a key.
func (w *worlds) clean(now time.Time) {
	w.mu.Lock()
	w.swept = now
	w.mu.Unlock()
	type world struct {
		dir  string
		size int64
		at   time.Time
	}
	var all []world
	var size int64
	es, err := os.ReadDir(w.dir)
	if err != nil {
		return
	}
	for _, e := range es {
		if !e.IsDir() || !worldKeyRe.MatchString(e.Name()) {
			continue
		}
		dir := filepath.Join(w.dir, e.Name())
		st, err := os.Stat(dir)
		if err != nil {
			continue
		}
		if now.Sub(st.ModTime()) > time.Duration(w.cfg.Days)*24*time.Hour {
			os.RemoveAll(dir)
			continue
		}
		n := int64(0)
		if fs, err := os.ReadDir(dir); err == nil {
			for _, f := range fs {
				if i, err := f.Info(); err == nil {
					n += i.Size()
				}
			}
		}
		all = append(all, world{dir, n, st.ModTime()})
		size += n
	}
	slices.SortFunc(all, func(a, b world) int { return a.at.Compare(b.at) })
	for _, x := range all {
		if size <= int64(w.cfg.CacheMB)<<20 {
			break
		}
		if os.RemoveAll(x.dir) == nil {
			size -= x.size
		}
	}
}
