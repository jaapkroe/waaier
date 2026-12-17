package main

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// The relays that need no more than a key of the right form, Strava's
// tokens with an app's secret and intervals.icu, are asked only so often
// from one address: then a 429, and the host is not asked.
func TestRelaysAreCounted(t *testing.T) {
	asked := 0
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		w.WriteHeader(401)
	}))
	defer fake.Close()
	from := "198.51.100.7"
	who := func(*http.Request) string { return from }
	st := newStrava()
	st.base, st.who = fake.URL, who
	iv := &intervals{base: fake.URL, who: who}
	mux := http.NewServeMux()
	st.routes(mux)
	iv.routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	refresh := func() int {
		res, err := http.Post(s.URL+"/api/strava/refresh", "application/json", strings.NewReader(`{"client":"1","secret":"`+strings.Repeat("5e", 20)+`","refresh":"`+strings.Repeat("0f", 20)+`"}`))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	check := func() int {
		req, _ := http.NewRequest("GET", s.URL+"/api/intervals/check", nil)
		req.Header.Set("X-Athlete", "i1")
		req.Header.Set("X-API-Key", "abcdefghijklmnopqrstuvwx")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	for _, ask := range []func() int{refresh, check} {
		from, asked = "198.51.100.7", 0
		for i := range int(st.ask.burst) {
			if n := ask(); n != 401 {
				t.Fatalf("request %d: %d", i, n)
			}
		}
		if n := ask(); n != 429 || asked != int(st.ask.burst) {
			t.Errorf("past the burst: %d, the host asked %d times", n, asked)
		}
		from = "198.51.100.8"
		if n := ask(); n != 401 {
			t.Errorf("another address: %d", n)
		}
	}
	// What an address may still ask is kept until it has all again: 2
	// minutes at most, as docs/privacy.md says.
	for _, l := range []*limit{st.ask, iv.ask} {
		if l.tidy(time.Now().Add(time.Minute)); len(l.left) != 2 {
			t.Errorf("a minute on, %d addresses kept", len(l.left))
		}
		if l.tidy(time.Now().Add(2*time.Minute + time.Second)); len(l.left) != 0 {
			t.Errorf("2 minutes on, kept: %v", l.left)
		}
	}
}

// Websockets are counted by the address (an IPv6 /64), its /56 and /48,
// and of everyone: a home or a hoster with many /64s does not fill the
// server's memory.
func TestConnectionsCountTheNetwork(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	dial := func(ip string) int {
		c, res, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/ws",
			&websocket.DialOptions{HTTPHeader: http.Header{"X-Forwarded-For": {ip}}})
		if err == nil {
			t.Cleanup(func() { c.CloseNow() })
			return 101
		}
		return res.StatusCode
	}
	set := func(k string, n int) {
		h.mu.Lock()
		h.conns[k] = n
		h.mu.Unlock()
	}
	set("2001:db8:aa::/56", homeConns)
	if n := dial("2001:db8:aa:1::1"); n != 429 {
		t.Errorf("a full /56: %d", n)
	}
	set("2001:db8:bb::/48", wideConns)
	if n := dial("2001:db8:bb:100::1"); n != 429 {
		t.Errorf("a full /48: %d", n)
	}
	if n := dial("2001:db8:cc:1::1"); n != 101 {
		t.Errorf("another network: %d", n)
	}
	set("", maxConns)
	if n := dial("198.51.100.9"); n != 429 {
		t.Errorf("past everyone's: %d", n)
	}
	h.mu.Lock()
	if h.conns["2001:db8:cc::/48"] != 1 || h.conns["2001:db8:cc:1::/64"] != 1 || h.conns["2001:db8:cc::/56"] != 1 {
		t.Errorf("counted %v", h.conns)
	}
	h.mu.Unlock()
}

// A large message, a route, is read only while those of everyone have
// room; a small one always.
func TestLargeMessagesHaveRoom(t *testing.T) {
	s, h := serve(t)
	h.mu.Lock()
	h.big = bigBytes - maxMessage + 1
	h.mu.Unlock()
	p := dial(t, s)
	p.say(`{"t":"join","person":"` + jaap + `","rider":{"name":"Jaap"}}`)
	p.until("joined", func(v *view) bool { return v.T == "joined" })
	p.say(`{"t":"chat","text":"` + strings.Repeat("x", smallMsg) + `"}`)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for {
		if _, _, err := p.conn.Read(ctx); err != nil {
			if ctx.Err() != nil {
				t.Fatal("a large message without room is read")
			}
			break
		}
	}
	h.mu.Lock()
	h.big = 0
	h.mu.Unlock()
	q := dial(t, s)
	q.say(`{"t":"join","person":"` + sanne + `","rider":{"name":"Sanne"}}`)
	q.until("joined", func(v *view) bool { return v.T == "joined" })
	q.say(`{"t":"chat","text":"hoi` + strings.Repeat(" ", smallMsg) + `"}`)
	q.until("the chat", func(v *view) bool { return v.T == "chat" })
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.big != 0 {
		t.Errorf("%d bytes still counted", h.big)
	}
}

// Large messages are under way only so many of one address and of one
// network, and each must be whole in time: a few addresses that start them
// and never end them do not hold everyone's room, and a host's own route
// still goes through.
func TestLargeMessagesOfFew(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	h.bigFor = 3 * time.Second
	ctx := context.Background()
	// Starts a large message it never ends; what it returns closes when the
	// connection has ended.
	start := func(ip string) chan struct{} {
		p := dialFrom(t, s, ip)
		ended := make(chan struct{})
		go func() {
			defer close(ended)
			for {
				if _, _, err := p.conn.Read(ctx); err != nil {
					return
				}
			}
		}()
		w, err := p.conn.Writer(ctx, websocket.MessageText)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(`{"t":"route","route":{"x":"` + strings.Repeat("a", 20<<10)))
		// The frame goes, and is read: a pong, or the end.
		pctx, cancel := context.WithTimeout(ctx, time.Second)
		defer cancel()
		go func() {
			select {
			case <-ended:
				cancel()
			case <-pctx.Done():
			}
		}()
		p.conn.Ping(pctx)
		return ended
	}
	held := func(k string) int {
		h.mu.Lock()
		defer h.mu.Unlock()
		return h.bigBy[k]
	}
	for range bigIP + 2 {
		start("192.0.2.10")
	}
	soon(t, "the address's room taken", func() bool { return held("192.0.2.10") == bigIP })
	for i := range 3 * bigIP {
		start(fmt.Sprintf("192.0.2.%d", 20+i))
	}
	soon(t, "the network's", func() bool { return held("192.0.2.0/24") == bigWide })
	for range bigIP + 2 {
		start("2001:db8:aa:1::1")
		start("2001:db8:aa:2::1")
	}
	soon(t, "of IPv6: its /56", func() bool { return held("2001:db8:aa::/56") == bigIP && held("2001:db8:aa::/48") == bigIP })
	h.mu.Lock()
	if h.big != (bigWide+bigIP)*maxMessage {
		t.Errorf("%d held", h.big/maxMessage)
	}
	h.mu.Unlock()
	// A host elsewhere: its route goes through.
	route := func() string {
		p := dialFrom(t, s, "203.0.113.9")
		p.say(`{"t":"join","person":"` + strings.Repeat("h", 20) + `","rider":{"name":"Host"}}`)
		p.until("joined", func(v *view) bool { return v.T == "joined" })
		p.say(`{"t":"route","route":{"name":"mine","p":"` + strings.Repeat("b", 30<<10) + `"}}`)
		rctx, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		for {
			_, b, err := p.conn.Read(rctx)
			if err != nil {
				return err.Error()
			}
			if strings.Contains(string(b), "bbbbbbbbbbbbbbbb") {
				return "through"
			}
		}
	}
	if r := route(); r != "through" {
		t.Errorf("a host's route: %s", r)
	}
	// Not whole in time: the connections end, and the room is free again.
	for end := time.Now().Add(2 * h.bigFor); ; time.Sleep(50 * time.Millisecond) {
		h.mu.Lock()
		free := h.big == 0 && len(h.bigBy) == 0
		h.mu.Unlock()
		if free {
			break
		}
		if time.Now().After(end) {
			t.Fatal("the room is still held")
		}
	}
	select {
	case <-start("198.51.100.7"):
	case <-time.After(2 * h.bigFor):
		t.Error("a message not whole in time: the connection is still there")
	}
}

// An upload counts for its /56 and /48 too, and its file has to keep
// coming: one that stalls is answered at once, not after a minute.
func TestUploadsCountTheNetwork(t *testing.T) {
	defer func(s time.Duration) { upStart = s }(upStart)
	upStart = 300 * time.Millisecond
	key := "abcdefghijklmnopqrstuvwx"
	mux := http.NewServeMux()
	g := newGate(func(r *http.Request) string { return r.Header.Get("X-From") })
	(&intervals{base: "http://127.0.0.1:1", up: g}).routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	var conns []net.Conn
	defer func() {
		for _, c := range conns {
			c.Close()
		}
	}()
	answer := func(c net.Conn, wait time.Duration) string {
		c.SetReadDeadline(time.Now().Add(wait))
		b := make([]byte, 12)
		n, _ := io.ReadFull(c, b)
		return string(b[:n])
	}
	begin := func(from string) net.Conn {
		c, err := net.Dial("tcp", strings.TrimPrefix(s.URL, "http://"))
		if err != nil {
			t.Fatal(err)
		}
		conns = append(conns, c)
		fmt.Fprintf(c, "POST /api/intervals/upload?id=1 HTTP/1.1\r\nHost: x\r\nX-From: %s\r\nX-Athlete: i1\r\nX-API-Key: %s\r\nContent-Length: %d\r\n\r\n%s", from, key, maxFit, fakeFit)
		return c
	}
	t0 := time.Now()
	stalled := begin("2001:db8:1:1::1")
	if a := answer(stalled, 5*time.Second); a != "HTTP/1.1 400" || time.Since(t0) > 3*time.Second {
		t.Errorf("a stalled upload: %q after %v", a, time.Since(t0))
	}
	upStart = time.Minute
	under := func(n int) func() bool {
		return func() bool { g.mu.Lock(); defer g.mu.Unlock(); return g.n == n }
	}
	begin("2001:db8:1:1::1")
	begin("2001:db8:1:2::1")
	soon(t, "two of one /56", under(2))
	if a := answer(begin("2001:db8:1:3::1"), time.Second); a != "HTTP/1.1 429" {
		t.Errorf("a third of one /56: %q", a)
	}
	begin("2001:db8:1:100::1")
	begin("2001:db8:1:200::1")
	soon(t, "four of one /48", under(4))
	if a := answer(begin("2001:db8:1:300::1"), time.Second); a != "HTTP/1.1 429" {
		t.Errorf("a fifth of one /48: %q", a)
	}
	begin("2001:db8:2:1::1")
	soon(t, "another /48", under(5))
}

// Under a flood the state goes to everyone at most some 4 a second after
// its burst: the beat that sends a state left waiting spends from the same
// budget as changed.
func TestTheStateRateHolds(t *testing.T) {
	r := newRoom(newHub(config{}), "ABCD")
	c := &client{out: make(chan []byte, 4096), quit: func() {}}
	p := &rider{On: true, person: jaap, client: c}
	p.ID, p.Name = "a", "Jaap"
	r.riders, r.host, r.hostP = []*rider{p}, "a", jaap
	r.beat(time.Now())
	for len(c.out) > 0 {
		<-c.out
	}
	t0, beat := time.Now(), time.Now()
	for time.Since(t0) < 2*time.Second {
		r.mu.Lock()
		r.changed()
		r.mu.Unlock()
		if time.Since(beat) >= tick {
			beat = time.Now()
			r.beat(beat)
		}
		time.Sleep(time.Second / 30)
	}
	took := time.Since(t0)
	if most := stateBurst + int(took/tick) + 2; len(c.out) > most {
		t.Errorf("%d states in %v; at most %d", len(c.out), took, most)
	}
}

// After a burst, a change goes out with the next beat, not one later: the
// beat sends a state left waiting on credit.
func TestAChangeAfterABurstGoesWithTheNextBeat(t *testing.T) {
	r := newRoom(newHub(config{}), "ABCD")
	c := &client{out: make(chan []byte, 4096), quit: func() {}}
	p := &rider{On: true, person: jaap, client: c}
	p.ID, p.Name = "a", "Jaap"
	r.riders, r.host, r.hostP = []*rider{p}, "a", jaap
	r.beat(time.Now())
	r.mu.Lock()
	for range stateBurst + 1 { // the burst, and one change left waiting
		r.changed()
	}
	r.mu.Unlock()
	for len(c.out) > 0 {
		<-c.out
	}
	if !r.dirty {
		t.Fatal("the last change did not wait")
	}
	r.beat(time.Now().Add(tick / 4)) // the next beat, a quarter of the budget back
	if len(c.out) != 1 || r.dirty {
		t.Errorf("with the next beat: %d states, waiting %v", len(c.out), r.dirty)
	}
}

// An address refused that keeps asking gets nothing more for it: at one a
// second, asked each 1/16 s for 3 s, it has one at once and one each second
// after, four. Under a millisecond.
func TestLimitRefusedAsksAgain(t *testing.T) {
	l := &limit{burst: 1, every: time.Second, busy: 16, busyIP: 2}
	t0, got := time.Now(), 0
	for i := 0; i <= 48; i++ {
		if l.takeAt("192.0.2.1", t0.Add(time.Duration(i)*time.Second/16)) {
			got++
			l.done("192.0.2.1")
		}
	}
	if got != 4 {
		t.Errorf("%d let through, not 4", got)
	}
}

// One refused keeps nothing new: a network that has had its rides, asking
// from 1000 more addresses it has not asked from, keeps only what the four
// it let through left. Under ten milliseconds.
func TestLimitRefusedKeepsNothing(t *testing.T) {
	l := &limit{burst: 1, every: time.Hour, busy: 16, busyIP: 2, wide: true}
	for i := range 1004 {
		ip := fmt.Sprintf("2001:db8:5:%x::1", i) // its own /64, 256 to a /56
		if l.take(ip) {
			l.done(ip)
		}
	}
	if len(l.left) != 7 { // two /64s in each of two /56s, the two /56s, the /48
		t.Errorf("%d kept", len(l.left))
	}
}
