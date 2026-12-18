package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// The key of a route is the same as the app's, made in JavaScript as
// docs/server.md says: SHA-256 of JSON.stringify of the points rounded with
// Math.round(v * 1e6) / 1e6. The hex here came from Node's crypto.subtle
// for these points, which have a half rounded up below zero (−33.9249995),
// a −0 (−0.0000005) and 179.9999999 become 180. Heights do not count.
func TestWorldKey(t *testing.T) {
	const want = "8bd3a81ae58349572dcddcd8e72b916117435615bdcb71241aef61c30c606d9b"
	points := [][]float64{{51.8412345, 5.8563}, {-33.9249995, 18.4241}, {0.0000004, -0.0000005}, {52, 4.9}, {-0.0000005, 179.9999999},
		{45.12345650000001, -122.6789015}}
	if got := worldKey(points); got != want {
		t.Errorf("key %s, want %s", got, want)
	}
	for i := range points {
		points[i] = append(points[i], 12.5)
	}
	if got := worldKey(points); got != want {
		t.Errorf("with heights: key %s, want %s", got, want)
	}
}

// The limits of the bakes, without Node (a bake that never ends): a route
// that will not do is a 400; one bake at a time, the rest queued in order,
// eight at most (then 503); an address starts three, then 429; a route
// asked again is the same bake, and costs nothing.
func TestWorldQueue(t *testing.T) {
	w := &worlds{cfg: bakeConf{Jobs: 1}, dir: t.TempDir(), who: peer, jobs: map[string]*bakeJob{}, asks: bakeAsks(), start: func(*bakeJob) {}}
	mux := http.NewServeMux()
	w.routes(mux)
	ask := func(from string, body string) (int, string) {
		r := httptest.NewRequest("POST", "/api/worlds", strings.NewReader(body))
		r.RemoteAddr = from + ":1234"
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, r)
		return rec.Code, rec.Body.String()
	}
	route := func(k int) string { return fmt.Sprintf(`{"name":"r","points":[[52,5],[52.01,5.%03d]]}`, k) }
	long := `{"points":[[52,5],[52,11]]}` // 411 km
	many := `{"points":[` + strings.Repeat("[52,5],", worldMostPts) + `[52,5]]}`
	for _, bad := range []string{`{"points":[[52,5]]}`, long, many, `{"points":[[52,5],[95,5]]}`, `{"points":[[52,5],[52,5,1,2]]}`, `nonsense`} {
		if code, _ := ask("192.0.2.1", bad); code != http.StatusBadRequest {
			t.Errorf("%.40s: %d, not 400", bad, code)
		}
	}
	states := []string{}
	for k := 0; k < 4; k++ {
		code, body := ask("192.0.2.1", route(k))
		states = append(states, fmt.Sprint(code, strings.Contains(body, `"state":"baking"`), strings.Contains(body, fmt.Sprintf(`"queue":%d`, k))))
	}
	if want := "[200 true false 200 false true 200 false true 429 false false]"; fmt.Sprint(states) != want {
		t.Errorf("one address: %v, want %s", states, want)
	}
	if code, body := ask("192.0.2.1", route(1)); code != 200 || !strings.Contains(body, `"queue":1`) {
		t.Errorf("the same route again: %d %s", code, body)
	}
	// Others fill the queue: 2 there, 6 more, then no room.
	for k := 10; k < 16; k++ {
		if code, _ := ask(fmt.Sprintf("198.51.100.%d", k), route(k)); code != 200 {
			t.Fatalf("queued %d: %d", k, code)
		}
	}
	if code, _ := ask("203.0.113.9", route(99)); code != http.StatusServiceUnavailable {
		t.Errorf("a full queue: %d, not 503", code)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/worlds/"+worldKey([][]float64{{52, 5}, {52.01, 5.015}}), nil))
	if !strings.Contains(rec.Body.String(), `"queue":8`) {
		t.Errorf("the last queued: %s", rec.Body.String())
	}
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/worlds/"+strings.Repeat("ab", 32), nil))
	if rec.Code != http.StatusNotFound {
		t.Errorf("an unknown world: %d, not 404", rec.Code)
	}
}

// A route posted without heights gets them from the profile (a test's here,
// without Node), for the bake and in the answer, also when the bake is
// refused; a route with heights is left as it is, and asks none.
func TestWorldHeights(t *testing.T) {
	asked := 0
	w := &worlds{cfg: bakeConf{Jobs: 1}, dir: t.TempDir(), who: peer, jobs: map[string]*bakeJob{}, asks: bakeAsks(),
		shapes: profileAsksOf(), turns: make(chan struct{}, profileJobs), start: func(*bakeJob) {}}
	w.profile = func(_ context.Context, points [][]float64) []float64 {
		asked++
		ele := make([]float64, len(points))
		for i, p := range points {
			ele[i] = math.Round((p[0]-52)*1e5) / 10
		}
		return ele
	}
	mux := http.NewServeMux()
	w.routes(mux)
	code, got := postRoute(mux, "192.0.2.1", `[[52,5.9],[52.0001,5.90002],[52.0002,5.9]]`)
	if code != 200 || fmt.Sprint(got.Ele) != "[0 1 2]" {
		t.Fatalf("%d %+v: not the profile's heights", code, got)
	}
	w.mu.Lock()
	if baked := w.jobs[got.Key].points; fmt.Sprint(baked) != "[[52 5.9 0] [52.0001 5.90002 1] [52.0002 5.9 2]]" {
		t.Errorf("to the bake: %v", baked)
	}
	w.mu.Unlock()
	if _, with := postRoute(mux, "192.0.2.1", `[[52,5.9,7],[52.001,5.9,8]]`); with.Ele != nil || asked != 1 {
		t.Errorf("a route with heights: %v, %d profiles", with.Ele, asked)
	}
	postRoute(mux, "192.0.2.1", `[[52,5.8],[52.001,5.8]]`)
	if code, no := postRoute(mux, "192.0.2.1", `[[52,5.7],[52.001,5.7]]`); code != http.StatusTooManyRequests || no.State != "refused" || len(no.Ele) != 2 {
		t.Errorf("refused: %d %+v", code, no)
	}
}

// The limits of the profiles, without Node: two at once, a third waits its
// turn and, without one within profileWait, goes without heights; an
// address asks one at a time, and six, then none for a while, while
// another address still may.
func TestWorldProfileLimits(t *testing.T) {
	defer func(d time.Duration) { profileWait = d }(profileWait)
	profileWait = 300 * time.Millisecond
	gate := make(chan struct{})
	var in, most atomic.Int32
	w := &worlds{cfg: bakeConf{Jobs: 1}, dir: t.TempDir(), who: peer, jobs: map[string]*bakeJob{}, asks: bakeAsks(),
		shapes: profileAsksOf(), turns: make(chan struct{}, profileJobs), start: func(*bakeJob) {}}
	w.profile = func(_ context.Context, points [][]float64) []float64 {
		n := in.Add(1)
		defer in.Add(-1)
		for m := most.Load(); n > m && !most.CompareAndSwap(m, n); m = most.Load() {
		}
		<-gate
		return make([]float64, len(points))
	}
	mux := http.NewServeMux()
	w.routes(mux)
	route := func(k int) string { return fmt.Sprintf(`[[52,5],[52.01,5.%03d]]`, k) }
	got := make(chan string, 3)
	for k := range 3 {
		go func() {
			_, p := postRoute(mux, fmt.Sprintf("198.51.100.%d", k), route(k))
			got <- fmt.Sprint(len(p.Ele))
		}()
		for t0 := time.Now(); k < 2 && in.Load() <= int32(k) && time.Since(t0) < time.Second; {
			time.Sleep(time.Millisecond)
		}
	}
	if first := <-got; first != "0" || in.Load() != 2 {
		t.Errorf("the third: %s heights, %d profiles under way", first, in.Load())
	}
	// One address, one at a time: the second while its first is under way goes without.
	if _, p := postRoute(mux, "198.51.100.0", route(10)); p.Ele != nil {
		t.Errorf("a second at once of one address: %v", p.Ele)
	}
	close(gate)
	if a, b := <-got, <-got; a != "2" || b != "2" || most.Load() != 2 {
		t.Errorf("the two: %s and %s heights, %d at once", a, b, most.Load())
	}
	// 198.51.100.0 asked one; five more, then none.
	n := 0
	for k := 20; k < 27; k++ {
		if _, p := postRoute(mux, "198.51.100.0", route(k)); p.Ele != nil {
			n++
		}
	}
	if _, p := postRoute(mux, "203.0.113.5", route(30)); n != 5 || p.Ele == nil {
		t.Errorf("one address had %d more, another %v", n, p.Ele)
	}
}

// The runner's profile, with a shell in Node's place: the last heights it
// gives of the right length, those of its first line when it fails after
// it or is stopped at profileWait, none when it gives none. It gets the
// points on its stdin.
func TestWorldProfileRunner(t *testing.T) {
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh")
	}
	dir := t.TempDir()
	node, runner := filepath.Join(dir, "node"), filepath.Join(dir, "bake.mjs")
	os.WriteFile(node, []byte("#!"+sh+"\nshift\nexec "+sh+" \"$@\"\n"), 0o755) // as Node, but the heap's flag left out
	w := &worlds{cfg: bakeConf{Node: node}, runner: runner, base: "http://127.0.0.1:1", chunks: dir}
	points := [][]float64{{52, 5}, {52.01, 5}}
	const read = `grep -q '"points":\[\[52,5\],\[52.01,5\]\]' || exit 3` + "\n"
	for _, c := range []struct{ script, want string }{
		{read + `echo '{"ele":[1,2]}'; echo '{"ele":[1.5,2.5],"done":true,"bridges":1}'`, "[1.5 2.5]"},
		{read + `echo '{"ele":[1,2]}'; echo 'no Overture' >&2; exit 1`, "[1 2]"},
		{read + `echo '{"ele":[1,2]}'; exec sleep 10`, "[1 2]"},
		{read + `echo '{"ele":[1,2,3]}'; exit 1`, "[]"},
		{`exit 1`, "[]"},
	} {
		os.WriteFile(runner, []byte(c.script), 0o644)
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		t0 := time.Now()
		got := w.runProfile(ctx, points)
		cancel()
		if fmt.Sprint(got) != c.want || time.Since(t0) > 2*time.Second {
			t.Errorf("%q: %v in %s, want %s", c.script, got, time.Since(t0), c.want)
		}
	}
}

// postRoute posts the points from an address: the status and the answer.
func postRoute(mux *http.ServeMux, from, points string) (int, posted) {
	r := httptest.NewRequest("POST", "/api/worlds", strings.NewReader(`{"points":`+points+`}`))
	r.RemoteAddr = from + ":1234"
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, r)
	var out posted
	json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

// While a bake runs, its status lists all the pieces it will bake, those
// baked with their file, which is served from the bake's own folder until
// the whole is renamed; the rest are not there yet.
func TestWorldPiecesWhileBaking(t *testing.T) {
	w := &worlds{dir: t.TempDir(), jobs: map[string]*bakeJob{}}
	mux := http.NewServeMux()
	w.routes(mux)
	key := strings.Repeat("ab", 32)
	w.jobs[key] = &bakeJob{key: key, state: "baking", piece: 2, pieces: 2,
		index: []worldPiece{{From: 0, To: 4900, At: 0, File: "0-0123456789ab.bin"}, {From: 4900, To: 9800, At: 140}}}
	os.MkdirAll(filepath.Join(w.dir, key+".part"), 0o755)
	os.WriteFile(filepath.Join(w.dir, key+".part", "0-0123456789ab.bin"), []byte("piece 0"), 0o644)
	os.WriteFile(filepath.Join(w.dir, key+".part", "1-0123456789ab.bin"), []byte("half"), 0o644)
	get := func(path string) (int, string) {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/worlds/"+key+path, nil))
		return rec.Code, rec.Body.String()
	}
	if _, s := get(""); !strings.Contains(s, `"index":[{"from":0,"to":4900,"at":0,"file":"0-0123456789ab.bin"},{"from":4900,"to":9800,"at":140}]`) {
		t.Errorf("status: %s", s)
	}
	if code, b := get("/0-0123456789ab.bin"); code != 200 || b != "piece 0" {
		t.Errorf("piece 0 while baking: %d %q", code, b)
	}
	if code, _ := get("/1-0123456789ab.bin"); code != http.StatusNotFound {
		t.Errorf("piece 1, not baked yet: %d", code)
	}
}

// A world baked before its index's version (worldV) is no world: GET says
// none, so the app posts the route again and it is baked again, the route
// whole where it fits in one. One of this version is there.
func TestWorldOldVersion(t *testing.T) {
	w := &worlds{dir: t.TempDir(), jobs: map[string]*bakeJob{}}
	mux := http.NewServeMux()
	w.routes(mux)
	key := strings.Repeat("cd", 32)
	os.MkdirAll(filepath.Join(w.dir, key), 0o755)
	get := func(v int) int {
		os.WriteFile(filepath.Join(w.dir, key, "index.json"), fmt.Appendf(nil, `{"v":%d,"pieces":[{"from":0,"to":4900,"at":0,"file":"0-0123456789ab.bin"}]}`, v), 0o644)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/worlds/"+key, nil))
		return rec.Code
	}
	if code := get(worldV - 1); code != http.StatusNotFound {
		t.Errorf("a world of version %d: %d", worldV-1, code)
	}
	if code := get(worldV); code != http.StatusOK {
		t.Errorf("a world of version %d: %d", worldV, code)
	}
}

// A bake's progress: the pieces it will bake, then each once written by
// the name of its bytes, which the server serves while the rest is baked;
// a name of no piece's form is no file. Done once it says so.
func TestWorldBakeHeard(t *testing.T) {
	w := &worlds{jobs: map[string]*bakeJob{}}
	j := &bakeJob{key: strings.Repeat("ef", 32), state: "baking"}
	for _, c := range []struct {
		line string
		done bool
	}{
		{`{"plan":[{"from":0,"to":4900,"at":0},{"from":4900,"to":9800,"at":140}]}`, false},
		{`{"piece":1,"pieces":2,"stage":"land"}`, false},
		{`{"made":0,"file":"0-0123456789ab.bin"}`, false},
		{`{"made":1,"file":"../1-0123456789ab.bin"}`, false},
		{`{"made":1,"file":"1.bin"}`, false},
		{`not a line of JSON`, false},
		{`{"done":true,"pieces":2}`, true},
	} {
		if got := w.heard(j, []byte(c.line)); got != c.done {
			t.Errorf("%s: done %v", c.line, got)
		}
	}
	if j.piece != 1 || j.pieces != 2 || j.index[0].File != "0-0123456789ab.bin" || j.index[1].File != "" {
		t.Errorf("piece %d of %d, index %+v", j.piece, j.pieces, j.index)
	}
}
