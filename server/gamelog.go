package main

import (
	"encoding/json"
	"log"
	"math"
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
// total is how far each seat rode, in metres; winner the seat first over
// the line in a race, else the one that rode furthest; -1 when more did.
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
//
// A seat is a person's, who rides: not who watches or coaches from the side,
// nor a second screen, which is no one in the room. Who leaves and comes
// back in the ride, in their place or in a new one, has the same seat; a
// place handed to another person (let) puts that person on a seat of their
// own, from where the place was. Who turns to watching keeps what they rode.

// seat is one in the ride: whose, the place that rides on it now, and how
// far it rode.
type seat struct {
	player  logPlayer // as they came in
	person  string
	by      *rider  // the place that rides on it now; nil: none
	from, m float64 // where that place was first and last, in metres
	moved   bool    // ... it has moved
	before  float64 // metres ridden in places before it: of this person, or before watching
	fin     float64 // seconds to the finish, as the rider's phone timed it; 0: none
}

// maxSeats: the seats in one ride; past it, who comes in is in no seat.
const maxSeats = 4 * mostRiders

// stop: the place riding on the seat goes, and what it rode stays.
func (s *seat) stop() {
	if s.moved {
		s.before += max(0, s.m-s.from)
	}
	s.by, s.moved = nil, false
}

// ridden is how far the seat rode in this ride, in whole metres.
func (s *seat) ridden() int {
	d := s.before
	if s.moved {
		d += max(0, s.m-s.from)
	}
	return int(math.Round(d))
}

// rode: the seat moved at all.
func (s *seat) rode() bool { return s.moved || s.before > 0 }

// player is the rider as the game log names them: the name, and the address
// (as the limits count it, from a trusted proxy) and browser of their screen.
func (p *rider) player() logPlayer {
	out := logPlayer{Name: p.Name}
	if p.client != nil {
		out.IP, out.Device = p.client.ip, p.client.device
	}
	return out
}

// logMatch opens a ride in the log as it starts. Its match record goes when
// the countdown ends (listMatch), with who rides then: who leads without a
// trainer turns to watching at the start, and is no player.
func (r *room) logMatch(now time.Time) {
	r.logEnd(now) // one left open, should a ride start again without its end
	for _, p := range r.riders {
		p.st = nil
	}
	r.match, r.seats, r.logged, r.lastAt = randomHex(8), nil, false, now
	r.listAt = time.UnixMilli(r.clock.At)
}

// listMatch writes the match record once the countdown is over, with a seat
// for each who rides then.
func (r *room) listMatch(now time.Time) {
	if r.match == "" || r.logged || now.Before(r.listAt) {
		return
	}
	r.logged, r.lastAt = true, now
	players := []logPlayer{}
	for _, p := range r.riders {
		if s, made := r.seatFor(p); made {
			players = append(players, s.player)
		}
	}
	r.hub.games.write(logMatch{T: "match", Match: r.match, At: now.UTC(), Version: version, Room: r.code, Game: "waaier", Opts: r.opts(), Players: players})
}

// seatFor puts a place that rides on its person's seat, a new one when they
// have none yet in this ride (made).
func (r *room) seatFor(p *rider) (s *seat, made bool) {
	if r.match == "" || !r.logged || p.Watch || !p.On {
		return nil, false
	}
	if s = p.st; s != nil && s.by == p && s.person == p.person {
		return s, false
	}
	r.unsit(p)
	s = nil
	for _, x := range r.seats {
		if x.person == p.person {
			s = x
		}
	}
	if s == nil {
		if len(r.seats) >= maxSeats {
			return nil, false
		}
		s, made = &seat{player: p.player(), person: p.person}, true
		s.player.Seat = len(r.seats)
		r.seats = append(r.seats, s)
	}
	if s.by != nil { // another place of this person rode on it: this one rides on
		s.by.st = nil
		s.stop()
	}
	s.by, p.st = p, s
	return s, made
}

// sit: a place rides, during the ride: it came in, came back, or stopped
// watching. A person new to the ride has a seat record.
func (r *room) sit(p *rider, now time.Time) {
	if s, made := r.seatFor(p); made {
		r.hub.games.write(logSeat{T: "seat", Match: r.match, At: now.UTC(), Player: s.player})
	}
}

// unsit: a place rides no more on its seat: it went, watches, or is another
// person's now; what it rode stays the seat's.
func (r *room) unsit(p *rider) {
	if s := p.st; s != nil {
		if s.by == p {
			s.stop()
		}
		p.st = nil
	}
}

// moves: where the place is now, as its phone says (pos).
func (r *room) moves(p *rider) {
	s, x := p.st, p.pos[0]
	if s == nil || s.by != p || !(x >= 0 && x < 1e7) {
		return
	}
	if !s.moved {
		s.from, s.moved = x, true
	}
	s.m, r.lastAt = x, p.posAt
}

// finish: the place's time at the line (time fin), for the race's winner.
func (r *room) finish(p *rider, x float64) {
	if s := p.st; s != nil && s.by == p && (s.fin == 0 || x < s.fin) {
		s.fin = x
	}
}

// logEnd closes the ride with how far each seat rode, and who won: the
// first over the line in a race, else who rode furthest. A ride nobody
// moved in is closed as left instead; one stopped in its countdown was
// never written.
func (r *room) logEnd(now time.Time) {
	if r.match == "" {
		return
	}
	if !r.logged {
		r.unlog()
		return
	}
	total := make([]int, len(r.seats))
	best, winner, moved, fin := -1, -1, false, 0.0
	for i, s := range r.seats {
		total[i] = s.ridden()
		moved = moved || s.rode()
		if s.fin > 0 && (fin == 0 || s.fin < fin) {
			fin, winner = s.fin, i
		} else if s.fin > 0 && s.fin == fin {
			winner = -1
		}
	}
	for i, t := range total {
		if fin > 0 {
			break // a race: who was first over the line
		}
		if t > best {
			best, winner = t, i
		} else if t == best {
			winner = -1
		}
	}
	if !moved {
		r.logClose(now, "leeg")
		return
	}
	r.hub.games.write(logEnd{T: "end", Match: r.match, At: now.UTC(), Total: total, Winner: winner})
	r.unlog()
}

// logClose: the room goes, or the ride ends, with nobody having ridden.
func (r *room) logClose(now time.Time, reason string) {
	if r.match == "" {
		return
	}
	if r.logged {
		r.hub.games.write(logClose{T: "close", Match: r.match, At: now.UTC(), Reason: reason})
	}
	r.unlog()
}

// unlog: no ride open in the log.
func (r *room) unlog() {
	for _, p := range r.riders {
		p.st = nil
	}
	r.match, r.seats, r.logged = "", nil, false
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
