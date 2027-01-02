package main

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"os"
	"time"
)

// The rooms with riders in them, over a restart of the server (ROOMS_FILE):
// written once as it stops, read and removed as it starts (docs/server.md,
// "Over a restart"). The phones come back by themselves, each with its
// place's key, and ride on in the same ride.

// stays is that file.
type stays struct {
	At    time.Time         `json:"at"`
	Rooms []json.RawMessage `json:"rooms"` // a stay each
}

// stay is a room in it: what a phone that comes back needs to find it as it
// was. No addresses, and nobody's heart rates; not the riders' calls, which
// their phones make anew.
type stay struct {
	Code   string             `json:"code"`
	Club   string             `json:"club,omitempty"`
	Fixed  bool               `json:"fixed,omitempty"`
	When   *when              `json:"when,omitempty"`
	Open   bool               `json:"open,omitempty"`
	Rode   bool               `json:"rode,omitempty"`
	Locked bool               `json:"locked,omitempty"`
	Host   string             `json:"host"`
	Coach  string             `json:"coach"`
	HostP  string             `json:"hostp"`
	CoachP string             `json:"coachp"`
	Phase  string             `json:"phase"`
	Ride   int                `json:"ride"`
	Plan   json.RawMessage    `json:"plan"`
	Route  json.RawMessage    `json:"route,omitempty"`
	RouteV int                `json:"routev"`
	Clock  clock              `json:"clock"`
	Way    []bend             `json:"way,omitempty"`
	Levels map[string]float64 `json:"levels,omitempty"` // adjP
	Paid   time.Time          `json:"paid,omitzero"`
	Out    map[string]string  `json:"out,omitempty"`
	Kicked []kicked           `json:"kicked,omitempty"`
	Blocks []block            `json:"blocks,omitempty"`
	Sums   []sum              `json:"sums,omitempty"`
	Done   []stayDone         `json:"done,omitempty"`
	Riders []stayRider        `json:"riders"`

	// The room it follows, by its code, as this one shows it, and which ride and route it took over from it last.
	Lead       string `json:"lead,omitempty"`
	LeadAs     string `json:"leadas,omitempty"`
	LeadRide   int    `json:"leadride,omitempty"`
	LeadRouteV int    `json:"leadroutev,omitempty"`
}

type stayRider struct {
	ID      string             `json:"id"`
	Key     string             `json:"key"`
	Person  string             `json:"person"`
	Profile profile            `json:"profile"`
	There   bool               `json:"there,omitempty"`
	Times   map[string]float64 `json:"times,omitempty"`
	At      *float64           `json:"at,omitempty"` // where on the road, m, for who takes the place over on another screen
	Mate    string             `json:"mate,omitempty"`
	MateR   string             `json:"mater,omitempty"`
}

type stayDone struct {
	ran
	Person string `json:"person"`
}

// stay: this room for the file; nil when nobody has a place in it, or it is
// gone. Written out under its lock, as its riders go on meanwhile. Its ride in
// the game log ends here, and goes on in one of its own.
func (r *room) stay(now time.Time) json.RawMessage {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.logEnd(now)
	if r.closed.Load() || r.idle || len(r.riders) == 0 {
		return nil
	}
	k := &stay{Code: r.code, Club: r.club, Fixed: r.fixed, When: r.when, Open: r.open, Rode: r.rode, Locked: r.locked,
		Host: r.host, Coach: r.coach, HostP: r.hostP, CoachP: r.coachP, Phase: r.phase, Ride: r.ride,
		Plan: r.plan, Route: r.route, RouteV: r.routeV, Clock: r.clock, Way: r.way, Levels: r.adjP, Paid: r.paid, Out: r.out, Kicked: r.kicked, Blocks: r.blocks}
	for _, s := range r.sums {
		s.MaxHr, s.Hr, s.HrZones = 0, 0, nil
		k.Sums = append(k.Sums, s)
	}
	for _, d := range r.done {
		k.Done = append(k.Done, stayDone{d, d.person})
	}
	for _, p := range r.riders {
		o := stayRider{ID: p.ID, Key: p.key, Person: p.person, Profile: p.profile, There: p.There, Times: p.Times, Mate: p.mate, MateR: p.mateR}
		o.Profile.MaxHr, o.Profile.Lthr, o.Profile.Beat, o.Profile.HZones = 0, 0, 0, nil
		if p.pos != nil {
			o.At = &p.pos[0]
		}
		k.Riders = append(k.Riders, o)
	}
	if l := r.lead.Load(); l != nil && r.seen != nil {
		k.Lead, k.LeadAs, k.LeadRide, k.LeadRouteV = l.code, r.leadAs, r.seen.ride, r.seen.routeV
	}
	return mustJSON(k)
}

// saveRooms writes them, as the server stops.
func (h *hub) saveRooms(now time.Time) {
	all := map[*room]bool{}
	h.mu.Lock()
	for _, r := range h.rooms {
		all[r] = true
	}
	h.mu.Unlock()
	out := stays{At: now}
	for r := range all {
		if k := r.stay(now); k != nil && h.cfg.RoomsFile != "" {
			out.Rooms = append(out.Rooms, k)
		}
	}
	if len(out.Rooms) == 0 {
		return
	}
	b, err := json.Marshal(out)
	if err == nil {
		err = writeWhole(h.cfg.RoomsFile, b)
	}
	if err != nil {
		log.Printf("ROOMS_FILE: %v; the groups go with this restart", err)
		return
	}
	log.Printf("%d groups kept for after the restart, in %s", len(out.Rooms), h.cfg.RoomsFile)
}

// loadRooms brings them back, after the clubs, every rider away as of now:
// who does not come back is let go as anyone is (beat). The file goes first,
// so that nothing in it can stop the server twice, and no crash later on
// brings back what was. One older than a place waits (forgetRide) is of no use.
func (h *hub) loadRooms(now time.Time) {
	path := h.cfg.RoomsFile
	if path == "" {
		return
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	if err == nil {
		err = os.Remove(path)
	}
	var in stays
	if err == nil {
		err = json.Unmarshal(b, &in)
	}
	if err != nil {
		log.Printf("ROOMS_FILE: %v; the groups of before are gone", err)
		return
	}
	if now.Sub(in.At) > forgetRide {
		return
	}
	back, all := map[string]*room{}, []stay{}
	for _, b := range in.Rooms {
		var k stay
		if json.Unmarshal(b, &k) != nil {
			continue
		}
		if r := h.restore(&k, now); r != nil {
			back[k.Code], all = r, append(all, k)
		}
	}
	// Who follows whom, once all are there; a lock keeps new ones out, not these.
	for _, k := range all {
		r, l := back[k.Code], back[k.Lead]
		if l == nil || h.link(r, l) != "" {
			continue
		}
		r.leadAs, r.seen = k.LeadAs, &led{ride: k.LeadRide, routeV: k.LeadRouteV}
	}
	for _, r := range back {
		r.shut.Store(r.locked)
		r.publish()
		go r.run()
	}
	log.Printf("%d groups of before the restart are there again", len(back))
}

// restore: a room as it was; nil when it cannot be. A club's is the one that
// is there already, asleep, of CLUBS or its file, with what those say of it.
func (h *hub) restore(k *stay, now time.Time) *room {
	if !validCode(k.Code) || h.rooms[k.Code] != nil && h.rooms[k.Code].club != k.Club || len(k.Plan) == 0 || k.Plan[0] != '{' || len(k.Riders) == 0 {
		return nil
	}
	r := h.rooms[k.Club]
	switch {
	case k.Club == "" || r == nil && (k.Fixed || !validClub(k.Club) || h.clubs >= maxClubs): // no club, or no more
		r = newRoom(h, k.Code)
	case r == nil:
		r = newRoom(h, k.Code)
		r.club, r.when = k.Club, k.When
		h.rooms[r.club] = r
		h.clubs++
	case !r.idle:
		return nil
	default:
		delete(h.rooms, r.code) // one of CLUBS has a new code each time: the one its riders know
		r.code, r.idle = k.Code, false
	}
	h.rooms[r.code] = r
	r.open, r.rode, r.locked, r.empty = k.Open && !h.cfg.NoOpen, r.rode || k.Rode, k.Locked, now
	r.host, r.coach, r.hostP, r.coachP = k.Host, k.Coach, k.HostP, k.CoachP
	r.phase, r.ride, r.clock, r.sums, r.kicked, r.blocks = k.Phase, k.Ride, k.Clock, k.Sums, k.Kicked, k.Blocks
	r.paid = k.Paid
	r.plan, r.shows, r.route, r.routeV, r.way = k.Plan, showing(k.Plan), k.Route, k.RouteV, k.Way
	if k.Route != nil {
		r.named = routeName(k.Route)
	}
	if k.Levels != nil {
		r.adjP = k.Levels
	}
	if k.Out != nil {
		r.out = k.Out
	}
	for _, d := range k.Done {
		d.ran.person = d.Person
		r.done = append(r.done, d.ran)
	}
	r.riders = nil
	for _, o := range k.Riders {
		p := &rider{ID: o.ID, profile: o.Profile, There: o.There, Times: o.Times, key: o.Key, person: o.Person, mate: o.Mate, mateR: o.MateR, away: now}
		if o.At != nil {
			p.pos, p.from = []float64{*o.At}, *o.At
		}
		r.riders = append(r.riders, p)
	}
	r.anew = k.Phase == "ride"
	return r
}
