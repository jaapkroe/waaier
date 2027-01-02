package main

import (
	"cmp"
	"encoding/json"
	"slices"
	"sync"
	"sync/atomic"
	"time"
)

// Linked groups: a room follows another (follow) and takes over its plan,
// route, ride and clock, so that one coach leads both. Each room keeps its
// own riders, road and call, and each rider their own level. One room
// leads, the others follow it: no chains. What it hears, the plan and the
// coach's words to everyone, is the room's: a locked room is followed by
// no one new, it is followed by maxTrail rooms at most, and its own host
// or coach can let one go (drop), which may then not follow it again
// until it sleeps or closes.
//
// The rooms do not lock each other: the room that leads leaves what it is
// at in led with each state, and one that follows takes it over on its
// beat. A room's trail is under its own small lock, taken last of all.

// led is what a room that follows takes over, as the room it follows last
// changed it.
type led struct {
	plan, route  json.RawMessage
	shows        shown
	named        string
	routeV, ride int
	phase        string
	way          []bend
	clock        clock  // without Adj: each room's own
	said         []byte // the coach's last word to everyone,
	saidN        int    // ... counted
}

// links is a room's part in it.
type links struct {
	lead   atomic.Pointer[room] // the room this one follows
	leadAs string               // ... its code or name, as typed, to show
	seen   *led                 // ... what was taken over last
	told   trailer              // ... what it was told of this room, and the id it knows it by
	led    atomic.Pointer[led]  // what the rooms that follow this one take over
	closed atomic.Bool          // this room is gone: who followed goes their own way
	shut   atomic.Bool          // it is locked: no room follows it anew
	poke   atomic.Bool          // the trail changed: everyone here hears so
	tmu    sync.Mutex
	trail  map[*room]trailer // the rooms that follow this one
	nope   map[string]bool   // ... and those let go, by code, until this one sleeps
}

const maxTrail = 4 // rooms that follow one

// trailer is a room that follows, as the room it follows shows it.
type trailer struct {
	ID     string `json:"id"` // for drop
	Club   string `json:"club,omitempty"`
	Host   string `json:"host,omitempty"`
	Riders int    `json:"riders"`
	Ride   int    `json:"ride,omitempty"`  // which ride of that room it is in,
	Loads  int    `json:"loads,omitempty"` // ... and how many of its riders cannot ride yet (gather)
}

// publish: what the rooms that follow take over, as of now; with each state.
func (r *room) publish() {
	k := r.clock
	k.Adj = nil
	r.led.Store(&led{plan: r.plan, shows: r.shows, route: r.route, named: r.named, routeV: r.routeV, ride: r.ride, phase: r.phase, way: r.way, clock: k, said: r.said, saidN: r.saidN})
	if r.club != "" {
		r.hub.kept.touch()
	}
}

// trailList: the rooms that follow this one, for its state.
func (r *room) trailList() []trailer {
	r.tmu.Lock()
	defer r.tmu.Unlock()
	var out []trailer
	for _, t := range r.trail {
		out = append(out, t)
	}
	slices.SortFunc(out, func(a, b trailer) int { return cmp.Compare(a.Club+a.Host, b.Club+b.Host) })
	return out
}

// trailer: this room, as the room it follows shows it.
func (r *room) trailer() trailer {
	t := trailer{ID: r.told.ID, Club: r.club}
	if h := r.byID(r.host); h != nil && r.club == "" {
		t.Host = h.Name
	}
	for _, p := range r.riders {
		if p.On && !p.Watch {
			t.Riders++
		}
	}
	if r.phase == "ride" && r.seen != nil {
		t.Ride, t.Loads = r.seen.ride, r.loads()
	}
	return t
}

// tell, on each beat, also with nobody here: the room this one follows hears
// what changed in its trailer.
func (r *room) tell() {
	l := r.lead.Load()
	if l == nil {
		return
	}
	if t := r.trailer(); t != r.told {
		r.told = t
		l.tmu.Lock()
		if _, ok := l.trail[r]; ok {
			l.trail[r] = t
		}
		l.tmu.Unlock()
		l.poke.Store(true)
	}
}

// link: r follows l; else why not: "chain" when l is r, or that would make
// a chain, "locked", "full" (maxTrail), or "refused" when l let r go. The
// hub's lock keeps two rooms from following each other at once.
func (h *hub) link(r, l *room) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	r.tmu.Lock()
	followed := len(r.trail) > 0
	r.tmu.Unlock()
	if l == r || followed || l.lead.Load() != nil || l.closed.Load() {
		return "chain"
	}
	if l.shut.Load() {
		return "locked"
	}
	l.tmu.Lock()
	_, in := l.trail[r]
	no := l.nope[r.code]
	full := !in && len(l.trail) >= maxTrail // others only go meanwhile: links are made under the hub's lock
	l.tmu.Unlock()
	if no {
		return "refused"
	}
	if full {
		return "full"
	}
	r.unfollow()
	r.lead.Store(l)
	r.told.ID = randomHex(4)
	r.told = r.trailer()
	l.tmu.Lock()
	if l.trail == nil {
		l.trail = map[*room]trailer{}
	}
	l.trail[r] = r.told
	l.tmu.Unlock()
	l.poke.Store(true)
	return ""
}

// drop: the room that follows this one as id goes its own way (takeOver),
// and may not follow again until this one sleeps or closes.
func (r *room) drop(id string) {
	r.tmu.Lock()
	defer r.tmu.Unlock()
	for f, t := range r.trail {
		if t.ID == id {
			delete(r.trail, f)
			if r.nope == nil || len(r.nope) >= 4*maxTrail {
				r.nope = map[string]bool{}
			}
			r.nope[f.code] = true
		}
	}
}

// unfollow: this room goes its own way again.
func (r *room) unfollow() {
	if l := r.lead.Swap(nil); l != nil {
		l.tmu.Lock()
		delete(l.trail, r)
		l.tmu.Unlock()
		l.poke.Store(true)
	}
	r.leadAs, r.seen, r.told = "", nil, trailer{}
}

// takeOver, on each beat: what changed in the room this one follows changes
// here too. changed: the state is new; route: the route too.
func (r *room) takeOver() (changed, route bool) {
	l := r.lead.Load()
	if l == nil {
		return false, false
	}
	l.tmu.Lock()
	_, in := l.trail[r]
	l.tmu.Unlock()
	if l.closed.Load() || !in { // gone, or it let this one go
		if !l.closed.Load() { // the host and coach hear why
			b := mustJSON(map[string]string{"t": "no", "code": "dropped"})
			for i, id := range []string{r.host, r.coach} {
				if p := r.byID(id); p != nil && (i == 0 || id != r.host) {
					p.tell(b)
				}
			}
		}
		r.unfollow()
		return true, false
	}
	x := l.led.Load()
	if x == nil || x == r.seen {
		return false, false
	}
	was := r.seen
	r.seen = x
	r.plan, r.shows, r.way = x.plan, x.shows, x.way
	if route = was == nil || x.routeV != was.routeV; route {
		r.route, r.named = x.route, x.named
		r.routeV++
	}
	ride := x.phase == "ride" && (r.phase != "ride" || was == nil || x.ride != was.ride)
	if ride {
		r.phase = "ride" // a new ride
		r.ride++
		r.sums, r.done = nil, nil
		for _, o := range r.riders {
			o.pos, o.Times, o.There = nil, nil, false
		}
	} else if x.phase != "ride" {
		if r.phase == "ride" {
			r.logEnd(time.Now())
		}
		r.phase = "lobby"
	}
	adj := r.clock.Adj
	r.clock = x.clock
	r.clock.Adj = adj
	// In the game log a ride of this room's own, from the same start; the
	// same one followed again, after letting go, goes on.
	if of := (along{l, x.ride}); ride && (r.match == "" || r.logOf != of) {
		r.logMatch(time.Now())
		r.logOf = of
	} else if ride {
		for _, s := range r.seats {
			s.bank()
		}
	}
	r.owns()
	if was != nil && x.saidN != was.saidN && x.said != nil {
		r.all(x.said) // the coach's word, here too
	}
	return true, route
}
