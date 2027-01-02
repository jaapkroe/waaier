package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"math"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// gameLog keeps a compact record of every ride of a group, and of each ride
// alone the app kept (docs/server.md, "Game log"): one JSON line per event
// in a file per month, games-2026-12.jsonl, in dir. Lines go through a
// bounded queue to one writer goroutine: a slow disk never holds up a room,
// and a full queue drops lines (and says so in the server log) rather than
// block. The writer keeps gameLogMonths of files (prune), each of at most
// most bytes: past it, lines are dropped, and the server log says so once
// that month. Rides alone stop at half of it, so that they never crowd out
// the rides of groups.
type gameLog struct {
	dir  string
	most int64 // bytes in one month file (gameLogCap; tests set less)
	ch   chan lines
	done chan struct{}
	now  func() time.Time // tests

	mu     sync.RWMutex // guards closed against writes racing close
	closed bool
}

const gameLogQueue = 4096

// gameLogCap: the most one month file holds, some 6000 rides of 24 riders,
// so that twelve of them are well under a gigabyte, whoever rides how often.
const gameLogCap = 64 << 20

// gameLogMonths is how many month files the game log keeps: the current
// month and the eleven before it. The writer prunes at its start and every
// pruneEvery.
const (
	gameLogMonths = 12
	pruneEvery    = time.Hour
)

// newGameLog starts the writer for dir and writes that the server started,
// or returns nil (no game log) when dir is empty. A nil *gameLog accepts and
// ignores every write.
func newGameLog(dir string) *gameLog {
	g := startGameLog(dir, time.Now)
	g.write(logStart{T: "start", At: time.Now().UTC(), Version: version})
	return g
}

func startGameLog(dir string, now func() time.Time) *gameLog {
	if dir == "" {
		return nil
	}
	g := &gameLog{dir: dir, most: gameLogCap, ch: make(chan lines, gameLogQueue), done: make(chan struct{}), now: now}
	go g.run()
	return g
}

// lines are records written together, all or none; alone: of a ride alone.
type lines struct {
	b     []byte
	alone bool
}

// write queues record rec as one line; rec is one of the log* kinds below.
func (g *gameLog) write(rec any) { g.queue(false, rec) }

// queue queues recs as lines written together; those of a ride alone only
// while the month file is under half of most.
func (g *gameLog) queue(alone bool, recs ...any) {
	if g == nil {
		return
	}
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false) // a < is one byte, not six
	for _, rec := range recs {
		if err := e.Encode(rec); err != nil {
			log.Printf("game log: unencodable record: %v", err)
			return
		}
	}
	g.mu.RLock()
	defer g.mu.RUnlock()
	if g.closed {
		return
	}
	select {
	case g.ch <- lines{b.Bytes(), alone}:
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
	failing, full, half := false, false, false
	var size int64 // of the month file
	for {
		var line lines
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
			var st os.FileInfo
			if err = os.MkdirAll(g.dir, 0o755); err == nil {
				f, err = os.OpenFile(filepath.Join(g.dir, "games-"+m+".jsonl"), os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o644)
			}
			if err == nil {
				st, err = f.Stat()
			}
			if err != nil {
				if f != nil {
					f.Close()
					f = nil
				}
				if !failing {
					log.Printf("game log: cannot open %s: %v", g.dir, err)
				}
				failing = true
				continue
			}
			failing, full, half, size = false, false, false, st.Size()
		}
		if line.alone && size+int64(len(line.b)) > g.most/2 {
			if !half {
				log.Printf("game log: games-%s.jsonl is half full; more rides alone of this month are dropped", month)
			}
			half = true
			continue
		}
		if size+int64(len(line.b)) > g.most {
			if !full {
				log.Printf("game log: games-%s.jsonl has its %d bytes; more of this month is dropped", month, g.most)
			}
			full = true
			continue
		}
		n, err := f.Write(line.b)
		size += int64(n)
		if err != nil && !failing {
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
// Each starts with t, match and at, in that order, so that a reader can
// tell a record by that start alone.

// logStart: the server started, and the version it runs, so that a reader
// knows what runs before anyone rides. It is of no ride: match is "".
type logStart struct {
	T       string    `json:"t"` // "start"
	Match   string    `json:"match"`
	At      time.Time `json:"at"`
	Version string    `json:"version"`
}

// logPlayer is a rider in a record: the name, the address, the browser
// (device), and the person's key as the ban file has it (bans.go).
type logPlayer struct {
	Seat   int    `json:"seat"`
	Name   string `json:"name"`
	IP     string `json:"ip,omitempty"`
	Device string `json:"device,omitempty"`
	Key    string `json:"key,omitempty"`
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

// logBlock: a rider blocked another (on), or no longer. Of who left or has
// no seat in the ride, the seat is -1; match is "" in the lobby.
type logBlock struct {
	T     string    `json:"t"` // "block"
	Match string    `json:"match"`
	At    time.Time `json:"at"`
	Room  string    `json:"room"`
	On    bool      `json:"on"`
	By    logPlayer `json:"by"`
	Of    logPlayer `json:"of"`
}

// logReport: a rider reported another (reasons in safety.go), who had left
// when left; lines are the last that one typed in the room.
type logReport struct {
	T      string    `json:"t"` // "report"
	Match  string    `json:"match"`
	At     time.Time `json:"at"`
	Room   string    `json:"room"`
	Reason string    `json:"reason"`
	Text   string    `json:"text"`
	By     logPlayer `json:"by"`
	Of     logPlayer `json:"of"`
	Left   bool      `json:"left,omitempty"`
	Lines  []logLine `json:"lines"`
}

type logLine struct {
	At   time.Time `json:"at"`
	Text string    `json:"text"`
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
	placed  bool    // ... it said where it is
	moved   bool    // ... it has moved from there
	before  float64 // metres ridden in places before it: of this person, or before watching
	fin     float64 // seconds to the finish, as the rider's phone timed it; 0: none
}

// maxSeats: the seats in one ride; past it, who comes in is in no seat.
const maxSeats = 4 * mostRiders

// stop: the place riding on the seat goes, and what it rode stays.
func (s *seat) stop() {
	s.bank()
	s.by = nil
}

// bank: what the place rode so far stays the seat's, and it goes on from
// where it next says it is.
func (s *seat) bank() {
	if s.moved {
		s.before += max(0, s.m-s.from)
	}
	s.placed, s.moved = false, false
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

// maxDevice: the bytes of a browser's name in a record, as written.
const maxDevice = 300

// deviceOf is the browser (the User-Agent) as the game log names it: plain
// letters (others are a ?), at most maxDevice bytes once written, \ and "
// counting two.
func deviceOf(ua string) string {
	var b strings.Builder
	n := 0
	for i := 0; i < len(ua); i++ {
		c, w := ua[i], 1
		if c < 0x20 || c > 0x7e {
			c = '?'
		} else if c == '"' || c == '\\' {
			w = 2
		}
		if n += w; n > maxDevice {
			break
		}
		b.WriteByte(c)
	}
	return b.String()
}

// player is the rider as the game log names them: the name, the address (as
// the limits count it, from a trusted proxy) and browser they last came in
// with, and their person (hashed), if their app sent one.
func (p *rider) player() logPlayer {
	out := logPlayer{Name: p.Name, IP: p.ip, Device: p.device}
	if p.person != p.key {
		out.Key = p.person
	}
	return out
}

// What one room writes is bounded, however often its rides start, follow
// another or are joined: a match record of up to mostRiders players for
// each of matchBurst rides, then one each matchEvery; and seat records for
// seatBurst newcomers, then seatBurst an hour. A ride past it is not in the
// log, nor is a newcomer past it (the server log says so once a room).
const (
	matchBurst = 6
	matchEvery = 10 * time.Minute
	seatBurst  = mostRiders
	seatEvery  = time.Hour / seatBurst
)

// spend takes one from an allowance of at most most, one more each every.
func spend(a *allowance, most float64, every time.Duration, now time.Time) bool {
	if a.at.IsZero() {
		a.n = most
	}
	a.n, a.at = min(most, a.n+now.Sub(a.at).Seconds()/every.Seconds()), now
	if a.n < 1 {
		return false
	}
	a.n--
	return true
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
	r.logOf = along{}
}

// listMatch writes the match record once the countdown is over, with a seat
// for each who rides then; when the room has written rides enough of late,
// the ride is not in the log.
func (r *room) listMatch(now time.Time) {
	if r.match == "" || r.logged || now.UnixMilli() < r.clock.At {
		return
	}
	if !spend(&r.matchLeft, matchBurst, matchEvery, now) {
		r.unlog()
		r.toMuch("rides")
		return
	}
	r.logged, r.lastAt = true, now
	players := []logPlayer{}
	for _, p := range r.riders {
		if s, made := r.seatFor(p, false); made {
			players = append(players, s.player)
		}
	}
	r.hub.games.write(logMatch{T: "match", Match: r.match, At: now.UTC(), Version: version, Room: r.code, Game: "waaier", Opts: r.opts(), Players: players})
}

// seatFor puts a place that rides on its person's seat, a new one when they
// have none yet in this ride (made). A new one after the match record is
// written (late) has a seat record of its own, and counts for seatLeft.
func (r *room) seatFor(p *rider, late bool) (s *seat, made bool) {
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
		if len(r.seats) >= maxSeats || late && !spend(&r.seatLeft, seatBurst, seatEvery, time.Now()) {
			r.toMuch("newcomers")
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
	if s, made := r.seatFor(p, true); made {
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

// moves: where the place is now, as its phone says (pos). It rode once it
// is elsewhere than where it first said it was; a ride whose riders stand
// still, though their phones keep saying where, is not moving (rideIdle).
func (r *room) moves(p *rider) {
	s, x := p.st, p.pos[0]
	if s == nil || s.by != p || !(math.Abs(x) < 1e7) {
		return
	}
	if !s.placed {
		s.from, s.m, s.placed = x, x, true
		return
	}
	if x != s.m {
		s.m, s.moved, r.lastAt = x, true, p.posAt
	}
}

// finish: the place's time at the line (time fin), for the race's winner.
func (r *room) finish(p *rider, x float64) {
	if s := p.st; s != nil && s.by == p && (s.fin == 0 || x < s.fin) {
		s.fin = x
	}
}

// logEnd closes the ride with how far each seat rode, and who won: the
// first over the line in a race, else who rode furthest. A ride nobody
// moved in (moves) is closed as left instead; one stopped in its countdown
// was never written.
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
	r.match, r.seats, r.logged, r.logOf = "", nil, false, along{}
}

// toMuch: the server log hears once of a room that rides or comes in more
// often than the game log keeps.
func (r *room) toMuch(what string) {
	if !r.saidMuch {
		r.saidMuch = true
		log.Printf("game log: room %s starts more %s than the log keeps; some are left out", r.code, what)
	}
}

// opts is the plan in short, and the room this one rides along with (its
// code), if any.
func (r *room) opts() map[string]any {
	var p planShort
	json.Unmarshal(r.plan, &p)
	o := p.opts(r.hub)
	if l := r.lead.Load(); l != nil {
		o["follows"] = l.code
	}
	return o
}

// planShort is what the game log keeps of a plan: a ride or a workout,
// which route and which workout, the FTP % level, kept together.
type planShort struct {
	Mode     string `json:"mode"`
	Route    any    `json:"route"`
	From     any    `json:"from"` // where who explore begin: one of ours, or a place
	Even     *bool  `json:"even"`
	Together *bool  `json:"together"`
	Workout  *struct {
		Name string `json:"name"`
	} `json:"workout"`
}

// opts: the plan as a record's opts, with the route's name beside its id;
// a workout by its name only when it is one of the app's own (workoutOf).
func (p planShort) opts(h *hub) map[string]any {
	o := map[string]any{}
	if p.Mode != "" {
		o["mode"] = cut(p.Mode, 40)
	}
	// A group's plan still names the route it had before. Of a place no more than that it is one.
	if p.Mode == "explore" && p.From != nil {
		if p.Route = p.From; !isText(p.From) {
			p.Route = "place"
		}
	}
	if s, ok := p.Route.(string); ok && s != "" {
		o["route"] = cut(s, 60)
		if n := h.nameOf(s); n != "" {
			o["routeName"] = n
		}
	}
	if p.Even != nil {
		o["even"] = *p.Even
	}
	if p.Together != nil {
		o["together"] = *p.Together
	}
	if p.Workout != nil {
		o["workout"] = h.workoutOf(p.Workout.Name)
	}
	return o
}

func isText(x any) bool { _, ok := x.(string); return ok }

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

// What the log writes for a route or workout that is none of the app's own:
// the open road, one's own GPX file, a start of one's own in exploring and
// one's own workout, whose own names and places it never keeps.
var routeLabels = map[string]string{"open": "Open weg", "gpx": "Eigen route", "place": "Eigen startplek"}

const ownWorkout = "Eigen training"

// known is what the app has of its own, by the names the log writes: our
// routes by id (routes.json) and our workouts by their name in each
// language (WORKOUTS in js/engine/workout.js), each to its Dutch one.
type known struct{ routes, workouts map[string]string }

// nameOf: the name of a route as the app shows it: one of ours by its name
// in routes.json, the others by routeLabels; "" for an id not known.
func (h *hub) nameOf(id string) string {
	if n, ok := routeLabels[id]; ok {
		return n
	}
	if h.known == nil {
		return ""
	}
	return h.known().routes[id]
}

// workoutOf: a workout's name as the log writes it: one of the app's own by
// its Dutch name, any other as ownWorkout.
func (h *hub) workoutOf(name string) string {
	if h.known != nil {
		if n, ok := h.known().workouts[name]; ok {
			return n
		}
	}
	return ownWorkout
}

// ourWorkout: one of the app's own workouts in js/engine/workout.js, its
// names, the Dutch one first; quoted: each of them.
var (
	ourWorkout = regexp.MustCompile(`\{ id: '[^']+', name: \[([^\]]+)\]`)
	quoted     = regexp.MustCompile(`'([^']+)'`)
)

// knownOf reads what the app has of its own from its files, once (hub.known);
// none of what is not there.
func knownOf(web fs.FS) known {
	var list []struct{ ID, Name string }
	b, _ := fs.ReadFile(web, "routes.json")
	json.Unmarshal(b, &list)
	k := known{routes: make(map[string]string, len(list)), workouts: map[string]string{}}
	for _, r := range list {
		k.routes[r.ID] = cut(r.Name, 60)
	}
	b, _ = fs.ReadFile(web, "js/engine/workout.js")
	for _, m := range ourWorkout.FindAllSubmatch(b, -1) {
		names := quoted.FindAllSubmatch(m[1], -1)
		for _, n := range names {
			k.workouts[string(n[1])] = cut(string(names[0][1]), 60)
		}
	}
	return k
}

// ---- a ride alone -------------------------------------------------------------

// soloRide is what the app sends of a ride alone it kept: the name the
// rider goes by, the plan in short, and how long ago it started (secs) and
// how far it went (m). Nothing else is taken: a body with another field, or
// more after it, is refused.
type soloRide struct {
	Name string     `json:"name"`
	Plan *planShort `json:"plan"`
	Secs float64    `json:"secs"`
	M    float64    `json:"m"`
}

// A body of a ride alone holds at most maxSolo bytes and comes in soloIn;
// it went at least a metre and less than maxSoloM. An address sends
// matchBurst of them at once, then one each matchEvery, as a room starts
// rides, its IPv6 /56 and its network more (limit); the match goes back at
// most soloFor.
const (
	maxSolo  = 1 << 10
	soloIn   = 10 * time.Second
	maxSoloM = 1e7
	soloFor  = 24 * time.Hour
)

// logSolo is POST /api/solo: a ride alone that the app kept, written as a
// match of one seat, from secs ago, and its end now. Without a game log it
// writes nothing.
func (h *hub) logSolo(lim *limit) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if h.games == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		ip := netOf(h.clientIP(r), 32, 64)
		done := lim.let(w, ip)
		if done == nil {
			return
		}
		defer done()
		// JSON only: another site's page cannot send it without asking first.
		if t, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); t != "application/json" {
			http.Error(w, "json only", http.StatusUnsupportedMediaType)
			return
		}
		http.NewResponseController(w).SetReadDeadline(time.Now().Add(soloIn))
		var x soloRide
		d := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxSolo))
		d.DisallowUnknownFields()
		err := d.Decode(&x)
		if err == nil {
			if _, end := d.Token(); end != io.EOF {
				err = errors.New("more after the ride")
			}
		}
		if err != nil || x.Plan == nil || x.Secs < 0 || x.M < 1 || x.M >= maxSoloM {
			code := http.StatusBadRequest
			if big := (*http.MaxBytesError)(nil); errors.As(err, &big) {
				code = http.StatusRequestEntityTooLarge
			}
			http.Error(w, "no ride", code)
			return
		}
		p := profile{Name: x.Name}
		p.clean()
		now := time.Now().UTC()
		match := randomHex(8)
		h.games.queue(true,
			logMatch{T: "match", Match: match, At: now.Add(-time.Duration(min(x.Secs, soloFor.Seconds()) * float64(time.Second))),
				Version: version, Room: "", Game: "waaier", Opts: x.Plan.opts(h),
				Players: []logPlayer{{Seat: 0, Name: p.Name, IP: ip, Device: deviceOf(r.UserAgent())}}},
			logEnd{T: "end", Match: match, At: now, Total: []int{int(math.Round(x.M))}, Winner: 0})
		w.WriteHeader(http.StatusNoContent)
	}
}
