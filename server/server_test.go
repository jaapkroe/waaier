package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"runtime/debug"
	"slices"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
)

// serve: a server; set changes its settings.
func serve(t *testing.T, set ...func(*config)) (*httptest.Server, *hub) {
	turn := "turn:turn.example:3478"
	cfg := config{TurnURL: turn, TurnSecret: "s", Stun: stuns("", false, turn)}
	for _, f := range set {
		f(&cfg)
	}
	h := newHub(cfg)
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
		Way                      []bend
		Ride                     int
		Riders                   []rider
		Clock                    clock
		Plan                     json.RawMessage
		Locked                   bool
		Club                     string
		When                     *when
		Open                     bool
		Follows                  string
		Trail                    []trailer
		Sums                     []sum
		Out                      []kicked
		Stands                   []string
		Done                     []ran
	}
	Away  []map[string]string
	No    string
	Ok    bool
	Name  string
	D     float64
	Max   int
	Watch bool
	Op    string
	K     string
	N     int
	At    int64
	Text  string
	To    string
}

// rider: one in the room, or nil.
func (v *view) rider(id string) *rider {
	for i, r := range v.Room.Riders {
		if r.ID == id {
			return &v.Room.Riders[i]
		}
	}
	return nil
}

// on: is this rider in the room, and here?
func (v *view) on(id string) bool {
	for _, r := range v.Room.Riders {
		if r.ID == id {
			return r.On
		}
	}
	return false
}

// ask: who asks for this rider's place.
func (v *view) ask(id string) string {
	for _, r := range v.Room.Riders {
		if r.ID == id {
			return r.Ask
		}
	}
	return ""
}

func (v *view) has(id string) bool {
	for _, r := range v.Room.Riders {
		if r.ID == id {
			return true
		}
	}
	return false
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

// said: what was said before has been heard (a connection's messages are
// handled in turn, those of two not).
func (p *phone) said() {
	p.t.Helper()
	p.say(`{"t":"ping","c":7}`)
	p.until("pong", func(v *view) bool { return v.T == "pong" })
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

// enter is a join from a browser with a person key, that may not get in:
// the first answer.
func enter(t *testing.T, s *httptest.Server, code, key, person, name string, more ...string) (*phone, *view) {
	p := dial(t, s)
	p.say(`{"t":"join","code":"` + code + `","key":"` + key + `","person":"` + person + `","rider":{"name":"` + name + `"}` + strings.Join(more, "") + `}`)
	v := p.until("an answer", func(v *view) bool { return v.T == "joined" || v.T == "error" || v.T == "wait" || v.T == "away" })
	p.me, p.key, p.code = v.You, v.Key, v.Code
	return p, v
}

// away: as if the rider had been gone this long.
func away(h *hub, code, id string, d time.Duration) {
	r := h.find(code)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.byID(id).away = time.Now().Add(-d)
}

var (
	jaap  = strings.Repeat("a", 32)
	sanne = strings.Repeat("b", 32)
	bram  = strings.Repeat("c", 32)
	lotte = strings.Repeat("d", 32)
)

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
	b.said()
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
	// A place that says when it was true is as old as that in the pack.
	b.say(fmt.Sprintf(`{"t":"pos","p":[130,9.1,9.1,210,90,150,0],"at":%d}`, time.Now().UnixMilli()-700))
	v = a.until("an older place", func(v *view) bool { return v.T == "pack" && v.R[0][2].([]any)[0] == 130.0 })
	if age := v.R[0][1].(float64); age < 700 {
		t.Errorf("%v ms old", age)
	}
	b.say(`{"t":"stop"}`)
	a.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" && v.Room.Coach != "" })
}

// When a place was true, as the phone says it: a second ago at most and never
// later than now, as its clock may be wrong; now when it does not say.
func TestSaid(t *testing.T) {
	now := time.Now()
	for _, c := range []struct{ at, ago int64 }{{-300, 300}, {-1000, 1000}, {-60000, 1000}, {0, 0}, {5000, 0}} {
		if got := now.Sub(said(float64(now.UnixMilli()+c.at), now)).Milliseconds(); got != c.ago {
			t.Errorf("said %d ms from now: %d ms ago, not %d", c.at, got, c.ago)
		}
	}
	if got := said(0, now); !got.Equal(now) {
		t.Errorf("an older app: %v", got)
	}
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

// A place that goes during the ride, freed or off the road, leaves its
// times in the result until the next start; back in a new place, they are
// its own again. Who watches has none; who is put out is in no result.
func TestRaceTimesOfPlacesThatGo(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	d, _ := enter(t, s, a.code, "", lotte, "Lotte")
	a.say(`{"t":"start"}`)
	a.until("ride", func(v *view) bool { return v.Room.Phase == "ride" })
	b.say(`{"t":"time","id":"fin","x":600}`)
	c.say(`{"t":"time","id":"fin","x":630}`)
	d.say(`{"t":"time","id":"fin","x":640}`)
	a.until("times", func(v *view) bool {
		return v.rider(b.me).Times["fin"] > 0 && v.rider(c.me).Times["fin"] > 0 && v.rider(d.me).Times["fin"] > 0
	})
	// Sanne's phone is gone, and her place freed: her time stays.
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return v.has(b.me) && !v.on(b.me) })
	a.say(`{"t":"free","id":"` + b.me + `"}`)
	v := a.until("her place free", func(v *view) bool { return !v.has(b.me) })
	if len(v.Room.Done) != 1 || v.Room.Done[0].ID != b.me || v.Room.Done[0].Name != "Sanne" || v.Room.Done[0].Times["fin"] != 600 {
		t.Errorf("done %+v", v.Room.Done)
	}
	// Back in a new place, her time is its own again.
	b2, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.until("Sanne back", func(v *view) bool {
		r := v.rider(b2.me)
		return r != nil && r.Times["fin"] == 600 && len(v.Room.Done) == 0
	})
	// Bram goes to watch: his time goes with his place on the road, and one
	// he sends now is not kept.
	c.say(`{"t":"me","rider":{"name":"Bram","watch":true}}`)
	a.until("Bram watches", func(v *view) bool {
		r := v.rider(c.me)
		return r.Watch && len(r.Times) == 0 && len(v.Room.Done) == 1 && v.Room.Done[0].Times["fin"] == 630
	})
	c.say(`{"t":"time","id":"k1","x":50}`)
	c.said()
	a.say(`{"t":"lock"}`)
	if v := a.until("locked", func(v *view) bool { return v.Room.Locked }); len(v.rider(c.me).Times) != 0 {
		t.Errorf("a watcher's times: %v", v.rider(c.me).Times)
	}
	// Put out, he is in no result.
	a.say(`{"t":"kick","id":"` + c.me + `"}`)
	if v := a.until("Bram out", func(v *view) bool { return !v.has(c.me) }); len(v.Room.Done) != 0 {
		t.Errorf("done %+v", v.Room.Done)
	}
	// Who leaves keeps their time in this ride's result, until the next.
	b2.say(`{"t":"leave"}`)
	if v := a.until("Sanne left", func(v *view) bool { return !v.has(b2.me) }); len(v.Room.Done) != 1 || v.Room.Done[0].ID != b2.me {
		t.Errorf("done %+v", v.Room.Done)
	}
	a.say(`{"t":"stop"}`)
	a.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" && len(v.Room.Done) == 1 })
	// In the lobby after the ride the result stays too: who turns to
	// watching keeps their time in done, has it back riding again, and
	// keeps it when leaving.
	lotteDone := func(v *view) float64 {
		for _, x := range v.Room.Done {
			if x.ID == d.me {
				return x.Times["fin"]
			}
		}
		return 0
	}
	d.say(`{"t":"me","rider":{"name":"Lotte","watch":true}}`)
	a.until("Lotte watches", func(v *view) bool { return v.rider(d.me).Watch && len(v.Room.Done) == 2 && lotteDone(v) == 640 })
	d.say(`{"t":"me","rider":{"name":"Lotte"}}`)
	a.until("Lotte rides", func(v *view) bool {
		return !v.rider(d.me).Watch && v.rider(d.me).Times["fin"] == 640 && len(v.Room.Done) == 1 && lotteDone(v) == 0
	})
	d.say(`{"t":"leave"}`)
	a.until("Lotte left", func(v *view) bool { return !v.has(d.me) && len(v.Room.Done) == 2 && lotteDone(v) == 640 })
	a.say(`{"t":"start"}`)
	a.until("a new ride", func(v *view) bool { return v.Room.Phase == "ride" && len(v.Room.Done) == 0 })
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
	// Sanne's session id is hers: Bram, taking it, hears nothing meant for
	// her, and speaks as nobody.
	c := join(t, s, a.code, "", "Bram")
	c.say(`{"t":"call","id":"bbbbbbbb","mic":true}`)
	c.say(`{"t":"rtc","to":"aaaaaaaa","desc":{"type":"answer","sdp":"as Sanne"}}`)
	c.said()
	a.say(`{"t":"rtc","to":"bbbbbbbb","desc":{"type":"offer","sdp":"to Sanne"}}`)
	b.until("the offer", func(v *view) bool { return v.T == "rtc" })
	a.say(`{"t":"lock"}`)
	if v := c.until("locked", func(v *view) bool { return v.T == "rtc" || v.Room.Locked }); v.T == "rtc" || v.rider(c.me).Call != nil {
		t.Errorf("Bram has Sanne's call: %+v", v)
	}
	if v := a.until("locked", func(v *view) bool { return v.T == "rtc" || v.Room.Locked }); v.T == "rtc" {
		t.Errorf("Jaap heard Bram as Sanne: %+v", v)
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
	for i := 1; i < defRiders; i++ {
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
		if c.Photos != photos || (c.Mapillary != "") != photos || strings.Contains(csp, "panoramax") != photos || strings.Contains(csp, "blob: https:") != photos || !strings.Contains(csp, "connect-src 'self' wss:") {
			t.Errorf("photos %v: %+v, %s", photos, c, csp)
		}
	}
	t.Setenv("STREET_PHOTOS", "Off")
	if fromEnv().Photos || off("") || off("on") {
		t.Error("STREET_PHOTOS")
	}
}

// A plain go build says which commit it is of; with changes of one's own, dev.
func TestBuiltFrom(t *testing.T) {
	is := func(revision, modified string) []debug.BuildSetting {
		return []debug.BuildSetting{{Key: "vcs.revision", Value: revision}, {Key: "vcs.modified", Value: modified}}
	}
	for want, info := range map[string][]debug.BuildSetting{"307664a": is("307664a79a1f4a9c", "false"), "dev": is("307664a79a1f4a9c", "true")} {
		if got := builtFrom(info); got != want {
			t.Errorf("%v: %s, not %s", info, got, want)
		}
	}
	if got := builtFrom(nil); got != "dev" {
		t.Errorf("without git: %s", got)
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

// Strava played by a small server: linked with the rider's own app, the
// code back to the browser, made into tokens with the app's secret,
// refreshed, an upload. Nothing waits here, and no cookie is set.
func TestStrava(t *testing.T) {
	var got []string
	secret, code, refresh := strings.Repeat("5e", 20), strings.Repeat("c0de", 10), strings.Repeat("0f", 20)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got = append(got, r.Method+" "+r.URL.Path+" "+r.Header.Get("Authorization"))
		switch r.URL.Path {
		case "/oauth/token":
			v, _ := url.ParseQuery(string(b))
			if v.Get("client_id") != "12345" || v.Get("client_secret") != secret {
				w.WriteHeader(401)
				w.Write([]byte(`{"message":"Bad Request"}`))
				return
			}
			if v.Get("code") != code && v.Get("refresh_token") != refresh {
				t.Errorf("token %v", v)
			}
			w.Write([]byte(`{"access_token":"A","refresh_token":"R","expires_at":5,"athlete":{"id":1,"firstname":"Ina"}}`))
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
	st := newStrava()
	st.base = fake.URL
	mux := http.NewServeMux()
	st.routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	get := func(path string) *http.Response {
		res, err := c.Get(s.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		if len(res.Cookies()) > 0 {
			t.Errorf("%s set a cookie", path)
		}
		return res
	}

	state := strings.Repeat("ab", 32)
	res := get("/api/strava/start?c=12345&s=" + state)
	to, _ := url.Parse(res.Header.Get("Location"))
	if q := to.Query(); q.Get("client_id") != "12345" || q.Get("state") != state || q.Get("approval_prompt") != "force" ||
		!strings.HasSuffix(q.Get("redirect_uri"), "/api/strava/back") || !strings.HasPrefix(to.String(), fake.URL+"/oauth/authorize?") {
		t.Errorf("to %s", to)
	}
	for _, q := range []string{"c=12345", "s=" + state, "c=x1&s=" + state, "c=12345&s=" + state[2:]} {
		if res = get("/api/strava/start?" + q); res.StatusCode != 400 {
			t.Errorf("start with %s: %d", q, res.StatusCode)
		}
	}
	// Back: the code goes on after the #, only one that may upload.
	for q, want := range map[string]string{
		"code=" + code + "&scope=read,activity:write&state=" + state: "/#code=" + code + "&state=" + state + "&strava=ok",
		"code=" + code + "&scope=read&state=" + state:                "/#strava=no",
		"error=access_denied&state=" + state:                         "/#strava=no",
		"code=" + code + "&scope=read,activity:write&state=nonsense": "/#strava=no",
		"code=<b>&scope=read,activity:write&state=" + state:          "/#strava=no",
	} {
		if res = get("/api/strava/back?" + q); res.Header.Get("Location") != want {
			t.Errorf("back with %s to %s", q, res.Header.Get("Location"))
		}
	}
	token := func(path, body string) (int, string) {
		res, err := http.Post(s.URL+path, "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	n := len(got)
	for _, body := range []string{`{"code":"` + code + `"}`, `{"client":"12345","code":"` + code + `"}`, `{"client":"x","secret":"` + secret + `","code":"` + code + `"}`,
		`{"client":"12345","secret":"` + secret + `","code":"<script>"}`, `{"client":"12345","secret":"` + secret + `"}`, `{"secret":"mine"}`} {
		if code, _ := token("/api/strava/claim", body); code != 400 {
			t.Errorf("claim %s: %d", body, code)
		}
	}
	if len(got) != n {
		t.Errorf("Strava asked for what was not of its form")
	}
	if code, _ := token("/api/strava/claim", `{"client":"12345","secret":"`+strings.Repeat("0", 40)+`","code":"`+code+`"}`); code != 401 {
		t.Errorf("claim with the wrong secret: %d", code)
	}
	if code, b := token("/api/strava/claim", `{"client":"12345","secret":"`+secret+`","code":"`+code+`"}`); code != 200 || b != `{"access":"A","expires":5,"refresh":"R"}`+"\n" {
		t.Errorf("claim: %d %s", code, b)
	}
	if code, b := token("/api/strava/refresh", `{"client":"12345","secret":"`+secret+`","refresh":"`+refresh+`"}`); code != 200 || !strings.Contains(b, `"access":"A"`) {
		t.Errorf("refresh: %d %s", code, b)
	}
	if code, _ := token("/api/strava/refresh", `{"refresh":"`+refresh+`"}`); code != 400 {
		t.Errorf("refresh without the app: %d", code)
	}
	req, _ := http.NewRequest("POST", s.URL+"/api/strava/upload?name=Rit&id=77", strings.NewReader("\x0e\x20\x00\x00\x00\x00\x00\x00.FIT\x00\x00"))
	bearer := "Bearer " + strings.Repeat("a1", 20)
	req.Header.Set("Authorization", bearer)
	if res, _ = c.Do(req); res.StatusCode != 201 {
		t.Errorf("upload %d", res.StatusCode)
	}
	if got[len(got)-1] != "POST /api/v3/uploads "+bearer {
		t.Errorf("got %v", got)
	}
	req, _ = http.NewRequest("POST", s.URL+"/api/strava/upload?id=78", strings.NewReader("<html>"))
	req.Header.Set("Authorization", bearer)
	if res, _ = c.Do(req); res.StatusCode != 400 {
		t.Errorf("any file goes: %d", res.StatusCode)
	}
	if res, _ = c.Post(s.URL+"/api/strava/upload?id=78", "", strings.NewReader(fakeFit)); res.StatusCode != 401 {
		t.Errorf("without a token: %d", res.StatusCode)
	}
}

// Strava is asked after an upload only when it went on from here: its
// status so often, and its activity made virtual so often, for an hour.
// Not an id anyone makes up, and the uploads themselves have an allowance.
func TestStravaAsksAfterItsOwn(t *testing.T) {
	var asked atomic.Int64
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked.Add(1)
		switch r.URL.Path {
		case "/api/v3/uploads":
			if r.Header.Get("Authorization") != "Bearer "+strings.Repeat("a1", 20) {
				w.WriteHeader(401)
				return
			}
			w.WriteHeader(201)
			w.Write([]byte(`{"id":12345678901,"id_str":"12345678901","activity_id":null}`))
		case "/api/v3/uploads/12345678901":
			w.Write([]byte(`{"id":12345678901,"activity_id":987654321}`))
		default:
			w.Write([]byte(`{}`))
		}
	}))
	defer fake.Close()
	st := newStrava()
	st.base = fake.URL
	mux := http.NewServeMux()
	st.routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	do := func(method, path, token string) int {
		var body io.Reader
		if method == "POST" {
			body = strings.NewReader(fakeFit)
		}
		req, _ := http.NewRequest(method, s.URL+path, body)
		req.Header.Set("Authorization", token)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	mine, made := "Bearer "+strings.Repeat("a1", 20), "Bearer "+strings.Repeat("f", 40)
	// Made up: Strava is not asked.
	for i := range 300 {
		if c := do("GET", fmt.Sprintf("/api/strava/upload/%d", 1000+i), made); c != 404 {
			t.Fatalf("status of a made-up upload: %d", c)
		}
		if c := do("PUT", fmt.Sprintf("/api/strava/virtual/%d", 1000+i), made); c != 404 {
			t.Fatalf("a made-up activity: %d", c)
		}
	}
	if n := asked.Load(); n != 0 {
		t.Errorf("Strava asked %d times", n)
	}
	if c := do("POST", "/api/strava/upload?id=77", mine); c != 201 {
		t.Fatalf("upload %d", c)
	}
	if c := do("GET", "/api/strava/upload/12345678901", ""); c != 401 {
		t.Errorf("without a token: %d", c)
	}
	for i := range statusMost {
		if c := do("GET", "/api/strava/upload/12345678901", mine); c != 200 {
			t.Fatalf("status %d: %d", i, c)
		}
	}
	if c := do("GET", "/api/strava/upload/12345678901", mine); c != 429 {
		t.Errorf("status once too often: %d", c)
	}
	for i := range virtualMost {
		if c := do("PUT", "/api/strava/virtual/987654321", mine); c != 200 {
			t.Fatalf("virtual %d: %d", i, c)
		}
	}
	if c := do("PUT", "/api/strava/virtual/987654321", mine); c != 429 {
		t.Errorf("virtual once too often: %d", c)
	}
	if n := asked.Load(); n != 1+statusMost+virtualMost {
		t.Errorf("Strava asked %d times", n)
	}
	// An hour later, it is forgotten.
	st.mu.Lock()
	st.ups["12345678901"] = relayed{at: time.Now().Add(-relayFor - time.Second)}
	st.mu.Unlock()
	st.tidy()
	if c := do("GET", "/api/strava/upload/12345678901", mine); c != 404 || len(st.ups) != 0 {
		t.Errorf("an hour later: %d, %d kept", c, len(st.ups))
	}
	// Uploads with a made-up token: 60 at once from one address, then a 429.
	codes := map[int]int{}
	for range 70 {
		codes[do("POST", "/api/strava/upload?id=78", made)]++
	}
	if codes[401] < 59 || codes[401] > 61 || codes[401]+codes[429] != 70 || len(st.ups) != 0 { // 60, one gone above; one each 2 s
		t.Errorf("uploads with a made-up token: %v", codes)
	}
}

// A link to start with someone else's state in it: Strava (that asks
// nothing of one who linked before, played here) sends the browser that
// followed it back, with the code after the #, where only that browser sees
// it. The server keeps no state and hands out no code: who made the link
// has nothing to pick up here, with the state alone. That the browser, which
// sent no such state, takes nothing is in strava.js (test/ui/results.mjs).
func TestStravaCodeIsTheBrowsers(t *testing.T) {
	var indoorTourist *httptest.Server
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/oauth/authorize" {
			back, _ := url.Parse(r.URL.Query().Get("redirect_uri"))
			q := url.Values{"state": {r.URL.Query().Get("state")}, "code": {"theirs1234"}, "scope": {"read,activity:write"}}
			http.Redirect(w, r, indoorTourist.URL+back.Path+"?"+q.Encode(), http.StatusFound)
		}
	}))
	defer fake.Close()
	st := newStrava()
	st.base = fake.URL
	mux := http.NewServeMux()
	st.routes(mux)
	mux.HandleFunc("GET /{$}", func(http.ResponseWriter, *http.Request) {})
	indoorTourist = httptest.NewServer(mux)
	defer indoorTourist.Close()
	stranger := strings.Repeat("5a", 32)
	res, err := http.Get(indoorTourist.URL + "/api/strava/start?c=12345&s=" + stranger)
	if err != nil || res.Request.URL.Path != "/" || res.Request.URL.RawQuery != "" || res.Request.URL.Fragment != "code=theirs1234&state="+stranger+"&strava=ok" {
		t.Fatalf("the rider's browser ends at %v (%v)", res.Request.URL, err)
	}
	res, _ = http.Post(indoorTourist.URL+"/api/strava/claim", "application/json", strings.NewReader(`{"secret":"`+stranger+`"}`))
	if res.StatusCode != 400 {
		t.Errorf("the stranger claims with the state: %d", res.StatusCode)
	}
}

// Endurain played by a small server, as if it were the rider's own on the
// internet: the key, the file and the job go through, and nothing else.
func TestEndurain(t *testing.T) {
	key := "endurain_" + strings.Repeat("a", 43)
	var got []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Method+" "+r.Host+r.URL.RequestURI()+" "+r.Header.Get("X-API-Key")+" "+r.Header.Get("Idempotency-Key"))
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
		t.Error("address")
	}
	mux := http.NewServeMux()
	(&endurain{out: toFake(fake)}).routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	do := func(method, path, k, at string, body string) *http.Response {
		req, _ := http.NewRequest(method, s.URL+path, strings.NewReader(body))
		if k != "" {
			req.Header.Set("X-API-Key", k)
		}
		if at != "" {
			req.Header.Set("X-Endurain", at)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	fit := "\x0e\x20\x00\x00\x00\x00\x00\x00.FIT\x00\x00"
	mine := "https://endurain.example.org"
	for _, c := range []struct {
		method, path, key, at, body string
		want                        int
	}{
		{"GET", "/api/endurain/check", key, mine, "", 200},
		{"GET", "/api/endurain/check", "endurain_" + strings.Repeat("b", 43), mine, "", 401},
		{"GET", "/api/endurain/check", "", mine, "", 401},
		{"GET", "/api/endurain/check", "endurain_short", mine, "", 401},
		{"GET", "/api/endurain/check", key, "", "", 400},
		{"POST", "/api/endurain/upload?id=77", key, mine, fit, 202},
		{"POST", "/api/endurain/upload?id=77", key, mine, "<html>", 400},
		{"POST", "/api/endurain/upload?id=../x", key, mine, fit, 400},
		{"POST", "/api/endurain/upload?id=77", key, "", fit, 400},
		{"GET", "/api/endurain/jobs/0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d11", key, mine, "", 200},
		{"GET", "/api/endurain/jobs/..%2Fusers", key, mine, "", 404},
	} {
		if res := do(c.method, c.path, c.key, c.at, c.body); res.StatusCode != c.want {
			t.Errorf("%s %s at %q: %d, not %d", c.method, c.path, c.at, res.StatusCode, c.want)
		} else if c.want == 202 && res.Header.Get("Retry-After") != "1" {
			t.Error("Retry-After")
		}
	}
	want := []string{
		"GET endurain.example.org/api/v1/jobs?kind=activity_upload&num_records=1 " + key + " ",
		"GET endurain.example.org/api/v1/jobs?kind=activity_upload&num_records=1 endurain_" + strings.Repeat("b", 43) + " ",
		"POST endurain.example.org/api/v1/activities/upload " + key + " waaier-77",
		"GET endurain.example.org/api/v1/jobs/0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d11 " + key + " ",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("Endurain got\n%s", strings.Join(got, "\n"))
	}
}

// toFake: the way out to a rider's Endurain, its time limit and no
// redirects, but every name leads to the fake, as if it were on the
// internet. The guard, which would refuse the fake's 127.0.0.1, is not on
// this way: TestOwnEndurain tries it alone.
func toFake(fake *httptest.Server) *http.Client {
	to, _ := url.Parse(fake.URL)
	out := outward()
	out.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		r = r.Clone(r.Context())
		r.Host = r.URL.Host
		r.URL.Scheme, r.URL.Host = "http", to.Host
		return http.DefaultTransport.RoundTrip(r)
	})
	return out
}

// The roles are a person's: a coach or host who was away for longer than
// awayAfter has theirs back on return, from the same tab or a new one,
// until they leave.
func TestRolesComeBackWithThePerson(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.until("coach", func(v *view) bool { return v.Room.Coach == b.me })
	b.conn.CloseNow()
	a.until("away", func(v *view) bool { return !v.on(b.me) })
	away(h, a.code, b.me, awayAfter+time.Second)
	a.until("no coach", func(v *view) bool { return v.Room.Coach == "" })
	// A new tab, without the place's key: the same place, the role back.
	again, _ := enter(t, s, a.code, "", sanne, "Sanne")
	if again.me != b.me {
		t.Error("another place")
	}
	a.until("the coach again", func(v *view) bool { return v.Room.Coach == b.me && v.on(b.me) })
	// The host too: someone stands in, and gives it back.
	a.conn.CloseNow()
	again.until("away", func(v *view) bool { return !v.on(a.me) })
	away(h, a.code, a.me, awayAfter+time.Second)
	again.until("Sanne stands in", func(v *view) bool { return v.Room.Host == b.me })
	back, _ := enter(t, s, a.code, a.key, jaap, "Jaap")
	if back.me != a.me {
		t.Error("another place for the host")
	}
	again.until("the host again", func(v *view) bool { return v.Room.Host == a.me && v.Room.Coach == b.me })
	// Who leaves on purpose leaves the role.
	again.say(`{"t":"leave"}`)
	back.until("Sanne left", func(v *view) bool { return !v.has(b.me) && v.Room.Coach == "" })
	third, _ := enter(t, s, a.code, "", sanne, "Sanne")
	if v := back.until("Sanne in", func(v *view) bool { return v.on(third.me) }); v.Room.Coach != "" || third.me == b.me {
		t.Errorf("coach %q after leaving", v.Room.Coach)
	}
}

// The coach hands the role over during the ride, the host theirs, only to
// one who is here; who no longer has it may no longer lead.
func TestHandingOver(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	c.say(`{"t":"coach","id":"` + c.me + `"}`) // not his to give
	c.said()
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	b.until("Sanne coaches", func(v *view) bool { return v.Room.Coach == b.me })
	b.say(`{"t":"start"}`)
	b.say(`{"t":"coach","id":"` + c.me + `"}`)
	a.until("Bram coaches", func(v *view) bool { return v.Room.Coach == c.me && v.Room.Phase == "ride" })
	b.say(`{"t":"clock","op":"level","x":0.9}`) // no longer hers
	b.said()
	c.say(`{"t":"clock","op":"level","x":1.1}`)
	if k := a.until("level", func(v *view) bool { return v.Room.Clock.Level != 1 }).Room.Clock; k.Level != 1.1 {
		t.Errorf("level %v", k.Level)
	}
	b.say(`{"t":"host","id":"` + b.me + `"}`) // only the host hands that over
	c.say(`{"t":"host","id":"` + c.me + `"}`)
	b.said()
	c.said()
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return !v.on(b.me) })
	a.say(`{"t":"host","id":"` + b.me + `"}`) // not to one who is away
	a.say(`{"t":"host","id":"` + c.me + `"}`)
	v := c.until("Bram hosts", func(v *view) bool { return v.Room.Host != a.me })
	if v.Room.Host != c.me {
		t.Errorf("host %q", v.Room.Host)
	}
	a.say(`{"t":"host","id":"` + a.me + `"}`) // no longer his
	a.say(`{"t":"coach","id":""}`)            // ... nor this
	a.said()
	c.say(`{"t":"lock"}`)
	if v := a.until("locked", func(v *view) bool { return v.Room.Locked }); v.Room.Host != c.me || v.Room.Coach != c.me {
		t.Errorf("host %q, coach %q", v.Room.Host, v.Room.Coach)
	}
}

// The host or coach frees the place of one who is away, and puts out one
// who is here: that person may not come back. Nobody puts out the host.
func TestFreeAndKick(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	d, _ := enter(t, s, a.code, "", lotte, "Lotte")
	b.say(`{"t":"kick","id":"` + c.me + `"}`) // not hers
	b.said()
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	b.until("Sanne coaches", func(v *view) bool { return v.Room.Coach == b.me })
	b.say(`{"t":"kick","id":"` + a.me + `"}`) // the host stays
	a.say(`{"t":"free","id":"` + c.me + `"}`) // he is here: only put out
	b.said()
	a.said()
	d.conn.CloseNow()
	a.until("Lotte away", func(v *view) bool { return v.has(d.me) && !v.on(d.me) && v.has(c.me) })
	b.say(`{"t":"free","id":"` + d.me + `"}`)
	a.until("Lotte's place free", func(v *view) bool { return !v.has(d.me) })
	b.say(`{"t":"kick","id":"` + c.me + `"}`)
	c.until("out", func(v *view) bool { return v.T == "error" && v.Code == "out" })
	if v := a.until("Bram out", func(v *view) bool { return !v.has(c.me) }); len(v.Room.Riders) != 2 || v.Room.Host != a.me {
		t.Errorf("riders %v", v.Room.Riders)
	}
	for _, key := range []string{c.key, ""} {
		if _, v := enter(t, s, a.code, key, bram, "Bram"); v.Code != "out" {
			t.Errorf("Bram back with %q: %s %s", key, v.T, v.Code)
		}
	}
	if _, v := enter(t, s, a.code, c.key, "", "Bram"); v.Code != "out" {
		t.Errorf("Bram back with his place's key: %s %s", v.T, v.Code)
	}
	// Lotte's place is free: she comes in anew.
	if e, v := enter(t, s, a.code, d.key, lotte, "Lotte"); v.T != "joined" || e.me == d.me {
		t.Errorf("Lotte: %s %s", v.T, v.Code)
	}
}

// A locked room lets nobody new in; who was there comes back.
func TestLock(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b.say(`{"t":"lock"}`) // not hers
	b.said()
	a.say(`{"t":"lock"}`)
	b.until("locked", func(v *view) bool { return v.Room.Locked })
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return v.has(b.me) && !v.on(b.me) })
	// A stranger hears of nobody who is away; one with her name, of her.
	if _, v := enter(t, s, a.code, "", bram, "Bram"); v.Code != "locked" || len(v.Away) != 0 {
		t.Errorf("Bram: %s %s %v", v.T, v.Code, v.Away)
	}
	if _, v := enter(t, s, a.code, "", lotte, "sanne"); v.Code != "locked" || len(v.Away) != 1 || v.Away[0]["name"] != "Sanne" {
		t.Errorf("one named Sanne: %s %s %v", v.T, v.Code, v.Away)
	}
	if e, v := enter(t, s, a.code, b.key, sanne, "Sanne"); v.T != "joined" || e.me != b.me {
		t.Errorf("Sanne back: %s %s", v.T, v.Code)
	}
	a.say(`{"t":"unlock"}`)
	a.until("open", func(v *view) bool { return !v.Room.Locked })
	if _, v := enter(t, s, a.code, "", bram, "Bram"); v.T != "joined" {
		t.Errorf("Bram: %s %s", v.T, v.Code)
	}
}

// A full room: the place of who is away for longer than freeAfter goes to
// a newcomer, the one away longest.
func TestAFullRoomFreesAPlace(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	ps := []*phone{a}
	for i := 1; i < defRiders; i++ {
		p, _ := enter(t, s, a.code, "", fmt.Sprintf("%032d", i), fmt.Sprint("x", i))
		ps = append(ps, p)
	}
	ps[3].conn.CloseNow()
	ps[5].conn.CloseNow()
	a.until("two away", func(v *view) bool { return v.has(ps[5].me) && !v.on(ps[3].me) && !v.on(ps[5].me) })
	if _, v := enter(t, s, a.code, "", lotte, "Lotte"); v.Code != "full" || len(v.Away) != 0 {
		t.Errorf("Lotte: %s %s %v", v.T, v.Code, v.Away)
	}
	if _, v := enter(t, s, a.code, "", lotte, "x3", `,"new":true`); v.Code != "full" || len(v.Away) != 1 || v.Away[0]["id"] != ps[3].me {
		t.Errorf("one named x3: %s %s %v", v.T, v.Code, v.Away)
	}
	away(h, a.code, ps[3].me, freeAfter+time.Second)
	away(h, a.code, ps[5].me, freeAfter+time.Minute)
	if _, v := enter(t, s, a.code, "", lotte, "Lotte"); v.T != "joined" {
		t.Errorf("Lotte: %s %s", v.T, v.Code)
	}
	if v := a.until("Lotte in", func(v *view) bool { return v.Room.Riders[defRiders-1].Name == "Lotte" }); v.has(ps[5].me) || !v.has(ps[3].me) || len(v.Room.Riders) != defRiders {
		t.Errorf("riders %v", v.Room.Riders)
	}
}

// Two tabs of one browser: one person, two places. Neither puts the other
// out, a reload keeps its place, and a tab that was closed comes back.
func TestTwoTabs(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b2, _ := enter(t, s, a.code, "", sanne, "Sanne")
	if b2.me == b.me {
		t.Fatal("one place for two tabs")
	}
	a.until("both", func(v *view) bool { return v.on(b.me) && v.on(b2.me) })
	b2.conn.CloseNow()
	a.until("the second closed", func(v *view) bool { return !v.on(b2.me) })
	if r, _ := enter(t, s, a.code, b.key, sanne, "Sanne"); r.me != b.me { // a reload
		t.Error("the first lost its place")
	}
	if r, _ := enter(t, s, a.code, "", sanne, "Sanne"); r.me != b2.me { // the closed tab, opened again
		t.Error("the closed tab has another place")
	}
	// An older app, without a person key, as before.
	if r, _ := enter(t, s, a.code, a.key, "", "Jaap"); r.me != a.me {
		t.Error("an older app lost its place")
	}
}

// Going on on another screen: the phone died, the laptop asks for its
// place, the host says yes. Its place, its role; the phone, back, is
// someone else.
func TestGoingOnOnAnotherScreen(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Coach == b.me && v.Room.Phase == "ride" })
	b.say(`{"t":"pos","p":[1234.5,9,9,200,90,140,0]}`)
	b.said()
	// Her phone beside the laptop, a second screen.
	b.say(`{"t":"mate"}`)
	link := b.until("a key", func(v *view) bool { return v.T == "mate" }).Key
	m := dial(t, s)
	m.say(`{"t":"join","code":"` + a.code + `","mate":"` + link + `"}`)
	mine := m.until("joined", func(v *view) bool { return v.T == "joined" }).Key
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return !v.on(b.me) && v.Room.Coach == b.me })
	away(h, a.code, b.me, awayAfter+time.Second)
	a.until("no coach", func(v *view) bool { return v.Room.Coach == "" })
	// A newcomer with her name is asked first, an older app is not.
	l, v := enter(t, s, a.code, "", lotte, "sanne")
	if v.T != "away" || len(v.Away) != 1 || v.Away[0]["id"] != b.me {
		t.Fatalf("%s %v", v.T, v.Away)
	}
	if n, v := enter(t, s, a.code, "", lotte, "Sanne", `,"new":true`); v.T != "joined" || n.me == b.me {
		t.Errorf("new: %s %s", v.T, v.Code)
	} else {
		n.say(`{"t":"leave"}`)
		n.said()
	}
	if _, v := enter(t, s, a.code, "", "", "Sanne"); v.T != "joined" {
		t.Errorf("an older app: %s %s", v.T, v.Code)
	}
	// No, then yes.
	l.say(`{"t":"join","code":"` + a.code + `","person":"` + lotte + `","rider":{"name":"Sanne"},"as":"` + b.me + `"}`)
	v = l.until("wait", func(v *view) bool { return v.T == "wait" || v.T == "error" })
	if v.T != "wait" || v.Name != "Sanne" {
		t.Fatalf("%s %s", v.T, v.Code)
	}
	a.until("asked", func(v *view) bool { return v.ask(b.me) == "Sanne" })
	a.say(`{"t":"let","id":"` + b.me + `"}`)
	l.until("no", func(v *view) bool { return v.T == "error" && v.Code == "refused" })
	a.until("no more", func(v *view) bool { return v.T == "room" && v.ask(b.me) == "" })
	// Not again at once: a while later.
	if _, v := enter(t, s, a.code, "", lotte, "Sanne", `,"as":"`+b.me+`"`); v.T != "error" || v.Code != "refused" {
		t.Errorf("again at once: %s %s", v.T, v.Code)
	}
	func() {
		r := h.find(a.code)
		r.mu.Lock()
		defer r.mu.Unlock()
		r.nay[hashed(lotte)] = time.Now().Add(-askAgain)
	}()
	l, _ = enter(t, s, a.code, "", lotte, "Sanne", `,"as":"`+b.me+`"`)
	a.until("asked again", func(v *view) bool { return v.ask(b.me) == "Sanne" })
	a.say(`{"t":"let","id":"` + b.me + `","ok":true}`)
	seat := l.until("the place", func(v *view) bool { return v.T == "seat" })
	if seat.D != 1234.5 {
		t.Errorf("from %v on the road", seat.D)
	}
	// Sanne's phone works no call of Lotte's, hears nothing said to her
	// alone, and does not come back.
	m.until("gone", func(v *view) bool { return v.T == "error" && v.Code == "gone" })
	again := dial(t, s)
	again.say(`{"t":"join","code":"` + a.code + `","mate":"` + mine + `"}`)
	if v := again.until("no", func(v *view) bool { return v.T == "joined" || v.T == "error" }); v.T != "error" || v.Code != "mate" {
		t.Errorf("the old phone, back: %s %s", v.T, v.Code)
	}
	l.say(`{"t":"join","code":"` + seat.Code + `","key":"` + seat.Key + `","person":"` + lotte + `","rider":{"name":"Sanne"}}`)
	if v := l.until("joined", func(v *view) bool { return v.T == "joined" }); v.You != b.me {
		t.Errorf("another place: %s", v.You)
	}
	a.until("the coach on her laptop", func(v *view) bool { return v.Room.Coach == b.me && v.on(b.me) && v.ask(b.me) == "" })
	// The phone, charged again: its key is no longer the place's.
	p, v := enter(t, s, a.code, b.key, sanne, "Sanne")
	if v.T != "joined" || p.me == b.me {
		t.Errorf("the phone: %s %s %s", v.T, v.Code, p.me)
	}
	if v := a.until("the phone", func(v *view) bool { return v.on(p.me) }); v.Room.Coach != b.me {
		t.Errorf("the coach is %q", v.Room.Coach)
	}
	// Who asks and goes, asks no more.
	l.conn.CloseNow()
	a.until("away", func(v *view) bool { return !v.on(b.me) })
	x, _ := enter(t, s, a.code, "", bram, "Sanne", `,"as":"`+b.me+`"`)
	a.until("asked", func(v *view) bool { return v.ask(b.me) == "Sanne" })
	x.conn.CloseNow()
	a.until("no longer", func(v *view) bool { return v.ask(b.me) == "" })
}

// One who stands in for the host does so for now: the host's person is not
// put out, and the roles they hand on come back to whose they are.
func TestStandingIn(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	d, _ := enter(t, s, a.code, "", lotte, "Lotte")
	a.say(`{"t":"coach","id":"` + d.me + `"}`)
	b.until("Lotte coaches", func(v *view) bool { return v.Room.Coach == d.me })
	a.conn.CloseNow()
	b.until("Jaap away", func(v *view) bool { return !v.on(a.me) })
	away(h, a.code, a.me, awayAfter+time.Second)
	b.until("Sanne stands in", func(v *view) bool { return v.Room.Host == b.me })
	b.say(`{"t":"kick","id":"` + a.me + `"}`) // the host, though away
	d.say(`{"t":"kick","id":"` + a.me + `"}`)
	b.say(`{"t":"coach","id":"` + c.me + `"}`) // the coach is here: hers
	b.said()
	d.said()
	d.conn.CloseNow()
	b.until("Lotte away", func(v *view) bool { return !v.on(d.me) && v.Room.Coach == d.me && v.has(a.me) })
	away(h, a.code, d.me, awayAfter+time.Second)
	b.until("no coach", func(v *view) bool { return v.Room.Coach == "" })
	// For now: Bram coaches, and hosts.
	b.say(`{"t":"coach","id":"` + c.me + `"}`)
	b.until("Bram coaches", func(v *view) bool { return v.Room.Coach == c.me })
	b.say(`{"t":"host","id":"` + c.me + `"}`)
	b.until("Bram hosts", func(v *view) bool { return v.Room.Host == c.me })
	if _, v := enter(t, s, a.code, d.key, lotte, "Lotte"); v.T != "joined" {
		t.Fatalf("Lotte: %s %s", v.T, v.Code)
	}
	b.until("the coach hers again", func(v *view) bool { return v.Room.Coach == d.me && v.on(d.me) })
	if _, v := enter(t, s, a.code, a.key, jaap, "Jaap"); v.T != "joined" {
		t.Fatalf("Jaap: %s %s", v.T, v.Code)
	}
	b.until("the host his again", func(v *view) bool { return v.Room.Host == a.me && v.on(a.me) })
}

// Who leaves on purpose leaves the roles, though a tab of theirs that was
// closed is still held.
func TestLeavingWithATabAway(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b2, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.until("Sanne coaches", func(v *view) bool { return v.Room.Coach == b.me })
	b2.conn.CloseNow()
	a.until("her second tab away", func(v *view) bool { return !v.on(b2.me) })
	b.say(`{"t":"leave"}`)
	a.until("Sanne left", func(v *view) bool { return !v.has(b.me) && v.Room.Coach == "" })
	if again, v := enter(t, s, a.code, b2.key, sanne, "Sanne"); v.T != "joined" || again.me != b2.me {
		t.Fatalf("the tab back: %s %s", v.T, v.Code)
	}
	if v := a.until("the tab back", func(v *view) bool { return v.on(b2.me) }); v.Room.Coach != "" {
		t.Errorf("the role came back with it: %q", v.Room.Coach)
	}
}

// A tab of the coach is taken up on another screen while the coach rides
// on in another: the role stays where she is.
func TestTakingUpATabOfOneStillHere(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b2, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.until("Sanne coaches", func(v *view) bool { return v.Room.Coach == b.me })
	b2.conn.CloseNow()
	a.until("her second tab away", func(v *view) bool { return !v.on(b2.me) })
	l, _ := enter(t, s, a.code, "", lotte, "Sanne", `,"as":"`+b2.me+`"`)
	a.until("asked", func(v *view) bool { return v.ask(b2.me) == "Sanne" })
	a.say(`{"t":"let","id":"` + b2.me + `","ok":true}`)
	seat := l.until("the place", func(v *view) bool { return v.T == "seat" })
	l.say(`{"t":"join","code":"` + seat.Code + `","key":"` + seat.Key + `","person":"` + lotte + `","rider":{"name":"Sanne"}}`)
	l.until("joined", func(v *view) bool { return v.T == "joined" })
	if v := a.until("the laptop in", func(v *view) bool { return v.on(b2.me) }); v.Room.Coach != b.me {
		t.Errorf("the coach is %q", v.Room.Coach)
	}
}

// Asking for a place counts as a wrong code: who asks on and on waits.
func TestAskingOnAndOn(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return !v.on(b.me) })
	for i := range maxMisses {
		p, v := enter(t, s, a.code, "", fmt.Sprintf("%032d", i), "Sanne", `,"as":"`+b.me+`"`)
		if v.T != "wait" {
			t.Fatalf("ask %d: %s %s", i, v.T, v.Code)
		}
		p.conn.CloseNow()
	}
	if _, v := enter(t, s, a.code, "", lotte, "Sanne", `,"as":"`+b.me+`"`); v.Code != "slow" {
		t.Errorf("asked on: %s %s", v.T, v.Code)
	}
}

// Watchers (a coach who does not ride, someone who looks on) take no place
// on the road, and have places of their own: four.
func TestWatchers(t *testing.T) {
	s, _ := serve(t, func(c *config) { c.Riders = 2 })
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	if _, v := enter(t, s, a.code, "", bram, "Bram"); v.Code != "full" || v.Max != 2 || !v.Watch {
		t.Errorf("Bram as a rider: %s %s %d %v", v.T, v.Code, v.Max, v.Watch)
	}
	look := func(person, name string) (*phone, *view) {
		p := dial(t, s)
		p.say(`{"t":"join","code":"` + a.code + `","person":"` + person + `","rider":{"name":"` + name + `","watch":true}}`)
		v := p.until("an answer", func(v *view) bool { return v.T == "joined" || v.T == "error" })
		p.me, p.key, p.code = v.You, v.Key, v.Code
		return p, v
	}
	c, v := look(bram, "Bram")
	if v.T != "joined" {
		t.Fatalf("Bram to watch: %s %s", v.T, v.Code)
	}
	for i := range maxWatchers - 1 {
		if _, v := look(fmt.Sprintf("%032d", i), "x"); v.T != "joined" {
			t.Errorf("watcher %d: %s %s", i, v.T, v.Code)
		}
	}
	if _, v := look(lotte, "Lotte"); v.Code != "full" || v.Watch {
		t.Errorf("a fifth watcher: %s %s %v", v.T, v.Code, v.Watch)
	}
	// A rider may not watch while all who may are there; a watcher not
	// ride while the road is full.
	b.say(`{"t":"me","rider":{"name":"Sanne","watch":true}}`)
	c.say(`{"t":"me","rider":{"name":"Bram","watch":false}}`)
	b.said()
	c.said()
	if v := a.until("room", func(v *view) bool { return v.T == "room" && v.on(c.me) }); v.rider(b.me).Watch || !v.rider(c.me).Watch {
		t.Errorf("Sanne %+v, Bram %+v", v.rider(b.me).profile, v.rider(c.me).profile)
	}
	// On the road only who rides.
	a.say(`{"t":"start"}`)
	a.until("ride", func(v *view) bool { return v.Room.Phase == "ride" })
	c.say(`{"t":"pos","p":[10,1,1,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[20,9,9,200,90,140,0,210]}`)
	if v := a.until("pack", func(v *view) bool { return v.T == "pack" }); len(v.R) != 1 || v.R[0][0] != b.me || len(v.R[0][2].([]any)) != 8 {
		t.Errorf("pack %v", v.R)
	}
	// One says where across the road one rides too, and in a wind where for the lee.
	for n, pos := range map[int]string{9: `21,9,9,200,90,140,0,210,-1.55`, 10: `22,9,9,200,90,140,0,210,-1.55,-1.6`} {
		b.say(`{"t":"pos","p":[` + pos + `]}`)
		a.until("the place across", func(v *view) bool {
			p := []any{}
			if v.T == "pack" {
				p = v.R[0][2].([]any)
			}
			return len(p) == n && p[8] == -1.55
		})
	}
	// Sanne off the road, to coach from the side: Bram rides.
	c.say(`{"t":"leave"}`)
	c.said()
	b.say(`{"t":"me","rider":{"name":"Sanne","watch":true}}`)
	b.said()
	d, v := enter(t, s, a.code, "", lotte, "Lotte")
	if v.T != "joined" {
		t.Errorf("Lotte: %s %s", v.T, v.Code)
	}
	if v := a.until("Lotte", func(v *view) bool { return v.on(d.me) }); !v.rider(b.me).Watch || v.rider(d.me).Watch {
		t.Errorf("riders %v", v.Room.Riders)
	}
}

// A coach who watched, her tab closed, comes back watching in a new tab: it
// knows nothing of her place, which her person finds as it was. Her own
// tab, back with its key, says what it is.
func TestWatcherBackInANewTab(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b.say(`{"t":"me","rider":{"name":"Sanne","watch":true}}`)
	a.until("Sanne watches", func(v *view) bool { return v.T == "room" && v.rider(b.me) != nil && v.rider(b.me).Watch })
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return v.T == "room" && v.rider(b.me) != nil && !v.rider(b.me).On })
	c, v := enter(t, s, a.code, "", sanne, "Sanne")
	if v.T != "joined" || c.me != b.me || !v.Watch {
		t.Fatalf("back in a new tab: %s %s, the same place %v, watching %v", v.T, v.Code, c.me == b.me, v.Watch)
	}
	a.until("watching again", func(v *view) bool { return v.T == "room" && v.on(c.me) && v.rider(c.me).Watch })
	c.conn.CloseNow()
	a.until("away again", func(v *view) bool { return v.T == "room" && !v.on(c.me) })
	if d, v := enter(t, s, a.code, c.key, sanne, "Sanne"); v.T != "joined" || d.me != c.me || v.Watch {
		t.Fatalf("back in her own tab: %s %s, the same place %v, watching %v", v.T, v.Code, d.me == c.me, v.Watch)
	}
	a.until("riding", func(v *view) bool { return v.T == "room" && v.on(c.me) && !v.rider(c.me).Watch })
}

// The coach sets a rider's own level before the start too; it stays with
// that person from ride to ride, in a new place too.
func TestLevelsStay(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	b.say(`{"t":"clock","op":"adj","id":"` + a.me + `","x":0.8}`) // not hers
	b.said()
	a.say(`{"t":"clock","op":"level","x":1.2}`) // for everyone only in the ride
	a.say(`{"t":"clock","op":"adj","id":"` + b.me + `","x":0.9}`)
	if k := b.until("her level", func(v *view) bool { return v.Room.Clock.Adj != nil }).Room.Clock; k.Adj[b.me] != 0.9 || k.Adj[a.me] != 0 || k.Level != 1 {
		t.Errorf("clock %+v", k)
	}
	for range 2 {
		a.say(`{"t":"start"}`)
		if k := b.until("ride", func(v *view) bool { return v.Room.Phase == "ride" }).Room.Clock; k.Adj[b.me] != 0.9 || !k.Run {
			t.Errorf("in the ride: %+v", k)
		}
		a.say(`{"t":"stop"}`)
		b.until("lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
	}
	b.say(`{"t":"leave"}`)
	a.until("gone", func(v *view) bool { return !v.has(b.me) && v.Room.Clock.Adj[b.me] == 0 })
	c, _ := enter(t, s, a.code, "", sanne, "Sanne")
	if c.me == b.me {
		t.Fatal("the same place")
	}
	a.until("her level, in her new place", func(v *view) bool { return v.Room.Clock.Adj[c.me] == 0.9 })
	a.say(`{"t":"clock","op":"adj","id":"` + c.me + `","x":1}`)
	a.until("as planned", func(v *view) bool { _, ok := v.Room.Clock.Adj[c.me]; return v.T == "room" && !ok })
}

// What the coach needs of a rider: the threshold heart rate, their own level.
// A maximum heart rate not given stays 0: no number to work out shares of.
// How the rider is drawn: a skin of the seven, a hair of the eight, else by
// their name; a kit's numbers as they are, but none this server does not know.
func TestProfile(t *testing.T) {
	for _, c := range []struct{ in, want profile }{
		{profile{Name: "a", Lthr: 300, Own: 2}, profile{Name: "a", Ftp: 50, Lthr: 220, Own: 1.2}},
		{profile{Name: "a", Ftp: 250, MaxHr: 190, Lthr: 0, Own: 0, Watch: true}, profile{Name: "a", Ftp: 250, MaxHr: 190, Watch: true}},
		{profile{Name: "a", Lthr: 20, Own: 0.5}, profile{Name: "a", Ftp: 50, Lthr: 80, Own: 0.8}},
		{profile{Name: "a", PZones: []int{50, 70, 85, 100, 120, 160}, HZones: []int{120, 110, 150, 160}}, profile{Name: "a", Ftp: 50, PZones: []int{50, 70, 85, 100, 120, 160}}},
		{profile{Name: "a", PZones: []int{50, 70}, HZones: []int{120, 130, 150, 160}}, profile{Name: "a", Ftp: 50, HZones: []int{120, 130, 150, 160}}},
		{profile{Name: "a", Beat: 300}, profile{Name: "a", Ftp: 50, Beat: 220}},
		{profile{Name: "a", MaxHr: 300}, profile{Name: "a", Ftp: 50, MaxHr: 230}},
		{profile{Name: "a", MaxHr: 50}, profile{Name: "a", Ftp: 50, MaxHr: 100}},
		// A power meter only is said when it is ready, not otherwise.
		{profile{Name: "a", Ready: true, Meter: true}, profile{Name: "a", Ftp: 50, Ready: true, Meter: true}},
		{profile{Name: "a", Meter: true}, profile{Name: "a", Ftp: 50}},
		{profile{Name: "a", Woman: true, Skin: 3, Hair: 8}, profile{Name: "a", Ftp: 50, Woman: true, Skin: 3, Hair: 8}},
		{profile{Name: "a", Skin: 9, Hair: -2}, profile{Name: "a", Ftp: 50, Skin: 7}},
		{profile{Name: "a", Color: 17, Kit: kit{13, 18, 10, 1, 9, 2, 18, 9999}}, profile{Name: "a", Ftp: 50, Color: 17, Kit: kit{13, 18, 10, 1, 9, 2, 18, 9999}}},
		{profile{Name: "a", Color: 18, Kit: kit{14, 19, -1, 3, 99, 3, 0, 10000}}, profile{Name: "a", Ftp: 50, Color: 17, Kit: kit{Helmet: 3}}},
	} {
		if c.in.clean(); !reflect.DeepEqual(c.in, c.want) {
			t.Errorf("%+v, not %+v", c.in, c.want)
		}
	}
	for v, want := range map[string]int{"": 16, " 12 ": 12, "40": 24, "1": 2, "many": 16} {
		if got := riders(v); got != want {
			t.Errorf("MAX_RIDERS=%q: %d, not %d", v, got, want)
		}
	}
}

// What a rider wears reaches the others, in the ride too; of a newer app's
// kit what this server knows, and an older app's rider has none.
func TestKit(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	a.say(`{"t":"me","rider":{"name":"Jaap","color":10,"kit":{"design":12,"second":7,"high":2,"bike":99,"shoes":4}}}`)
	b.until("his kit", func(v *view) bool {
		return v.T == "room" && v.Room.Riders[0].Color == 10 && v.Room.Riders[0].Kit == kit{Design: 12, Second: 7, High: 2} && v.Room.Riders[1].Kit == kit{}
	})
}

// soon: until ok, for a while.
func soon(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for t0 := time.Now(); !ok(); time.Sleep(20 * time.Millisecond) {
		if time.Since(t0) > 3*time.Second {
			t.Fatalf("never %s", what)
		}
	}
}

// A club's room has a name that stays, at /c/<name>, and a ride each week;
// empty, it sleeps instead of closing, and keeps its plan and its roles.
func TestClubs(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	o, _ := enter(t, s, "", "", bram, "Bram")
	b.say(`{"t":"club","code":"wtc-de-waaier"}`) // not hers
	b.said()
	o.say(`{"t":"club","code":"ABC"}`)
	if v := o.until("no", func(v *view) bool { return v.T == "no" }); v.Code != "taken" {
		t.Errorf("no %s", v.Code)
	}
	a.say(`{"t":"club","code":"WTC-de-Waaier"}`)
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.say(`{"t":"plan","plan":{"mode":"workout"}}`)
	a.say(`{"t":"when","when":{"day":7,"min":0}}`) // no such day
	a.say(`{"t":"when","when":{"day":4,"min":1170}}`)
	v := b.until("a club", func(v *view) bool { return v.Room.When != nil })
	if v.Room.Club != "wtc-de-waaier" || *v.Room.When != (when{4, 1170}) || v.Room.Coach != b.me {
		t.Errorf("room %+v", v.Room)
	}
	o.say(`{"t":"club","code":"wtc-de-waaier"}`) // taken
	o.until("taken", func(v *view) bool { return v.T == "no" && v.Code == "taken" })
	if e, v := enter(t, s, "Wtc-De-Waaier", "", lotte, "Lotte"); v.T != "joined" || v.Code != "wtc-de-waaier" {
		t.Errorf("by its name: %s %s", v.T, v.Code)
	} else {
		e.say(`{"t":"leave"}`)
		e.said()
	}
	// Everyone gone a while, the coach too: it sleeps, and keeps what it had.
	for _, p := range []*phone{a, b} {
		p.say(`{"t":"leave"}`)
		p.said()
	}
	r := h.find("wtc-de-waaier")
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter - time.Second)
	r.mu.Unlock()
	soon(t, "asleep", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.idle })
	if h.find(a.code) != r || h.find("wtc-de-waaier") != r {
		t.Fatal("the club is gone")
	}
	// Next week: the coach is the coach again, the host the host.
	c, _ := enter(t, s, "wtc-de-waaier", "", sanne, "Sanne")
	d, _ := enter(t, s, "wtc-de-waaier", "", jaap, "Jaap")
	v = c.until("both", func(v *view) bool { return v.on(d.me) })
	if v.Room.Coach != c.me || v.Room.Host != d.me || len(v.Room.Riders) != 2 || string(v.Room.Plan) != `{"mode":"workout"}` || v.Room.When == nil {
		t.Errorf("room %+v", v.Room)
	}
	for path, want := range map[string]int{"/c/wtc-de-waaier": 200, "/c/any-other-club/": 200, "/c/ABC": 404, "/c/abc": 404} {
		if res, err := http.Get(s.URL + path); err != nil || res.StatusCode != want {
			t.Errorf("%s: %v %v", path, res.StatusCode, err)
		}
	}
}

// A club's name: one that is taken counts as a wrong code, as it tells
// which clubs there are; one address names only so many. A club named in
// the app that slept eight weeks, nobody coming, goes; one of CLUBS stays.
func TestClubNames(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Clubs = []clubConf{{name: "dinsdag-team"}} })
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	for i := 0; i < maxMisses; i++ {
		a.say(`{"t":"club","code":"dinsdag-team"}`)
		a.until("taken", func(v *view) bool { return v.T == "no" && v.Code == "taken" })
	}
	a.say(`{"t":"club","code":"nog-een-club"}`)
	a.until("slow", func(v *view) bool { return v.T == "no" && v.Code == "slow" })
	h.mu.Lock()
	h.misses = map[string][]time.Time{}
	h.mu.Unlock()
	var made []*phone
	for i := range clubsIP {
		p, _ := enter(t, s, "", "", jaap, "Jaap")
		p.say(`{"t":"club","code":"club-nr-` + fmt.Sprint(i) + `"}`)
		p.until("a club", func(v *view) bool { return v.Room.Club != "" })
		made = append(made, p)
	}
	a.say(`{"t":"club","code":"nog-een-club"}`)
	a.until("clubs enough", func(v *view) bool { return v.T == "no" && v.Code == "clubs" })
	// The first sleeps, eight weeks long; the next new room sweeps it away.
	p := made[0]
	p.say(`{"t":"leave"}`)
	p.said()
	r := h.find("club-nr-0")
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter - time.Second)
	r.mu.Unlock()
	soon(t, "asleep", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.idle })
	for _, c := range []*room{r, h.find("dinsdag-team")} {
		c.mu.Lock()
		c.empty = time.Now().Add(-clubSleep - time.Hour)
		c.mu.Unlock()
	}
	enter(t, s, "", "", bram, "Bram")
	if h.find("club-nr-0") != nil || h.find(p.code) != nil || h.find("dinsdag-team") == nil {
		t.Error("the old club is there, or the fixed one gone")
	}
	if _, v := enter(t, s, "club-nr-0", "", sanne, "Sanne"); v.Code != "unknown" {
		t.Errorf("gone, yet %s %s", v.T, v.Code)
	}
	// One in which nobody rode yet goes after a week and a day asleep, also
	// when one rode alone, or two started but did not ride a kilometre each
	// (two tabs); one that had a ride of two sleeps on.
	made[1].say(`{"t":"start"}`)
	made[1].until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	made[1].say(`{"t":"pos","p":[10,0,0,0,0,0,0]}`)
	made[1].say(`{"t":"pos","p":[5000,0,0,0,0,0,0]}`)
	two, _ := enter(t, s, "club-nr-2", "", lotte, "Lotte")
	made[2].say(`{"t":"start"}`)
	made[2].until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	tabs, _ := enter(t, s, "club-nr-3", "", strings.Repeat("e", 32), "Eva")
	made[3].say(`{"t":"start"}`)
	made[3].until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	for _, p := range []*phone{made[2], two, made[3], tabs} {
		p.say(`{"t":"pos","p":[600,0,0,0,0,0,0]}`)
	}
	made[3].say(`{"t":"pos","p":[1599,0,0,0,0,0,0]}`) // 999 m
	tabs.say(`{"t":"pos","p":[1599,0,0,0,0,0,0]}`)
	made[2].say(`{"t":"pos","p":[1600,0,0,0,0,0,0]}`)
	two.say(`{"t":"pos","p":[1700,0,0,0,0,0,0]}`)
	for _, p := range []*phone{two, tabs} {
		p.say(`{"t":"leave"}`)
		p.said()
	}
	for i, name := range []string{"club-nr-1", "club-nr-2", "club-nr-3"} {
		made[i+1].say(`{"t":"leave"}`)
		made[i+1].said()
		r := h.find(name)
		r.mu.Lock()
		r.empty = time.Now().Add(-closeAfter - time.Second)
		r.mu.Unlock()
		soon(t, "asleep", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.idle })
		r.mu.Lock()
		r.empty = time.Now().Add(-newClub - time.Hour)
		r.mu.Unlock()
	}
	h.tidy(time.Now())
	if h.find("club-nr-1") != nil || h.find("club-nr-2") == nil || h.find("club-nr-3") != nil {
		t.Error("a new club without a ride of two stays, or one with a ride goes")
	}
	a.say(`{"t":"club","code":"club-nr-0"}`)
	if v := a.until("a club", func(v *view) bool { return v.T == "no" || v.Room.Club != "" }); v.Room.Club != "club-nr-0" {
		t.Errorf("the name is not free: %s %s", v.T, v.Code)
	}
	// CLUBS: no more than there may be clubs.
	var many []clubConf
	for i := range maxClubs + 1 {
		many = append(many, clubConf{name: fmt.Sprintf("club-%03d", i)})
	}
	_, h = serve(t, func(c *config) { c.Clubs = many })
	if h.clubs != maxClubs || h.find("club-050") != nil {
		t.Errorf("%d clubs", h.clubs)
	}
}

// In a club, what stays of it (its time, the list of open rides, riding
// along, who is out) is its own host's and coach's to change, not one's who
// stands in, having come first. Who was put out may come back next time,
// or when let back.
func TestAClubsOwn(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	o, _ := enter(t, s, "", "", lotte, "Lotte")
	a.say(`{"t":"club","code":"wtc-de-waaier"}`)
	a.say(`{"t":"kick","id":"` + b.me + `"}`)
	b.until("out", func(v *view) bool { return v.T == "error" && v.Code == "out" })
	v := a.until("Sanne out", func(v *view) bool { return len(v.Room.Out) == 1 })
	if v.Room.Club != "wtc-de-waaier" || v.Room.Out[0].Name != "Sanne" || len(v.Room.Stands) != 0 {
		t.Errorf("room %+v", v.Room)
	}
	if _, v := enter(t, s, "wtc-de-waaier", "", sanne, "Sanne"); v.Code != "out" {
		t.Errorf("Sanne: %s %s", v.T, v.Code)
	}
	a.say(`{"t":"unkick","id":"` + v.Room.Out[0].ID + `"}`)
	a.until("let back", func(v *view) bool { return v.T == "room" && len(v.Room.Out) == 0 })
	b, v = enter(t, s, "wtc-de-waaier", "", sanne, "Sanne")
	if v.T != "joined" {
		t.Fatalf("Sanne back: %s %s", v.T, v.Code)
	}
	a.say(`{"t":"kick","id":"` + b.me + `"}`)
	b.until("out again", func(v *view) bool { return v.T == "error" && v.Code == "out" })
	// Everyone gone, it sleeps: who was out, was so this time.
	a.say(`{"t":"leave"}`)
	a.said()
	r := h.find("wtc-de-waaier")
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter - time.Second)
	r.mu.Unlock()
	soon(t, "asleep", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.idle })
	// Bram comes first, and stands in: what stays is not his.
	c, _ := enter(t, s, "wtc-de-waaier", "", bram, "Bram")
	if v := c.until("Bram stands in", func(v *view) bool { return v.Room.Host == c.me }); fmt.Sprint(v.Room.Stands) != "["+c.me+"]" || len(v.Room.Out) != 0 {
		t.Errorf("room %+v", v.Room)
	}
	c.say(`{"t":"when","when":{"day":1,"min":60}}`)
	c.say(`{"t":"open","ok":true}`)
	c.say(`{"t":"follow","code":"` + o.code + `"}`)
	c.say(`{"t":"coach","id":"` + c.me + `"}`) // for now
	c.said()
	b, v = enter(t, s, "wtc-de-waaier", "", sanne, "Sanne")
	if v.T != "joined" {
		t.Fatalf("Sanne, next time: %s %s", v.T, v.Code)
	}
	c.say(`{"t":"kick","id":"` + b.me + `"}`)
	c.say(`{"t":"lock"}`) // his to do, for now; the club's own still come in
	c.until("locked", func(v *view) bool { return v.Room.Locked })
	d, v := enter(t, s, "wtc-de-waaier", "", jaap, "Jaap")
	if v.T != "joined" {
		t.Fatalf("Jaap, locked out: %s %s", v.T, v.Code)
	}
	v = d.until("Jaap hosts", func(v *view) bool { return v.Room.Host == d.me })
	if v.Room.When != nil || v.Room.Open || v.Room.Follows != "" || !v.on(b.me) || v.Room.Coach != c.me || fmt.Sprint(v.Room.Stands) != "["+c.me+"]" {
		t.Errorf("room %+v", v.Room)
	}
	d.say(`{"t":"when","when":{"day":1,"min":60}}`)
	d.until("his time", func(v *view) bool { return v.Room.When != nil })
}

// CLUBS: clubs there from the start, with their time; asleep until someone comes.
func TestClubsFromTheStart(t *testing.T) {
	got := clubs(" wtc-de-waaier thu 19:30, dinsdag-team ,bad, ABCDEFG mon 7:05,x y z,  ,team-two fri 25:00, team-three sun 7")
	if fmt.Sprintf("%d %s %v %s %v %s %v", len(got), got[0].name, *got[0].when, got[1].name, got[1].when, got[2].name, *got[2].when) != "3 wtc-de-waaier {4 1170} dinsdag-team <nil> abcdefg {1 425}" {
		t.Errorf("clubs %v", got)
	}
	s, h := serve(t, func(c *config) { c.Clubs = got })
	r := h.find("dinsdag-team")
	if r == nil || !r.idle {
		t.Fatal("no club")
	}
	a, v := enter(t, s, "wtc-de-waaier", "", jaap, "Jaap")
	if v.T != "joined" {
		t.Fatalf("%s %s", v.T, v.Code)
	}
	if v := a.until("room", func(v *view) bool { return v.T == "room" }); v.Room.Host != a.me || v.Room.Club != "wtc-de-waaier" || v.Room.When.Min != 1170 {
		t.Errorf("room %+v", v.Room)
	}
}

// Open rides: on the list for everyone on the server, until locked or full;
// a club's asleep too. OPEN_RIDES=off: never.
func TestOpenRides(t *testing.T) {
	list := func(s *httptest.Server) (out []map[string]any) {
		res, err := http.Get(s.URL + "/api/open")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		json.NewDecoder(res.Body).Decode(&out)
		return out
	}
	s, h := serve(t, func(c *config) { c.Riders = 2; c.Clubs = []clubConf{{name: "dinsdag-team", when: &when{2, 1200}}} })
	h.listFor = 0 // as it is now, each time
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	a.say(`{"t":"plan","plan":{"mode":"workout","route":"alpe","workout":{"name":"Sweetspot\u0007 3x10"}}}`)
	a.say(`{"t":"route","route":{"name":"Alpe d'Huez","lat":[1,1]}}`)
	a.say(`{"t":"open","ok":true}`)
	a.until("open", func(v *view) bool { return v.Room.Open })
	b.say(`{"t":"open","ok":false}`) // Sanne's group is not open: not on the list
	got := list(s)
	if len(got) != 1 || got[0]["code"] != a.code || got[0]["host"] != "Jaap" || got[0]["route"] != "Alpe d'Huez" || got[0]["workout"] != "Sweetspot 3x10" || got[0]["riders"] != 1.0 || got[0]["max"] != 2.0 || got[0]["ride"] != false {
		t.Errorf("list %v", got)
	}
	// Joined without a code but the one on the list; full, and off it.
	c, v := enter(t, s, got[0]["code"].(string), "", bram, "Bram")
	if v.T != "joined" {
		t.Fatalf("%s %s", v.T, v.Code)
	}
	a.until("Bram", func(v *view) bool { return v.on(c.me) })
	if got := list(s); len(got) != 0 {
		t.Errorf("full, yet %v", got)
	}
	c.say(`{"t":"leave"}`)
	a.until("one", func(v *view) bool { return len(v.Room.Riders) == 1 })
	a.say(`{"t":"lock"}`)
	a.until("locked", func(v *view) bool { return v.Room.Locked })
	if got := list(s); len(got) != 0 {
		t.Errorf("locked, yet %v", got)
	}
	// A club asleep, with its ride each week.
	r := h.find("dinsdag-team")
	r.mu.Lock()
	r.open = true
	r.mu.Unlock()
	if got := list(s); len(got) != 1 || got[0]["code"] != "dinsdag-team" || got[0]["when"] == nil {
		t.Errorf("club %v", got)
	}
	// The server says no.
	s, _ = serve(t, func(c *config) { c.NoOpen = true })
	d, _ := enter(t, s, "", "", jaap, "Jaap")
	d.say(`{"t":"open","ok":true}`)
	d.say(`{"t":"lock"}`)
	if v := d.until("locked", func(v *view) bool { return v.Room.Locked }); v.Room.Open {
		t.Error("opened, while the server says no")
	}
	if got := list(s); len(got) != 0 {
		t.Errorf("listed %v", got)
	}
}

// Linked groups: one room follows another, whose coach leads both; one
// clock, one plan and route, one start. No chains.
func TestLinkedGroups(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	c, _ := enter(t, s, b.code, "", bram, "Bram")
	o, _ := enter(t, s, "", "", lotte, "Lotte")
	c.say(`{"t":"follow","code":"` + a.code + `"}`) // not his to say
	c.said()
	b.say(`{"t":"follow","code":"QQQQ"}`)
	b.until("unknown", func(v *view) bool { return v.T == "no" && v.Code == "unknown" })
	a.say(`{"t":"plan","plan":{"mode":"workout"}}`)
	a.say(`{"t":"route","route":{"name":"Alpe"}}`)
	a.said()
	b.say(`{"t":"follow","code":"` + strings.ToLower(a.code) + `"}`)
	b.until("the route", func(v *view) bool { return v.T == "route" && string(v.Route) == `{"name":"Alpe"}` })
	if v := c.until("following", func(v *view) bool { return v.Room.Follows != "" }); v.Room.Follows != a.code || string(v.Room.Plan) != `{"mode":"workout"}` {
		t.Errorf("room %+v", v.Room)
	}
	if v := a.until("the trail", func(v *view) bool { return len(v.Room.Trail) == 1 && v.Room.Trail[0].Riders == 2 }); v.Room.Trail[0].Host != "Sanne" {
		t.Errorf("trail %+v", v.Room.Trail)
	}
	// No chains: who is followed follows nobody, and nobody follows one who follows.
	a.say(`{"t":"follow","code":"` + o.code + `"}`)
	a.until("a chain", func(v *view) bool { return v.T == "no" && v.Code == "chain" })
	o.say(`{"t":"follow","code":"` + b.code + `"}`)
	o.until("a chain", func(v *view) bool { return v.T == "no" && v.Code == "chain" })
	// Its own plan and start are not the room's to say; a rider's own level is.
	b.say(`{"t":"plan","plan":{"mode":"ride"}}`)
	b.say(`{"t":"start"}`)
	b.say(`{"t":"clock","op":"adj","id":"` + c.me + `","x":0.9}`)
	c.until("his level", func(v *view) bool { return v.Room.Clock.Adj[c.me] == 0.9 })
	a.say(`{"t":"start"}`)
	a.say(`{"t":"clock","op":"level","x":1.1}`)
	va := a.until("the level", func(v *view) bool { return v.Room.Clock.Level == 1.1 })
	vc := c.until("the level", func(v *view) bool { return v.Room.Clock.Level == 1.1 })
	if vc.Room.Phase != "ride" || string(vc.Room.Plan) != `{"mode":"workout"}` || vc.Room.Clock.At != va.Room.Clock.At || vc.Room.Clock.Adj[c.me] != 0.9 {
		t.Errorf("following %+v, leading %+v", vc.Room, va.Room)
	}
	// A time of this ride stays in the lobby, until the next ride, which the
	// room it follows starts.
	c.say(`{"t":"time","id":"fin","x":300}`)
	c.until("his time", func(v *view) bool { return v.rider(c.me).Times["fin"] == 300 })
	a.say(`{"t":"stop"}`)
	c.until("the lobby", func(v *view) bool { return v.Room.Phase == "lobby" && v.rider(c.me).Times["fin"] == 300 })
	a.say(`{"t":"start"}`)
	c.until("a new ride, without it", func(v *view) bool { return v.Room.Phase == "ride" && len(v.rider(c.me).Times) == 0 })
	a.say(`{"t":"stop"}`)
	c.until("the lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
	b.say(`{"t":"follow","code":""}`)
	c.until("its own way", func(v *view) bool { return v.Room.Follows == "" })
	a.until("no trail", func(v *view) bool { return v.T == "room" && len(v.Room.Trail) == 0 })
	// The room it follows closes: it goes its own way.
	b.say(`{"t":"follow","code":"` + o.code + `"}`)
	c.until("following Lotte", func(v *view) bool { return v.Room.Follows == o.code })
	o.say(`{"t":"leave"}`)
	o.said()
	r := h.find(o.code)
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter - time.Second)
	r.mu.Unlock()
	c.until("its own way", func(v *view) bool { return v.Room.Follows == "" })
}

// A second screen: a phone beside the laptop, with the key the rider got.
// It hears the room and works the rider's call; it takes no place. The key
// of the link works once: the phone has one of its own to come back with.
func TestSecondScreen(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"mate"}`)
	key := a.until("a key", func(v *view) bool { return v.T == "mate" }).Key
	if len(key) != 32 || strings.Trim(key, "0123456789abcdef") != "" {
		t.Fatalf("key %q", key)
	}
	bad := dial(t, s)
	bad.say(`{"t":"join","code":"` + a.code + `","mate":"x` + key[1:] + `"}`)
	if v := bad.until("no", func(v *view) bool { return v.T == "error" }); v.Code != "mate" {
		t.Errorf("a wrong key: %s", v.Code)
	}
	m := dial(t, s)
	m.say(`{"t":"join","code":"` + strings.ToLower(a.code) + `","mate":"` + key + `"}`)
	v := m.until("joined", func(v *view) bool { return v.T == "joined" || v.T == "error" })
	if v.T != "joined" || v.You != a.me || len(v.Key) != 32 || v.Key == key {
		t.Fatalf("%s %s %s %s", v.T, v.Code, v.You, v.Key)
	}
	own := v.Key
	next := a.until("a new link", func(v *view) bool { return v.T == "mate" }).Key
	if next == key || len(next) != 32 {
		t.Errorf("the link %q, after %q", next, key)
	}
	m.until("the room", func(v *view) bool { return v.T == "room" && len(v.Room.Riders) == 1 })
	used := dial(t, s)
	used.say(`{"t":"join","code":"` + a.code + `","mate":"` + key + `"}`)
	if v := used.until("no", func(v *view) bool { return v.T == "error" }); v.Code != "mate" {
		t.Errorf("the link once more: %s", v.Code)
	}
	m.say(`{"t":"plan","plan":{"mode":"ride"}}`) // not a rider: nothing but the call
	m.say(`{"t":"remote","op":"kick"}`)
	m.say(`{"t":"remote","op":"mic"}`)
	if v := a.until("remote", func(v *view) bool { return v.T == "remote" || v.T == "room" }); v.T != "remote" || v.Op != "mic" {
		t.Errorf("%s %s", v.T, v.Op)
	}
	a.say(`{"t":"start"}`)
	a.say(`{"t":"pos","p":[10,5,5,210,90,140,0,200]}`)
	if v := m.until("the numbers", func(v *view) bool { return v.T == "pack" }); v.R[0][0] != a.me {
		t.Errorf("pack %v", v.R)
	}
	// Asked again, to see the link: the new one, and the screen goes on;
	// its connection lost, it comes back with its own key.
	a.say(`{"t":"mate"}`)
	if v := a.until("the key", func(v *view) bool { return v.T == "mate" }); v.Key != next {
		t.Errorf("a key of %s, not %s", v.Key, next)
	}
	m.conn.CloseNow()
	m = dial(t, s)
	m.say(`{"t":"join","code":"` + a.code + `","mate":"` + own + `"}`)
	if v := m.until("back", func(v *view) bool { return v.T == "joined" || v.T == "error" }); v.T != "joined" || v.Key != own {
		t.Fatalf("back: %s %s", v.T, v.Code)
	}
	m.say(`{"t":"remote","op":"cam"}`)
	a.until("remote", func(v *view) bool { return v.T == "remote" && v.Op == "cam" })
	// A new key: the old screen is no more; the rider gone: nor is the new one.
	a.say(`{"t":"mate","new":true}`)
	m.until("gone", func(v *view) bool { return v.T == "error" && v.Code == "gone" })
	key = a.until("a key", func(v *view) bool { return v.T == "mate" }).Key
	if key == next {
		t.Error("the same link")
	}
	n := dial(t, s)
	n.say(`{"t":"join","code":"` + a.code + `","mate":"` + key + `"}`)
	n.until("joined", func(v *view) bool { return v.T == "joined" })
	a.say(`{"t":"leave"}`)
	n.until("gone", func(v *view) bool { return v.T == "error" && v.Code == "gone" })
}

// The coach's word, big on every screen or on one; the riders' own, small;
// a thumbs-up for one. Short, printable, and not too many.
func TestWords(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	// words: what a phone hears, up to the first that ok takes.
	words := func(p *phone, what string, ok func(v *view) bool) []*view {
		t.Helper()
		var heard []*view
		p.until(what, func(v *view) bool {
			if v.T == "say" || v.T == "chat" || v.T == "cheer" {
				heard = append(heard, v)
				return ok(v)
			}
			return false
		})
		return heard
	}
	b.say(`{"t":"say","k":"sprint"}`) // not hers: Jaap leads
	b.said()
	a.say(`{"t":"say","k":"bogus"}`)
	a.say(`{"t":"say","k":"sprint"}`)
	if v := words(c, "sprint", func(v *view) bool { return true }); v[0].T != "say" || v[0].From != a.me || v[0].Name != "Jaap" || v[0].K != "sprint" {
		t.Errorf("say %+v", v[0])
	}
	a.say(`{"t":"say","k":"count","n":100}`)
	if v := words(c, "a countdown", func(v *view) bool { return true })[0]; v.K != "count" || v.N != 60 || v.At == 0 {
		t.Errorf("countdown %+v", v)
	}
	a.say(`{"t":"say","text":"  Nog\n 10 s!  ","to":"` + b.me + `"}`)
	if v := words(b, "to her", func(v *view) bool { return v.To != "" }); v[len(v)-1].Text != "Nog 10 s!" || v[len(v)-1].To != b.me {
		t.Errorf("to one %+v", v[len(v)-1])
	}
	c.say(`{"t":"chat","k":"count","n":5}`) // the coach's alone
	c.say(`{"t":"chat","text":"` + strings.Repeat("ha", maxChat) + `"}`)
	if v := words(c, "his own chat", func(v *view) bool { return v.T == "chat" }); len(v) != 1 || v[0].From != c.me || len(v[0].Text) != maxChat || v[0].K != "" {
		t.Errorf("chat %+v", v)
	}
	c.say(`{"t":"cheer","id":"` + b.me + `"}`)
	if v := words(b, "a thumbs-up", func(v *view) bool { return v.T == "cheer" }); len(v) != 2 || v[0].T != "chat" || v[1].From != c.me || v[1].Name != "Bram" {
		t.Errorf("cheer %+v", v)
	}
	// Jaap heard neither the word to Sanne nor the thumbs-up; Bram not the word.
	a.say(`{"t":"chat","k":"nice"}`)
	for _, p := range []*phone{a, c} {
		v := words(p, "the chat", func(v *view) bool { return v.K == "nice" })
		for _, x := range v {
			if x.To != "" || x.T == "cheer" {
				t.Errorf("heard %+v", x)
			}
		}
	}
	// Too many in a row: no.
	for range talkMost {
		c.say(`{"t":"chat","k":"wait"}`)
	}
	c.until("too many", func(v *view) bool { return v.T == "no" && v.Code == "talk" })
	// The coach's word reaches a group that rides along.
	d, _ := enter(t, s, "", "", lotte, "Lotte")
	e, _ := enter(t, s, d.code, "", strings.Repeat("e", 32), "Eva")
	d.say(`{"t":"follow","code":"` + a.code + `"}`)
	e.until("following", func(v *view) bool { return v.Room.Follows == a.code })
	a.say(`{"t":"say","k":"last"}`)
	if v := words(e, "the coach of both", func(v *view) bool { return true })[0]; v.K != "last" || v.Name != "Jaap" {
		t.Errorf("following %+v", v)
	}
}

// A rider's own level in a workout, as far as the coach allows it.
func TestOwnLevel(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	own := func(x string) {
		b.say(`{"t":"me","rider":{"name":"Sanne","ftp":200,"maxhr":190,"own":` + x + `}}`)
		b.said()
	}
	mine := func(what string, ok func(own, limit float64) bool) {
		t.Helper()
		a.until(what, func(v *view) bool {
			r := v.rider(b.me)
			return v.T == "room" && r != nil && ok(r.Own, v.Room.Clock.Own)
		})
	}
	own("1.2")
	mine("5% at most", func(x, l float64) bool { return x == 1.05 && l == ownLimit })
	b.say(`{"t":"clock","op":"own","x":0.1}`) // not hers
	b.said()
	own("0.9")
	mine("still 5%", func(x, l float64) bool { return x == 0.95 && l == ownLimit })
	a.say(`{"t":"clock","op":"own","x":0.02}`)
	mine("2% now", func(x, l float64) bool { return x == 0.98 && l == 0.02 })
	a.say(`{"t":"clock","op":"own","x":0}`)
	mine("none", func(x, l float64) bool { return x == 0 && l == 0 })
	own("0.9")
	mine("still none", func(x, l float64) bool { return x == 0 && l == 0 })
	a.say(`{"t":"clock","op":"own","x":0.5}`)
	a.said()
	own("0.95")
	mine("10% at most", func(x, l float64) bool { return x == 0.95 && l == maxOwn })
	a.say(`{"t":"start"}`)
	mine("in the ride", func(x, l float64) bool { return x == 0.95 && l == maxOwn })
}

// After the ride, each rider's own numbers, for everyone's overview; whose
// they are the room says. A new ride starts without them.
func TestSums(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c := dial(t, s)
	c.say(`{"t":"join","code":"` + a.code + `","person":"` + bram + `","rider":{"name":"Bram","watch":true}}`)
	c.until("joined", func(v *view) bool { return v.T == "joined" })
	nums := `{"t":"sum","s":{"id":"x","name":"Eva","ftp":900,"secs":600,"dist":5000,"power":210,"np":222,"hr":150,"on":700,"aimed":500,"zones":[60,-5,600000,0,0,0,0,9,9],"hrzones":[1]}}`
	b.say(nums) // before any ride: nothing
	b.said()
	b.say(`{"t":"me","rider":{"name":"Sanne","ftp":190,"est":true,"maxhr":192,"color":3}}`)
	a.say(`{"t":"start"}`)
	a.until("ride", func(v *view) bool { return v.Room.Phase == "ride" })
	c.say(nums) // who watches rode nothing
	b.say(nums)
	a.say(`{"t":"stop"}`)
	v := a.until("her numbers", func(v *view) bool { return v.Room.Phase == "lobby" && len(v.Room.Sums) > 0 })
	want := sum{ID: b.me, Name: "Sanne", Color: 3, Ftp: 190, Est: true, MaxHr: 192, Secs: 600, Dist: 5000, Power: 210, Np: 222, Hr: 150, On: 500, Aimed: 500,
		Zones: []int{60, 0, 86400, 0, 0, 0, 0}, HrZones: []int{1, 0, 0, 0, 0}}
	if got := fmt.Sprintf("%+v", v.Room.Sums); len(v.Room.Sums) != 1 || got != fmt.Sprintf("%+v", []sum{want}) {
		t.Errorf("sums %s", got)
	}
	a.say(`{"t":"start"}`)
	a.until("a new ride, without", func(v *view) bool { return v.Room.Phase == "ride" && len(v.Room.Sums) == 0 })
}

// gone: the server has seen this rider go, and it is as if long ago.
func gone(t *testing.T, h *hub, code, id string, d time.Duration) {
	t.Helper()
	r := h.find(code)
	soon(t, "gone", func() bool { r.mu.Lock(); defer r.mu.Unlock(); p := r.byID(id); return p != nil && !p.On })
	away(h, code, id, d)
}

// roleOf: whose the host's and the coach's roles are, as persons (hashed).
func roleOf(h *hub, code string) (host, coach string) {
	r := h.find(code)
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.hostP, r.coachP
}

// Who stands in for a club's host makes a coach for now, and that coach,
// one for now too, hands it on for now only: also to himself, twice.
func TestACoachForNowStaysForNow(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"club","code":"wtc-de-waaier"}`)
	b.until("a club", func(v *view) bool { return v.Room.Club != "" })
	a.conn.CloseNow()
	gone(t, h, a.code, a.me, awayAfter+time.Second)
	c, _ := enter(t, s, "wtc-de-waaier", "", bram, "Bram")
	b.until("Sanne stands in", func(v *view) bool { return v.Room.Host == b.me && v.on(c.me) })
	b.say(`{"t":"coach","id":"` + c.me + `"}`)
	c.until("Bram coaches", func(v *view) bool { return v.Room.Coach == c.me })
	c.say(`{"t":"coach","id":"` + c.me + `"}`)
	c.say(`{"t":"coach","id":"` + c.me + `"}`)
	c.say(`{"t":"when","when":{"day":2,"min":300}}`)
	c.said()
	if _, coach := roleOf(h, a.code); coach != "" {
		t.Errorf("the club's coach is %q", coach)
	}
	j, _ := enter(t, s, "wtc-de-waaier", a.key, jaap, "Jaap")
	v := c.until("Jaap hosts", func(v *view) bool { return v.Room.Host == j.me })
	if v.Room.Coach != c.me || fmt.Sprint(v.Room.Stands) != "["+c.me+"]" || v.Room.When != nil {
		t.Errorf("room %+v", v.Room)
	}
	c.say(`{"t":"kick","id":"` + b.me + `"}`) // not his
	c.said()
	j.say(`{"t":"lock"}`)
	if v := j.until("locked", func(v *view) bool { return v.Room.Locked }); !v.on(b.me) {
		t.Error("Sanne put out by a coach for now")
	}
	// In a room the coach, back, has the role back from one for now.
	d, _ := enter(t, s, "", "", jaap, "Jaap")
	e, _ := enter(t, s, d.code, "", sanne, "Sanne")
	f, _ := enter(t, s, d.code, "", bram, "Bram")
	d.say(`{"t":"coach","id":"` + e.me + `"}`)
	f.until("Sanne coaches", func(v *view) bool { return v.Room.Coach == e.me })
	d.conn.CloseNow()
	e.conn.CloseNow()
	gone(t, h, d.code, d.me, awayAfter+time.Second)
	gone(t, h, d.code, e.me, awayAfter+time.Second)
	f.until("Bram stands in", func(v *view) bool { return v.Room.Host == f.me && v.Room.Coach == "" })
	f.say(`{"t":"coach","id":"` + f.me + `"}`)
	f.until("for now", func(v *view) bool { return v.Room.Coach == f.me })
	f.say(`{"t":"coach","id":"` + f.me + `"}`)
	f.said()
	if host, coach := roleOf(h, d.code); host != hashed(jaap) || coach != hashed(sanne) {
		t.Errorf("host %q, coach %q", host, coach)
	}
	e2, _ := enter(t, s, d.code, e.key, sanne, "Sanne")
	f.until("hers again", func(v *view) bool { return v.Room.Coach == e2.me })
}

// Who stands in lets one ride on in the host's place, but its role stays
// the host's: not to her own second tab, nor to a stranger of a locked
// room who asks under his name. The host, back, is host, and they are not.
func TestAskingGivesNoHostsRole(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.conn.CloseNow()
	gone(t, h, a.code, a.me, awayAfter+time.Second)
	b.until("Sanne stands in", func(v *view) bool { return v.Room.Host == b.me })
	b2, v := enter(t, s, a.code, "", sanne, "Sanne", `,"as":"`+a.me+`"`)
	if v.T != "wait" {
		t.Fatalf("her second tab: %s %s", v.T, v.Code)
	}
	b.until("asked", func(v *view) bool { return v.ask(a.me) == "Sanne" })
	b.say(`{"t":"let","id":"` + a.me + `","ok":true}`)
	seat := b2.until("the place", func(v *view) bool { return v.T == "seat" })
	b2.say(`{"t":"join","code":"` + seat.Code + `","key":"` + seat.Key + `","person":"` + sanne + `","rider":{"name":"Sanne"}}`)
	b2.me = b2.until("joined", func(v *view) bool { return v.T == "joined" }).You
	if host, _ := roleOf(h, a.code); host != hashed(jaap) {
		t.Errorf("the host's role is %q's", host)
	}
	j, _ := enter(t, s, a.code, a.key, jaap, "Jaap")
	b.until("Jaap hosts", func(v *view) bool { return v.Room.Host == j.me })
	b.say(`{"t":"kick","id":"` + j.me + `"}`)
	b.said()
	j.say(`{"t":"lock"}`)
	if v := j.until("locked", func(v *view) bool { return v.Room.Locked }); !v.on(j.me) || v.Room.Host != j.me {
		t.Errorf("room %+v", v.Room)
	}
	// Locked: a stranger hears of nobody away; under the host's name, of
	// his place, and asks for it; who stands in says yes. Still no role.
	j.conn.CloseNow()
	gone(t, h, a.code, j.me, awayAfter+time.Second)
	b.until("Sanne stands in again", func(v *view) bool { return v.Room.Host == b.me || v.Room.Host == b2.me })
	if _, v := enter(t, s, a.code, "", bram, "Bram"); v.Code != "locked" || len(v.Away) != 0 {
		t.Errorf("Bram: %s %s %v", v.T, v.Code, v.Away)
	}
	x, v := enter(t, s, a.code, "", bram, "Jaap")
	if v.Code != "locked" || len(v.Away) != 1 || v.Away[0]["id"] != j.me {
		t.Fatalf("as Jaap: %s %s %v", v.T, v.Code, v.Away)
	}
	x, v = enter(t, s, a.code, "", bram, "Jaap", `,"as":"`+j.me+`"`)
	if v.T != "wait" {
		t.Fatalf("as Jaap: %s %s", v.T, v.Code)
	}
	host := b
	if v := b.until("asked", func(v *view) bool { return v.ask(j.me) == "Jaap" }); v.Room.Host == b2.me {
		host = b2
	}
	host.say(`{"t":"let","id":"` + j.me + `","ok":true}`)
	seat = x.until("the place", func(v *view) bool { return v.T == "seat" })
	x.say(`{"t":"join","code":"` + seat.Code + `","key":"` + seat.Key + `","person":"` + bram + `","rider":{"name":"Jaap"}}`)
	x.until("joined", func(v *view) bool { return v.T == "joined" })
	if host, _ := roleOf(h, a.code); host != hashed(jaap) {
		t.Errorf("the host's role is %q's", host)
	}
	// Jaap, with his own browser, comes in though it is locked, hosts, and
	// puts the stranger out.
	j2, v := enter(t, s, a.code, j.key, jaap, "Jaap")
	if v.T != "joined" {
		t.Fatalf("Jaap locked out: %s %s", v.T, v.Code)
	}
	j2.until("Jaap hosts again", func(v *view) bool { return v.Room.Host == j2.me })
	j2.say(`{"t":"kick","id":"` + j.me + `"}`)
	x.until("out", func(v *view) bool { return v.T == "error" && v.Code == "out" })
}

// A club of CLUBS: who comes first only stands in, after every restart;
// its host is who comes with the key of CLUBS (own), also when it is locked.
func TestTheKeyOfAClubOfCLUBS(t *testing.T) {
	key := "0123456789abcdefghij"
	if got := clubs("wtc-de-waaier thu 19:30 host=" + key + ", dinsdag-team host=short, team-two HOST=" + strings.ToUpper(key)); len(got) != 2 ||
		got[0].key != key || got[0].when == nil || got[1].name != "team-two" || got[1].key != key {
		t.Fatalf("clubs %+v", got)
	}
	s, h := serve(t, func(c *config) { c.Clubs = clubs("wtc-de-waaier thu 19:30 host=" + key + ", dinsdag-team") })
	c, _ := enter(t, s, "wtc-de-waaier", "", bram, "Bram")
	if v := c.until("Bram stands in", func(v *view) bool { return v.Room.Host == c.me }); fmt.Sprint(v.Room.Stands) != "["+c.me+"]" {
		t.Errorf("room %+v", v.Room)
	}
	c.say(`{"t":"host","id":"` + c.me + `"}`)
	c.say(`{"t":"coach","id":"` + c.me + `"}`)
	c.say(`{"t":"coach","id":"` + c.me + `"}`)
	c.say(`{"t":"when","when":{"day":0,"min":300}}`)
	c.say(`{"t":"lock"}`)
	c.until("locked", func(v *view) bool { return v.Room.Locked })
	if host, coach := roleOf(h, "wtc-de-waaier"); host != "" || coach != "" {
		t.Errorf("host %q, coach %q", host, coach)
	}
	if _, v := enter(t, s, "wtc-de-waaier", "", sanne, "Sanne", `,"own":"wrong-key-of-sanne"`); v.Code != "locked" {
		t.Errorf("a wrong key: %s %s", v.T, v.Code)
	}
	j, v := enter(t, s, "wtc-de-waaier", "", jaap, "Jaap", `,"own":"`+key+`"`)
	if v.T != "joined" {
		t.Fatalf("Jaap, with the key: %s %s", v.T, v.Code)
	}
	v = j.until("Jaap hosts", func(v *view) bool { return v.Room.Host == j.me })
	if v.Room.When.Min != 1170 || fmt.Sprint(v.Room.Stands) != "["+c.me+"]" {
		t.Errorf("room %+v", v.Room)
	}
	c.say(`{"t":"kick","id":"` + j.me + `"}`)
	c.said()
	j.say(`{"t":"kick","id":"` + c.me + `"}`)
	c.until("out", func(v *view) bool { return v.T == "error" && v.Code == "out" })
	// Jaap hands the role over, and comes back with the key, as the app
	// does after each blip: Sanne stays its host. From the link (take) he
	// is its host again.
	j.say(`{"t":"unlock"}`)
	j.until("open", func(v *view) bool { return !v.Room.Locked })
	n, _ := enter(t, s, "wtc-de-waaier", "", sanne, "Sanne")
	j.say(`{"t":"host","id":"` + n.me + `"}`)
	n.until("Sanne hosts", func(v *view) bool { return v.Room.Host == n.me })
	j.conn.CloseNow()
	j, v = enter(t, s, "wtc-de-waaier", j.key, jaap, "Jaap", `,"own":"`+key+`"`)
	if v = j.until("the room", func(v *view) bool { return v.T == "room" && v.on(j.me) }); v.Room.Host != n.me {
		t.Errorf("Jaap back with the key: the host is %s, not Sanne", v.Room.Host)
	}
	if host, _ := roleOf(h, "wtc-de-waaier"); host != hashed(sanne) {
		t.Errorf("Jaap back with the key: the host is %q", host)
	}
	j.conn.CloseNow()
	j, _ = enter(t, s, "wtc-de-waaier", j.key, jaap, "Jaap", `,"own":"`+key+`","take":true`)
	j.until("Jaap hosts again", func(v *view) bool { return v.Room.Host == j.me })
	enter(t, s, "wtc-de-waaier", "", lotte, "Lotte", `,"own":"wrong-key-of-lotte","take":true`)
	if host, _ := roleOf(h, "wtc-de-waaier"); host != hashed(jaap) {
		t.Errorf("the host is %q", host)
	}
	// Without a key: whoever comes first stands in, and nobody is its host.
	d, _ := enter(t, s, "dinsdag-team", "", lotte, "Lotte")
	if v := d.until("Lotte stands in", func(v *view) bool { return v.Room.Host == d.me }); fmt.Sprint(v.Room.Stands) != "["+d.me+"]" {
		t.Errorf("room %+v", v.Room)
	}
	d.say(`{"t":"host","id":"` + d.me + `"}`)
	d.said()
	if host, _ := roleOf(h, "dinsdag-team"); host != "" {
		t.Errorf("the host is %q", host)
	}
	// The app hears whether its key is right (own), to keep it only then
	// and send a wrong one no more; of a club without a key that it is not,
	// which tells nothing, so is no wrong code.
	misses := func() int { h.mu.Lock(); defer h.mu.Unlock(); return len(h.misses["127.0.0.1"]) }
	ask := func(club, own string) bool {
		p := dial(t, s)
		defer p.conn.CloseNow()
		p.say(`{"t":"join","code":"` + club + `","person":"` + strings.Repeat("e", 32) + `","rider":{"name":"Kees"},"own":"` + own + `"}`)
		return p.until("own", func(v *view) bool { return v.T == "own" }).Ok
	}
	was := misses()
	if !ask("wtc-de-waaier", key) || misses() != was {
		t.Errorf("the key: not right, or a wrong code")
	}
	if ask("wtc-de-waaier", "0123456789abcdefwrong") || misses() != was+1 {
		t.Errorf("a wrong key: right, or no wrong code")
	}
	if ok := ask("dinsdag-team", key); ok || misses() != was+1 {
		t.Errorf("a key where there is none: %v, %d wrong codes", ok, misses()-was)
	}
}

// A club of CLUBS without a key has none: not its name, nor its time, which
// anyone could send to be its host. No key goes to the log, wherever it stands.
func TestCLUBSKeepsItsKeys(t *testing.T) {
	var b strings.Builder
	log.SetOutput(&b)
	defer log.SetOutput(os.Stderr)
	got := clubs("dinsdag-team, wtc-de-waaier thu 19:30, team-drie host=0123456789abcdefsecret thu 19:30")
	if len(got) != 2 || got[0].key != "" || got[1].key != "" {
		t.Errorf("clubs %+v", got)
	}
	if said := b.String(); strings.Contains(said, "secret") || !strings.Contains(said, `"team-drie host=… thu 19:30"`) {
		t.Errorf("the log: %s", said)
	}
	s, h := serve(t, func(c *config) { c.Clubs = got })
	enter(t, s, "dinsdag-team", "", jaap, "Jaap", `,"own":"dinsdag-team"`)
	enter(t, s, "wtc-de-waaier", "", sanne, "Sanne", `,"own":"19:30"`)
	for _, club := range []string{"dinsdag-team", "wtc-de-waaier"} {
		if host, _ := roleOf(h, club); host != "" {
			t.Errorf("%s has a host: %q", club, host)
		}
	}
}

// One address opens a few rooms at a time, and one IPv6 /48 a few more:
// joining without a code and leaving, over and over, does not take every
// room of the server. A room that closed counts no more, nor a club.
func TestOneAddressOpensAFewRooms(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	open := func(ip string) string {
		p := dialFrom(t, s, ip)
		p.say(`{"t":"join","person":"` + jaap + `","rider":{"name":"Jaap"}}`)
		v := p.until("an answer", func(v *view) bool { return v.T == "joined" || v.T == "error" })
		p.conn.CloseNow()
		if v.T == "joined" { // away: the room stays, empty
			return ""
		}
		return v.Code
	}
	for i := range roomsIP {
		if no := open("198.51.100.7"); no != "" {
			t.Fatalf("room %d: %s", i, no)
		}
	}
	for range 20 {
		if no := open("198.51.100.7"); no != "rooms" {
			t.Fatalf("one more: %q", no)
		}
	}
	if no := open("198.51.100.8"); no != "" {
		t.Errorf("the next address: %q", no)
	}
	// An IPv4 /24 as a /48: some addresses of one network open no more.
	for i := range wideRooms {
		ip := fmt.Sprintf("192.0.2.%d", 10+i/roomsIP)
		if no := open(ip); no != "" {
			t.Fatalf("from %s: %s", ip, no)
		}
	}
	if no := open("192.0.2.99"); no != "rooms" {
		t.Errorf("one more of the /24: %q", no)
	}
	for i := range wideRooms {
		ip := fmt.Sprintf("2001:db8:0:%x::1", i/roomsIP)
		if no := open(ip); no != "" {
			t.Fatalf("from %s: %s", ip, no)
		}
	}
	if no := open("2001:db8:0:ff::1"); no != "rooms" {
		t.Errorf("one more of the /48: %q", no)
	}
	// One closes: there is room again.
	h.mu.Lock()
	var r *room
	for _, x := range h.rooms {
		if slices.Contains(x.by, "198.51.100.7") {
			r = x
		}
	}
	h.mu.Unlock()
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter)
	r.mu.Unlock()
	soon(t, "closed", func() bool { return h.find(r.code) == nil })
	if no := open("198.51.100.7"); no != "" {
		t.Errorf("after one closed: %q", no)
	}
	// A room that becomes a club counts no more for who opened it.
	p := dialFrom(t, s, "198.51.100.8")
	p.say(`{"t":"join","person":"` + jaap + `","rider":{"name":"Jaap"}}`)
	p.until("joined", func(v *view) bool { return v.T == "joined" })
	p.say(`{"t":"club","code":"rooms-club"}`)
	p.until("a club", func(v *view) bool { return v.Room.Club != "" })
	h.mu.Lock()
	n := h.made["198.51.100.8"]
	h.mu.Unlock()
	if n != 1 {
		t.Errorf("198.51.100.8 has %d rooms", n)
	}
}

// What the riders send often, each their own numbers, does not each go to
// everyone with the whole state: a few at once, then some 4 a second.
func TestTheStateGoesNotTooOften(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	var ps []*phone
	for i, person := range []string{sanne, bram, lotte} {
		p, _ := enter(t, s, a.code, "", person, fmt.Sprint("x", i))
		ps = append(ps, p)
	}
	a.until("all in", func(v *view) bool { return len(v.Room.Riders) == 4 })
	t0 := time.Now()
	for i := range 40 { // within each one's 30 a second
		for _, p := range ps {
			p.say(fmt.Sprintf(`{"t":"me","rider":{"name":"x","ftp":%d}}`, 100+i))
		}
		time.Sleep(time.Second / 30)
	}
	took := time.Since(t0)
	n := 0
	for {
		v := a.until("the last", func(v *view) bool { return v.T == "room" })
		n++
		if len(v.Room.Riders) == 4 && v.Room.Riders[3].Ftp == 139 && v.Room.Riders[1].Ftp == 139 {
			break
		}
	}
	if most := stateBurst + int(took/tick) + 2; n > most {
		t.Errorf("%d states for 120 messages in %v; at most %d", n, took, most)
	}
}

// The list of open rides costs little, however often anyone asks: a plan
// is read as it comes, not for each who looks, and the list is made at
// most once in listFor.
func TestTheOpenListIsCheap(t *testing.T) {
	s, h := serve(t)
	plan := json.RawMessage(`{"mode":"workout","workout":{"name":"Long","steps":[` + strings.Repeat(`{"secs":60,"p":0.9},`, 3000) + `{"secs":60,"p":0.5}]}}`)
	for i := range maxRooms {
		r, _ := h.create(fmt.Sprintf("10.%d.%d.1", i/250, i%250)) // a network each
		r.mu.Lock()
		p := &rider{ID: randomHex(4), profile: profile{Name: "Jaap"}, On: true}
		c := &client{hub: h, out: make(chan []byte, 8), quit: func() {}, room: r, rider: p}
		p.client, r.riders, r.host = c, []*rider{p}, p.ID
		r.mu.Unlock()
		c.handle(&message{T: "plan", Plan: plan})
		c.handle(&message{T: "open", Ok: true})
	}
	get := func() (out []map[string]any) {
		res, err := http.Get(s.URL + "/api/open")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		json.NewDecoder(res.Body).Decode(&out)
		return out
	}
	h.listFor = 0
	t0 := time.Now()
	for range 30 {
		if got := get(); len(got) != maxListed || got[0]["workout"] != "Long" {
			t.Fatalf("list %v", got)
		}
	}
	if d := time.Since(t0); d > 1500*time.Millisecond {
		t.Errorf("30 lists of %d rooms took %v", maxRooms, d)
	}
	// Made once in listFor: what changed meanwhile is on the next.
	h.listFor = time.Hour
	get()
	r := h.find(get()[0]["code"].(string))
	r.mu.Lock()
	r.open = false
	r.mu.Unlock()
	if got := get(); got[0]["code"] != r.code {
		t.Errorf("made again at once: %v", got[0])
	}
}

// Who is kept out has an end: past maxOut the first put out may come back,
// and the room keeps the levels of so many persons at most.
func TestKeptOutHasAnEnd(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	var first string
	for i := range maxOut + 2 {
		person := fmt.Sprintf("%032d", i)
		p, _ := enter(t, s, a.code, "", person, fmt.Sprint("x", i))
		a.say(`{"t":"kick","id":"` + p.me + `"}`)
		p.until("out", func(v *view) bool { return v.T == "error" && v.Code == "out" })
		p.conn.CloseNow()
		if i == 0 {
			first = person
		}
	}
	r := h.find(a.code)
	r.mu.Lock()
	kept, out := len(r.kicked), len(r.out)
	r.mu.Unlock()
	if kept != maxOut || out != 2*maxOut {
		t.Errorf("%d put out, %d keys kept out", kept, out)
	}
	if _, v := enter(t, s, a.code, "", first, "x0"); v.T != "joined" {
		t.Errorf("the first put out: %s %s", v.T, v.Code)
	}
	if _, v := enter(t, s, a.code, "", fmt.Sprintf("%032d", maxOut+1), "x"); v.Code != "out" {
		t.Errorf("the last put out: %s %s", v.T, v.Code)
	}
	// Levels: of who is here, and of others only as far as there is room.
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range 3 * maxLevels {
		r.level(fmt.Sprintf("p%d", i), 1.1)
	}
	r.level(jaap, 0.9)
	if len(r.adjP) > maxLevels || r.adjP[jaap] != 0.9 {
		t.Errorf("%d levels kept, Jaap's %v", len(r.adjP), r.adjP[jaap])
	}
}

// dialFrom: a phone behind our own proxy, at this address.
func dialFrom(t *testing.T, s *httptest.Server, ip string) *phone {
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/ws",
		&websocket.DialOptions{HTTPHeader: http.Header{"X-Forwarded-For": {ip}}})
	if err != nil {
		t.Fatal(err)
	}
	c.SetReadLimit(1 << 20)
	t.Cleanup(func() { c.CloseNow() })
	return &phone{t: t, conn: c}
}

// The limits count an IPv6 address by its /64, which is one home's, and
// clubs named from an IPv4 /24 or an IPv6 /48 together, as a home or a
// hoster may have a /56 or a /48 whole: taking a new address or /64 for
// each try does not get round them. Nor do wrong codes from many /64s of
// one /48. Wrong codes of addresses that went are let go.
func TestLimitsCountTheNetwork(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	name := func(ip, club string) string {
		p := dialFrom(t, s, ip)
		p.say(`{"t":"join","person":"` + jaap + `","rider":{"name":"Jaap"}}`)
		p.until("joined", func(v *view) bool { return v.T == "joined" })
		p.say(`{"t":"club","code":"` + club + `"}`)
		v := p.until("a club", func(v *view) bool { return v.T == "no" || v.Room.Club != "" })
		p.conn.CloseNow()
		return v.Code
	}
	for i := range clubsIP {
		if no := name(fmt.Sprintf("2001:db8::%d", i+1), fmt.Sprintf("six-club-%d", i)); no != "" {
			t.Fatalf("club %d: %s", i, no)
		}
		if no := name(fmt.Sprintf("198.51.100.%d", i+1), fmt.Sprintf("four-club-%d", i)); no != "" {
			t.Fatalf("club %d: %s", i, no)
		}
	}
	h.mu.Lock()
	by := h.namers["six-club-0"] + " " + h.namers["four-club-0"]
	h.mu.Unlock()
	if by != "2001:db8::/48 198.51.100.0/24" {
		t.Errorf("clubs named from %s: no more than the network is kept", by)
	}
	if no := name("2001:db8::99", "six-club-more"); no != "clubs" {
		t.Errorf("one more from the /64: %q", no)
	}
	if no := name("198.51.100.200", "four-club-more"); no != "clubs" {
		t.Errorf("one more from the /24: %q", no)
	}
	for i, ip := range []string{"2001:db8:0:1::1", "2001:db8:0:ff::1", "2001:db8:0:ffff::1"} {
		if no := name(ip, fmt.Sprint("same-home-", i)); no != "clubs" {
			t.Errorf("from %s, of the same /56 or /48: %q", ip, no)
		}
	}
	if no := name("2001:db8:1::1", "next-door"); no != "" {
		t.Errorf("from the next /48: %q", no)
	}
	wrong := func(ip string) string {
		p := dialFrom(t, s, ip)
		p.say(`{"t":"join","code":"ZZZZ","person":"` + jaap + `","rider":{"name":"Jaap"}}`)
		v := p.until("an error", func(v *view) bool { return v.T == "error" })
		p.conn.CloseNow()
		return v.Code
	}
	// Wrong codes: as many from many addresses of one /64 are guessing.
	for i := range maxMisses {
		wrong(fmt.Sprintf("2001:db8:0:2::%x", i+1))
	}
	if no := wrong("2001:db8:0:2::ffff"); no != "slow" {
		t.Errorf("the next try of that /64: %s", no)
	}
	// ... and from many /64s of one /48, a few more.
	for i := range wideMisses {
		if no := wrong(fmt.Sprintf("2001:db8:5:%x::1", i+1)); no != "unknown" {
			t.Fatalf("try %d of the /48: %s", i, no)
		}
	}
	if no := wrong("2001:db8:5:ffff::1"); no != "slow" {
		t.Errorf("the next try of that /48: %s", no)
	}
	if no := wrong("2001:db8:6::1"); no != "unknown" {
		t.Errorf("from the next /48: %s", no)
	}
	h.mu.Lock()
	for i := range 1000 {
		h.misses[fmt.Sprint("192.0.2.", i)] = []time.Time{time.Now().Add(-missesPer - time.Second)}
	}
	h.mu.Unlock()
	h.missed("203.0.113.1")
	h.tidy(time.Now()) // once a minute, also when nobody misses
	h.mu.Lock()
	defer h.mu.Unlock()
	stale := 0
	for k := range h.misses {
		if strings.HasPrefix(k, "192.0.2.") {
			stale++
		}
	}
	if stale > 0 || len(h.misses["2001:db8:0:2::/64"]) != maxMisses || len(h.misses["2001:db8:5::/48"]) != wideMisses || len(h.misses["203.0.113.1"]) != 1 {
		t.Errorf("%d addresses with wrong codes kept, %d gone", len(h.misses), stale)
	}
}

// What a room hears from the room it follows is that room's: a locked one
// is followed by none anew, by maxTrail at most, and its own host or coach
// lets one go, which may not follow it again this time.
func TestFollowingIsTheLeadersToAllow(t *testing.T) {
	s, _ := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	x, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"lock"}`)
	a.until("locked", func(v *view) bool { return v.Room.Locked })
	b, _ := enter(t, s, "", "", bram, "Bram")
	b.say(`{"t":"follow","code":"` + a.code + `"}`)
	if v := b.until("no", func(v *view) bool { return v.T == "no" }); v.Code != "locked" {
		t.Errorf("following a locked room: %s", v.Code)
	}
	a.say(`{"t":"unlock"}`)
	a.until("open", func(v *view) bool { return !v.Room.Locked })
	var ps []*phone
	for i := range maxTrail + 1 {
		p := dialFrom(t, s, fmt.Sprint("198.51.100.", i+1)) // each in a hall of its own
		p.say(`{"t":"join","person":"` + fmt.Sprintf("%032d", i) + `","rider":{"name":"host` + fmt.Sprint(i) + `"}}`)
		p.until("joined", func(v *view) bool { return v.T == "joined" })
		p.say(`{"t":"follow","code":"` + a.code + `"}`)
		v := p.until("an answer", func(v *view) bool { return v.T == "no" || v.Room.Follows != "" })
		if i < maxTrail && v.Room.Follows != a.code || i == maxTrail && v.Code != "full" {
			t.Errorf("room %d: %s %s", i, v.T, v.Code)
		}
		ps = append(ps, p)
	}
	v := a.until("the trail", func(v *view) bool { return len(v.Room.Trail) == maxTrail })
	id := ""
	for _, tr := range v.Room.Trail {
		if tr.Host == "host0" {
			id = tr.ID
		}
	}
	x.say(`{"t":"drop","id":"` + id + `"}`) // not hers
	x.said()
	a.say(`{"t":"drop","id":"` + id + `"}`)
	ps[0].until("let go", func(v *view) bool { return v.T == "no" && v.Code == "dropped" })
	ps[0].until("its own way", func(v *view) bool { return v.T == "room" && v.Room.Follows == "" })
	if v := a.until("three", func(v *view) bool { return len(v.Room.Trail) == maxTrail-1 }); slices.ContainsFunc(v.Room.Trail, func(t trailer) bool { return t.Host == "host0" }) {
		t.Errorf("trail %+v", v.Room.Trail)
	}
	ps[0].say(`{"t":"follow","code":"` + a.code + `"}`)
	if v := ps[0].until("no", func(v *view) bool { return v.T == "no" }); v.Code != "refused" {
		t.Errorf("again: %s", v.Code)
	}
}

// A group that explores: who leads, and nobody else, changes the road ahead; the list is the same for all, for who comes in later and for a
// room that rides along, never goes back, and is a ride's own. Nonsense is not in it.
func TestExploringTogether(t *testing.T) {
	s, h := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	o, _ := enter(t, s, "", "", lotte, "Lotte")
	o.say(`{"t":"follow","code":"` + a.code + `"}`)
	o.until("following", func(v *view) bool { return v.Room.Follows != "" })
	a.say(`{"t":"plan","plan":{"mode":"explore","route":"huez","from":{"lat":52.1234,"lon":5.4321}}}`)
	a.say(`{"t":"way","ride":1,"way":{"d":5,"to":"left"}}`) // before the ride
	a.say(`{"t":"start"}`)
	if v := a.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" }); v.Room.Way != nil {
		t.Errorf("way %+v", v.Room.Way)
	}
	b.say(`{"t":"way","ride":1,"way":{"d":100,"to":"right"}}`)
	b.said()
	o.say(`{"t":"way","ride":1,"way":{"d":100,"to":"right"}}`)
	o.said()
	for _, w := range []string{`{"d":300,"to":"left"}`, `{"d":250,"land":[0,-1]}`, `{"d":310,"to":"back"}`, `{"d":-1,"to":"on"}`, `{"d":320,"to":"on","land":[1,1]}`, `{"d":330,"land":[5000,0]}`, `{"d":340}`, `null`, `{"d":350,"to":"on"}`} {
		a.say(`{"t":"way","ride":1,"way":` + w + `}`)
	}
	a.say(`{"t":"way","ride":0,"way":{"d":400,"to":"left"}}`) // another ride's
	a.said()
	want := []bend{{D: 300, To: "left"}, {D: 300, Land: &[2]int{0, -1}}, {D: 350, To: "on"}}
	whole := func(v *view) bool { return len(v.Room.Way) == len(want) }
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	for _, p := range []*phone{b, o, c} {
		if v := p.until("the way", whole); !reflect.DeepEqual(v.Room.Way, want) {
			t.Errorf("way %+v", v.Room.Way)
		}
	}
	// The coach leads once there is one.
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	b.until("the role", func(v *view) bool { return v.Room.Coach == b.me })
	b.say(`{"t":"way","ride":1,"way":{"d":500,"to":"right"}}`)
	a.until("her turn", func(v *view) bool { return len(v.Room.Way) == 4 })
	// The game log says that it starts at a place, not where; and the list of open rides that it explores.
	r := h.find(a.code)
	r.mu.Lock()
	if x := r.opts(); x["mode"] != "explore" || x["route"] != "place" || x["from"] != nil || len(x) != 3 {
		t.Errorf("opts %v", x)
	}
	r.open, r.named = true, "Alpe"
	r.mu.Unlock()
	if e := r.listed(); e["explore"] != true || e["route"] != nil {
		t.Errorf("listed %v", e)
	}
	a.say(`{"t":"stop"}`)
	a.say(`{"t":"start"}`)
	a.until("a new ride", func(v *view) bool { return v.Room.Ride == 2 && v.Room.Way == nil })
}
