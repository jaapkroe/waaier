package main

import (
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// again: the server that starts after one that stopped with this file, as main does both.
func again(t *testing.T, h *hub, file string, set ...func(*config)) (*httptest.Server, *hub) {
	t.Helper()
	h.saveRooms(time.Now())
	h.saveClubs()
	s, h := serve(t, append(set, staying(file))...)
	h.loadRooms(time.Now())
	return s, h
}

func staying(file string) func(*config) { return func(c *config) { c.RoomsFile = file } }

// A ride goes on over a restart: the same room, ride, plan, route, clock and
// levels, and each rider comes back with their key to the place they had, or
// from a new tab by who they are. The file says nothing of addresses and heart
// rates, is the server's alone, and is gone once read.
func TestARideOutlivesARestart(t *testing.T) {
	file := filepath.Join(t.TempDir(), "rooms.json")
	s, h := serve(t, staying(file))
	a := join(t, s, "", "", "Jaap") // an older app: its place alone says who it is
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.say(`{"t":"plan","plan":{"mode":"workout","route":"gpx"}}`)
	a.say(`{"t":"route","route":{"name":"Dijkje","d":[0,100]}}`)
	c.say(`{"t":"me","rider":{"name":"Bram","ftp":250,"maxhr":185,"beat":164,"hzones":[110,125,140,160]}}`)
	b.until("how his heart usually beats", func(v *view) bool { r := v.rider(c.me); return r != nil && r.Beat == 164 })
	a.say(`{"t":"lock"}`)
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	b.say(`{"t":"clock","op":"level","x":1.1}`)
	b.say(`{"t":"clock","op":"adj","id":"` + c.me + `","x":0.9}`)
	c.say(`{"t":"time","id":"k1","x":300}`)
	c.say(`{"t":"pos","p":[1234,9,200,90,140,1,0]}`)
	c.said()
	b.said()
	was := b.until("the state", func(v *view) bool { return v.T == "room" && v.rider(c.me).Times["k1"] == 300 }).Room

	h.saveRooms(time.Now())
	in := read(t, file)
	for _, no := range []string{sanne, bram, "127.0.0", `"maxhr":185`, `"beat"`, `"hzones"`, `"hr":1`} {
		if strings.Contains(in, no) {
			t.Errorf("%q in the file:\n%s", no, in)
		}
	}
	if i, err := os.Stat(file); err != nil || i.Mode().Perm() != 0o600 {
		t.Errorf("the file: %v %v", i, err)
	}
	s, h = again(t, h, file)
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Errorf("the file is still there: %v", err)
	}

	b2, _ := enter(t, s, a.code, b.key, sanne, "Sanne")
	if v := b2.until("the route", func(v *view) bool { return v.T == "route" }); string(v.Route) != `{"name":"Dijkje","d":[0,100]}` {
		t.Errorf("route %s", v.Route)
	}
	c2, _ := enter(t, s, a.code, "", bram, "Bram") // a new tab
	a2 := join(t, s, a.code, a.key, "Jaap")
	if a2.me != a.me || b2.me != b.me || c2.me != c.me {
		t.Errorf("places %s %s %s, were %s %s %s", a2.me, b2.me, c2.me, a.me, b.me, c.me)
	}
	v := b2.until("everyone", func(v *view) bool { return v.on(a.me) && v.on(b.me) && v.on(c.me) })
	n := v.Room
	if n.Phase != "ride" || n.Ride != was.Ride || n.Host != a.me || n.Coach != b.me || !n.Locked || string(n.Plan) != string(was.Plan) ||
		n.Clock.At != was.Clock.At || !n.Clock.Run || n.Clock.Level != 1.1 || n.Clock.Adj[c.me] != 0.9 || v.rider(c.me).Times["k1"] != 300 {
		t.Errorf("room %+v\nwas %+v", n, was)
	}
	if _, v := enter(t, s, a.code, "", lotte, "Lotte"); v.Code != "locked" {
		t.Errorf("a stranger in a locked room: %+v", v)
	}
	// They hear each other on the road, and the coach still leads.
	c2.say(`{"t":"pos","p":[1300,9,200,90,140,1,0]}`)
	a2.until("where Bram is", func(v *view) bool { return v.T == "pack" && len(v.R) == 1 && v.R[0][0] == c.me })
	b2.say(`{"t":"clock","op":"pause"}`)
	a2.until("the pause", func(v *view) bool { return v.T == "room" && !v.Room.Clock.Run })
	// Who does not come back is let go, as anyone away.
	c2.conn.CloseNow()
	soon(t, "away", func() bool { r := h.find(a.code); r.mu.Lock(); defer r.mu.Unlock(); return !r.byID(c.me).On })
	away(h, a.code, c.me, forgetRide+time.Second)
	a2.until("without Bram", func(v *view) bool { return v.T == "room" && !v.has(c.me) })
}

// Clubs, of CLUBS and made in the app, ride on too, under the code and the
// name their riders know, and one room goes on following another, in the
// same ride: not a new one, that would clear everyone's times.
func TestClubsAndFollowersRideOn(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "rooms.json")
	set := []func(*config){staying(file), func(c *config) {
		c.Clubs, c.ClubsFile = clubs("dinsdagteam"), filepath.Join(dir, "clubs.jsonl")
	}}
	s, h := serve(t, set...)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"club","code":"wtc-de-waaier"}`)
	a.said()
	b, _ := enter(t, s, "dinsdagteam", "", sanne, "Sanne")
	code := b.until("its code", func(v *view) bool { return v.T == "room" }).Room.Code
	o, _ := enter(t, s, "", "", lotte, "Lotte")
	o.say(`{"t":"follow","code":"wtc-de-waaier"}`)
	o.until("following", func(v *view) bool { return v.Room.Follows != "" })
	a.say(`{"t":"start"}`)
	a.said()
	b.say(`{"t":"start"}`)
	b.said()
	ride := o.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" }).Room.Ride
	o.say(`{"t":"time","id":"k1","x":200}`)
	o.said()

	s, h = again(t, h, file, set...)
	if r := h.find("dinsdagteam"); r == nil || r.code != code || h.find(code) != r || !r.fixed || h.clubs != 2 {
		t.Fatalf("the club of CLUBS: %+v, %d clubs", r, h.clubs)
	}
	b2, _ := enter(t, s, code, b.key, sanne, "Sanne")
	b2.until("its ride", func(v *view) bool { return v.Room.Phase == "ride" && v.Room.Club == "dinsdagteam" })
	a2, _ := enter(t, s, "wtc-de-waaier", a.key, jaap, "Jaap")
	o2, _ := enter(t, s, o.code, o.key, lotte, "Lotte")
	time.Sleep(3 * tick)
	a2.say(`{"t":"clock","op":"level","x":1.2}`)
	if v := o2.until("the level", func(v *view) bool { return v.Room.Clock.Level == 1.2 }); v.Room.Ride != ride || v.rider(o.me).Times["k1"] != 200 || v.Room.Follows != "wtc-de-waaier" {
		t.Errorf("following: ride %d, was %d: %+v", v.Room.Ride, ride, v.Room)
	}
	a2.say(`{"t":"stop"}`)
	o2.until("the lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
}

// Without a file, with one that is no such file, or an old one, the server
// starts as ever; and an empty room is not kept.
func TestNoRoomsToBringBack(t *testing.T) {
	file := filepath.Join(t.TempDir(), "rooms.json")
	s, h := serve(t, staying(file))
	h.loadRooms(time.Now())
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"leave"}`)
	a.said()
	h.saveRooms(time.Now())
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Errorf("a file for nobody: %v", err)
	}
	b, _ := enter(t, s, "", "", jaap, "Jaap")
	h.saveRooms(time.Now().Add(-forgetRide - time.Minute))
	for _, in := range []string{read(t, file), "{", `{"at":"` + time.Now().Format(time.RFC3339) + `","rooms":[7,{"code":"x"},{"code":"ABCD","plan":7}]}`} {
		if err := os.WriteFile(file, []byte(in), 0o600); err != nil {
			t.Fatal(err)
		}
		_, h := serve(t, staying(file))
		h.loadRooms(time.Now())
		if len(h.rooms) != 0 || h.find(b.code) != nil {
			t.Errorf("rooms %v of %s", h.rooms, in)
		}
		if _, err := os.Stat(file); !os.IsNotExist(err) {
			t.Errorf("the file is still there: %v", err)
		}
	}
	_, h = serve(t)
	h.saveRooms(time.Now()) // none set
	h.loadRooms(time.Now())
}

// In the game log a ride over a restart is two: one that ends as the server
// stops, and one from when the first comes back, with whoever does.
func TestTheGameLogOverARestart(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "rooms.json")
	s, h := serve(t, staying(file))
	h.games = newGameLog(filepath.Join(dir, "log"))
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"start"}`)
	a.said()
	r := h.find(a.code)
	r.mu.Lock()
	r.clock.At = time.Now().UnixMilli()
	r.mu.Unlock()
	soon(t, "its record", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.logged })
	for _, m := range []int{0, 500} {
		a.say(fmt.Sprintf(`{"t":"pos","p":[%d,9,200,90,140,1,0]}`, m))
	}
	a.said()
	h.saveRooms(time.Now())
	h.games.close()

	s, h = serve(t, staying(file))
	h.games = newGameLog(filepath.Join(dir, "log"))
	h.loadRooms(time.Now())
	r = h.find(a.code)
	time.Sleep(2 * tick)
	r.mu.Lock()
	if r.match != "" {
		t.Error("a ride in the log with nobody there")
	}
	r.mu.Unlock()
	enter(t, s, a.code, a.key, jaap, "Jaap")
	soon(t, "its record", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.logged })
	h.games.close()
	files, _ := filepath.Glob(filepath.Join(dir, "log", "*.jsonl"))
	log := ""
	for _, f := range files {
		log += read(t, f)
	}
	if strings.Count(log, `"t":"match"`) != 2 || strings.Count(log, `"t":"end"`) != 1 || !strings.Contains(log, `"total":[500]`) || strings.Contains(log, `"players":[]`) {
		t.Errorf("the log:\n%s", log)
	}
}
