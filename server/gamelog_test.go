package main

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// A ride of a group in the game log, as jannie's admin reads it: the match
// with its riders and plan, a rider who comes in late on a seat of their
// own, and the end with how far each seat rode. Every line starts with t,
// match and at.
func TestGameLog(t *testing.T) {
	s, h := serve(t)
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	a := join(t, s, "", "", "Jaap")
	b := join(t, s, a.code, "", "Sanne")
	a.say(`{"t":"plan","plan":{"mode":"workout","route":"nk2026","even":true,"together":false,"workout":{"name":"Sweet spot","steps":[]}}}`)
	a.say(`{"t":"start"}`)
	b.until("the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	a.say(`{"t":"pos","p":[10,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[5,0,0,0,0,0,0]}`)
	c := join(t, s, a.code, "", "Bram")
	c.until("in the ride", func(v *view) bool { return v.Room.Phase == "ride" })
	a.say(`{"t":"pos","p":[130,0,0,0,0,0,0]}`)
	b.say(`{"t":"pos","p":[95,0,0,0,0,0,0]}`)
	a.until("both rode on", func(v *view) bool {
		if v.T != "pack" || len(v.R) != 2 {
			return false
		}
		for _, r := range v.R {
			if p, _ := r[2].([]any); len(p) == 0 || p[0].(float64) < 90 {
				return false
			}
		}
		return true
	})
	a.say(`{"t":"stop"}`)
	b.until("the end", func(v *view) bool { return v.Room.Phase == "lobby" })
	h.games.close()

	f, err := os.Open(filepath.Join(dir, "games-"+time.Now().UTC().Format("2006-01")+".jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	start := regexp.MustCompile(`^\{"t":"[a-z]+","match":"[0-9a-f]{16}","at":"[^"\\]+"`)
	var recs []map[string]any
	for sc := bufio.NewScanner(f); sc.Scan(); {
		if !start.Match(sc.Bytes()) {
			t.Errorf("a line that starts otherwise: %s", sc.Text())
		}
		var m map[string]any
		json.Unmarshal(sc.Bytes(), &m)
		recs = append(recs, m)
	}
	var kinds []string
	for _, r := range recs {
		kinds = append(kinds, r["t"].(string))
	}
	if strings.Join(kinds, " ") != "match seat end" {
		t.Fatalf("records %v", kinds)
	}
	m := recs[0]
	if m["game"] != "waaier" || m["room"] != a.code || m["version"] != version {
		t.Errorf("match %v", m)
	}
	opts, _ := json.Marshal(m["opts"])
	if string(opts) != `{"even":true,"mode":"workout","route":"nk2026","together":false,"workout":"Sweet spot"}` {
		t.Errorf("opts %s", opts)
	}
	players, _ := json.Marshal(m["players"])
	if string(players) != `[{"device":"Go-http-client/1.1","ip":"127.0.0.1","name":"Jaap","seat":0},{"device":"Go-http-client/1.1","ip":"127.0.0.1","name":"Sanne","seat":1}]` {
		t.Errorf("players %s", players)
	}
	if p := recs[1]["player"].(map[string]any); p["name"] != "Bram" || p["seat"] != 2.0 {
		t.Errorf("seat %v", recs[1])
	}
	for _, r := range recs {
		if r["match"] != m["match"] {
			t.Errorf("another match: %v", r)
		}
	}
	if total, _ := json.Marshal(recs[2]["total"]); string(total) != "[120,90,0]" || recs[2]["winner"] != 0.0 {
		t.Errorf("end %v", recs[2])
	}
}

// A ride that ends with everyone as far: no winner. One in which nobody
// moved is closed, not ended.
func TestGameLogEnds(t *testing.T) {
	dir := t.TempDir()
	h := newHub(config{})
	h.games = startGameLog(dir, time.Now)
	r := newRoom(h, "ABCD")
	x, y := &rider{seat: -1}, &rider{seat: -1}
	x.Name, y.Name = "X", "Y"
	r.riders = []*rider{x, y}
	now := time.Now()
	r.logMatch(now)
	x.from, x.m, x.moved = 0, 50.4, true
	y.from, y.m, y.moved = 10, 60.2, true
	r.logEnd(now)
	r.logMatch(now)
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
