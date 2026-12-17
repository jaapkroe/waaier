package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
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
