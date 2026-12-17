package main

import (
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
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

// A route posted without heights gets them from the height map, bilinear
// between the pixels' centres as bake.js reads them: here of Terrarium
// tiles made up so that the height rises evenly with the pixel, across
// the tiles' edges too (the third point lies on one). The answer has them,
// to 0.1 m, also when the bake is refused, and the bake gets them; a route
// with heights is left as it is.
func TestWorldHeights(t *testing.T) {
	height := func(px, py float64) float64 { return 0.5*(px-2165760) + 0.25*(py-1385000) + 100 }
	src := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		var z, x, y int
		fmt.Sscanf(r.URL.Path, "/%d/%d/%d.png", &z, &x, &y)
		im := image.NewNRGBA(image.Rect(0, 0, 256, 256))
		for j := range 256 {
			for i := range 256 {
				v := height(float64(x*256+i), float64(y*256+j)) + 32768
				im.Set(i, j, color.NRGBA{uint8(int(v) / 256), uint8(int(v) % 256), uint8((v - math.Floor(v)) * 256), 255})
			}
		}
		png.Encode(rw, im)
	}))
	defer src.Close()
	dem := openTiles("heights", src.URL+"/{z}/{x}/{y}.png", "", t.TempDir(), 16, 10, 15, peer)
	dem.free = true
	w := &worlds{cfg: bakeConf{Jobs: 1}, dir: t.TempDir(), who: peer, jobs: map[string]*bakeJob{}, asks: bakeAsks(), dem: dem, start: func(*bakeJob) {}}
	mux := http.NewServeMux()
	w.routes(mux)
	post := func(points string) (int, posted) {
		r := httptest.NewRequest("POST", "/api/worlds", strings.NewReader(`{"points":`+points+`}`))
		r.RemoteAddr = "192.0.2.1:1234"
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, r)
		var out posted
		json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}
	points := [][]float64{{52, 5.9}, {52.0001, 5.90002}, {52.0002, 8461.0*360/16384 - 180}}
	b, _ := json.Marshal(points)
	code, got := post(string(b))
	if code != 200 || len(got.Ele) != len(points) {
		t.Fatalf("%d %+v: no heights", code, got)
	}
	for i, p := range points {
		side, lat := float64(256<<14), p[0]*math.Pi/180
		want := height((p[1]+180)/360*side-0.5, (1-math.Asinh(math.Tan(lat))/math.Pi)/2*side-0.5)
		if math.Abs(got.Ele[i]-want) > 0.06 {
			t.Errorf("point %d: %.2f m, want %.2f", i, got.Ele[i], want)
		}
		w.mu.Lock()
		if baked := w.jobs[got.Key].points[i]; len(baked) != 3 || baked[2] != got.Ele[i] {
			t.Errorf("point %d to the bake: %v", i, baked)
		}
		w.mu.Unlock()
	}
	if _, with := post(`[[52,5.9,7],[52.001,5.9,8]]`); with.Ele != nil {
		t.Errorf("a route with heights: %v", with.Ele)
	}
	post(`[[52,5.8],[52.001,5.8]]`)
	if code, no := post(`[[52,5.7],[52.001,5.7]]`); code != http.StatusTooManyRequests || no.State != "refused" || len(no.Ele) != 2 {
		t.Errorf("refused: %d %+v", code, no)
	}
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
		index: []worldPiece{{From: 0, To: 4900, At: 0, File: "0.bin"}, {From: 4900, To: 9800, At: 140}}}
	os.MkdirAll(filepath.Join(w.dir, key+".part"), 0o755)
	os.WriteFile(filepath.Join(w.dir, key+".part", "0.bin"), []byte("piece 0"), 0o644)
	os.WriteFile(filepath.Join(w.dir, key+".part", "1.bin"), []byte("half"), 0o644)
	get := func(path string) (int, string) {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/worlds/"+key+path, nil))
		return rec.Code, rec.Body.String()
	}
	if _, s := get(""); !strings.Contains(s, `"index":[{"from":0,"to":4900,"at":0,"file":"0.bin"},{"from":4900,"to":9800,"at":140}]`) {
		t.Errorf("status: %s", s)
	}
	if code, b := get("/0.bin"); code != 200 || b != "piece 0" {
		t.Errorf("piece 0 while baking: %d %q", code, b)
	}
	if code, _ := get("/1.bin"); code != http.StatusNotFound {
		t.Errorf("piece 1, not baked yet: %d", code)
	}
}
