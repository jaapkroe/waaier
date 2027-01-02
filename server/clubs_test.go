package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// keeping: a server with this file of clubs; stop writes them a last time,
// as main does, and holds the next write for good, as when its process ended.
func keeping(t *testing.T, file string, set ...func(*config)) (s *httptest.Server, h *hub, stop func()) {
	s, h = serve(t, append(set, func(c *config) { c.ClubsFile = file })...)
	if h.kept == nil {
		t.Fatal("no file of clubs")
	}
	stop = sync.OnceFunc(func() {
		h.saveClubs()
		h.kept.mu.Lock()
	})
	t.Cleanup(stop)
	return s, h, stop
}

func read(t *testing.T, file string) string {
	t.Helper()
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// asleep: everyone of this club gone, and it asleep, for this long.
func asleep(t *testing.T, h *hub, name string, long time.Duration) {
	t.Helper()
	r := h.find(name)
	r.mu.Lock()
	r.empty = time.Now().Add(-closeAfter - time.Second)
	r.mu.Unlock()
	soon(t, "asleep", func() bool { r.mu.Lock(); defer r.mu.Unlock(); return r.idle })
	r.mu.Lock()
	r.empty = time.Now().Add(-long)
	r.mu.Unlock()
}

// config as the app asks for it.
func asked(t *testing.T, s *httptest.Server) (c struct{ Clubs bool }) {
	t.Helper()
	res, err := http.Get(s.URL + "/api/config")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	json.Unmarshal(b, &c)
	return c
}

// A club made in the app is there after a restart, by its name and its code,
// with its time, plan, route, place on the list, and its host and coach: who
// comes first only stands in. The file says nothing of who they are.
func TestAClubOutlivesARestart(t *testing.T) {
	file := filepath.Join(t.TempDir(), "clubs.jsonl")
	s, _, stop := keeping(t, file)
	if !asked(t, s).Clubs {
		t.Error("the app is not told that clubs stay")
	}
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"club","code":"wtc-de-waaier"}`)
	a.say(`{"t":"coach","id":"` + b.me + `"}`)
	a.say(`{"t":"plan","plan":{"mode":"route","route":"gpx","name":"<é>"}}`)
	a.say(`{"t":"route","route":{"name":"Dijkje","d":[0,100]}}`)
	a.say(`{"t":"when","when":{"day":4,"min":1170}}`)
	a.say(`{"t":"open","ok":true}`)
	a.say(`{"t":"start"}`)
	a.said()
	enter(t, s, "", "", lotte, "Lotte") // a room, no club
	stop()

	in := read(t, file)
	for _, no := range []string{jaap, sanne, a.key, "Jaap", "Sanne", "127.0.0"} {
		if strings.Contains(in, no) {
			t.Errorf("%q in the file:\n%s", no, in)
		}
	}
	if n := strings.Count(in, "\n"); n != 1 {
		t.Errorf("%d clubs in the file:\n%s", n, in)
	}
	if i, err := os.Stat(file); err != nil || i.Mode().Perm() != 0o600 {
		t.Errorf("the file: %v %v", i.Mode(), err)
	}

	s, h, _ := keeping(t, file)
	list := h.list()
	if len(list) != 1 || list[0]["code"] != "wtc-de-waaier" || list[0]["route"] != "Dijkje" {
		t.Errorf("open rides %v", list)
	}
	l, _ := enter(t, s, a.code, "", lotte, "Lotte") // the first there, by the code
	if v := l.until("the route", func(v *view) bool { return v.T == "route" }); string(v.Route) != `{"name":"Dijkje","d":[0,100]}` {
		t.Errorf("route %s", v.Route)
	}
	v := l.until("the club", func(v *view) bool { return v.T == "room" })
	var plan struct{ Mode, Route, Name string }
	json.Unmarshal(v.Room.Plan, &plan)
	if v.Room.Club != "wtc-de-waaier" || v.Room.Code != a.code || v.Room.When == nil || *v.Room.When != (when{4, 1170}) || !v.Room.Open ||
		v.Room.Phase != "lobby" || plan != (struct{ Mode, Route, Name string }{"route", "gpx", "<é>"}) {
		t.Errorf("room %+v, plan %s", v.Room, v.Room.Plan)
	}
	if v.Room.Host != l.me || len(v.Room.Stands) != 1 {
		t.Errorf("Lotte does not stand in: %+v", v.Room)
	}
	l.say(`{"t":"when","when":null}`) // not hers
	l.said()
	j, _ := enter(t, s, "wtc-de-waaier", "", jaap, "Jaap")
	c, _ := enter(t, s, "wtc-de-waaier", "", sanne, "Sanne")
	v = l.until("both", func(v *view) bool { return v.on(j.me) && v.on(c.me) })
	if v.Room.Host != j.me || v.Room.Coach != c.me || len(v.Room.Stands) != 0 || v.Room.When == nil {
		t.Errorf("room %+v", v.Room)
	}
}

// The file is written by itself when a club is made, changed or goes, and
// how long a club slept, and whether it was ridden in, goes on over a restart.
func TestTheClubsFileKeepsUp(t *testing.T) {
	file := filepath.Join(t.TempDir(), "clubs.jsonl")
	s, h, stop := keeping(t, file)
	go h.keepClubs(time.Millisecond)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"club","code":"ridden-club"}`)
	soon(t, "made, in the file", func() bool { return strings.Contains(read(t, file), "ridden-club") })
	a.say(`{"t":"when","when":{"day":2,"min":1185}}`)
	soon(t, "its time in the file", func() bool { return strings.Contains(read(t, file), `"min":1185`) })
	a.say(`{"t":"when","when":null}`)
	soon(t, "no time in the file", func() bool { return !strings.Contains(read(t, file), `"min"`) })
	b, _ := enter(t, s, "", "", sanne, "Sanne")
	b.say(`{"t":"club","code":"nobody-rode"}`)
	soon(t, "two in the file", func() bool { return strings.Count(read(t, file), "\n") == 2 })
	r := h.find("ridden-club")
	r.mu.Lock()
	paid := time.Now().Add(time.Hour).Truncate(time.Second)
	r.rode, r.paid = true, paid
	r.mu.Unlock()
	for _, p := range []*phone{a, b} {
		p.say(`{"t":"leave"}`)
		p.said()
	}
	asleep(t, h, "ridden-club", clubSleep-time.Hour)
	asleep(t, h, "nobody-rode", newClub-time.Hour)
	stop()

	_, h, stop = keeping(t, file)
	go h.keepClubs(time.Millisecond)
	h.tidy(time.Now())
	if h.find("ridden-club") == nil || h.find("nobody-rode") == nil {
		t.Fatal("a club went before its time")
	}
	if got := h.find("ridden-club").paid; !got.Equal(paid) {
		t.Errorf("its pass until %v, want %v", got, paid)
	}
	h.tidy(time.Now().Add(2 * time.Hour))
	if h.find("ridden-club") != nil || h.find("nobody-rode") != nil || h.clubs != 0 {
		t.Error("a club stays past its time: a restart gave it more")
	}
	soon(t, "none in the file", func() bool { return read(t, file) == "" })
	stop()

	// One with someone in it as the server stopped: empty from the start on.
	os.WriteFile(file, []byte(`{"name":"ridden-club","code":"ABCD","rode":true,"plan":{}}`), 0o600)
	_, h, _ = keeping(t, file)
	h.tidy(time.Now().Add(clubSleep - time.Hour))
	if h.find("ABCD") == nil || h.find("ABCD") != h.find("ridden-club") {
		t.Error("the club went before its time")
	}
}

// The clubs of CLUBS go first. Of a broken file the lines that are clubs are
// there, and the whole is set aside; half a file beside it, of a crash, is
// nothing. One that cannot be read or written stays as it is: the server
// goes on without, and says so to the app.
func TestABrokenFileOfClubs(t *testing.T) {
	file := filepath.Join(t.TempDir(), "clubs.jsonl")
	broken := `{"name":"good-club","code":"ABCD","plan":{}}
{"name":"fixed-club","code":"ABCE","when":{"day":1,"min":60},"plan":{}}
{"name":"half-a-club","co
{"name":"x","code":"ABCF","plan":{}}
{"name":"no-such-day","code":"ABCG","when":{"day":7,"min":0},"plan":{}}
{"name":"no-plan","code":"ABCH"}
{"name":"good-club","code":"ABCJ","plan":{}}
{"name":"same-code","code":"ABCD","plan":{}}
`
	os.WriteFile(file, []byte(broken), 0o600)
	os.WriteFile(file+".tmp", []byte(`{"name":"half`), 0o600)
	_, h, _ := keeping(t, file, func(c *config) { c.Clubs = []clubConf{{name: "fixed-club"}} })
	for name, want := range map[string]bool{"good-club": true, "ABCD": true, "fixed-club": true, "same-code": true, "half-a-club": false, "x": false, "no-such-day": false, "no-plan": false} {
		if (h.find(name) != nil) != want {
			t.Errorf("%s: there is %v", name, !want)
		}
	}
	if h.clubs != 3 || h.find("fixed-club").when != nil || !h.find("fixed-club").fixed || h.find("same-code") == h.find("good-club") {
		t.Errorf("%d clubs", h.clubs)
	}
	if read(t, file+".bad") != broken {
		t.Error("the broken file is not kept")
	}
	if in := read(t, file); strings.Count(in, "\n") != 2 || strings.Contains(in, "fixed-club") {
		t.Errorf("the file:\n%s", in)
	}

	// No more than there may be.
	var many strings.Builder
	for i := range maxClubs + 1 {
		fmt.Fprintf(&many, `{"name":"club-%03d","code":"%s","plan":{}}`+"\n", i, "A"+string(codeLetters[i/20])+string(codeLetters[i%20])+"A")
	}
	os.WriteFile(file, []byte(many.String()), 0o600)
	if _, h, _ := keeping(t, file); h.clubs != maxClubs || read(t, file+".bad") != many.String() {
		t.Errorf("%d clubs", h.clubs)
	}

	for what, path := range map[string]string{"a folder": t.TempDir(), "in no folder": filepath.Join(t.TempDir(), "none", "clubs.jsonl")} {
		s, h := serve(t, func(c *config) { c.ClubsFile = path })
		h.keepClubs(time.Hour) // nothing to wait for
		if h.kept != nil || asked(t, s).Clubs {
			t.Errorf("%s: clubs are kept", what)
		}
		a, _ := enter(t, s, "", "", jaap, "Jaap")
		a.say(`{"t":"club","code":"wtc-de-waaier"}`)
		a.until("a club all the same", func(v *view) bool { return v.Room.Club != "" })
	}
	if s, _ := serve(t); asked(t, s).Clubs {
		t.Error("clubs are kept without the setting")
	}
}

// Many clubs changed at once, while the file is written and read: it is
// whole each time, and holds them all as they were last.
func TestClubsAtOnce(t *testing.T) {
	file := filepath.Join(t.TempDir(), "clubs.jsonl")
	s, h, stop := keeping(t, file)
	go h.keepClubs(0)
	var all []*phone
	for i := range clubsIP {
		p, _ := enter(t, s, "", "", fmt.Sprintf("%032d", i), "x")
		p.say(fmt.Sprintf(`{"t":"club","code":"at-once-%d"}`, i))
		all = append(all, p)
	}
	for m := range 10 {
		for i, p := range all { // none waits for the others
			p.say(fmt.Sprintf(`{"t":"when","when":{"day":%d,"min":%d}}`, i, m))
		}
		if in := read(t, file); in != "" && !strings.HasSuffix(in, "}\n") {
			t.Fatalf("half a file:\n%s", in)
		}
	}
	for _, p := range all {
		p.said()
	}
	stop()
	_, h, _ = keeping(t, file)
	for i := range clubsIP {
		if r := h.find(fmt.Sprint("at-once-", i)); r == nil || *r.when != (when{i, 9}) {
			t.Errorf("club %d is not as it was last", i)
		}
	}
}
