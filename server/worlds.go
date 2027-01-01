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
	"io"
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
	"time"
)

// worlds bakes the 3D world of a rider's own route on this server, and
// keeps it for everyone who rides that route (a prototype: docs/server.md,
// "Worlds of one's own"); and in the same way a square of the land beside a
// route's world, for who explores past its edge. POST /api/worlds takes the
// route's points, or which square, and queues a bake; GET /api/worlds/{key}
// says how it goes and which pieces there are; GET /api/worlds/{key}/{file}
// is a piece, once baked. A bake is routes/bake.mjs under Node, the code of
// web/js/engine: the whole route as one world where it fits in one, else in
// pieces of some 5 km along it, so that what it holds does not grow with
// the route's length; and with hard limits from outside: a heap for Node,
// the child's memory watched and it killed past BAKE_MB, a time limit, one
// bake at a time (BAKE_JOBS), a queue of a few, and a few bakes an hour per
// address. It reads Overture's bytes from S3 itself; its plans
// (overture.go) and heights (newHeights) it asks of this server over
// loopback, which lets only it in, by a token made at the start. The
// heights of a route posted without them are the runner's too (its
// --profile), a child beside the bakes and not in their queue, with limits
// of its own (profileJobs).
type worlds struct {
	cfg    bakeConf
	dir    string // TILE_DIR/worlds: <key>/<i>-<hash>.bin and index.json
	chunks string // TILE_DIR/overture/chunks: Overture's bytes the runner keeps
	runner string // BAKE_DIR/routes/bake.mjs
	base   string // this server over loopback, for the runner
	token  string // what the runner shows to be let in
	who    func(*http.Request) string
	asks   *limit         // bakes of a route's world an address may start
	start  func(*bakeJob) // run, or a test's
	ov     *overture      // the plans
	dem    *tiles         // the heights
	shapes *limit         // profiles an address may ask
	turns  chan struct{}  // profiles under way
	// profile: the heights of points (runProfile, or a test's); nil without.
	profile func(context.Context, [][]float64) []float64
	// squares: the bakes of a square of land an address may start.
	squares *limit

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
// 20 minutes, an IPv6 /56 twice that; of squares of land, some seconds'
// work each, 24 and one more a minute, of which 2 wait or are baked at a
// time: who explores asks one after the other, some 4 at the start and then
// one every minute or two. A square is the 50th from
// its frame's middle at most (200 km), which lies 80° north or south at
// most. A failed bake is told for an hour. The runner keeps 1 GB of
// Overture's bytes at most, and a bake's index and status say when a world
// was last fetched once an hour at most.
const (
	worldMostKm     = 400
	worldMostPts    = 40000
	worldBody       = 4 << 20
	worldQueue      = 8
	worldAsks       = 3
	worldAskEvery   = 20 * time.Minute
	squareAsks      = 24
	squareBusy      = 2
	squareAskEvery  = time.Minute
	squareMost      = 50
	squareMostLat   = 80
	worldFailed     = time.Hour
	worldChunksMB   = 1024
	worldTouch      = time.Hour
	worldMostPieces = 10000 // what a bake says it will bake: more is no plan
	// The version of a baked world's index (routes/bake.mjs's WORLD_V): one
	// of an older version is no world, and is baked again when posted.
	worldV = 9
)

// The profile of a route posted without heights: two at once, each with
// 384 MB of memory at most, and its answer within 15 s (profileWait), its
// turn waited for included, as the app waits 20 s; an address (an IPv6 /64)
// may ask one at a time, six, then one more each 2 minutes, an IPv6 /56
// twice that.
const (
	profileJobs  = 2
	profileMB    = 384
	profileAsks  = 6
	profileEvery = 2 * time.Minute
)

var profileWait = 15 * time.Second // a var: a test waits less

var (
	worldKeyRe   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	worldPieceRe = regexp.MustCompile(`^(0|[1-9][0-9]{0,4})-[0-9a-f]{12}\.bin$`)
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
		Jobs: num("BAKE_JOBS", 1, 1, 8), MB: num("BAKE_MB", 4096, 256, 16384), Secs: num("BAKE_SECS", 1800, 60, 86400),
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
		who: who, ov: ov, dem: dem, jobs: map[string]*bakeJob{}, asks: bakeAsks(), shapes: profileAsksOf(), turns: make(chan struct{}, profileJobs), squares: squareAsksOf()}
	w.cfg.Node = node
	w.start, w.profile = w.run, w.runProfile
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

// squareAsksOf: the same of squares of land, each under way until it is baked.
func squareAsksOf() *limit {
	return &limit{burst: squareAsks, every: squareAskEvery, busy: math.MaxInt32, busyIP: squareBusy}
}

// profileAsksOf: the profiles an address may ask, one at a time; how many
// are under way of everyone the turns say.
func profileAsksOf() *limit {
	return &limit{burst: profileAsks, every: profileEvery, busy: math.MaxInt32, busyIP: 1}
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
	return sha(b.String())
}

// round6 as JavaScript's Math.round(v * 1e6) / 1e6: a half up. The product is
// rounded by itself (float64): on Arm Go makes one step of it and the x - r
// below, and then a half falls otherwise than in the browser.
func round6(v float64) float64 {
	x := float64(v * 1e6)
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

// worldAsk: what POST /api/worlds takes, and the runner on its stdin with the
// key: a route, its name and points; or a square of land beside a route's
// world (web/js/engine/world/squares.js), which it is, the frame of that
// world (origin, its lat0 and lon0) and whether that has mountains round it;
// without far the first square of who starts at a place of their own, of
// which the runner finds that out.
type worldAsk struct {
	Name   *string     `json:"name,omitempty"`
	Points [][]float64 `json:"points,omitempty"`
	Origin []*float64  `json:"origin,omitempty"`
	Square []*int      `json:"square,omitempty"`
	Far    *bool       `json:"far,omitempty"`
}

// isSquare: whether it asks for a square of land.
func (a worldAsk) isSquare() bool { return a.Origin != nil || a.Square != nil || a.Far != nil }

// wrong: why it will not do, or "".
func (a worldAsk) wrong() string {
	switch {
	case !a.isSquare():
		return routeOK(a.Points)
	case a.Name != nil || a.Points != nil:
		return "a route or a square of land, not both"
	case len(a.Origin) != 2 || slices.ContainsFunc(a.Origin, func(v *float64) bool { return v == nil || math.Abs(*v-round6(*v)) > 1e-9 }) ||
		math.Abs(*a.Origin[0]) > squareMostLat || math.Abs(*a.Origin[1]) > 180:
		return fmt.Sprintf("origin: [lat, lon] in degrees, 6 decimals at most, lat to %d", squareMostLat)
	case len(a.Square) != 2 || slices.ContainsFunc(a.Square, func(v *int) bool { return v == nil || *v < -squareMost || *v > squareMost }):
		return fmt.Sprintf("square: [i, j], whole, -%d to %d", squareMost, squareMost)
	}
	return ""
}

// squareKey: the key of a square of land, the hex SHA-256 of what is asked as
// JSON: a route's text (worldKey) is a list, so no route has the same.
func (a worldAsk) squareKey() string {
	far := ""
	if a.Far != nil {
		far = fmt.Sprintf(`,"far":%t`, *a.Far)
	}
	return sha(fmt.Sprintf(`{"origin":[%s,%s],"square":[%d,%d]%s}`,
		jsNumber(*a.Origin[0]), jsNumber(*a.Origin[1]), *a.Square[0], *a.Square[1], far))
}

func sha(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// bakeJob: a bake asked for, until it is done (then its folder is all) or
// has failed a while.
type bakeJob struct {
	key    string
	ask    worldAsk // until it starts
	over   func()   // once it is baked, or failed; or nil
	state  string   // queued, baking, failed
	piece  int      // being baked, of pieces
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

// post answers POST /api/worlds: the key of the route or the square of land
// and how its world is, and a bake queued unless the world is there or
// being made. A route without heights gets them (heights), for the bake and
// in the answer, also when the bake is refused.
func (w *worlds) post(rw http.ResponseWriter, r *http.Request) {
	var in worldAsk
	body := json.NewDecoder(http.MaxBytesReader(rw, r.Body, worldBody))
	body.DisallowUnknownFields()
	if body.Decode(&in) != nil {
		http.Error(rw, "a route: {name, points: [[lat, lon, ele?], ...]}, or a square of land: {origin: [lat, lon], square: [i, j], far?}", http.StatusBadRequest)
		return
	}
	if why := in.wrong(); why != "" {
		http.Error(rw, why, http.StatusBadRequest)
		return
	}
	in.Name = nil // not kept
	var key string
	var ele []float64
	asks := w.asks
	if in.isSquare() {
		for _, v := range in.Origin {
			*v = round6(*v)
		}
		key, asks = in.squareKey(), w.squares
	} else if key = worldKey(in.Points); !slices.ContainsFunc(in.Points, func(p []float64) bool { return len(p) > 2 }) {
		if ele = w.heights(r, in.Points); ele != nil {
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
	if !asks.take(ip) {
		w.mu.Unlock()
		refuse(http.StatusTooManyRequests, asks.every, "too many worlds of late")
		return
	}
	j := &bakeJob{key: key, ask: in, state: "queued"}
	if in.isSquare() {
		j.over = func() { asks.done(ip) }
	} else {
		asks.done(ip)
	}
	w.jobs[key] = j
	w.queue = append(w.queue, j)
	w.next()
	s := w.stateOf(j)
	w.mu.Unlock()
	writeJSON(rw, posted{s, ele})
}

// heights: the height of each point, the runner's profile of them; nil
// when the address asked too many of late, or one is under way of it, or
// the profile does not come within profileWait.
func (w *worlds) heights(r *http.Request, points [][]float64) []float64 {
	if w.profile == nil {
		return nil
	}
	ip := w.who(r)
	if !w.shapes.take(ip) {
		log.Printf("worlds: no heights for a route of %d points: its address asked too many of late", len(points))
		return nil
	}
	defer w.shapes.done(ip)
	ctx, cancel := context.WithTimeout(r.Context(), profileWait)
	defer cancel()
	select {
	case w.turns <- struct{}{}:
		defer func() { <-w.turns }()
	case <-ctx.Done():
		log.Printf("worlds: no heights for a route of %d points: no turn within %s", len(points), profileWait)
		return nil
	}
	return w.profile(ctx, points)
}

// runProfile runs the runner's --profile (routes/bake.mjs) for points: its
// first line has the height map's heights, its last those straightened over
// the bridges and through the tunnels; what fails or is stopped after the
// first leaves those of the first.
func (w *worlds) runProfile(ctx context.Context, points [][]float64) []float64 {
	in, _ := json.Marshal(map[string]any{"points": points})
	var ele []float64
	var last struct {
		Done                      bool
		Bridges, Tunnels, PeakMB  int
		Secs, TileSecs, MB, HitMB float64
	}
	used, err := w.child(ctx, profileMB, in, func(b []byte) {
		var p struct {
			Ele []float64
		}
		if json.Unmarshal(b, &p) == nil && len(p.Ele) == len(points) {
			ele = p.Ele
			json.Unmarshal(b, &last)
		}
	}, "--profile", "--server", w.base, "--cache", w.chunks, "--cache-mb", strconv.Itoa(worldChunksMB), "-")
	switch {
	case ele == nil:
		log.Printf("worlds: no heights for a route of %d points: %v", len(points), whyNot(err, used))
	case !last.Done:
		log.Printf("worlds: the heights of a route of %d points, not straightened: %v", len(points), whyNot(err, used))
	default:
		mb := (used.peak + 512) >> 10
		if mb == 0 {
			mb = last.PeakMB // done before the first reading: its own count
		}
		log.Printf("worlds: the heights of %d points, straightened over %d bridges and through %d tunnels: %.1f s (the height map %.1f s),"+
			" %.1f MB from S3 and %.1f MB kept, %d MB of memory at most", len(points), last.Bridges, last.Tunnels, last.Secs, last.TileSecs, last.MB,
			last.HitMB, mb)
	}
	return ele
}

// whyNot: why a run of the runner did not finish.
func whyNot(err error, used childUse) string {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return "it took too long"
	case err != nil:
		return err.Error()
	}
	return used.last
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

// state: the world of key as its folder has it, once done; false if none
// (or of an older version, worldV).
// What is fetched counts as used (touch).
func (w *worlds) state(key string) (worldState, bool) {
	dir := filepath.Join(w.dir, key)
	b, err := os.ReadFile(filepath.Join(dir, "index.json"))
	var idx worldIndex
	if err != nil || json.Unmarshal(b, &idx) != nil || idx.V < worldV {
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

// piece answers GET /api/worlds/{key}/{file}: the gzip of a piece as
// web/worlds/<id>.bin, named by its bytes (<i>-<hash>.bin), so it never
// changes. One baked while the rest is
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
	if j.over != nil {
		j.over()
	}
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

// bake runs the runner for a job: what was asked on its stdin, its progress on
// its stdout (the pieces it will bake, the piece and stage it is at, each
// piece once written), its error the last line on its stderr; killed past
// BAKE_MB, or after BAKE_SECS. What it leaves half made goes.
func (w *worlds) bake(j *bakeJob) error {
	out := filepath.Join(w.dir, j.key)
	defer os.RemoveAll(out + ".part")
	w.mu.Lock()
	in, _ := json.Marshal(struct {
		Key string `json:"key"`
		worldAsk
	}{j.key, j.ask})
	j.ask = worldAsk{}
	w.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(w.cfg.Secs)*time.Second)
	defer cancel()
	t0, finished := time.Now(), false
	used, err := w.child(ctx, w.cfg.MB, in, func(b []byte) {
		finished = w.heard(j, b) || finished
	}, "--pieces", out, "--server", w.base, "--cache", w.chunks, "--cache-mb", strconv.Itoa(worldChunksMB), "-")
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return fmt.Errorf("it took more than %d s", w.cfg.Secs)
	case errors.As(err, new(tooBig)):
		return err
	case err != nil || !finished:
		return fmt.Errorf("the bake: %s", used.last)
	}
	// The server's own numbers of the child into its index.
	p := filepath.Join(out, "index.json")
	b, err := os.ReadFile(p)
	var idx worldIndex
	if err != nil || json.Unmarshal(b, &idx) != nil {
		return fmt.Errorf("the bake left no index: %v", err)
	}
	if used.peak > 0 {
		idx.Stats.PeakMB = (used.peak + 512) >> 10
	}
	idx.Stats.CPU, idx.Stats.Secs = math.Round(used.cpu.Seconds()*10)/10, math.Round(time.Since(t0).Seconds()*10)/10
	b, _ = json.Marshal(idx)
	if os.WriteFile(p+".tmp", b, 0o644) == nil {
		os.Rename(p+".tmp", p)
	}
	log.Printf("worlds: %s… baked: %d pieces, %d kB, %.0f s, CPU %.0f s, %.0f MB from S3, %d MB of memory at most",
		j.key[:12], len(idx.Pieces), idx.Stats.WorldKB, idx.Stats.Secs, idx.Stats.CPU, idx.Stats.MB, idx.Stats.PeakMB)
	return nil
}

// heard: a line of a bake's progress (routes/bake.mjs --pieces) into its
// job: the pieces it will bake, the one and the stage it is at, each piece
// once written, by the name of its bytes; whether it says it is done.
func (w *worlds) heard(j *bakeJob, b []byte) bool {
	var p struct {
		Piece, Pieces int
		Plan          []worldPiece
		Made          *int
		File          string
		Done          bool
	}
	if json.Unmarshal(b, &p) != nil {
		return false
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if p.Piece > 0 {
		j.piece, j.pieces = p.Piece, p.Pieces
	}
	if n := len(p.Plan); n > 0 && n <= worldMostPieces {
		j.index, j.pieces = p.Plan, n
		for k := range j.index {
			j.index[k].File = ""
		}
	}
	if p.Made != nil && *p.Made >= 0 && *p.Made < len(j.index) && worldPieceRe.MatchString(p.File) {
		j.index[*p.Made].File = p.File
	}
	return p.Done
}

// tooBig: a child of the runner killed for taking more than so many MB.
type tooBig int

func (mb tooBig) Error() string { return fmt.Sprintf("it took more than %d MB of memory", int(mb)) }

// childUse: what a child of the runner used: its most memory (kB), its CPU
// time; and the last line on its stderr.
type childUse struct {
	peak int
	cpu  time.Duration
	last string
}

// child runs the runner under Node with args, in on its stdin, each line on
// its stdout to line, in the environment of env. Node's heap is three
// quarters of mb MB; its memory is read twice a second (Linux's /proc) and
// it is killed past mb MB (tooBig), or when ctx ends (ctx's error).
func (w *worlds) child(ctx context.Context, mb int, in []byte, line func([]byte), args ...string) (childUse, error) {
	cmd := exec.CommandContext(ctx, w.cfg.Node, append([]string{fmt.Sprintf("--max-old-space-size=%d", mb*3/4), w.runner}, args...)...)
	cmd.Stdin = bytes.NewReader(in)
	cmd.Env = w.env()
	var stderr tail
	cmd.Stderr = &stderr
	var used childUse
	stdout, err := cmd.StdoutPipe()
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		used.last = err.Error()
		return used, err
	}
	var mu sync.Mutex
	killed := false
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
			used.peak = max(used.peak, rss, hwm)
			if rss > mb<<10 && !killed {
				killed = true
				cmd.Process.Kill()
			}
			mu.Unlock()
		}
	}()
	lines := bufio.NewScanner(stdout)
	lines.Buffer(make([]byte, 64<<10), 16<<20) // a profile's line: 40,000 heights
	for lines.Scan() {
		line(lines.Bytes())
	}
	io.Copy(io.Discard, stdout) // past a line too long: to its end
	err = cmd.Wait()
	close(stop)
	<-watched
	mu.Lock()
	defer mu.Unlock()
	used.last = stderr.last()
	if cmd.ProcessState != nil {
		used.cpu = cmd.ProcessState.UserTime() + cmd.ProcessState.SystemTime()
	}
	switch {
	case killed:
		return used, tooBig(mb)
	case ctx.Err() != nil:
		return used, ctx.Err()
	case err != nil:
		return used, errors.New(used.last)
	}
	return used, nil
}

// env: what the runner needs of the server's environment, and its token;
// not the server's keys and secrets.
func (w *worlds) env() []string {
	out := []string{"INDOOR_TOURIST_BAKE_TOKEN=" + w.token}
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
	for _, l := range []*limit{w.asks, w.squares, w.shapes} {
		if l != nil {
			l.tidy(now)
		}
	}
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
