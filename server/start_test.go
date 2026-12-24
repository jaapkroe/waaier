package main

import (
	"fmt"
	"net/http/httptest"
	"testing"
	"time"
)

// left is how long until the ride of a room begins, as its clock says now; long for what says nothing of it.
func left(v *view) time.Duration {
	if v.T != "room" {
		return time.Hour
	}
	return time.Until(time.UnixMilli(v.Room.Clock.At)).Round(time.Second)
}

func there(p *phone, ride int) { p.say(fmt.Sprintf(`{"t":"there","ride":%d}`, ride)) }

// three: a room with Jaap, its host, Sanne and Bram, whose ride he started.
func three(t *testing.T, s *httptest.Server) (a, b, c *phone) {
	a, _ = enter(t, s, "", "", jaap, "Jaap")
	b, _ = enter(t, s, a.code, "", sanne, "Sanne")
	c, _ = enter(t, s, a.code, "", bram, "Bram")
	a.say(`{"t":"start"}`)
	if v := a.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" }); left(v) != waitMost+countdown {
		t.Errorf("it begins in %v at most", left(v))
	}
	return a, b, c
}

// A ride begins once everyone who is here to ride can (there), five seconds
// after the last of them; and at the latest a minute after the start, and
// those five seconds.
func TestStartWaitsForEveryone(t *testing.T) {
	s, _ := serve(t)
	a, b, c := three(t, s)
	there(a, 1)
	there(b, 0) // of another ride: does not count
	there(c, 1)
	if v := b.until("two there", func(v *view) bool {
		return v.Room.Phase == "ride" && v.rider(a.me).There && v.rider(c.me).There
	}); v.rider(b.me).There || left(v) < waitMost {
		t.Errorf("there %v, begins in %v", v.rider(b.me).There, left(v))
	}
	time.Sleep(2 * tick)
	there(b, 1)
	v := a.until("the countdown", func(v *view) bool { return v.Room.Phase == "ride" && left(v) <= countdown })
	if !v.rider(b.me).There || left(v) != countdown {
		t.Errorf("there %v, begins in %v", v.rider(b.me).There, left(v))
	}
	// Who comes in now is not waited for: the clock stays as it is. The next ride waits for everyone anew.
	d, _ := enter(t, s, a.code, "", lotte, "Lotte")
	if x := d.until("the room", func(v *view) bool { return v.T == "room" }); x.Room.Clock.At != v.Room.Clock.At {
		t.Error("another start for who came in")
	}
	a.say(`{"t":"stop"}`)
	a.say(`{"t":"start"}`)
	if v := a.until("the next ride", func(v *view) bool { return v.Room.Ride == 2 }); v.rider(a.me).There || left(v) != waitMost+countdown {
		t.Errorf("there %v, begins in %v", v.rider(a.me).There, left(v))
	}
}

// Who drops out or only watches is not waited for; who comes back is,
// as their phone makes the road anew. The host's second start waits for
// nobody any more, and is his alone to give; the coach's knobs begin no ride.
func TestStartWithoutWho(t *testing.T) {
	s, _ := serve(t)
	a, b, c := three(t, s)
	there(a, 1)
	there(b, 1)
	b.until("b there", func(v *view) bool { return v.Room.Phase == "ride" && v.rider(b.me).There })
	b.conn.CloseNow()
	b, _ = enter(t, s, a.code, b.key, sanne, "Sanne")
	if v := a.until("back", func(v *view) bool { return v.Room.Phase == "ride" && v.rider(b.me).On && !v.rider(b.me).There }); left(v) < waitMost-5*time.Second {
		t.Errorf("begins in %v without who came back", left(v))
	}
	a.say(`{"t":"clock","op":"pause"}`)
	a.say(`{"t":"clock","op":"seek","x":30}`)
	a.say(`{"t":"clock","op":"run"}`)
	if v := a.until("his clock", func(v *view) bool { return v.Room.Clock.Pos == 30 && v.Room.Clock.Run }); left(v) < waitMost-5*time.Second {
		t.Errorf("begins in %v by the coach's knobs", left(v))
	}
	b.say(`{"t":"me","rider":{"name":"Sanne","watch":true}}`)
	c.conn.CloseNow()
	if v := a.until("the countdown", func(v *view) bool { return left(v) <= countdown }); v.rider(c.me).There || v.rider(b.me).There {
		t.Errorf("%+v", v.Room.Riders)
	}
	// Again: the host has had enough of it.
	a.say(`{"t":"stop"}`)
	a.say(`{"t":"start"}`)
	a.until("it waits", func(v *view) bool { return v.Room.Ride == 2 && left(v) > waitMost })
	b.say(`{"t":"start","ride":2}`)
	b.said()
	a.say(`{"t":"start"}`) // the lobby's button tapped twice
	a.say(`{"t":"chat","text":"?"}`)
	a.say(`{"t":"clock","op":"level","x":1.1}`)
	if v := a.until("the level", func(v *view) bool { return v.Room.Clock.Level == 1.1 }); left(v) < waitMost {
		t.Errorf("begun by Sanne, or by a second tap: in %v", left(v))
	}
	a.say(`{"t":"start","ride":2}`)
	v := a.until("now", func(v *view) bool { return left(v) <= countdown })
	if v.Room.Ride != 2 {
		t.Errorf("ride %d", v.Room.Ride)
	}
	// Once more in the countdown: it goes on as it was.
	time.Sleep(20 * time.Millisecond)
	a.say(`{"t":"start","ride":2}`)
	a.say(`{"t":"clock","op":"level","x":1.2}`)
	if x := a.until("the level", func(v *view) bool { return v.Room.Clock.Level == 1.2 }); x.Room.Clock.At != v.Room.Clock.At {
		t.Error("the countdown began again")
	}
}

// Two rooms on one clock: the one that leads waits for those of the other
// too, and says how many; not for a room everyone has gone from. The ride
// is in the log once it begins, in both.
func TestStartOfLinkedGroups(t *testing.T) {
	s, h := serve(t)
	h.games = startGameLog(t.TempDir(), time.Now)
	t.Cleanup(h.games.close)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	b.say(`{"t":"follow","code":"` + a.code + `"}`)
	a.until("the trail", func(v *view) bool { return len(v.Room.Trail) == 1 })
	a.say(`{"t":"start"}`)
	a.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	there(a, 1)
	if v := a.until("one to wait for, there", func(v *view) bool {
		return v.Room.Phase == "ride" && v.rider(a.me).There && v.Room.Trail[0].Ride == 1
	}); v.Room.Trail[0].Loads != 1 || left(v) < waitMost {
		t.Errorf("trail %+v, begins in %v", v.Room.Trail, left(v))
	}
	time.Sleep(2 * tick)
	vb := b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	there(b, vb.Room.Ride)
	va := a.until("the countdown", func(v *view) bool { return left(v) <= countdown })
	if vb = b.until("the countdown", func(v *view) bool { return left(v) <= countdown }); va.Room.Clock.At != vb.Room.Clock.At || va.Room.Trail[0].Loads != 0 {
		t.Errorf("two starts: %d, %d; %+v", va.Room.Clock.At, vb.Room.Clock.At, va.Room.Trail)
	}
	// In the log as it begins, not before.
	for _, code := range []string{a.code, b.code} {
		r := h.find(code)
		r.mu.Lock()
		at := time.UnixMilli(r.clock.At)
		if r.listMatch(at.Add(-10 * time.Millisecond)); r.logged || r.match == "" {
			t.Errorf("%s: in the log before it began", code)
		}
		if r.listMatch(at); !r.logged {
			t.Errorf("%s: not in the log", code)
		}
		r.mu.Unlock()
	}
	// The next one, with nobody left in the other room.
	a.say(`{"t":"stop"}`)
	a.say(`{"t":"start"}`)
	a.until("the next ride", func(v *view) bool { return v.Room.Ride == 2 && v.Room.Trail[0].Ride == 2 })
	b.conn.CloseNow()
	there(a, 2)
	if v := a.until("the countdown", func(v *view) bool { return left(v) <= countdown }); v.Room.Trail[0].Riders != 0 {
		t.Errorf("trail %+v", v.Room.Trail)
	}
}

// A ride stands and starts behind the line of a loop: at metres under 0.
func TestStartBehindTheLine(t *testing.T) {
	r := newRoom(newHub(config{}), "ABCD")
	x := &rider{On: true, person: "x"}
	r.riders = []*rider{x}
	r.match, r.logged = "m", true
	r.sit(x, time.Now())
	for _, d := range []float64{-5, -4, 1200} {
		x.pos, x.posAt = []float64{d}, time.Now()
		r.moves(x)
	}
	if got := x.st.ridden(); got != 1205 {
		t.Errorf("rode %d m", got)
	}
}
