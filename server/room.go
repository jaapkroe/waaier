package main

import (
	"encoding/json"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	tick       = 250 * time.Millisecond // how often everyone hears where the others are
	awayAfter  = 20 * time.Second       // a host or coach away for this long is replaced
	forgetRide = 30 * time.Minute       // a rider away for this long has left
	closeAfter = 15 * time.Minute       // an empty room closes
	countdown  = 5 * time.Second        // between the start and the ride
	maxPlan    = 64 << 10
	maxSDP     = 16 << 10
	maxTimes   = 16 // a rider's times in one ride: the finish, the climbs, the sprint
)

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
	To    string          `json:"to"`
	Desc  *desc           `json:"desc"`
	Mic   bool            `json:"mic"`
	Cam   bool            `json:"cam"`
	C     float64         `json:"c"`
}

type desc struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

// profile is what a rider shows the others: what the coach needs to set
// targets. The weight stays on the phone.
type profile struct {
	Name  string `json:"name"`
	Ftp   int    `json:"ftp"`
	Est   bool   `json:"est,omitempty"` // the FTP is a guess from level and weight
	MaxHr int    `json:"maxhr"`
	Color int    `json:"color"`
	Ready bool   `json:"ready"` // a trainer is connected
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
	p.MaxHr = min(230, max(100, p.MaxHr))
	p.Color = min(7, max(0, p.Color))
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
	Times map[string]float64 `json:"times,omitempty"` // this ride's, in seconds: fin, k1, s, …

	key    string
	client *client
	away   time.Time
	pos    []float64
	posAt  time.Time
	fresh  bool
}

// clock is the workout as the coach leads it: Pos seconds at At (ms), going
// on from there while Run. A phone works out the rest.
type clock struct {
	Pos   float64            `json:"pos"`
	At    int64              `json:"at"`
	Run   bool               `json:"run"`
	Level float64            `json:"level"`         // for everyone, 1 is as planned
	Adj   map[string]float64 `json:"adj,omitempty"` // for one rider, on top
	Rpm   float64            `json:"rpm,omitempty"` // extra targets: cadence,
	Hr    float64            `json:"hr,omitempty"`  // and a ceiling, as a share of each rider's maximum
	Lt    float64            `json:"lt,omitempty"`  // ... or of their threshold heart rate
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

	mu     sync.Mutex
	riders []*rider
	host   string
	coach  string
	phase  string // lobby or ride
	ride   int    // counts the rides, so a phone knows a new one
	plan   json.RawMessage
	route  json.RawMessage
	routeV int
	clock  clock
	empty  time.Time
}

func newRoom(h *hub, code string) *room {
	return &room{hub: h, code: code, phase: "lobby", plan: json.RawMessage("{}"), clock: clock{Level: 1}, empty: time.Now()}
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
	return mustJSON(map[string]any{"t": "room", "now": time.Now().UnixMilli(), "room": map[string]any{
		"code": r.code, "riders": r.riders, "host": r.host, "coach": r.coach, "phase": r.phase, "ride": r.ride,
		"plan": r.plan, "routeV": r.routeV, "clock": r.clock,
	}})
}

func (r *room) all(b []byte) {
	for _, p := range r.riders {
		if p.client != nil {
			p.client.raw(b)
		}
	}
}

// run passes the positions on and keeps the room tidy, until it is empty.
func (r *room) run() {
	t := time.NewTicker(tick)
	defer t.Stop()
	for now := range t.C {
		if !r.beat(now) {
			r.hub.drop(r)
			return
		}
	}
}

// beat is one tick; false once the room may close.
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
	if online == 0 {
		return now.Sub(r.empty) < closeAfter
	}
	if r.succeed(now) || changed {
		r.all(r.state())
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

// succeed gives a role to someone who is there when its holder is not.
func (r *room) succeed(now time.Time) bool {
	missing := func(id string) bool {
		p := r.byID(id)
		return p == nil || !p.On && now.Sub(p.away) > awayAfter
	}
	changed := false
	if r.coach != "" && missing(r.coach) {
		r.coach = ""
		changed = true
	}
	if missing(r.host) {
		for _, p := range r.riders {
			if p.On {
				r.host = p.ID
				return true
			}
		}
	}
	return changed
}

// gone: the connection ended; the place is kept.
func (r *room) gone(c *client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p := c.rider; p != nil && p.client == c {
		p.client, p.On, p.Call, p.away = nil, false, nil, time.Now()
		r.all(r.state())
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
	if p.client != c { // the same rider came in elsewhere
		return
	}
	boss := p.ID == r.host || p.ID == r.coach
	switch m.T {
	case "pos": // several times a second, so first; nobody hears it before the next tick
		if len(m.P) == 7 && r.phase == "ride" {
			p.pos, p.posAt, p.fresh = m.P, time.Now(), true
		}
		return
	case "rtc":
		if from := p.Call; from != nil && m.Desc != nil && (m.Desc.Type == "offer" || m.Desc.Type == "answer") && len(m.Desc.SDP) <= maxSDP {
			for _, o := range r.riders {
				if o != p && o.client != nil && o.Call != nil && o.Call.ID == m.To {
					o.client.send(map[string]any{"t": "rtc", "from": from.ID, "desc": m.Desc})
				}
			}
		}
		return
	case "call":
		if m.ID == "" {
			p.Call = nil
		} else if len(m.ID) >= 8 && len(m.ID) <= 32 {
			p.Call = &call{ID: m.ID, Mic: m.Mic, Cam: m.Cam}
		}
	case "me":
		if m.Rider == nil {
			return
		}
		m.Rider.clean()
		p.profile = *m.Rider
	case "plan":
		if !boss || len(m.Plan) == 0 || len(m.Plan) > maxPlan || m.Plan[0] != '{' {
			return
		}
		r.plan = m.Plan
	case "route":
		if !boss || len(m.Route) == 0 || m.Route[0] != '{' {
			return
		}
		r.route = m.Route
		r.routeV++
		r.all(r.state())
		r.all(r.routeMsg())
		return
	case "coach":
		if !boss || m.ID != "" && r.byID(m.ID) == nil {
			return
		}
		r.coach = m.ID
	case "start":
		if !boss || r.phase == "ride" {
			return
		}
		r.phase = "ride"
		r.ride++
		r.clock = clock{At: time.Now().Add(countdown).UnixMilli(), Run: true, Level: 1}
		for _, o := range r.riders {
			o.pos, o.Times = nil, nil
		}
	case "stop":
		if !boss || r.phase != "ride" {
			return
		}
		r.phase = "lobby"
	case "clock":
		if !r.leads(p) || r.phase != "ride" || !r.turn(m) {
			return
		}
	case "time": // one's own, measured on one's own phone, as the positions are
		if r.phase != "ride" || !timeID(m.ID) || !(m.X > 0 && m.X < 86400) {
			return
		}
		if _, ok := p.Times[m.ID]; !ok && len(p.Times) >= maxTimes {
			return
		}
		if p.Times == nil {
			p.Times = map[string]float64{}
		}
		p.Times[m.ID] = m.X
	case "leave":
		for i, o := range r.riders {
			if o == p {
				r.riders = append(r.riders[:i], r.riders[i+1:]...)
				break
			}
		}
		p.client, p.On = nil, false
		c.room, c.rider = nil, nil
		r.succeed(time.Now())
	default:
		return
	}
	r.all(r.state())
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

// turn is what the coach does to the workout.
func (r *room) turn(m *message) bool {
	now := time.Now()
	k := &r.clock
	switch m.Op {
	case "run", "pause":
		k.Pos, k.At, k.Run = k.now(now), now.UnixMilli(), m.Op == "run"
	case "seek":
		k.Pos, k.At = clamp(m.X, 0, 86400), now.UnixMilli()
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
	case "adj":
		if r.byID(m.ID) == nil {
			return false
		}
		if k.Adj == nil {
			k.Adj = map[string]float64{}
		}
		k.Adj[m.ID] = clamp(m.X, 0.5, 1.5)
	default:
		return false
	}
	return true
}

func (r *room) routeMsg() []byte {
	route := r.route
	if route == nil {
		route = json.RawMessage("null")
	}
	return mustJSON(map[string]any{"t": "route", "v": r.routeV, "route": route})
}

// join opens a room (no code) or comes into one; with the key of an earlier
// visit the rider gets the same place back.
func (c *client) join(m *message) {
	if c.room != nil || m.Rider == nil {
		return
	}
	m.Rider.clean()
	var r *room
	if code := strings.ToUpper(m.Code); code == "" {
		if r = c.hub.create(); r == nil {
			c.fail("full")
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
	var p *rider
	for _, o := range r.riders {
		if m.Key != "" && o.key == m.Key {
			p = o
		}
	}
	if p == nil {
		if len(r.riders) >= maxRiders {
			c.fail("full")
			return
		}
		p = &rider{ID: randomHex(4), key: randomHex(16)}
		r.riders = append(r.riders, p)
	} else if old := p.client; old != nil {
		old.send(map[string]string{"t": "error", "code": "elsewhere"})
	}
	p.profile, p.client, p.On, p.Call = *m.Rider, c, true, nil
	if r.host == "" {
		r.host = p.ID
	}
	c.room, c.rider = r, p
	c.send(map[string]any{"t": "joined", "code": r.code, "you": p.ID, "key": p.key, "ice": r.hub.ice()})
	if r.routeV > 0 {
		c.raw(r.routeMsg())
	}
	r.all(r.state())
}
