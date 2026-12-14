package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
)

func serve(t *testing.T) (*httptest.Server, *hub) {
	turn := "turn:turn.example:3478"
	h := newHub(config{TurnURL: turn, TurnSecret: "s", Stun: stuns("", false, turn)})
	s := httptest.NewServer(routes(h, fstest.MapFS{"index.html": {Data: []byte("the app")}}))
	t.Cleanup(s.Close)
	return s, h
}

type phone struct {
	t    *testing.T
	conn *websocket.Conn
	me   string
	key  string
	code string
}

type view struct {
	T, Code, You, Key, From string
	R                       [][]any
	Route                   json.RawMessage
	Ice                     []map[string]any
	Room                    struct {
		Code, Host, Coach, Phase string
		Riders                   []rider
		Clock                    clock
		Plan                     json.RawMessage
	}
}

func dial(t *testing.T, s *httptest.Server) *phone {
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	c.SetReadLimit(1 << 20)
	t.Cleanup(func() { c.CloseNow() })
	return &phone{t: t, conn: c}
}

func (p *phone) say(v string) {
	if err := p.conn.Write(context.Background(), websocket.MessageText, []byte(v)); err != nil {
		p.t.Fatal(err)
	}
}

// until reads on to the first message that ok accepts.
func (p *phone) until(what string, ok func(*view) bool) *view {
	p.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		_, b, err := p.conn.Read(ctx)
		if err != nil {
			p.t.Fatalf("no %s: %v", what, err)
		}
		v := &view{}
		json.Unmarshal(b, v)
		if ok(v) {
			return v
		}
	}
}

func join(t *testing.T, s *httptest.Server, code, key, name string) *phone {
	p := dial(t, s)
	p.say(`{"t":"join","code":"` + code + `","key":"` + key + `","rider":{"name":"` + name + `","ftp":250,"maxhr":185}}`)
	v := p.until("joined", func(v *view) bool { return v.T == "joined" || v.T == "error" })
	if v.T == "error" {
		t.Fatalf("join: %s", v.Code)
	}
	p.me, p.key, p.code = v.You, v.Key, v.Code
	if len(v.Ice) != 2 || v.Ice[1]["credential"] == "" {
		t.Errorf("no TURN server in %v", v.Ice)
	} else if fmt.Sprint(v.Ice[0]["urls"]) != "[stun:turn.example:3478]" {
		t.Errorf("STUN of another than our TURN server: %v", v.Ice[0])
	}
	return p
}

func TestARideWithACoach(t *testing.T) {
	s, _ := serve(t)
	a := join(t, s, "", "", "Jaap")
	b := join(t, s, strings.ToLower(a.code), "", "Sanne")
	a.say(`{"t":"plan","plan":{"mode":"workout"}}`)
	a.say(`{"t":"route","route":{"name":"x"}}`)
	if v := b.until("route", func(v *view) bool { return v.T == "route" }); string(v.Route) != `{"name":"x"}` {
		t.Errorf("route %s", v.Route)
	}
	b.say(`{"t":"start"}`) // not hers to start
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	if v := b.until("coach", func(v *view) bool { return v.Room.Coach == b.me }); v.Room.Phase != "lobby" {
		t.Error("a guest started the ride")
	}
	b.say(`{"t":"start"}`)
	a.until("ride", func(v *view) bool { return v.Room.Phase == "ride" && v.Room.Clock.Run })

	a.say(`{"t":"clock","op":"level","x":1.5}`) // the host, but there is a coach
	b.say(`{"t":"clock","op":"level","x":0.95}`)
	b.say(`{"t":"clock","op":"seek","x":600}`)
	b.say(`{"t":"clock","op":"pause"}`)
	b.say(`{"t":"clock","op":"rpm","x":95}`)
	b.say(`{"t":"clock","op":"hr","x":0.85}`)
	b.say(`{"t":"clock","op":"adj","id":"` + a.me + `","x":1.05}`)
	k := a.until("targets", func(v *view) bool { return v.Room.Clock.Adj != nil }).Room.Clock
	if k.Level != 0.95 || k.Run || k.Pos < 600 || k.Pos > 601 || k.Rpm != 95 || k.Hr != 0.85 || k.Adj[a.me] != 1.05 {
		t.Errorf("clock %+v", k)
	}
	// One ceiling at a time: of the threshold heart rate instead.
	b.say(`{"t":"clock","op":"lt","x":1.5}`)
	if k := a.until("threshold", func(v *view) bool { return v.Room.Clock.Lt > 0 }).Room.Clock; k.Hr != 0 || k.Lt != 1.2 {
		t.Errorf("ceiling %+v", k)
	}
	// An FTP that is a guess says so.
	a.say(`{"t":"me","rider":{"name":"Jaap","ftp":175,"est":true,"maxhr":180}}`)
	if r := b.until("guess", func(v *view) bool { return len(v.Room.Riders) > 0 && v.Room.Riders[0].Ftp == 175 }).Room.Riders[0]; !r.Est || r.MaxHr != 180 {
		t.Errorf("rider %+v", r.profile)
	}

	b.say(`{"t":"pos","p":[120.5,9.1,9.1,210,90,150,0]}`)
	v := a.until("positions", func(v *view) bool { return v.T == "pack" })
	if len(v.R) != 1 || v.R[0][0] != b.me || v.R[0][2].([]any)[0] != 120.5 {
		t.Errorf("pack %v", v.R)
	}
	b.say(`{"t":"stop"}`)
	a.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" && v.Room.Coach != "" })
}

// A race: each rider's times reach everyone, and stay until the next start.
func TestRaceTimes(t *testing.T) {
	s, _ := serve(t)
	a := join(t, s, "", "", "Jaap")
	b := join(t, s, a.code, "", "Sanne")
	of := func(v *view, id string) map[string]float64 {
		for _, r := range v.Room.Riders {
			if r.ID == id {
				return r.Times
			}
		}
		return nil
	}
	// A time before the ride is not kept: the state that follows has none.
	b.say(`{"t":"time","id":"fin","x":600}`)
	b.say(`{"t":"me","rider":{"name":"Sanne","ftp":260,"maxhr":185}}`)
	v := a.until("profile", func(v *view) bool {
		return v.T == "room" && len(v.Room.Riders) == 2 && v.Room.Riders[1].Ftp == 260
	})
	if len(of(v, b.me)) != 0 {
		t.Errorf("a time before the ride: %v", of(v, b.me))
	}
	a.say(`{"t":"start"}`)
	a.until("ride", func(v *view) bool { return v.Room.Phase == "ride" })
	b.say(`{"t":"time","id":"k1","x":84.5}`)
	b.say(`{"t":"time","id":"FIN!","x":1}`)
	b.say(`{"t":"time","id":"s","x":-3}`)
	b.say(`{"t":"time","id":"toolong","x":3}`)
	b.say(`{"t":"time","id":"fin","x":612.3}`)
	v = a.until("times", func(v *view) bool { return of(v, b.me)["fin"] > 0 })
	if got := of(v, b.me); len(got) != 2 || got["k1"] != 84.5 || got["fin"] != 612.3 {
		t.Errorf("times %v", got)
	}
	// More than fit: once all are in (the pong comes after them), the stop
	// shows no more than maxTimes, and one already there still changes.
	for i := 0; i < maxTimes+4; i++ {
		b.say(fmt.Sprintf(`{"t":"time","id":"k%d","x":%d}`, i+2, 60+i))
	}
	b.say(`{"t":"time","id":"fin","x":611}`)
	b.say(`{"t":"ping","c":1}`)
	b.until("pong", func(v *view) bool { return v.T == "pong" })
	a.say(`{"t":"stop"}`)
	v = a.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
	if got := of(v, b.me); len(got) != maxTimes || got["fin"] != 611 || got["k1"] != 84.5 {
		t.Errorf("%d times, of at most %d, after the ride: %v", len(got), maxTimes, got)
	}
	a.say(`{"t":"start"}`)
	v = a.until("again", func(v *view) bool { return v.Room.Phase == "ride" })
	if len(of(v, b.me)) != 0 {
		t.Errorf("times of the last ride in the next: %v", of(v, b.me))
	}
}

func TestComingBackAndTakingOver(t *testing.T) {
	s, h := serve(t)
	a := join(t, s, "", "", "Jaap")
	b := join(t, s, a.code, "", "Sanne")
	a.conn.CloseNow()
	b.until("away", func(v *view) bool { return len(v.Room.Riders) == 2 && !v.Room.Riders[0].On })
	again := join(t, s, a.code, a.key, "Jaap")
	if again.me != a.me {
		t.Error("another place")
	}
	again.conn.CloseNow()
	b.until("away again", func(v *view) bool { return len(v.Room.Riders) == 2 && !v.Room.Riders[0].On })
	r := h.find(a.code)
	r.mu.Lock()
	r.riders[0].away = time.Now().Add(-awayAfter - time.Second)
	r.mu.Unlock()
	b.until("new host", func(v *view) bool { return v.Room.Host == b.me })
}

func TestCallReachesOnlyItsSession(t *testing.T) {
	s, _ := serve(t)
	a := join(t, s, "", "", "Jaap")
	b := join(t, s, a.code, "", "Sanne")
	a.say(`{"t":"call","id":"aaaaaaaa","mic":true,"cam":true}`)
	b.say(`{"t":"call","id":"bbbbbbbb","mic":true}`)
	a.until("both", func(v *view) bool {
		return len(v.Room.Riders) == 2 && v.Room.Riders[0].Call != nil && v.Room.Riders[1].Call != nil
	})
	a.say(`{"t":"rtc","to":"cccccccc","desc":{"type":"offer","sdp":"old"}}`)
	a.say(`{"t":"rtc","to":"bbbbbbbb","desc":{"type":"offer","sdp":"v=0"}}`)
	if v := b.until("offer", func(v *view) bool { return v.T == "rtc" }); v.From != "aaaaaaaa" {
		t.Errorf("from %q", v.From)
	}
}

func TestLimits(t *testing.T) {
	s, h := serve(t)
	p := dial(t, s)
	for i := 0; i < maxMisses; i++ {
		p.say(`{"t":"join","code":"ZZZZ","rider":{"name":"x"}}`)
		p.until("unknown", func(v *view) bool { return v.Code == "unknown" })
	}
	p.say(`{"t":"join","code":"ZZZZ","rider":{"name":"x"}}`)
	p.until("slow", func(v *view) bool { return v.Code == "slow" })
	h.misses = map[string][]time.Time{}
	a := join(t, s, "", "", strings.Repeat("a", 40)+`\n`)
	if v := a.until("room", func(v *view) bool { return v.T == "room" }); v.Room.Riders[0].Name != strings.Repeat("a", 16) {
		t.Errorf("name %q", v.Room.Riders[0].Name)
	}
	for i := 1; i < maxRiders; i++ {
		join(t, s, a.code, "", "x")
	}
	p.say(`{"t":"join","code":"` + a.code + `","rider":{"name":"x"}}`)
	p.until("full", func(v *view) bool { return v.Code == "full" })
}

// STUN servers see every caller's address: the ones the server is told,
// else its own TURN server, and the public two only without either.
func TestStunServers(t *testing.T) {
	for _, c := range []struct {
		v    string
		set  bool
		turn string
		want string
	}{
		{"", false, "", "[stun:stun.nextcloud.com:443 stun:stun.linphone.org:3478]"},
		{"", false, "turn:turn.example:3478?transport=udp,turns:turn.example:5349", "[stun:turn.example:3478]"},
		{"", false, "turns:turn.example:5349", "[]"},
		{"", true, "", "[]"},
		{" stun:stun.example:3478, stun.other.example ,stuns:stun.example:5349", true, "turn:turn.example:3478", "[stun:stun.example:3478 stuns:stun.example:5349]"},
	} {
		if got := fmt.Sprint(stuns(c.v, c.set, c.turn)); got != c.want {
			t.Errorf("STUN_URLS=%q (set %v), TURN_URL=%q: %s, not %s", c.v, c.set, c.turn, got, c.want)
		}
	}
	h := newHub(config{})
	if len(h.ice()) != 0 {
		t.Errorf("ice %v", h.ice())
	}
}

// Who a connection is from: what a proxy of ours says, else the peer itself.
func TestClientIP(t *testing.T) {
	ask := func(peer string, head ...string) *http.Request {
		r := httptest.NewRequest("GET", "/ws", nil)
		r.RemoteAddr = peer
		for i := 0; i < len(head); i += 2 {
			r.Header.Add(head[i], head[i+1])
		}
		return r
	}
	local := newHub(config{Proxies: proxies("", false)})
	net10 := newHub(config{Proxies: proxies(" 10.89.0.0/16, 192.0.2.7 ,nonsense", true)})
	none := newHub(config{Proxies: proxies("", true)})
	every := newHub(config{Proxies: proxies("0.0.0.0/0,::/0", true)})
	for _, c := range []struct {
		h    *hub
		r    *http.Request
		want string
	}{
		{local, ask("127.0.0.1:5000", "X-Real-IP", "203.0.113.9"), "203.0.113.9"},
		{local, ask("[::1]:5000", "X-Forwarded-For", "203.0.113.9"), "203.0.113.9"},
		{local, ask("[::ffff:127.0.0.1]:5000", "X-Real-IP", "::ffff:203.0.113.9"), "203.0.113.9"},
		// Not from a proxy of ours: what it says does not count.
		{local, ask("198.51.100.4:5000", "X-Real-IP", "203.0.113.9", "X-Forwarded-For", "203.0.113.9"), "198.51.100.4"},
		{none, ask("127.0.0.1:5000", "X-Real-IP", "203.0.113.9"), "127.0.0.1"},
		// A client that names an address itself: the proxy adds the true one last.
		{net10, ask("10.89.0.3:5000", "X-Forwarded-For", "1.2.3.4, 203.0.113.9", "X-Real-IP", "1.2.3.4"), "203.0.113.9"},
		{net10, ask("10.89.0.3:5000", "X-Forwarded-For", "1.2.3.4", "X-Forwarded-For", "203.0.113.9, 192.0.2.7"), "203.0.113.9"},
		{net10, ask("10.89.0.3:5000", "X-Real-IP", "nonsense"), "10.89.0.3"},
		{net10, ask("127.0.0.1:5000", "X-Real-IP", "203.0.113.9"), "127.0.0.1"},
		// Any peer trusted, as behind a port only the proxy reaches: what it added.
		{every, ask("10.0.2.100:5000", "X-Forwarded-For", "1.2.3.4, 203.0.113.9"), "203.0.113.9"},
		{every, ask("169.254.1.2:5000", "X-Real-IP", "203.0.113.9"), "203.0.113.9"},
		{every, ask("[fd00::1]:5000"), "fd00::1"},
	} {
		if got := c.h.clientIP(c.r); got != c.want {
			t.Errorf("%s %v: %s, not %s", c.r.RemoteAddr, c.r.Header, got, c.want)
		}
	}
}

// STREET_PHOTOS=off: the app offers no open photos, and may fetch none.
func TestNoStreetPhotos(t *testing.T) {
	for _, photos := range []bool{true, false} {
		s := httptest.NewServer(routes(newHub(config{Photos: photos, Mapillary: "MLY|x"}), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
		var c struct {
			Photos    bool
			Mapillary string
		}
		res, _ := http.Get(s.URL + "/api/config")
		json.NewDecoder(res.Body).Decode(&c)
		res, _ = http.Get(s.URL + "/")
		csp := res.Header.Get("Content-Security-Policy")
		s.Close()
		if c.Photos != photos || (c.Mapillary != "") != photos || strings.Contains(csp, "panoramax") != photos || !strings.Contains(csp, "connect-src 'self' wss:") {
			t.Errorf("photos %v: %+v, %s", photos, c, csp)
		}
	}
	t.Setenv("STREET_PHOTOS", "Off")
	if fromEnv().Photos || off("") || off("on") {
		t.Error("STREET_PHOTOS")
	}
}

func TestARoomsAddressIsTheApp(t *testing.T) {
	s, _ := serve(t)
	for path, want := range map[string]int{"/": 200, "/ABCD": 200, "/abcd": 200, "/nope.js": 404} {
		res, err := http.Get(s.URL + path)
		if err != nil || res.StatusCode != want {
			t.Errorf("%s: %v %v", path, res.StatusCode, err)
		}
	}
}

// Strava played by a small server: connect, pick up the tokens once, upload.
func TestStrava(t *testing.T) {
	var got []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got = append(got, r.Method+" "+r.URL.Path+" "+r.Header.Get("Authorization"))
		switch r.URL.Path {
		case "/oauth/token":
			if v, _ := url.ParseQuery(string(b)); v.Get("client_secret") != "shh" {
				t.Error("no secret")
			}
			w.Write([]byte(`{"access_token":"A","refresh_token":"R","expires_at":5,"athlete":{"id":1}}`))
		case "/api/v3/uploads":
			if !strings.Contains(string(b), "waaier-77") || !strings.Contains(string(b), ".FIT") {
				t.Errorf("upload %q", b)
			}
			w.WriteHeader(201)
			w.Write([]byte(`{"id":9}`))
		default:
			w.Write([]byte(`{}`))
		}
	}))
	defer fake.Close()
	st := newStrava(config{StravaID: "1", StravaSecret: "shh"})
	st.base = fake.URL
	mux := http.NewServeMux()
	st.routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

	sum := sha256.Sum256([]byte("mine"))
	state := hex.EncodeToString(sum[:])
	res, _ := c.Get(s.URL + "/api/strava/start?s=" + state)
	if to, _ := url.Parse(res.Header.Get("Location")); to.Query().Get("state") != state {
		t.Errorf("to %s", to)
	}
	res, _ = c.Get(s.URL + "/api/strava/back?code=x&scope=read,activity:write&state=" + state)
	if res.Header.Get("Location") != "/?strava=ok" {
		t.Errorf("back to %s", res.Header.Get("Location"))
	}
	for i, want := range []int{404, 200, 404} {
		res, _ = c.Post(s.URL+"/api/strava/claim", "application/json", strings.NewReader(`{"secret":"`+[]string{"other", "mine", "mine"}[i]+`"}`))
		if res.StatusCode != want {
			t.Errorf("claim %d: %d", i, res.StatusCode)
		}
	}
	req, _ := http.NewRequest("POST", s.URL+"/api/strava/upload?name=Rit&id=77", strings.NewReader("\x0e\x20\x00\x00\x00\x00\x00\x00.FIT\x00\x00"))
	req.Header.Set("Authorization", "Bearer A")
	if res, _ = c.Do(req); res.StatusCode != 201 {
		t.Errorf("upload %d", res.StatusCode)
	}
	if got[len(got)-1] != "POST /api/v3/uploads Bearer A" {
		t.Errorf("got %v", got)
	}
	if res, _ = c.Post(s.URL+"/api/strava/upload", "", strings.NewReader("<html>")); res.StatusCode != 400 {
		t.Errorf("any file goes: %d", res.StatusCode)
	}
}

// Endurain played by a small server: the key, the file and the job go
// through, and nothing else.
func TestEndurain(t *testing.T) {
	key := "endurain_" + strings.Repeat("a", 43)
	var got []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Method+" "+r.URL.RequestURI()+" "+r.Header.Get("X-API-Key")+" "+r.Header.Get("Idempotency-Key"))
		if r.Header.Get("X-API-Key") != key {
			w.WriteHeader(401)
			return
		}
		switch {
		case r.URL.Path == "/api/v1/activities/upload":
			f, h, err := r.FormFile("file")
			b, _ := io.ReadAll(f)
			if err != nil || h.Filename != "waaier-77.fit" || !strings.Contains(string(b), ".FIT") {
				t.Errorf("upload %v %q", err, b)
			}
			w.Header().Set("Retry-After", "1")
			w.WriteHeader(202)
			w.Write([]byte(`{"id":"0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d11","status":"queued"}`))
		default:
			w.Write([]byte(`{"status":"succeeded","activity_ids":["7c9e6679-7425-40de-944b-e07fc1f90ae7"]}`))
		}
	}))
	defer fake.Close()
	if address("ftp://x") != "" || address(" https://e.example/ ") != "https://e.example" {
		t.Error("ENDURAIN_URL")
	}
	mux := http.NewServeMux()
	(&endurain{base: fake.URL}).routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	do := func(method, path, k string, body string) *http.Response {
		req, _ := http.NewRequest(method, s.URL+path, strings.NewReader(body))
		if k != "" {
			req.Header.Set("X-API-Key", k)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	fit := "\x0e\x20\x00\x00\x00\x00\x00\x00.FIT\x00\x00"
	for _, c := range []struct {
		method, path, key, body string
		want                    int
	}{
		{"GET", "/api/endurain/check", key, "", 200},
		{"GET", "/api/endurain/check", "endurain_" + strings.Repeat("b", 43), "", 401},
		{"GET", "/api/endurain/check", "", "", 401},
		{"GET", "/api/endurain/check", "endurain_short", "", 401},
		{"POST", "/api/endurain/upload?id=77", key, fit, 202},
		{"POST", "/api/endurain/upload?id=77", key, "<html>", 400},
		{"POST", "/api/endurain/upload?id=../x", key, fit, 400},
		{"GET", "/api/endurain/jobs/0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d11", key, "", 200},
		{"GET", "/api/endurain/jobs/..%2Fusers", key, "", 404},
	} {
		if res := do(c.method, c.path, c.key, c.body); res.StatusCode != c.want {
			t.Errorf("%s %s: %d, not %d", c.method, c.path, res.StatusCode, c.want)
		} else if c.want == 202 && res.Header.Get("Retry-After") != "1" {
			t.Error("Retry-After")
		}
	}
	want := []string{
		"GET /api/v1/jobs?kind=activity_upload&num_records=1 " + key + " ",
		"GET /api/v1/jobs?kind=activity_upload&num_records=1 endurain_" + strings.Repeat("b", 43) + " ",
		"POST /api/v1/activities/upload " + key + " waaier-77",
		"GET /api/v1/jobs/0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d11 " + key + " ",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("Endurain got\n%s", strings.Join(got, "\n"))
	}
}
