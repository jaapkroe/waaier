package main

import (
	"bufio"
	"cmp"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// records reads the game log of this month: every line starts with t,
// match and at, the match empty only of a block or a report in the lobby.
func records(t *testing.T, dir string) []map[string]any {
	t.Helper()
	f, err := os.Open(filepath.Join(dir, "games-"+time.Now().UTC().Format("2006-01")+".jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	start := regexp.MustCompile(`^\{"t":("(block|report)","match":""|"[a-z]+","match":"[0-9a-f]{16}"),"at":"[^"\\]+"`)
	var recs []map[string]any
	for sc := bufio.NewScanner(f); sc.Scan(); {
		if !start.Match(sc.Bytes()) {
			t.Errorf("a line that starts otherwise: %s", sc.Text())
		}
		var m map[string]any
		json.Unmarshal(sc.Bytes(), &m)
		recs = append(recs, m)
	}
	return recs
}

func kinds(recs []map[string]any) string {
	var out []string
	for _, r := range recs {
		out = append(out, r["t"].(string))
	}
	return strings.Join(out, " ")
}

// counted: the countdown is over, and the ride is in the log.
func counted(t *testing.T, h *hub, code string) {
	t.Helper()
	r := h.find(code)
	r.mu.Lock()
	r.clock.At = time.Now().UnixMilli()
	r.mu.Unlock()
	soon(t, "the match in the log", func() bool {
		r.mu.Lock()
		defer r.mu.Unlock()
		return r.logged
	})
}

// A ride of a group in the game log: the match with who ride and the plan,
// with the name of its route as routes.json has it and one of the app's
// own workouts by its Dutch name; a rider who comes in late on a seat of
// their own, and the end with how far each seat rode. Who watches, or turns
// to coaching from the side in the countdown, and a second screen, have no
// seat; who leaves and comes back in the ride has the same one.
func TestGameLog(t *testing.T) {
	s, h := serve(t)
	config := func() string {
		res, err := http.Get(s.URL + "/api/config")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return string(b)
	}
	if !strings.Contains(config(), `"games":false`) {
		t.Errorf("a log without -games: %s", config())
	}
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	h.known = func() known { return knownOf(os.DirFS("../web")) }
	if !strings.Contains(config(), `"games":true`) {
		t.Errorf("no log with -games: %s", config())
	}
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	x, _ := enter(t, s, a.code, "", bram, "Bram")
	w := dial(t, s)
	w.say(`{"t":"join","code":"` + a.code + `","person":"` + lotte + `","rider":{"name":"Lotte","watch":true}}`)
	w.until("joined", func(v *view) bool { return v.T == "joined" })
	a.say(`{"t":"mate"}`)
	key := a.until("a key", func(v *view) bool { return v.T == "mate" }).Key
	m := dial(t, s)
	m.say(`{"t":"join","code":"` + a.code + `","mate":"` + key + `"}`)
	m.until("joined", func(v *view) bool { return v.T == "joined" })
	a.say(`{"t":"plan","plan":{"mode":"workout","route":"groesbeek","even":true,"together":false,"workout":{"name":"Sweet spot 3×10","steps":[]}}}`)
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	x.say(`{"t":"me","rider":{"name":"Bram","watch":true}}`) // no trainer: from the side
	x.said()
	counted(t, h, a.code)
	a.say(`{"t":"pos","p":[10,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[5,0,0,0,0,0,0]}`)
	w.say(`{"t":"pos","p":[500,0,0,0,0,0,0]}`)
	m.say(`{"t":"pos","p":[900,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[95,0,0,0,0,0,0]}`)
	b.said()
	// Sanne leaves and comes back in a new place: her seat; Dirk comes late.
	b.say(`{"t":"leave"}`)
	b.said()
	b, _ = enter(t, s, a.code, "", sanne, "Sanne")
	b.say(`{"t":"pos","p":[200,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[230,0,0,0,0,0,0]}`)
	b.said()
	d, _ := enter(t, s, a.code, "", strings.Repeat("e", 32), "Dirk")
	d.say(`{"t":"pos","p":[40,0,0,0,0,0,0]}`)
	d.say(`{"t":"pos","p":[100,0,0,0,0,0,0]}`)
	d.said()
	a.say(`{"t":"pos","p":[150,0,0,0,0,0,0]}`)
	a.said()
	// Bram has a trainer after all: on a seat of his own from now.
	x.say(`{"t":"me","rider":{"name":"Bram"}}`)
	x.say(`{"t":"pos","p":[0,0,0,0,0,0,0]}`)
	x.say(`{"t":"pos","p":[25,0,0,0,0,0,0]}`)
	x.said()
	a.say(`{"t":"stop"}`)
	a.said()
	h.games.close()

	recs := records(t, dir)
	if kinds(recs) != "match seat seat end" {
		t.Fatalf("records %v", recs)
	}
	mr := recs[0]
	if mr["game"] != "waaier" || mr["room"] != a.code || mr["version"] != version {
		t.Errorf("match %v", mr)
	}
	opts, _ := json.Marshal(mr["opts"])
	if string(opts) != `{"even":true,"mode":"workout","route":"groesbeek","routeName":"Nijmegen en de Zevenheuvelen","together":false,"workout":"Sweetspot 3×10"}` {
		t.Errorf("opts %s", opts)
	}
	players, _ := json.Marshal(mr["players"])
	if string(players) != `[{"device":"Go-http-client/1.1","ip":"127.0.0.1","key":"`+hashed(jaap)+`","name":"Jaap","seat":0},{"device":"Go-http-client/1.1","ip":"127.0.0.1","key":"`+hashed(sanne)+`","name":"Sanne","seat":1}]` {
		t.Errorf("players %s", players)
	}
	if p := recs[1]["player"].(map[string]any); p["name"] != "Dirk" || p["seat"] != 2.0 {
		t.Errorf("seat %v", recs[1])
	}
	for _, r := range recs {
		if r["match"] != mr["match"] {
			t.Errorf("another match: %v", r)
		}
	}
	if p := recs[2]["player"].(map[string]any); p["name"] != "Bram" || p["seat"] != 3.0 {
		t.Errorf("seat %v", recs[2])
	}
	if total, _ := json.Marshal(recs[3]["total"]); string(total) != "[140,120,60,25]" || recs[3]["winner"] != 0.0 {
		t.Errorf("end %v", recs[3])
	}
}

// The server's game log opens with a start record, of no ride, with the
// version it runs: a reader knows what runs before anyone rides. Without a
// game log nothing is written.
func TestGameLogStart(t *testing.T) {
	dir := t.TempDir()
	newGameLog(dir).close()
	files, _ := filepath.Glob(filepath.Join(dir, "games-*.jsonl"))
	if len(files) != 1 {
		t.Fatalf("month files %v", files)
	}
	b, _ := os.ReadFile(files[0])
	want := regexp.MustCompile(`^\{"t":"start","match":"","at":"[^"]+","version":"` + regexp.QuoteMeta(version) + `"\}\n$`)
	if !want.Match(b) {
		t.Errorf("the log as the server starts: %q", b)
	}
	if g := newGameLog(""); g != nil {
		t.Errorf("a game log without -games")
	}
}

// A race: who was first over the line won, not who rode furthest. A place
// handed to another person (let) puts them on a seat of their own, from
// where it was; a ride stopped in its countdown was never in the log.
func TestGameLogRace(t *testing.T) {
	s, h := serve(t)
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"start"}`)
	a.say(`{"t":"stop"}`)
	a.said()
	a.say(`{"t":"start"}`)
	// The second start, not the first one's state still on its way.
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" && v.Room.Ride == 2 })
	counted(t, h, a.code)
	a.say(`{"t":"pos","p":[0,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[0,0,0,0,0,0,0]}`)
	a.say(`{"t":"pos","p":[1000,0,0,0,0,0,0]}`)
	a.say(`{"t":"time","id":"fin","x":101}`)
	b.say(`{"t":"pos","p":[1000,0,0,0,0,0,0]}`)
	b.say(`{"t":"time","id":"fin","x":100}`)
	b.said()
	a.say(`{"t":"pos","p":[1200,0,0,0,0,0,0]}`)
	a.said()
	// Sanne's phone dies; Lotte rides on in her place.
	b.conn.CloseNow()
	a.until("Sanne away", func(v *view) bool { return v.T == "room" && !v.on(b.me) })
	l, v := enter(t, s, a.code, "", lotte, "Lotte", `,"as":"`+b.me+`"`)
	if v.T != "wait" {
		t.Fatalf("ask: %s %s", v.T, v.Code)
	}
	a.until("asked", func(v *view) bool { return v.ask(b.me) == "Lotte" })
	a.say(`{"t":"let","id":"` + b.me + `","ok":true}`)
	seat := l.until("the place", func(v *view) bool { return v.T == "seat" })
	l.say(`{"t":"join","code":"` + seat.Code + `","key":"` + seat.Key + `","person":"` + lotte + `","rider":{"name":"Lotte"}}`)
	l.until("joined", func(v *view) bool { return v.T == "joined" })
	l.say(`{"t":"pos","p":[1000,0,0,0,0,0,0]}`)
	l.say(`{"t":"pos","p":[1050,0,0,0,0,0,0]}`)
	l.said()
	a.say(`{"t":"stop"}`)
	a.said()
	h.games.close()

	recs := records(t, dir)
	if kinds(recs) != "match seat end" {
		t.Fatalf("records %v", recs)
	}
	if p := recs[1]["player"].(map[string]any); p["name"] != "Lotte" || p["seat"] != 2.0 {
		t.Errorf("seat %v", recs[1])
	}
	if total, _ := json.Marshal(recs[2]["total"]); string(total) != "[1200,1000,50]" || recs[2]["winner"] != 1.0 {
		t.Errorf("end %v", recs[2])
	}
}

// A group that rides along with another has its own ride in the log, from
// the same start, with its own riders, the plan it took over, and the code
// of the room it follows. The open road is named as the app names it, and
// a workout of the rider's own not by its name.
func TestGameLogLinkedGroups(t *testing.T) {
	s, h := serve(t)
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	h.known = func() known { return knownOf(os.DirFS("../web")) }
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	b.say(`{"t":"follow","code":"` + a.code + `"}`)
	b.until("following", func(v *view) bool { return v.Room.Follows != "" })
	a.say(`{"t":"plan","plan":{"mode":"workout","route":"open","workout":{"name":"4x8 @ 300W","steps":[]}}}`)
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	counted(t, h, a.code)
	counted(t, h, b.code)
	a.say(`{"t":"pos","p":[10,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[10,0,0,0,0,0,0]}`)
	a.say(`{"t":"pos","p":[30,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[50,0,0,0,0,0,0]}`)
	a.said()
	b.said()
	a.say(`{"t":"stop"}`)
	b.until("the lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
	h.games.close()

	recs := records(t, dir)
	if kinds(recs) != "match match end end" {
		t.Fatalf("records %v", recs)
	}
	rides := map[string]string{}
	for _, r := range recs {
		if r["t"] == "match" {
			opts, _ := json.Marshal(r["opts"])
			players, _ := json.Marshal(r["players"])
			rides[r["match"].(string)] = r["room"].(string) + " " + string(opts) + " " + string(players)
		}
		if r["t"] == "end" {
			total, _ := json.Marshal(r["total"])
			rides[r["match"].(string)] += " " + string(total)
		}
	}
	plan := `"mode":"workout","route":"open","routeName":"Open weg","workout":"Eigen training"}`
	who := func(key string) string {
		return ` [{"device":"Go-http-client/1.1","ip":"127.0.0.1","key":"` + hashed(key) + `","name":"`
	}
	want := map[string]bool{
		a.code + ` {` + plan + who(jaap) + `Jaap","seat":0}] [20]`:                              true,
		b.code + ` {"follows":"` + a.code + `",` + plan + who(sanne) + `Sanne","seat":0}] [40]`: true,
	}
	for _, r := range rides {
		if !want[r] {
			t.Errorf("ride %s", r)
		}
	}
}

// A ride that ends with everyone as far: no winner. One in which nobody
// moved is closed, not ended.
func TestGameLogEnds(t *testing.T) {
	dir := t.TempDir()
	h := newHub(config{})
	h.games = startGameLog(dir, time.Now)
	r := newRoom(h, "ABCD")
	x, y := &rider{On: true, person: "x"}, &rider{On: true, person: "y"}
	x.Name, y.Name = "X", "Y"
	r.riders = []*rider{x, y}
	now := time.Now()
	r.logMatch(now)
	r.listMatch(now.Add(countdown))
	x.pos, y.pos = []float64{0}, []float64{10}
	r.moves(x)
	r.moves(y)
	x.pos, y.pos = []float64{50.4}, []float64{60.2}
	r.moves(x)
	r.moves(y)
	r.logEnd(now)
	r.logMatch(now)
	r.listMatch(now.Add(countdown))
	r.logEnd(now)
	h.games.close()
	b, _ := os.ReadFile(filepath.Join(dir, "games-"+now.UTC().Format("2006-01")+".jsonl"))
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	if len(lines) != 4 || !strings.Contains(lines[1], `"total":[50,50],"winner":-1`) || !strings.Contains(lines[3], `"t":"close"`) || !strings.Contains(lines[3], `"reason":"leeg"`) {
		t.Errorf("%s", b)
	}
}

// The log keeps twelve months: older month files go, other files stay.
func TestGameLogPrune(t *testing.T) {
	dir := t.TempDir()
	for _, n := range []string{"games-2025-12.jsonl", "games-2026-01.jsonl", "games-2026-12.jsonl", "bans.txt"} {
		os.WriteFile(filepath.Join(dir, n), nil, 0o644)
	}
	g := startGameLog(dir, func() time.Time { return time.Date(2026, 12, 13, 0, 0, 0, 0, time.UTC) })
	g.close()
	left, _ := filepath.Glob(filepath.Join(dir, "*"))
	for i := range left {
		left[i] = filepath.Base(left[i])
	}
	if strings.Join(left, " ") != "bans.txt games-2026-01.jsonl games-2026-12.jsonl" {
		t.Errorf("left %v", left)
	}
}

// A place that is another person's now rides on a seat of that person's,
// and the old seat keeps what it rode.
func TestGameLogSeatOfThePerson(t *testing.T) {
	r := newRoom(newHub(config{}), "ABCD")
	x := &rider{On: true, person: "x"}
	r.riders = []*rider{x}
	now := time.Now()
	r.logMatch(now)
	r.listMatch(now.Add(countdown))
	old := x.st
	x.pos = []float64{40}
	r.moves(x)
	x.pos = []float64{100}
	r.moves(x)
	x.person = "z"
	r.sit(x, now)
	if x.st == old || x.st.person != "z" || len(r.seats) != 2 || old.by != nil || old.ridden() != 60 {
		t.Errorf("seats %+v, %+v", old, x.st)
	}
}

// A group that lets go of the ride it rides along with and takes it up
// again rides on in the same ride of the log: following back and forth
// writes no new rides.
func TestGameLogFollowsAgain(t *testing.T) {
	s, h := serve(t)
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	a.say(`{"t":"start"}`)
	a.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	counted(t, h, a.code)
	for i := 0; i < 3; i++ {
		b.say(`{"t":"follow","code":"` + a.code + `"}`)
		b.until("following", func(v *view) bool { return v.Room.Follows != "" && v.Room.Phase == "ride" })
		if i == 0 {
			counted(t, h, b.code)
		}
		b.say(`{"t":"pos","p":[` + []string{"0", "100", "250"}[i] + `,0,0,0,0,0,0]}`)
		b.say(`{"t":"pos","p":[` + []string{"40", "150", "300"}[i] + `,0,0,0,0,0,0]}`)
		b.say(`{"t":"follow","code":""}`)
		b.until("on its own", func(v *view) bool { return v.Room.Follows == "" })
	}
	a.say(`{"t":"pos","p":[0,0,0,0,0,0,0]}`)
	a.say(`{"t":"pos","p":[30,0,0,0,0,0,0]}`)
	a.said()
	b.say(`{"t":"stop"}`)
	b.until("the lobby", func(v *view) bool { return v.Room.Phase == "lobby" })
	a.say(`{"t":"stop"}`)
	a.said()
	h.games.close()
	recs := records(t, dir)
	if kinds(recs) != "match match end end" {
		t.Fatalf("records %v", kinds(recs))
	}
	for _, r := range recs {
		if r["t"] == "end" && r["match"] != recs[0]["match"] {
			if total, _ := json.Marshal(r["total"]); string(total) != "[140]" {
				t.Errorf("the group that followed: %s", total)
			}
		}
	}
}

// What one room writes is bounded however often it starts: past matchBurst
// rides at once the next is left out, and past seatBurst newcomers too. A
// ride in which riders stand still, their phones saying so, is closed as
// left and ends after rideIdle.
func TestGameLogBounds(t *testing.T) {
	dir := t.TempDir()
	h := newHub(config{})
	h.games = startGameLog(dir, time.Now)
	r := newRoom(h, "ABCD")
	x := &rider{On: true, person: "x"}
	r.riders = []*rider{x}
	now := time.Now()
	for i := 0; i < matchBurst+2; i++ {
		r.logMatch(now)
		r.listMatch(now)
		if r.logged != (i < matchBurst) {
			t.Errorf("ride %d logged %v", i, r.logged)
		}
	}
	r.logEnd(now)
	r.matchLeft = allowance{}
	r.logMatch(now)
	r.listMatch(now)
	for i := 0; i < seatBurst+5; i++ {
		p := &rider{On: true, person: strings.Repeat("p", 10) + string(rune('a'+i%26)) + string(rune('a'+i/26))}
		r.riders = append(r.riders, p)
		r.sit(p, now)
	}
	if len(r.seats) != 1+seatBurst {
		t.Errorf("seats %d", len(r.seats))
	}
	x.posAt = now.Add(time.Minute)
	for _, d := range []float64{12, 12, 12} {
		x.pos = []float64{d}
		r.moves(x)
	}
	if !r.lastAt.Equal(now) || x.st.rode() {
		t.Errorf("standing still moves: %v %v", r.lastAt, x.st)
	}
	r.beat(now.Add(rideIdle + time.Second))
	if r.match != "" {
		t.Errorf("a still ride goes on")
	}
	h.games.close()
	recs := records(t, dir)
	want := strings.Repeat("match close ", matchBurst) + "match " + strings.Repeat("seat ", seatBurst) + "close"
	if got := kinds(recs); got != want {
		t.Errorf("records %s", got)
	}
}

// A month file holds at most its bytes: past them lines are dropped. A
// browser's name is plain letters, at most 300 bytes as written, and a <
// is one byte.
func TestGameLogSize(t *testing.T) {
	dir := t.TempDir()
	g := startGameLog(dir, time.Now)
	g.most = 1000
	ua := deviceOf(strings.Repeat("<", 200) + "\x01é\"" + strings.Repeat("\\", 200))
	if want := strings.Repeat("<", 200) + `???"` + strings.Repeat(`\`, 47); ua != want {
		t.Errorf("device %q", ua)
	}
	for i := 0; i < 3; i++ {
		g.write(logSeat{T: "seat", Match: "0123456789abcdef", At: time.Now().UTC(), Player: logPlayer{Name: "<b>", Device: ua}})
	}
	g.close()
	b, _ := os.ReadFile(filepath.Join(dir, "games-"+time.Now().UTC().Format("2006-01")+".jsonl"))
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	var rec struct{ Player logPlayer }
	json.Unmarshal([]byte(lines[0]), &rec)
	if len(lines) != 2 || len(b) > 1000 || !strings.Contains(lines[0], `"name":"<b>"`) || rec.Player.Device != ua {
		t.Errorf("%d lines, %d bytes: %s", len(lines), len(b), lines[0])
	}
	if n := strings.Index(lines[0], `"device":"`); len(lines[0][n:]) > len(`"device":""}}`)+maxDevice {
		t.Errorf("device of %d bytes", len(lines[0][n:]))
	}
}

// What the app has of its own, as the log names it: the routes of
// routes.json by id, and each workout of WORKOUTS by its name in each
// language, to its Dutch one. Under a millisecond.
func TestGameLogKnown(t *testing.T) {
	k := knownOf(os.DirFS("../web"))
	js, _ := os.ReadFile("../web/js/engine/workout.js")
	dutch := map[string]bool{}
	for _, n := range k.workouts {
		dutch[n] = true
	}
	if n := strings.Count(string(js), "\n  { id: '"); len(dutch) != n || n < 10 {
		t.Errorf("%d workouts read of %d", len(dutch), n)
	}
	h := &hub{known: func() known { return k }}
	for in, want := range map[string]string{"Sweet spot 3×10": "Sweetspot 3×10", "Sweetspot 3×10": "Sweetspot 3×10",
		"VO2max 5×3": "VO2max 5×3", "Lockere Fahrt": "Rustig rijden", "Sortie facile": "Rustig rijden", "4x8 @ 300W": ownWorkout, "Sweetspot 3×10, mijn versie": ownWorkout, "": ownWorkout} {
		if got := h.workoutOf(in); got != want {
			t.Errorf("workout %q: %q", in, got)
		}
	}
	for in, want := range map[string]string{"groesbeek": "Nijmegen en de Zevenheuvelen", "open": "Open weg", "gpx": "Eigen route", "place": "Eigen startplek", "Thuis": ""} {
		if got := h.nameOf(in); got != want {
			t.Errorf("route %q: %q", in, got)
		}
	}
}

// Rides alone stop at half of a month file, so that they never crowd out
// the rides of groups, which go on to its end; a ride alone's two lines go
// together or not at all. Under a millisecond.
func TestGameLogHalfAlone(t *testing.T) {
	dir := t.TempDir()
	g := startGameLog(dir, time.Now)
	g.most = 1000
	at := time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC)
	alone := logEnd{T: "end", Match: "a1a1a1a1a1a1a1a1", At: at, Total: []int{1000}, Winner: 0} // 93 bytes a line
	group := logEnd{T: "end", Match: "b2b2b2b2b2b2b2b2", At: at, Total: []int{1000}, Winner: 0}
	for range 6 {
		g.queue(true, alone, alone)
	}
	for range 10 {
		g.write(group)
	}
	g.close()
	b, _ := os.ReadFile(filepath.Join(dir, "games-"+time.Now().UTC().Format("2006-01")+".jsonl"))
	// Two rides alone, 372 bytes (a third would pass 500); then six lines of groups, to 930.
	if a, o := strings.Count(string(b), alone.Match), strings.Count(string(b), group.Match); a != 4 || o != 6 || len(b) != 930 {
		t.Errorf("%d lines alone, %d of groups, %d bytes", a, o, len(b))
	}
}

// A ride alone in the game log: POST /api/solo writes its match, of one
// seat from secs ago (a day at most) with the address and browser of the
// request, and its end, in that order; one's own GPX route and workout by
// what they are, not by a name. Nothing is written without a log. A body
// that is not JSON, has another field or more after it, has no plan, is
// too big, or has a time below 0 or a distance under a metre or of 10 000
// km is refused. Past six an address is refused for now, refused ones
// counted too; its IPv6 /56 past twelve, its network, an IPv6 /48 or an
// IPv4 /24, past 24. (That one refused gets no more for asking again is
// TestLimitRefusedAsksAgain.) Under a second.
func TestGameLogSolo(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	post := func(ip, kind, body string) int {
		t.Helper()
		req, _ := http.NewRequest("POST", s.URL+"/api/solo", strings.NewReader(body))
		req.Header.Set("Content-Type", kind)
		req.Header.Set("User-Agent", "Fiets/1.0")
		req.Header.Set("X-Forwarded-For", ip)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	const kind = "application/json"
	ride := `{"name":"Jaap","plan":{"mode":"workout","route":"groesbeek","even":false,"together":false,` +
		`"workout":{"name":"Sweet spot 3×10"}},"secs":3600,"m":30512.4}`
	if code := post("192.0.2.1", kind, ride); code != http.StatusNoContent {
		t.Errorf("without a log: %d", code)
	}
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	h.known = func() known { return knownOf(os.DirFS("../web")) }
	before := time.Now()
	for i, c := range []struct {
		ip, kind, body string
		code           int
	}{
		{"2001:db8:1:2:3:4:5:6", kind, ride, http.StatusNoContent},
		{"", kind + "; charset=utf-8", `{"name":"","plan":{"route":"gpx","workout":{"name":"4x8 @ 300W"}},"secs":1e6,"m":5000}`, http.StatusNoContent},
		{"", "text/plain", ride, http.StatusUnsupportedMediaType},
		{"", kind, `{"name":"Jaap","plan":{"route":"gpx","name":"Thuis"},"secs":600,"m":5000}`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","plan":{},"hr":150,"secs":600,"m":5000}`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","plan":{},"secs":600,"m":5000} {}`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","secs":600,"m":5000}`, http.StatusBadRequest},
		{"", kind, `null`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","plan":{},"secs":-1,"m":5000}`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","plan":{},"secs":600,"m":0.5}`, http.StatusBadRequest},
		{"", kind, `{"name":"Jaap","plan":{},"secs":600,"m":1e7}`, http.StatusBadRequest},
		{"", kind, `{"name":"` + strings.Repeat("a", maxSolo) + `","plan":{},"secs":600,"m":5000}`, http.StatusRequestEntityTooLarge},
	} {
		ip := cmp.Or(c.ip, fmt.Sprintf("192.0.2.%d", 10+i))
		if code := post(ip, c.kind, c.body); code != c.code {
			t.Errorf("%d: %d, not %d", i, code, c.code)
		}
	}
	// Each asks until refused, all refused ones counted, and nothing written:
	// an address, others in its /56, in other /56s of its /48, in its /24.
	for _, c := range []struct {
		ip   string
		lets int
	}{
		{"2001:db8:5:101::1", 6}, {"2001:db8:5:102::1", 6}, {"2001:db8:5:103::1", 0},
		{"2001:db8:5:201::1", 6}, {"2001:db8:5:202::1", 6}, {"2001:db8:5:301::1", 0},
		{"198.51.100.1", 6}, {"198.51.100.2", 6}, {"198.51.100.3", 6}, {"198.51.100.4", 6}, {"198.51.100.5", 0},
	} {
		lets := 0
		for lets < 30 && post(c.ip, "text/plain", ride) == http.StatusUnsupportedMediaType {
			lets++
		}
		if lets != c.lets {
			t.Errorf("%s: %d let through, not %d", c.ip, lets, c.lets)
		}
	}
	h.games.close()

	recs := records(t, dir)
	if kinds(recs) != "match end match end" {
		t.Fatalf("records %v", recs)
	}
	mr, end := recs[0], recs[1]
	opts, _ := json.Marshal(mr["opts"])
	players, _ := json.Marshal(mr["players"])
	if mr["room"] != "" || mr["game"] != "waaier" || mr["version"] != version || end["match"] != mr["match"] ||
		string(opts) != `{"even":false,"mode":"workout","route":"groesbeek","routeName":"Nijmegen en de Zevenheuvelen","together":false,"workout":"Sweetspot 3×10"}` ||
		string(players) != `[{"device":"Fiets/1.0","ip":"2001:db8:1:2::/64","name":"Jaap","seat":0}]` {
		t.Errorf("match %v", mr)
	}
	if total, _ := json.Marshal(end["total"]); string(total) != "[30512]" || end["winner"] != 0.0 {
		t.Errorf("end %v", end)
	}
	for i, ago := range []time.Duration{time.Hour, soloFor} {
		at, _ := time.Parse(time.RFC3339Nano, recs[2*i]["at"].(string))
		if d := before.Sub(at) - ago; d < -time.Second || d > time.Second {
			t.Errorf("ride %d began %v before", i, before.Sub(at))
		}
	}
	opts, _ = json.Marshal(recs[2]["opts"])
	players, _ = json.Marshal(recs[2]["players"])
	if string(opts) != `{"route":"gpx","routeName":"Eigen route","workout":"Eigen training"}` ||
		!strings.Contains(string(players), `"name":"?"`) || recs[3]["match"] != recs[2]["match"] {
		t.Errorf("own route: %v", recs[2])
	}
}
