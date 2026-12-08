package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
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
	h := newHub(config{TurnURL: "turn:turn.example:3478", TurnSecret: "s"})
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
	p.say(`{"t":"join","code":"` + code + `","key":"` + key + `","rider":{"name":"` + name + `","ftp":250,"maxhr":185,"effort":1}}`)
	v := p.until("joined", func(v *view) bool { return v.T == "joined" || v.T == "error" })
	if v.T == "error" {
		t.Fatalf("join: %s", v.Code)
	}
	p.me, p.key, p.code = v.You, v.Key, v.Code
	if len(v.Ice) != 2 || v.Ice[1]["credential"] == "" {
		t.Errorf("no TURN server in %v", v.Ice)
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

	b.say(`{"t":"pos","p":[120.5,9.1,9.1,210,90,150,0]}`)
	v := a.until("positions", func(v *view) bool { return v.T == "pack" })
	if len(v.R) != 1 || v.R[0][0] != b.me || v.R[0][2].([]any)[0] != 120.5 {
		t.Errorf("pack %v", v.R)
	}
	b.say(`{"t":"stop"}`)
	a.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" && v.Room.Coach != "" })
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
