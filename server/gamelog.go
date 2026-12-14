package main

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// gameLog keeps a compact record of every ride of a group, in the format of
// jannie's game log, so that jannie's admin shows Waaier as one of its games
// (docs/server.md, "Game log"): one JSON line per event in a file per month,
// games-2026-12.jsonl, in dir. Lines go through a bounded queue to one
// writer goroutine: a slow disk never holds up a room, and a full queue
// drops lines (and says so in the server log) rather than block. The writer
// keeps gameLogMonths of files (prune).
type gameLog struct {
	dir  string
	ch   chan []byte
	done chan struct{}
	now  func() time.Time // tests

	mu     sync.RWMutex // guards closed against writes racing close
	closed bool
}

const gameLogQueue = 4096

// gameLogMonths is how many month files the game log keeps: the current
// month and the eleven before it. The writer prunes at its start and every
// pruneEvery.
const (
	gameLogMonths = 12
	pruneEvery    = time.Hour
)

// newGameLog starts the writer for dir, or returns nil (no game log) when
// dir is empty. A nil *gameLog accepts and ignores every write.
func newGameLog(dir string) *gameLog { return startGameLog(dir, time.Now) }

func startGameLog(dir string, now func() time.Time) *gameLog {
	if dir == "" {
		return nil
	}
	g := &gameLog{dir: dir, ch: make(chan []byte, gameLogQueue), done: make(chan struct{}), now: now}
	go g.run()
	return g
}

// write queues record rec as one line; rec is one of the log* kinds below.
func (g *gameLog) write(rec any) {
	if g == nil {
		return
	}
	b, err := json.Marshal(rec)
	if err != nil {
		log.Printf("game log: unencodable record: %v", err)
		return
	}
	g.mu.RLock()
	defer g.mu.RUnlock()
	if g.closed {
		return
	}
	select {
	case g.ch <- append(b, '\n'):
	default:
		log.Printf("game log: queue full, record dropped")
	}
}

// close writes what is queued and stops the writer; later writes are dropped.
func (g *gameLog) close() {
	if g == nil {
		return
	}
	g.mu.Lock()
	if !g.closed {
		g.closed = true
		close(g.ch)
	}
	g.mu.Unlock()
	<-g.done
}

func (g *gameLog) run() {
	defer close(g.done)
	g.prune()
	tick := time.NewTicker(pruneEvery)
	defer tick.Stop()
	var f *os.File
	defer func() {
		if f != nil {
			f.Close()
		}
	}()
	month := ""
	failing := false
	for {
		var line []byte
		select {
		case <-tick.C:
			g.prune()
			continue
		case l, ok := <-g.ch:
			if !ok {
				return
			}
			line = l
		}
		if m := g.now().UTC().Format("2006-01"); m != month || f == nil {
			if f != nil {
				f.Close()
				f = nil
			}
			month = m
			var err error
			if err = os.MkdirAll(g.dir, 0o755); err == nil {
				f, err = os.OpenFile(filepath.Join(g.dir, "games-"+m+".jsonl"), os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o644)
			}
			if err != nil {
				if !failing {
					log.Printf("game log: cannot open %s: %v", g.dir, err)
				}
				failing = true
				continue
			}
			failing = false
		}
		if _, err := f.Write(line); err != nil && !failing {
			log.Printf("game log: write failed: %v", err)
			failing = true
		}
	}
}

// prune removes the month files older than the last gameLogMonths months
// (the current one included); other files in dir stay.
func (g *gameLog) prune() {
	now := g.now().UTC()
	oldest := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1-gameLogMonths, 0).Format("2006-01")
	entries, err := os.ReadDir(g.dir)
	if err != nil {
		return // not there yet: nothing to prune
	}
	for _, e := range entries {
		m, ok := strings.CutPrefix(e.Name(), "games-")
		if m, ok = strings.CutSuffix(m, ".jsonl"); !ok || e.IsDir() {
			continue
		}
		if _, err := time.Parse("2006-01", m); err != nil || m >= oldest {
			continue
		}
		if err := os.Remove(filepath.Join(g.dir, e.Name())); err != nil {
			log.Printf("game log: cannot remove %s: %v", e.Name(), err)
			continue
		}
		log.Printf("game log: removed an old month, %s", e.Name())
	}
}

// ---- records (docs/server.md, "Game log") ----------------------------------
// Each starts with t, match and at, in that order: jannie's admin reads a
// game's own records by that start alone.

// logPlayer is a rider in the match and seat records: the name, the
// address and the browser (the User-Agent, cut at 300 bytes).
type logPlayer struct {
	Seat   int    `json:"seat"`
	Name   string `json:"name"`
	IP     string `json:"ip,omitempty"`
	Device string `json:"device,omitempty"`
}

// logMatch: a ride starts. opts is the plan in short: what is ridden.
type logMatch struct {
	T       string         `json:"t"` // "match"
	Match   string         `json:"match"`
	At      time.Time      `json:"at"`
	Version string         `json:"version"`
	Room    string         `json:"room"`
	Game    string         `json:"game"`
	Opts    map[string]any `json:"opts"`
	Players []logPlayer    `json:"players"`
}

// logSeat: a rider came into the ride after its start, on a seat of their own.
type logSeat struct {
	T      string    `json:"t"` // "seat"
	Match  string    `json:"match"`
	At     time.Time `json:"at"`
	Hand   int       `json:"hand"`
	Player logPlayer `json:"player"`
}

// logStop: a rider stopped and saved their ride while the others rode on;
// m is how far they rode.
type logStop struct {
	T     string    `json:"t"` // "stop"
	Match string    `json:"match"`
	At    time.Time `json:"at"`
	Seat  int       `json:"seat"`
	Name  string    `json:"name"`
	M     int       `json:"m"`
}

// logEnd: the ride is over, stopped for everyone or by the last rider.
// total is how far each seat rode, in metres; winner the seat that rode
// furthest, -1 when more did.
type logEnd struct {
	T      string    `json:"t"` // "end"
	Match  string    `json:"match"`
	At     time.Time `json:"at"`
	Total  []int     `json:"total"`
	Winner int       `json:"winner"`
}

// logClose: the room went while its ride was on: everyone left without
// stopping.
type logClose struct {
	T      string    `json:"t"` // "close"
	Match  string    `json:"match"`
	At     time.Time `json:"at"`
	Hand   int       `json:"hand"`
	Reason string    `json:"reason"`
}

// ---- what a room writes ------------------------------------------------------
// The room's lock is held.

// logMatch opens the ride in the log, with everyone in the room on a seat.
func (r *room) logMatch(now time.Time) {
	r.logEnd(now) // one left open, should a ride start again without its end
	r.match, r.seats, r.lastAt = randomHex(8), nil, now
	players := []logPlayer{}
	for _, p := range r.riders {
		p.seat, p.moved = len(r.seats), false
		r.seats = append(r.seats, p)
		players = append(players, p.player())
	}
	r.hub.games.write(logMatch{T: "match", Match: r.match, At: now.UTC(), Version: version, Room: r.code, Game: "waaier", Opts: r.opts(), Players: players})
}

// logSeat gives a rider who comes in during the ride a seat of their own.
func (r *room) logSeat(now time.Time, p *rider) {
	p.seat, p.moved = len(r.seats), false
	r.seats = append(r.seats, p)
	r.hub.games.write(logSeat{T: "seat", Match: r.match, At: now.UTC(), Player: p.player()})
}

// logEnd closes the ride with how far each seat rode; a ride nobody moved
// in is closed as left instead.
func (r *room) logEnd(now time.Time) {
	if r.match == "" {
		return
	}
	total := make([]int, len(r.seats))
	best, winner, moved := -1, -1, false
	for i, p := range r.seats {
		total[i] = p.ridden()
		moved = moved || p.moved
		if total[i] > best {
			best, winner = total[i], i
		} else if total[i] == best {
			winner = -1
		}
	}
	if !moved {
		r.logClose(now, "leeg")
		return
	}
	r.hub.games.write(logEnd{T: "end", Match: r.match, At: now.UTC(), Total: total, Winner: winner})
	r.match = ""
}

// logClose: the room goes, or the ride ends, with nobody having ridden.
func (r *room) logClose(now time.Time, reason string) {
	if r.match == "" {
		return
	}
	r.hub.games.write(logClose{T: "close", Match: r.match, At: now.UTC(), Reason: reason})
	r.match = ""
}

// opts is the plan in short: a ride or a workout, which route and which
// workout, equal effort, kept together.
func (r *room) opts() map[string]any {
	var p struct {
		Mode     string `json:"mode"`
		Route    any    `json:"route"`
		Even     *bool  `json:"even"`
		Together *bool  `json:"together"`
		Workout  *struct {
			Name string `json:"name"`
		} `json:"workout"`
	}
	json.Unmarshal(r.plan, &p)
	o := map[string]any{}
	if p.Mode != "" {
		o["mode"] = cut(p.Mode, 40)
	}
	if s, ok := p.Route.(string); ok && s != "" {
		o["route"] = cut(s, 60)
	}
	if p.Even != nil {
		o["even"] = *p.Even
	}
	if p.Together != nil {
		o["together"] = *p.Together
	}
	if p.Workout != nil && p.Workout.Name != "" {
		o["workout"] = cut(p.Workout.Name, 60)
	}
	return o
}

// cut keeps at most n bytes of s, and whole characters.
func cut(s string, n int) string {
	if len(s) <= n {
		return s
	}
	s = s[:n]
	for len(s) > 0 && !utf8.ValidString(s) {
		s = s[:len(s)-1]
	}
	return s
}
