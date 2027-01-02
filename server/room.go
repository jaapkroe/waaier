package main

import (
	"cmp"
	"crypto/subtle"
	"encoding/json"
	"math"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"

	"indoortourist/server/words"
)

const (
	tick       = 250 * time.Millisecond // how often everyone hears where the others are
	awayAfter  = 20 * time.Second       // a host or coach away for this long is replaced, until back
	forgetRide = 30 * time.Minute       // a rider away for this long has left
	freeAfter  = 2 * time.Minute        // ... or this long, when the room is full and someone new comes
	askAgain   = time.Minute            // who heard no asks for a place again after this
	closeAfter = 15 * time.Minute       // an empty room closes; a club's sleeps
	clubSleep  = 56 * 24 * time.Hour    // ... and one named in the app, asleep eight weeks, goes (hub.sweep),
	newClub    = 8 * 24 * time.Hour     // ... or a week and a day, when nobody rode in it yet
	farM       = 1000                   // m: a ride counts for a club (rode) once two of its places rode this far
	countdown  = 5 * time.Second        // before the ride, once everyone can ride it (gather),
	waitMost   = 60 * time.Second       // ... which it waits for this long at most
	stateBurst = 8                      // states sent at once, then one each tick (changed)
	rideIdle   = 10 * time.Minute       // a ride nobody has moved in for this long is over, for the game log
	maxPlan    = 64 << 10
	maxSDP     = 16 << 10
	ownLimit   = 0.05            // how far a rider may set their own level, unless the coach says otherwise
	maxOwn     = 0.1             // ... and at most
	maxText    = 60              // characters in the coach's word, big on a screen,
	maxChat    = 200             // ... and in a rider's message
	talkMost   = 6               // messages, thumbs and the coach's words in a row,
	talkEvery  = 2 * time.Second // ... then one each this long
	maxTimes   = 16              // a rider's times in one ride: the finish, the climbs, the sprint
	maxOut     = 2 * mostRiders  // who are kept out (kicked): past it the first put out may come back
	maxLevels  = 4 * mostRiders  // each person's own level, kept from ride to ride (adjP)
	maxWay     = 500             // turns and squares of land in one ride of who explore (bend)
)

// phrases are what the app says in each rider's own language (say, chat);
// count is the coach's countdown.
var phrases = map[string]bool{"count": true, "sprint": true, "push": true, "easy": true, "last": true, "drink": true, "well": true, "nice": true, "wait": true, "slow": true, "stop": true, "back": true}

// message is anything a client sends; T says what, and which fields count.
type message struct {
	T     string          `json:"t"`
	Code  string          `json:"code"`
	Key   string          `json:"key"`
	Rider *profile        `json:"rider"`
	Plan  json.RawMessage `json:"plan"`
	Route json.RawMessage `json:"route"`
	ID    string          `json:"id"`
	Op    string          `json:"op"`
	X     float64         `json:"x"`
	P     []float64       `json:"p"`
	Ride  int             `json:"ride"` // there, and a start to wait no longer: which ride
	At    float64         `json:"at"`   // pos: when that was, ms by the server's clock as the phone has it
	To    string          `json:"to"`
	Desc  *desc           `json:"desc"`
	Mic   bool            `json:"mic"`
	Cam   bool            `json:"cam"`
	C     float64         `json:"c"`

	Person string `json:"person"` // the browser's own key, the same in every tab
	As     string `json:"as"`     // join in this place, of a rider who is away, once let
	New    bool   `json:"new"`    // ... or as someone new, though a rider who is away has my name
	Ok     bool   `json:"ok"`
	When   *when  `json:"when"`
	Mate   string `json:"mate"`   // join as a rider's second screen, with the key they got (mate.go)
	Own    string `json:"own"`    // join a club of CLUBS as its host, with the key CLUBS gave it,
	Take   bool   `json:"take"`   // ... from its link just opened: also when the role was handed on
	K      string `json:"k"`      // say, chat: one of the phrases
	N      int    `json:"n"`      // ... a countdown of this many seconds
	Text   string `json:"text"`   // ... or a message as typed; or what happened, in a report
	Reason string `json:"reason"` // why a rider is reported (reasons in safety.go)
	S      *sum   `json:"s"`      // a rider's own numbers of the ride
	Pass   *proof `json:"pass"`   // the host's pass (pass.go)
	Way    *bend  `json:"way"`    // who explore: what changes on the road ahead
}

// bend is what changes on the road ahead of a group that explores, from who
// leads: a turn taken, or a square of land that is there now. Every phone goes
// through a ride's list of them in this order, and so rides the same road
// (docs/server.md, "Exploring together").
type bend struct {
	D    int     `json:"d"`              // for who is so many m along: further than anyone is,
	To   string  `json:"to,omitempty"`   // ... left, right, or on: the turn taken back
	Land *[2]int `json:"land,omitempty"` // ... or that square
}

func (b *bend) ok() bool {
	const far = 1000 // squares from the start, 4000 km
	if b == nil || b.D < 0 || b.D > maxSoloM {
		return false
	}
	if l := b.Land; l != nil {
		return b.To == "" && max(l[0], l[1]) <= far && min(l[0], l[1]) >= -far
	}
	return b.To == "left" || b.To == "right" || b.To == "on"
}

// sum is a rider's own numbers of a ride, as their phone made them, for the
// group's overview after it. Whose they are, the room says.
type sum struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Color   int    `json:"color"`
	Ftp     int    `json:"ftp"`
	Est     bool   `json:"est,omitempty"`
	MaxHr   int    `json:"maxhr"`
	Secs    int    `json:"secs"`    // ridden
	Dist    int    `json:"dist"`    // m
	Power   int    `json:"power"`   // W, on average
	Np      int    `json:"np"`      // W, normalized
	Hr      int    `json:"hr"`      // bpm, on average
	On      int    `json:"on"`      // s on target,
	Aimed   int    `json:"aimed"`   // ... of the seconds with one
	Zones   []int  `json:"zones"`   // s in each power zone, 1 to 7
	HrZones []int  `json:"hrzones"` // s in each heart rate zone, 1 to 5
}

func (s *sum) clean() {
	const day = 86400
	s.Secs = min(day, max(0, s.Secs))
	s.Dist = min(1000000, max(0, s.Dist))
	s.Power, s.Np = min(3000, max(0, s.Power)), min(3000, max(0, s.Np))
	s.Hr = min(250, max(0, s.Hr))
	s.Aimed = min(s.Secs, max(0, s.Aimed))
	s.On = min(s.Aimed, max(0, s.On))
	s.Zones, s.HrZones = secs(s.Zones, 7, day), secs(s.HrZones, 5, day)
}

// secs: n numbers of seconds, each 0 to most.
func secs(a []int, n, most int) []int {
	out := make([]int, n)
	for i := range min(n, len(a)) {
		out[i] = min(most, max(0, a[i]))
	}
	return out
}

// when is a club's ride each week: a weekday (0 is Sunday) and a time, in
// minutes after midnight, in each rider's own time.
type when struct {
	Day int `json:"day"`
	Min int `json:"min"`
}

func (w *when) ok() bool {
	return w == nil || w.Day >= 0 && w.Day <= 6 && w.Min >= 0 && w.Min < 24*60
}

// ran is a place that went during the ride, with its times: still in the
// ride's result, until the next start. Whose it was stays here.
type ran struct {
	ID     string             `json:"id"`
	Name   string             `json:"name"`
	Color  int                `json:"color"`
	Est    bool               `json:"est,omitempty"`
	Times  map[string]float64 `json:"times"`
	person string
}

// kicked is one put out, as the room shows it: their name, not their keys.
type kicked struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type desc struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

// profile is what a rider shows the others: what the coach needs to set
// targets, and how the 3D world draws them. The weight stays on the phone.
type profile struct {
	Name   string  `json:"name"`
	Ftp    int     `json:"ftp"`
	Est    bool    `json:"est,omitempty"`    // the FTP is a guess from level and weight
	MaxHr  int     `json:"maxhr"`            // the rider's own maximum heart rate; 0: not given (the app sends no guess)
	Lthr   int     `json:"lthr,omitempty"`   // the threshold heart rate, for a ceiling of it (clock.Lt)
	Beat   int     `json:"beat,omitempty"`   // the same as the rider's own last rides have it, of who turned that on: for the coach to hold today against
	PZones []int   `json:"pzones,omitempty"` // zones of the rider's own, for the coach's graphs: the % of the FTP up to which each of the power goes but the last
	HZones []int   `json:"hzones,omitempty"` // and the beats at which those of the heart start, from the second
	Own    float64 `json:"own,omitempty"`    // the rider's own level in a workout, on top of the coach's
	Color  int     `json:"color"`
	Woman  bool    `json:"woman,omitempty"` // the rider is drawn as a woman
	Skin   int     `json:"skin,omitempty"`  // the rider's skin, 1 light to 7 dark; 0: by their name
	Hair   int     `json:"hair,omitempty"`  // the rider's hair, 1 to 8 (web/js/view/rider3d.js's HAIRS); 0: by their name
	Kit    kit     `json:"kit,omitzero"`    // what the rider wears
	Ready  bool    `json:"ready"`           // a trainer is connected, or a power meter
	Meter  bool    `json:"meter,omitempty"` // ready with a power meter only: no trainer
	Watch  bool    `json:"watch,omitempty"` // watches or coaches: no place on the road
}

// kit is what a rider wears, by the numbers of web/js/engine/kit.js (its
// CHOICES): each from 1, 0 as their seed or else their name has it. The jersey's own colour is
// the profile's Color.
type kit struct {
	Design int `json:"design,omitempty"` // of the jersey
	Second int `json:"second,omitempty"` // the design's colour
	Shorts int `json:"shorts,omitempty"`
	Helmet int `json:"helmet,omitempty"`
	Socks  int `json:"socks,omitempty"`
	High   int `json:"high,omitempty"` // the socks: 1 short, 2 long
	Bike   int `json:"bike,omitempty"`
	Seed   int `json:"seed,omitempty"` // what the rest is drawn by in place of the name
}

// How many colours (COLOURS) and designs (DESIGNS) web/js/engine/kit.js has.
const (
	colours = 18
	designs = 13
)

// A number this server does not know, of a newer app's, is as none chosen.
func (k *kit) clean() {
	for _, x := range []struct {
		n    *int
		most int
	}{{&k.Design, designs}, {&k.Second, colours}, {&k.Shorts, colours}, {&k.Helmet, colours}, {&k.Socks, colours}, {&k.High, 2}, {&k.Bike, colours}, {&k.Seed, 9999}} {
		if *x.n < 0 || *x.n > x.most {
			*x.n = 0
		}
	}
}

// rising is the edges of zones as they came: n of them, each above the last, from lo to hi; else none.
func rising(x []int, n, lo, hi int) []int {
	if len(x) != n || x[0] < lo || x[n-1] > hi {
		return nil
	}
	for i := 1; i < n; i++ {
		if x[i] <= x[i-1] {
			return nil
		}
	}
	return x
}

func (p *profile) clean() {
	name := strings.Map(func(r rune) rune {
		if !unicode.IsPrint(r) {
			return -1
		}
		return r
	}, strings.TrimSpace(p.Name))
	if r := []rune(name); len(r) > 16 {
		name = string(r[:16])
	}
	if name == "" {
		name = "?"
	}
	p.Name = name
	p.Ftp = min(600, max(50, p.Ftp))
	if p.MaxHr != 0 {
		p.MaxHr = min(230, max(100, p.MaxHr))
	}
	if p.Lthr != 0 {
		p.Lthr = min(220, max(80, p.Lthr))
	}
	if p.Beat != 0 {
		p.Beat = min(220, max(80, p.Beat))
	}
	p.PZones, p.HZones = rising(p.PZones, 6, 10, 500), rising(p.HZones, 4, 40, 230)
	if p.Own != 0 {
		p.Own = clamp(p.Own, 0.8, 1.2)
	}
	p.Color = min(colours-1, max(0, p.Color))
	p.Skin, p.Hair = min(7, max(0, p.Skin)), min(8, max(0, p.Hair))
	p.Kit.clean()
	p.Meter = p.Meter && p.Ready
}

func clamp(x, lo, hi float64) float64 {
	if x != x { // NaN
		return lo
	}
	return min(hi, max(lo, x))
}

// call is a rider's part in the call, as in jannie: a session the browser
// names, so that a description for an earlier one cannot reach a later one.
type call struct {
	ID  string `json:"id"`
	Mic bool   `json:"mic"`
	Cam bool   `json:"cam"`
}

type rider struct {
	ID string `json:"id"`
	profile
	On    bool               `json:"on"`
	Call  *call              `json:"call,omitempty"`
	There bool               `json:"there,omitempty"` // this ride's road is on their screen: they can ride (gather)
	Times map[string]float64 `json:"times,omitempty"` // this ride's, in seconds: fin, k1, s, …

	Blocked bool `json:"blocked,omitempty"` // to who gets this state, they blocked this rider (sees)

	Ask string `json:"ask,omitempty"` // the name of who asks to ride on in this place, on another screen

	key    string
	person string // whose place it is: the key of their browser, else (an older app) the place's own
	client *client
	ip     string  // where they last came in from (client.ip),
	device string  // ... and with what browser, for the game log
	asker  *client // who asks for this place (Ask), until the host or coach says yes or no
	askP   string  // ... and their person
	away   time.Time
	pos    []float64
	posAt  time.Time
	fresh  bool
	from   float64 // where it first said it was in this ride (pos), for far
	far    bool    // ... it rode farM from there in this ride
	mate   string  // the key of this rider's second screen, in a link (mate.go)
	mateR  string  // ... the key it came in with, for when it comes back
	mateC  *client // ... and that screen
	talk   float64 // messages they may still send in a row (talks)
	talkAt time.Time
	showed time.Time // when they last showed a pass (pass.go)
	st     *seat     // its seat in the game log's ride, while it rides on it (gamelog.go)
}

// said is when a place (pos) was true: at, in ms by this clock as the phone
// has it, but no more than a second ago and never later than now; now for an
// older app, which does not say.
func said(at float64, now time.Time) time.Time {
	ago := float64(now.UnixMilli()) - at
	if at <= 0 || ago <= 0 {
		return now
	}
	return now.Add(-time.Duration(min(ago, 1000)) * time.Millisecond)
}

// clock is the workout as the coach leads it: Pos seconds at At (ms), going
// on from there while Run. Before the ride At is when it begins, as things
// stand (gather). A phone works out the rest.
type clock struct {
	Pos   float64            `json:"pos"`
	At    int64              `json:"at"`
	Run   bool               `json:"run"`
	Level float64            `json:"level"`         // for everyone, 1 is as planned
	Adj   map[string]float64 `json:"adj,omitempty"` // for one rider, on top
	Rpm   float64            `json:"rpm,omitempty"` // extra targets: cadence,
	Hr    float64            `json:"hr,omitempty"`  // and a ceiling, as a share of each rider's maximum
	Lt    float64            `json:"lt,omitempty"`  // ... or of their threshold heart rate
	Own   float64            `json:"own,omitempty"` // how far each rider may set their own level, either way
}

func (c *clock) now(t time.Time) float64 {
	if !c.Run {
		return c.Pos
	}
	return c.Pos + max(0, float64(t.UnixMilli()-c.At)/1000)
}

type room struct {
	hub  *hub
	code string
	by   []string // the address and network that opened it, while it counts for them (hub.made): the hub's to change

	mu     sync.Mutex
	riders []*rider
	host   string
	coach  string
	hostP  string // the roles are a person's: who comes back, has theirs back
	coachP string
	phase  string // lobby or ride
	ride   int    // counts the rides, so a phone knows a new one
	plan   json.RawMessage
	route  json.RawMessage
	routeV int
	clock  clock
	way    []bend // of this ride, where the group explores
	empty  time.Time
	paid   time.Time          // until when a pass shown here counts (pass.go)
	locked bool               // nobody new comes in
	out    map[string]string  // the persons and places put out, who may not come back: by whose kick
	kicked []kicked           // ... who they are, for the host or coach to let back (unkick)
	adjP   map[string]float64 // each person's own level (clock.Adj), from ride to ride
	club   string             // a club's name: at /c/<name>, and it stays when empty
	fixed  bool               // ... for good: of CLUBS
	ownKey string             // ... whose host comes with this key (CLUBS host=), if any
	when   *when              // ... and its ride each week
	idle   bool               // ... asleep: nobody there for a while
	rode   bool               // a ride of two or more was ridden here: two places a kilometre each (far)
	far    int                // ... the places that rode a kilometre in this ride
	open   bool               // listed for everyone on this server (hub.list), to join without a code
	named  string             // the route's name, for that list
	shows  shown              // ... and what it shows of the plan, read once as it comes
	links                     // following another room, or followed (follow.go)

	blocks  []block  // who blocked whom (safety.go),
	typed   []typed  // ... and for a report the last lines typed,
	leavers []leaver // ... and who left last

	nay map[string]time.Time // the persons who heard no to their ask for a place, and when

	budget   float64   // states that may go to everyone at once (changed),
	budgetAt time.Time // ... as of then
	dirty    bool      // the state changed, and goes with the next beat
	routeOut bool      // the route changed, and goes with the next beat

	sums  []sum  // each rider's own numbers of the last ride, for the overview after it
	done  []ran  // places that went during the ride, with their times
	said  []byte // the coach's last word to everyone, for the rooms that follow this one
	saidN int    // ... counted

	// The ride in the game log (gamelog.go): its id ("" when none is open),
	// whether it is written, its seats, when anyone last moved in it, and the
	// ride of another room it rides along with. What the room may still
	// write, and whether the server log heard it wrote too much.
	match     string
	logged    bool
	seats     []*seat
	lastAt    time.Time
	logOf     along
	anew      bool // a ride from before a restart (rooms.go), not in the log again until someone comes back
	matchLeft allowance
	seatLeft  allowance
	saidMuch  bool
}

// along: a ride of another room (follow), by its room and number.
type along struct {
	l    *room
	ride int
}

func newRoom(h *hub, code string) *room {
	return &room{hub: h, code: code, phase: "lobby", plan: json.RawMessage("{}"), clock: clock{Level: 1, Own: ownLimit}, empty: time.Now(), out: map[string]string{}, adjP: map[string]float64{}, nay: map[string]time.Time{}}
}

func (r *room) byID(id string) *rider {
	for _, p := range r.riders {
		if p.ID == id {
			return p
		}
	}
	return nil
}

func (r *room) state() []byte {
	r.publish()
	return r.stateOf(r.riders)
}

func (r *room) stateOf(riders []*rider) []byte {
	return mustJSON(map[string]any{"t": "room", "now": time.Now().UnixMilli(), "room": map[string]any{
		"code": r.code, "riders": riders, "host": r.host, "coach": r.coach, "phase": r.phase, "ride": r.ride,
		"plan": r.plan, "routeV": r.routeV, "clock": r.clock, "way": r.way, "locked": r.locked, "club": r.club, "when": r.when,
		"open": r.open, "follows": r.leadAs, "trail": r.trailList(), "sums": r.sums, "out": r.kicked, "stands": r.stands(), "done": r.done, "unpaid": r.unpaid(time.Now()),
	}})
}

func (r *room) all(b []byte) {
	for _, p := range r.riders {
		if p.client != nil {
			p.client.raw(b)
		}
		if p.mateC != nil {
			p.mateC.raw(b)
		}
	}
}

// run passes the positions on and keeps the room tidy, until it is empty.
func (r *room) run() {
	t := time.NewTicker(tick)
	defer t.Stop()
	for now := range t.C {
		if !r.beat(now) {
			return
		}
	}
}

// beat is one tick; false once the room has closed, or a club's sleeps.
func (r *room) beat(now time.Time) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	changed := false
	kept := r.riders[:0]
	online := 0
	for _, p := range r.riders {
		if p.On {
			online++
		} else if now.Sub(p.away) > forgetRide {
			r.leaves(p)
			r.ran(p)
			r.unsit(p)
			p.refuse()
			p.unmate()
			changed = true
			continue
		}
		kept = append(kept, p)
	}
	r.riders = kept
	if online > 0 {
		r.empty = time.Time{}
	} else if r.empty.IsZero() {
		r.empty = now
	}
	r.tell()
	r.listMatch(now)
	if r.match != "" && now.Sub(r.lastAt) > rideIdle {
		r.logEnd(now)
	}
	if online == 0 {
		if now.Sub(r.empty) < closeAfter {
			return true
		}
		r.logClose(now, "leeg")
		r.unfollow()
		if r.club == "" {
			for _, p := range r.riders {
				p.unmate()
			}
			r.hub.drop(r)
			r.closed.Store(true)
		} else {
			r.sleep()
		}
		return false
	}
	poked := r.poke.Swap(false)
	follows, route := r.takeOver()
	gathered := r.gather(now)
	if r.roles(now) || changed || poked || follows || gathered || r.dirty && r.spend(now, true) {
		r.flush()
	}
	if route || r.routeOut {
		r.routeOut = false
		r.all(r.routeMsg())
	}
	if r.phase == "ride" {
		pack := [][]any{}
		news := false
		for _, p := range r.riders {
			if p.pos == nil || now.Sub(p.posAt) > 15*time.Second {
				continue
			}
			news = news || p.fresh
			p.fresh = false
			pack = append(pack, []any{p.ID, now.Sub(p.posAt).Milliseconds(), p.pos})
		}
		if news {
			r.all(mustJSON(map[string]any{"t": "pack", "r": pack}))
		}
	}
	return true
}

// waits: the ride has yet to come to its countdown.
func (r *room) waits(now time.Time) bool {
	return r.phase == "ride" && r.clock.At > now.Add(countdown).UnixMilli()
}

// loads: how many who are here to ride cannot yet: their phone still makes
// this ride's road (there).
func (r *room) loads() (n int) {
	for _, p := range r.riders {
		if p.On && !p.Watch && !p.There {
			n++
		}
	}
	return n
}

// gather, on each beat: a ride that waits goes into its countdown once
// everyone who is here to ride can, and in the rooms that ride along too.
// Who drops out is not waited for. A room that rides along hears it from the
// one that leads.
func (r *room) gather(now time.Time) bool {
	if !r.waits(now) || r.lead.Load() != nil || r.loads() > 0 {
		return false
	}
	for _, t := range r.trailList() {
		if t.Riders > 0 && (t.Ride != r.ride || t.Loads > 0) {
			return false
		}
	}
	r.clock.At = now.Add(countdown).UnixMilli()
	return true
}

// roles says who has the host's and the coach's role now. A role is a
// person's (hostP, coachP): while they are away someone who is there stands
// in as host, and there is no coach, or one the stand-in made it for now;
// who comes back has theirs back, until they hand it over or leave.
func (r *room) roles(now time.Time) bool {
	missing := func(id string) bool {
		p := r.byID(id)
		return p == nil || !p.On && now.Sub(p.away) > awayAfter
	}
	was := r.host + " " + r.coach
	if c := r.byID(r.coach); r.coach != "" && (missing(r.coach) || c.person != r.coachP && r.here(r.coachP) != nil) {
		r.coach = ""
	}
	if p := r.here(r.coachP); r.coach == "" && p != nil {
		r.coach = p.ID
	}
	if p, h := r.here(r.hostP), r.byID(r.host); p != nil && (h == nil || h.person != r.hostP || missing(r.host)) {
		r.host = p.ID
	} else if missing(r.host) {
		for _, p := range r.riders {
			if p.On {
				r.host = p.ID
				if r.unowned() {
					r.hostP = p.person
				}
				break
			}
		}
	}
	return was != r.host+" "+r.coach
}

// ridden: a ride of the room counts (rode, for a club's sleep) once two of
// its places each rode farM in it, from where they first said they were:
// not two tabs that were only there at the start. By what the phones say.
func (r *room) ridden(p *rider) {
	if r.rode || p.far || !(p.pos[0]-p.from >= farM) {
		return
	}
	p.far = true
	r.far++
	r.rode = r.far >= 2
}

// unowned: the host's role is nobody's, and whoever is host now has it.
// Not in a club of CLUBS: only its key (join own) makes one its host, so
// that who comes first after a restart only stands in.
func (r *room) unowned() bool { return r.hostP == "" && !r.fixed }

// sleep: a club's room that everyone left keeps its name, plan, route, time
// and roles (hostP, coachP) and each one's level for the next ride, and lets
// the places go; it wakes when someone comes (join). Who was put out, was
// so for this time: they may come next time.
func (r *room) sleep() {
	for _, p := range r.riders {
		p.refuse()
		p.unmate()
	}
	r.riders, r.phase, r.locked, r.idle, r.sums, r.done = nil, "lobby", false, true, nil, nil
	r.out, r.kicked = map[string]string{}, nil
	r.shut.Store(false)
	r.tmu.Lock()
	r.nope = nil // who was let go may follow it again next time
	r.tmu.Unlock()
	r.clock = clock{Level: 1, Own: ownLimit}
	r.publish() // for who follows it
}

// keeps: may this rider change what stays of a club: its time, the list of
// open rides, riding along, who is out? Its own host or coach (hostP,
// coachP, or whom they handed it to), not one who stands in for them now,
// who may have come first by chance. In another room, the host or coach.
func (r *room) keeps(p *rider) bool {
	boss := p.ID == r.host || p.ID == r.coach
	return boss && (r.club == "" || p.person == r.hostP || p.person == r.coachP)
}

// stands: the host and coach who only stand in, in a club (keeps), for the app.
func (r *room) stands() []string {
	var out []string
	for _, id := range []string{r.host, r.coach} {
		if p := r.byID(id); p != nil && !r.keeps(p) && !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}

// here: a place of this person that is here now.
func (r *room) here(person string) *rider {
	for _, p := range r.riders {
		if person != "" && p.person == person && p.On {
			return p
		}
	}
	return nil
}

// remove takes a place away; who asked for it hears no.
func (r *room) remove(p *rider) {
	r.leaves(p)
	r.ran(p)
	r.unsit(p)
	r.riders = slices.DeleteFunc(r.riders, func(o *rider) bool { return o == p })
	delete(r.clock.Adj, p.ID)
	p.refuse()
	p.unmate()
}

// ran: a place that goes during the ride or in the lobby after it, freed or
// left or off the road, leaves its times in the result (done) until the next
// start, which clears them all; who comes back in a new place, or rides
// again in this one, has them back (back).
func (r *room) ran(p *rider) {
	if p.Watch || len(p.Times) == 0 || len(r.done) >= 2*mostRiders {
		return
	}
	r.done = append(r.done, ran{ID: p.ID, Name: p.Name, Color: p.Color, Est: p.Est, Times: p.Times, person: p.person})
}

// back: a rider's times of this ride that went into done, theirs again, so
// that done holds none of a place that rides.
func (r *room) back(p *rider) {
	if i := slices.IndexFunc(r.done, func(x ran) bool { return x.person == p.person }); i >= 0 && !p.Watch {
		p.Times = r.done[i].Times
		r.done = slices.Delete(r.done, i, i+1)
	}
}

// limit: how many riders there may be, or watchers (watch).
func (r *room) limit(watch bool) int {
	if watch {
		return maxWatchers
	}
	return r.hub.cfg.Riders
}

// count: the places of riders, or of watchers.
func (r *room) count(watch bool) int {
	n := 0
	for _, p := range r.riders {
		if p.Watch == watch {
			n++
		}
	}
	return n
}

// kind: a place may become a rider's or a watcher's when there is room for
// one more of that; else it stays what it was.
func (r *room) kind(p *rider, watch bool) bool {
	if watch == p.Watch || r.count(watch) < r.limit(watch) {
		return watch
	}
	return p.Watch
}

// seat: room for one more rider or watcher; full, the place of the one of
// that kind who is away longest, a while, goes to them.
func (r *room) seat(watch bool, now time.Time) bool {
	if r.count(watch) < r.limit(watch) {
		return true
	}
	var long *rider
	for _, o := range r.riders {
		if o.Watch == watch && !o.On && now.Sub(o.away) > freeAfter && (long == nil || o.away.Before(long.away)) {
			long = o
		}
	}
	if long != nil {
		r.remove(long)
	}
	return long != nil
}

// refuse: the one who asked for this place does not get it.
func (p *rider) refuse() {
	if p.asker != nil {
		p.asker.fail("refused")
	}
	p.asker, p.Ask, p.askP = nil, "", ""
}

// forget: who left drops their roles, unless they are still here in another
// tab; a tab that is away does not count, or the roles would come back with it.
func (r *room) forget(person string) {
	for _, p := range r.riders {
		if p.person == person && p.On {
			return
		}
	}
	if r.hostP == person {
		r.hostP = ""
	}
	if r.coachP == person {
		r.coachP = ""
	}
}

// unask: who asked for a place has gone, or asks again.
func (r *room) unask(c *client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, p := range r.riders {
		if p.asker == c {
			p.asker, p.Ask, p.askP = nil, "", ""
			r.changed()
		}
	}
}

// awayList: the places of riders who are away with this name, for who may
// be one of them.
func (r *room) awayList(name string) []map[string]string {
	out := []map[string]string{}
	for _, p := range r.riders {
		if !p.On && strings.EqualFold(p.Name, name) {
			out = append(out, map[string]string{"id": p.ID, "name": p.Name})
		}
	}
	return out
}

// gone: the connection ended; the place is kept.
func (r *room) gone(c *client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p := c.rider; p != nil && p.client == c {
		p.client, p.On, p.Call, p.away = nil, false, nil, time.Now()
		r.changed()
	}
	if p := c.mate; p != nil && p.mateC == c {
		p.mateC = nil
	}
}

// leads: may this rider set the pace of the workout? The coach, and without
// one the host.
func (r *room) leads(p *rider) bool { return p.ID == r.coach || r.coach == "" && p.ID == r.host }

func (c *client) fail(code string) { c.send(map[string]string{"t": "error", "code": code}) }

func (c *client) handle(m *message) {
	switch m.T {
	case "ping":
		c.send(map[string]any{"t": "pong", "c": m.C, "now": time.Now().UnixMilli()})
		return
	case "join":
		c.join(m)
		return
	}
	r, p := c.room, c.rider
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if c.mate != nil {
		if m.T == "remote" {
			c.remote(m)
		}
		return
	}
	if p.client != c { // the same rider came in elsewhere, or was put out
		return
	}
	boss := p.ID == r.host || p.ID == r.coach
	o := r.byID(m.ID) // the rider a message is about
	if r.lead.Load() != nil && (m.T == "plan" || m.T == "route" || m.T == "start" || m.T == "stop" || m.T == "clock" && m.Op != "adj") {
		return // the room it follows says
	}
	switch m.T {
	case "pos": // several times a second, so first; nobody hears it before the next tick
		if len(m.P) >= 7 && len(m.P) <= 10 && r.phase == "ride" && !p.Watch {
			if p.pos == nil {
				p.from = m.P[0]
			}
			p.pos, p.posAt, p.fresh = m.P, said(m.At, time.Now()), true
			r.moves(p)
			r.ridden(p)
		}
		return
	case "rtc":
		if from := p.Call; from != nil && m.Desc != nil && (m.Desc.Type == "offer" || m.Desc.Type == "answer") && len(m.Desc.SDP) <= maxSDP {
			for _, o := range r.riders {
				if o != p && o.client != nil && o.Call != nil && o.Call.ID == m.To && !r.apart(p.person, o.person) {
					o.client.send(map[string]any{"t": "rtc", "from": from.ID, "desc": m.Desc})
				}
			}
		}
		return
	case "call": // a session id of one's own: one taken by another would hear what is meant for them, and speak as them
		taken := slices.ContainsFunc(r.riders, func(o *rider) bool { return o != p && o.Call != nil && o.Call.ID == m.ID })
		if m.ID == "" {
			p.Call = nil
		} else if len(m.ID) >= 8 && len(m.ID) <= 32 && !taken {
			p.Call = &call{ID: m.ID, Mic: m.Mic, Cam: m.Cam}
		}
	case "me":
		if m.Rider == nil {
			return
		}
		m.Rider.clean()
		if m.Rider.Name != p.Name && words.Offensive(m.Rider.Name) { // the name stays, the rest is taken
			m.Rider.Name = p.Name
			c.send(map[string]string{"t": "no", "code": "taken"})
		}
		m.Rider.Watch = r.kind(p, m.Rider.Watch)
		m.Rider.Own = r.own(m.Rider.Own)
		watched := p.Watch
		if m.Rider.Watch && !p.Watch { // off the road; what was ridden stays in the result
			r.ran(p)
			p.pos, p.Times = nil, nil
		}
		p.profile = *m.Rider
		if watched && !p.Watch { // on the road again: what was ridden too
			r.back(p)
		}
		if p.Watch { // the game log: a seat of who rides
			r.unsit(p)
		} else {
			r.sit(p, time.Now())
		}
	case "plan":
		if !boss || len(m.Plan) == 0 || len(m.Plan) > maxPlan || m.Plan[0] != '{' {
			return
		}
		r.plan, r.shows = m.Plan, showing(m.Plan)
	case "route":
		if !boss || len(m.Route) == 0 || m.Route[0] != '{' {
			return
		}
		r.route = m.Route
		r.routeV++
		r.named = routeName(m.Route)
		r.routeOut = true // with the next beat: a route is up to 400 KiB
		r.changed()
		return
	case "coach": // hands the role over, or takes it away
		// One who stands in for the host, or coaches for now, does so only
		// for now: the role stays the coach's, who has it back on return,
		// and is not theirs to give while the coach is here. Whose it is,
		// is the person's, not the place's.
		mine := r.coachP != "" && p.person == r.coachP || r.unowned() || p.person == r.hostP
		if !boss || m.ID != "" && o == nil || !mine && r.here(r.coachP) != nil {
			return
		}
		r.coach = m.ID
		if mine || r.coachP == "" && r.club == "" { // in a club, who stands in makes a coach for now
			r.coachP = ""
			if o != nil {
				r.coachP = o.person
			}
		}
	case "host": // the host hands the role over, to one who is here; who stands in, only for now
		if p.ID != r.host || o == nil || !o.On {
			return
		}
		if r.unowned() || p.person == r.hostP {
			r.hostP = o.person
		}
		r.host = o.ID
	case "mate": // the key for a second screen, a phone beside the laptop; new: a new one, which ends the old
		if p.mate == "" || m.New {
			p.mate = mateKey()
		}
		if m.New {
			if p.mateC != nil {
				p.mateC.fail("gone")
			}
			p.mateC, p.mateR = nil, ""
		}
		c.send(map[string]string{"t": "mate", "key": p.mate})
		return
	case "free": // a place of one who is away is free for another
		if !boss || o == nil || o.On {
			return
		}
		r.remove(o)
		r.roles(time.Now())
	case "kick": // out, every place of that person, and they may not come back, this time
		if h := r.byID(r.host); !r.keeps(p) || o == nil || o.person == p.person || o.person == r.hostP || h != nil && o.person == h.person {
			return
		}
		k := kicked{ID: randomHex(4), Name: o.Name}
		r.kicked = append(r.kicked, k)
		if len(r.kicked) > maxOut { // the list goes with every state: not without end
			r.unkick(r.kicked[0].ID)
		}
		for _, q := range slices.Clone(r.riders) {
			if q.person == o.person {
				r.out[q.key] = k.ID
				delete(r.adjP, q.person)
				r.remove(q)
				if q.client != nil {
					q.client.fail("out")
				}
				q.client, q.On = nil, false
			}
		}
		r.out[o.person] = k.ID
		r.done = slices.DeleteFunc(r.done, func(x ran) bool { return x.person == o.person }) // nor in the result
		r.forget(o.person)
		r.roles(time.Now())
	case "unkick": // who was put out may come back
		if !r.keeps(p) {
			return
		}
		r.unkick(m.ID)
	case "club": // the room becomes a club's, under a name of its own that stays
		if !boss || r.club != "" {
			return
		}
		// A name that is taken counts as a wrong code: else it would tell,
		// over and over, which clubs there are.
		if r.hub.guessing(c.ip) {
			c.send(map[string]string{"t": "no", "code": "slow"})
			return
		}
		name := strings.ToLower(m.Code)
		if no := r.hub.name(r, name, c.ip); no != "" {
			if no == "taken" {
				r.hub.missed(c.ip)
			}
			c.send(map[string]string{"t": "no", "code": no})
			return
		}
		r.club = name
	case "when": // a club's ride each week, or none
		if !r.keeps(p) || r.club == "" || !m.When.ok() {
			return
		}
		r.when = m.When
	case "open": // on the list of open rides, or off it; never when the server says no
		if !r.keeps(p) || r.hub.cfg.NoOpen {
			return
		}
		r.open = m.Ok
	case "follow": // the plan, route, ride and clock of another room, whose coach leads both; no code: no more
		if !r.keeps(p) {
			return
		}
		if m.Code == "" {
			r.unfollow()
			break
		}
		if r.hub.guessing(c.ip) {
			c.send(map[string]string{"t": "no", "code": "slow"})
			return
		}
		code := norm(m.Code)
		l := r.hub.find(code)
		if l == nil {
			r.hub.missed(c.ip)
			c.send(map[string]string{"t": "no", "code": "unknown"})
			return
		}
		if no := r.hub.link(r, l); no != "" {
			c.send(map[string]string{"t": "no", "code": no})
			return
		}
		r.leadAs = code
		if _, route := r.takeOver(); route {
			r.flush()
			r.all(r.routeMsg())
			return
		}
	case "say", "chat": // who leads, to everyone (or one: to), big on the screen; anyone, to everyone
		most := maxChat
		if m.T == "say" {
			most = maxText
		}
		text := short(m.Text, most)
		if m.T == "say" && !r.leads(p) || m.K == "" && text == "" || m.K != "" && !phrases[m.K] || m.K == "count" && m.T != "say" {
			return
		}
		o := r.byID(m.To)
		if m.To != "" && (o == nil || m.T != "say") {
			return
		}
		if !p.talks(time.Now()) {
			c.send(map[string]string{"t": "no", "code": "talk"})
			return
		}
		out := map[string]any{"t": m.T, "from": p.ID, "name": p.Name, "k": m.K}
		if m.K == "" {
			out["text"] = text
			r.types(p, text)
		}
		if m.K == "count" { // counted down on every screen from the same moment
			out["n"], out["at"] = min(60, max(3, m.N)), time.Now().UnixMilli()
		}
		if o != nil {
			out["to"] = o.ID
			if !r.apart(p.person, o.person) {
				o.tell(mustJSON(out))
			}
			return
		}
		b := mustJSON(out)
		r.tellFrom(p, b)
		if m.T == "say" { // the rooms that follow this one hear it too
			r.said, r.saidN = b, r.saidN+1
			r.publish()
		}
		return
	case "cheer": // a thumbs-up, on one rider's screen
		if o == nil || o == p {
			return
		}
		if !p.talks(time.Now()) {
			c.send(map[string]string{"t": "no", "code": "talk"})
			return
		}
		if !r.apart(p.person, o.person) {
			o.tell(mustJSON(map[string]any{"t": "cheer", "from": p.ID, "name": p.Name}))
		}
		return
	case "block": // neither gets the other's messages, nor is in the other's call; ok false: no longer
		r.block(c, p, m)
	case "report": // to the owner, through the game log; and a block
		r.report(c, p, m)
	case "sum": // a rider's own numbers of the ride, for everyone's overview after it
		if m.S == nil || p.Watch || r.ride == 0 || len(r.sums) >= 2*mostRiders {
			return
		}
		s := *m.S
		s.clean()
		s.ID, s.Name, s.Color, s.Ftp, s.Est, s.MaxHr = p.ID, p.Name, p.Color, p.Ftp, p.Est, p.MaxHr
		r.sums = append(slices.DeleteFunc(r.sums, func(x sum) bool { return x.ID == p.ID }), s)
	case "lock", "unlock":
		if !boss {
			return
		}
		r.locked = m.T == "lock"
		r.shut.Store(r.locked)
	case "drop": // a room that follows this one goes its own way, and may not follow again this time
		if !r.keeps(p) {
			return
		}
		r.drop(m.ID)
		r.poke.Store(true)
		return
	case "let": // yes or no to who asks for a place, on another screen
		if !boss || o == nil || o.asker == nil {
			return
		}
		if !m.Ok || o.On {
			if !m.Ok { // they may ask again in a while, not at once
				for k, t := range r.nay {
					if time.Since(t) > askAgain {
						delete(r.nay, k)
					}
				}
				r.nay[o.askP] = time.Now()
			}
			o.refuse()
			break
		}
		// A new key: the old screen, when it comes back, is someone else.
		// Where it was on the road, for the new one to go on from there.
		// The roles go with it, unless that person is still here in a tab,
		// and only when the host's own person says yes: who stands in or
		// coaches for now gives no role away, and the host's own is not had
		// by asking (as tells nothing of who asks); it waits for its person.
		// Its second screen is the old person's phone: it goes too.
		a := o.asker
		o.key = randomHex(16)
		o.unmate()
		if r.here(o.person) == nil {
			r.rename(o.person, o.askP, p.person == r.hostP)
		}
		r.unsit(o) // in the game log, another person rides on from here
		o.person = o.askP
		o.asker, o.Ask, o.askP = nil, "", ""
		d := 0.0
		if r.phase == "ride" && o.pos != nil {
			d = o.pos[0]
		}
		a.send(map[string]any{"t": "seat", "code": r.code, "key": o.key, "d": d})
	case "there": // this ride's road is on their screen
		if r.phase != "ride" || m.Ride != r.ride || p.There {
			return
		}
		p.There = true
	case "way": // who leads, for everyone who explores
		if !r.leads(p) || r.lead.Load() != nil || r.phase != "ride" || m.Ride != r.ride || !m.Way.ok() || len(r.way) >= maxWay {
			return
		}
		if n := len(r.way); n > 0 { // never back: what lies behind is ridden
			m.Way.D = max(m.Way.D, r.way[n-1].D)
		}
		r.way = append(slices.Clip(r.way), *m.Way) // the rooms that follow read the list as it was
	case "pass": // anyone's, for the whole group
		if !r.pay(p, m.Pass, time.Now()) {
			return
		}
	case "start":
		if !boss {
			return
		}
		if now := time.Now(); r.phase == "ride" { // of the ride that waits: wait no longer; a second tap on the lobby's names none
			if m.Ride != r.ride || !r.waits(now) {
				return
			}
			r.clock.At = now.Add(countdown).UnixMilli()
			break
		}
		if r.unpaid(time.Now()) {
			c.send(map[string]string{"t": "no", "code": "unpaid"})
			return
		}
		r.phase = "ride"
		r.ride++
		r.far = 0
		// Each one's own level stays, from ride to ride.
		r.clock = clock{At: time.Now().Add(waitMost + countdown).UnixMilli(), Run: true, Level: 1, Adj: r.clock.Adj, Own: r.clock.Own}
		r.sums, r.done, r.way = nil, nil, nil
		for _, o := range r.riders {
			o.pos, o.Times, o.far, o.There = nil, nil, false, false
		}
		r.logMatch(time.Now())
	case "stop":
		if !boss || r.phase != "ride" {
			return
		}
		r.phase = "lobby"
		r.logEnd(time.Now())
	case "clock": // in the ride; a rider's own level, and how far riders may set their own, before it too
		if !r.leads(p) || r.phase != "ride" && m.Op != "adj" && m.Op != "own" || !r.turn(m) {
			return
		}
	case "time": // one's own, measured on one's own phone, as the positions are; not of who watches
		if r.phase != "ride" || p.Watch || !timeID(m.ID) || !(m.X > 0 && m.X < 86400) {
			return
		}
		if _, ok := p.Times[m.ID]; !ok && len(p.Times) >= maxTimes {
			return
		}
		if p.Times == nil {
			p.Times = map[string]float64{}
		}
		p.Times[m.ID] = m.X
		if m.ID == "fin" {
			r.finish(p, m.X)
		}
	case "leave": // and the roles; a club's stay, for next time
		r.remove(p)
		p.client, p.On = nil, false
		c.room, c.rider = nil, nil
		if r.club == "" {
			r.forget(p.person)
		}
		r.roles(time.Now())
		if !slices.ContainsFunc(r.riders, func(o *rider) bool { return !o.Watch }) { // the last who rode
			r.logEnd(time.Now())
		}
	default:
		return
	}
	r.changed()
}

// changed: everyone hears the room's state, now or, when it changed often
// of late, with the next beat: a few at once, then some 4 a second. Each
// message of anyone, 30 a second each, ended in it once: a plan of up to
// 64 KiB and all, to up to some 60 screens.
func (r *room) changed() {
	if !r.spend(time.Now(), false) {
		r.dirty = true
		r.publish() // for the rooms that follow this one, now
		return
	}
	r.flush()
}

// spend: one state to everyone, from the budget, if there is one; the beat
// that sends a state left waiting spends from it too, on credit (less than
// one, not nothing), so that it goes with the next beat after a burst, and
// still some 4 a second at most.
func (r *room) spend(now time.Time, credit bool) bool {
	r.budget = min(stateBurst, r.budget+now.Sub(r.budgetAt).Seconds()/tick.Seconds())
	r.budgetAt = now
	if r.budget < 1 && !(credit && r.budget > 0) {
		return false
	}
	r.budget--
	return true
}

// flush: everyone hears the state now.
func (r *room) flush() {
	r.dirty = false
	b := r.state()
	for _, p := range r.riders {
		p.tell(r.sees(p, b))
	}
}

// unkick: who was put out (kicked, by this id) may come back.
func (r *room) unkick(id string) {
	for x, k := range r.out {
		if k == id {
			delete(r.out, x)
		}
	}
	r.kicked = slices.DeleteFunc(r.kicked, func(k kicked) bool { return k.ID == id })
}

// level: a person's own level (adj), kept for the rides to come; past
// maxLevels only those of persons who have a place here now.
func (r *room) level(person string, x float64) {
	if x == 1 {
		delete(r.adjP, person)
		return
	}
	if _, ok := r.adjP[person]; !ok && len(r.adjP) >= maxLevels {
		for k := range r.adjP {
			if !slices.ContainsFunc(r.riders, func(p *rider) bool { return p.person == k }) {
				delete(r.adjP, k)
			}
		}
	}
	if _, ok := r.adjP[person]; ok || len(r.adjP) < maxLevels {
		r.adjP[person] = x
	}
}

// timeID: fin, or a stretch of the road as k1 or s; a few letters and digits.
func timeID(id string) bool {
	if len(id) == 0 || len(id) > 6 {
		return false
	}
	for _, c := range id {
		if (c < 'a' || c > 'z') && (c < '0' || c > '9') {
			return false
		}
	}
	return true
}

// turn is what the coach does to the workout; before the ride it begins no
// sooner by that.
func (r *room) turn(m *message) bool {
	now := time.Now()
	k := &r.clock
	at := max(k.At, now.UnixMilli())
	switch m.Op {
	case "run", "pause":
		k.Pos, k.At, k.Run = k.now(now), at, m.Op == "run"
	case "seek":
		k.Pos, k.At = clamp(m.X, 0, 86400), at
	case "level":
		k.Level = clamp(m.X, 0.5, 1.5)
	case "rpm":
		k.Rpm = 0
		if m.X > 0 {
			k.Rpm = clamp(m.X, 40, 140)
		}
	case "hr", "lt": // one ceiling at a time
		k.Hr, k.Lt = 0, 0
		if m.X > 0 && m.Op == "hr" {
			k.Hr = clamp(m.X, 0.5, 1)
		} else if m.X > 0 {
			k.Lt = clamp(m.X, 0.5, 1.2)
		}
	case "adj": // the person's, for the rides to come too
		o := r.byID(m.ID)
		if o == nil {
			return false
		}
		if k.Adj == nil {
			k.Adj = map[string]float64{}
		}
		k.Adj[m.ID] = clamp(m.X, 0.5, 1.5)
		r.level(o.person, k.Adj[m.ID])
		if k.Adj[m.ID] == 1 {
			delete(k.Adj, m.ID)
		}
	case "own": // how far each rider may set their own level: 0 not at all
		k.Own = clamp(m.X, 0, maxOwn)
		r.owns()
	default:
		return false
	}
	return true
}

// own: a rider's own level as far as the coach allows it (clock.Own, either
// way); 0 when it is as planned.
func (r *room) own(x float64) float64 {
	if x == 0 || r.clock.Own == 0 {
		return 0
	}
	if x = clamp(x, 1-r.clock.Own, 1+r.clock.Own); math.Abs(x-1) < 0.001 {
		return 0
	}
	return x
}

// owns: everyone's own level within what is allowed now.
func (r *room) owns() {
	for _, p := range r.riders {
		p.Own = r.own(p.Own)
	}
}

// talks: may this rider send a message, or a thumbs-up, now? A few in a
// row, then one every talkEvery.
func (p *rider) talks(now time.Time) bool {
	if p.talkAt.IsZero() {
		p.talk = talkMost
	} else {
		p.talk = min(talkMost, p.talk+now.Sub(p.talkAt).Seconds()/talkEvery.Seconds())
	}
	p.talkAt = now
	if p.talk < 1 {
		return false
	}
	p.talk--
	return true
}

// tell: to this rider alone, and their second screen.
func (p *rider) tell(b []byte) {
	if p.client != nil {
		p.client.raw(b)
	}
	if p.mateC != nil {
		p.mateC.raw(b)
	}
}

// listed: what the list of open rides shows of this room; nil when it is
// not open, or locked, or full, or nobody is there (but a club's, asleep,
// which has a ride each week). Names come as people typed them.
func (r *room) listed() map[string]any {
	r.mu.Lock()
	defer r.mu.Unlock()
	on := 0
	for _, p := range r.riders {
		if p.On && !p.Watch {
			on++
		}
	}
	if !r.open || r.locked || r.count(false) >= r.limit(false) || on == 0 && r.club == "" {
		return nil
	}
	e := map[string]any{"code": cmp.Or(r.club, r.code), "club": r.club, "when": r.when, "riders": on, "max": r.limit(false), "ride": r.phase == "ride"}
	if h := r.byID(r.host); h != nil {
		e["host"] = h.Name
	}
	if r.shows.explore {
		e["explore"] = true
	} else if !r.shows.open && r.named != "" {
		e["route"] = r.named
	}
	if r.shows.workout {
		e["workout"] = r.shows.name
	}
	return e
}

// shown is what the list of open rides shows of a plan.
type shown struct {
	open    bool   // the open road, no route
	explore bool   // no route either: the group explores
	workout bool   // a workout,
	name    string // ... and its name
}

// showing: read once, as the plan comes, and not for each who looks at the
// list: a plan is up to 64 KiB.
func showing(b json.RawMessage) shown {
	var plan struct {
		Mode    string `json:"mode"`
		Route   string `json:"route"`
		Workout struct {
			Name string `json:"name"`
		} `json:"workout"`
	}
	json.Unmarshal(b, &plan)
	return shown{open: plan.Route == "open", explore: plan.Mode == "explore", workout: plan.Mode == "workout", name: short(plan.Workout.Name, 40)}
}

// routeName: the name a route carries (pack, in route.js).
func routeName(b json.RawMessage) string {
	var x struct {
		Name string `json:"name"`
	}
	json.Unmarshal(b, &x)
	return short(x.Name, 40)
}

// short: printable, trimmed, at most n characters.
func short(s string, n int) string {
	s = strings.TrimSpace(strings.Map(func(r rune) rune {
		if !unicode.IsPrint(r) {
			return -1
		}
		return r
	}, s))
	if r := []rune(s); len(r) > n {
		s = string(r[:n])
	}
	return s
}

func (r *room) routeMsg() []byte {
	route := r.route
	if route == nil {
		route = json.RawMessage("null")
	}
	return mustJSON(map[string]any{"t": "route", "v": r.routeV, "route": route})
}

// rename: a place goes to another person, its level with it, and its roles
// too when they go (but the host's to one who is not the host's own).
func (r *room) rename(from, to string, roles bool) {
	if x, ok := r.adjP[from]; ok {
		delete(r.adjP, from)
		r.adjP[to] = x
	}
	if !roles {
		return
	}
	if r.hostP == from {
		r.hostP = to
	}
	if r.coachP == from {
		r.coachP = to
	}
}

// join opens a room (no code) or comes into one. The place's key (one for
// each tab) gives the same place back; without it, a place of the same
// person that is away (the tab was closed). A newcomer gets a new place,
// unless the room is locked or full, or asks for the place of a rider who
// is away (as): on another screen, once the host or coach says yes. Who has
// the name of a rider who is away is asked first if that is them.
func (c *client) join(m *message) {
	if c.room == nil && m.Mate != "" {
		c.pair(m)
		return
	}
	if c.room != nil || m.Rider == nil {
		return
	}
	if c.asked != nil {
		c.asked.unask(c)
		c.asked = nil
	}
	m.Rider.clean()
	person := ""
	if len(m.Person) >= 16 && len(m.Person) <= 64 {
		person = hashed(m.Person)
	}
	if c.hub.bans.key(person) {
		c.fail("banned")
		return
	}
	if words.Offensive(m.Rider.Name) {
		c.fail("name")
		return
	}
	var r *room
	code := norm(m.Code)
	if code == "" {
		var no string
		if r, no = c.hub.create(c.ip); r == nil {
			c.fail(no)
			return
		}
	} else {
		if c.hub.guessing(c.ip) {
			c.fail("slow")
			return
		}
		if r = c.hub.find(code); r == nil {
			c.hub.missed(c.ip)
			c.fail("unknown")
			return
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed.Load() { // it closed, or went (hub.sweep), as it was found
		c.fail("unknown")
		return
	}
	if r.idle { // a club's room, asleep
		r.idle = false
		go r.run()
	}
	if r.out[person] != "" || r.out[m.Key] != "" {
		c.fail("out")
		return
	}
	// A club of CLUBS has the host its key names: who comes with it (own).
	// A wrong key counts as a wrong code. The app is told, so that it keeps
	// a key only once it is right, and sends a wrong one no more.
	keyed := false
	if m.Own != "" {
		if keyed = r.ownKey != "" && person != "" && subtle.ConstantTimeCompare([]byte(m.Own), []byte(r.ownKey)) == 1; !keyed && r.ownKey != "" {
			c.hub.missed(c.ip)
		}
		c.send(map[string]any{"t": "own", "ok": keyed})
	}
	now := time.Now()
	var p *rider
	for _, o := range r.riders {
		if m.Key != "" && o.key == m.Key {
			p = o
		}
	}
	tab := p != nil // its own tab comes back to it, which says whether it watches
	for _, o := range r.riders {
		if p == nil && person != "" && o.person == person && !o.On {
			p = o
		}
	}
	if o := r.byID(m.As); p == nil && o != nil && !o.On && person != "" {
		// Each ask counts as a wrong code: who asks again and again soon
		// waits (slow). Who heard no waits a while first.
		c.hub.missed(c.ip)
		if time.Since(r.nay[person]) < askAgain {
			c.fail("refused")
			return
		}
		o.refuse()
		o.asker, o.Ask, o.askP = c, m.Rider.Name, person
		c.asked = r
		c.send(map[string]string{"t": "wait", "name": o.Name})
		r.changed()
		return
	}
	if p == nil {
		// Who is away is told only to one with their name, who may be them:
		// a stranger with the code learns no names, nor whose place to ask
		// for. That a name is away, or that the room is locked, tells
		// something too, so it counts as a wrong code.
		same := r.awayList(m.Rider.Name)
		// The host's and the coach's own come in, also when it is locked: a
		// club's that slept has no places, and one who stood in may lock it.
		if own := person != "" && (person == r.hostP || person == r.coachP) || keyed; r.locked && !own {
			c.hub.missed(c.ip)
			c.send(map[string]any{"t": "error", "code": "locked", "away": same})
			return
		}
		if person != "" && !m.New && len(same) > 0 {
			c.hub.missed(c.ip)
			c.send(map[string]any{"t": "away", "away": same})
			return
		}
		if !r.seat(m.Rider.Watch, now) {
			// Full; there may be room to watch, or one who is away is me.
			if len(same) > 0 {
				c.hub.missed(c.ip)
			}
			c.send(map[string]any{"t": "error", "code": "full", "away": same, "max": r.hub.cfg.Riders, "watch": !m.Rider.Watch && r.count(true) < maxWatchers})
			return
		}
		p = &rider{ID: randomHex(4), key: randomHex(16), profile: profile{Watch: m.Rider.Watch}}
		p.person = cmp.Or(person, p.key)
		r.riders = append(r.riders, p)
		// Back in the same ride in a new place: the times of the one that went.
		r.back(p)
	} else if old := p.client; old != nil {
		old.send(map[string]string{"t": "error", "code": "elsewhere"})
	}
	if person != "" && p.person != person { // an older app's place, now with the browser's key
		r.rename(p.person, person, true)
		for _, s := range r.seats {
			if s.person == p.person {
				s.person = person
			}
		}
		p.person = person
	}
	p.refuse() // back on its own screen
	// A place found by its person, from a new tab that knows nothing of it,
	// is as it was: who coached from the side watches again.
	if !tab {
		m.Rider.Watch = p.Watch
	}
	m.Rider.Watch = r.kind(p, m.Rider.Watch)
	m.Rider.Own = r.own(m.Rider.Own)
	p.profile, p.client, p.On, p.Call, p.There = *m.Rider, c, true, nil, false
	p.ip, p.device = c.ip, c.device
	if x, ok := r.adjP[p.person]; ok { // their level, from an earlier ride here
		if r.clock.Adj == nil {
			r.clock.Adj = map[string]float64{}
		}
		r.clock.Adj[p.ID] = x
	}
	// The key makes its holder host when the club has none of its own (after
	// a restart), or from the link (take); not on each join, or a reconnect
	// would undo a hand-over.
	if keyed && (r.hostP == "" || m.Take) {
		r.hostP = person
	}
	if r.host == "" {
		r.host = p.ID
		if r.unowned() {
			r.hostP = p.person
		}
	}
	r.roles(now)
	if r.anew {
		r.anew = false
		if r.phase == "ride" && r.match == "" {
			r.logMatch(now)
		}
	}
	r.sit(p, now)
	c.room, c.rider = r, p
	c.send(map[string]any{"t": "joined", "code": cmp.Or(code, r.code), "you": p.ID, "key": p.key, "watch": p.Watch, "ice": r.hub.ice()})
	if r.routeV > 0 {
		c.raw(r.routeMsg())
	}
	if r.changed(); r.dirty { // who comes in hears it now, the others with the beat
		c.raw(r.sees(p, r.state()))
	}
}
