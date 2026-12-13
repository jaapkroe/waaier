package main

import (
	"cmp"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

const (
	maxRooms    = 300
	maxClubs    = 50               // club rooms stay when empty, so not too many
	defRiders   = 16               // riders to a room, unless MAX_RIDERS says otherwise,
	mostRiders  = 24               // ... up to this: the call connects each to at most 8 (call.js)
	maxWatchers = 4                // who watch or coach, without a place on the road
	maxMessage  = 400 << 10        // a long GPX route is the largest
	maxConnsIP  = 40               // a club in one hall shares one address: its riders, watchers and a tab or two
	maxListed   = 30               // open rides on the list (hub.list)
	msgRate     = 30               // messages a second, for one connection
	missesPer   = 10 * time.Minute // wrong codes are counted over this long
	maxMisses   = 25               // ... and this many is guessing
	codeLetters = "ABCDEFGHJKLMNPRSTUVWXYZ"
)

// hub holds the rooms, and how often an address is here.
type hub struct {
	cfg    config
	mu     sync.Mutex
	rooms  map[string]*room // by code, and a club's by its name too
	clubs  int
	conns  map[string]int
	misses map[string][]time.Time
}

func newHub(cfg config) *hub {
	if cfg.Riders == 0 {
		cfg.Riders = defRiders
	}
	h := &hub{cfg: cfg, rooms: map[string]*room{}, conns: map[string]int{}, misses: map[string][]time.Time{}}
	// The clubs of CLUBS are there from the start, asleep until someone comes.
	for _, c := range cfg.Clubs {
		if h.rooms[c.name] == nil {
			r := newRoom(h, h.fresh())
			r.club, r.when, r.idle = c.name, c.when, true
			h.rooms[r.code], h.rooms[c.name] = r, r
			h.clubs++
		}
	}
	return h
}

func validCode(s string) bool {
	return len(s) == 4 && strings.Trim(s, codeLetters) == ""
}

// validClub: a club's name, 6 to 24 small letters, digits and dashes.
func validClub(s string) bool {
	return len(s) >= 6 && len(s) <= 24 && strings.Trim(s, "abcdefghijklmnopqrstuvwxyz0123456789-") == ""
}

// norm: a code as typed (ABCD, in any case) or a club's name, as it is kept.
func norm(code string) string {
	if len(code) > 4 {
		return strings.ToLower(code)
	}
	return strings.ToUpper(code)
}

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// create makes a room with a code nobody has.
func (h *hub) create() *room {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.rooms)-h.clubs >= maxRooms {
		return nil
	}
	r := newRoom(h, h.fresh())
	h.rooms[r.code] = r
	go r.run()
	return r
}

// fresh: a code nobody has.
func (h *hub) fresh() string {
	for {
		b := make([]byte, 4)
		rand.Read(b)
		for i := range b {
			b[i] = codeLetters[int(b[i])%len(codeLetters)]
		}
		if code := string(b); h.rooms[code] == nil {
			return code
		}
	}
}

// name: a room becomes a club's, found by its name as well as its code;
// false when the name is taken, or there are clubs enough.
func (h *hub) name(r *room, name string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !validClub(name) || h.rooms[name] != nil || h.clubs >= maxClubs {
		return false
	}
	h.rooms[name] = r
	h.clubs++
	return true
}

// list: the open rides, most riders first. The rooms are copied out first:
// a room's lock comes before the hub's, never after.
func (h *hub) list() []map[string]any {
	out := []map[string]any{}
	if h.cfg.NoOpen {
		return out
	}
	h.mu.Lock()
	rooms := make([]*room, 0, len(h.rooms))
	for k, r := range h.rooms {
		if k == r.code { // a club's is there under its name too
			rooms = append(rooms, r)
		}
	}
	h.mu.Unlock()
	for _, r := range rooms {
		if e := r.listed(); e != nil {
			out = append(out, e)
		}
	}
	slices.SortFunc(out, func(a, b map[string]any) int {
		return cmp.Or(cmp.Compare(b["riders"].(int), a["riders"].(int)), cmp.Compare(a["code"].(string), b["code"].(string)))
	})
	return out[:min(len(out), maxListed)]
}

func (h *hub) find(code string) *room {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.rooms[code]
}

func (h *hub) drop(r *room) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.rooms, r.code)
}

// missed counts a wrong code; guessing says the address had too many.
func (h *hub) missed(ip string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.misses[ip] = append(h.misses[ip], time.Now())
}

func (h *hub) guessing(ip string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	recent := h.misses[ip][:0]
	for _, t := range h.misses[ip] {
		if time.Since(t) < missesPer {
			recent = append(recent, t)
		}
	}
	if len(recent) == 0 {
		delete(h.misses, ip)
		return false
	}
	h.misses[ip] = recent
	return len(recent) >= maxMisses
}

// ice are the servers that help two browsers find each other: the STUN
// servers (stuns, in main.go), and your own TURN server when there is one,
// with a name and password that last half a day (coturn's use-auth-secret).
func (h *hub) ice() []map[string]any {
	out := []map[string]any{}
	if len(h.cfg.Stun) > 0 {
		out = append(out, map[string]any{"urls": h.cfg.Stun})
	}
	if h.cfg.TurnURL != "" && h.cfg.TurnSecret != "" {
		user := fmt.Sprintf("%d:waaier", time.Now().Add(12*time.Hour).Unix())
		m := hmac.New(sha1.New, []byte(h.cfg.TurnSecret))
		m.Write([]byte(user))
		out = append(out, map[string]any{"urls": strings.Split(h.cfg.TurnURL, ","), "username": user, "credential": base64.StdEncoding.EncodeToString(m.Sum(nil))})
	}
	return out
}

// clientIP is the address a connection comes from, for the limits: the
// peer's, or, when that is a proxy we trust (TRUSTED_PROXIES), the address
// it names: the last in X-Forwarded-For that is not a proxy of ours (the
// nearest when all are, as when any address is trusted), else X-Real-IP.
// Anyone else could name any address, and so dodge the limits.
func (h *hub) clientIP(r *http.Request) string {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	peer, err := netip.ParseAddr(host)
	if err != nil || !h.trusts(peer) {
		return host
	}
	var near netip.Addr
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0; i-- {
		ip, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			break
		}
		if ip = ip.Unmap(); !h.trusts(ip) {
			return ip.String()
		}
		if !near.IsValid() {
			near = ip
		}
	}
	if near.IsValid() {
		return near.String()
	}
	if ip, err := netip.ParseAddr(strings.TrimSpace(r.Header.Get("X-Real-IP"))); err == nil {
		return ip.Unmap().String()
	}
	return peer.Unmap().String()
}

func (h *hub) trusts(ip netip.Addr) bool {
	ip = ip.Unmap()
	for _, p := range h.cfg.Proxies {
		if p.Contains(ip) {
			return true
		}
	}
	return false
}

// client is one connection: a reader that handles messages, a writer with a
// queue. A client too slow for its queue is closed, and comes back.
type client struct {
	hub   *hub
	conn  *websocket.Conn
	ip    string
	out   chan []byte
	quit  context.CancelFunc
	room  *room  // set by the reader alone
	rider *rider // ...
	asked *room  // ... where it asks for a place (join as)
	mate  *rider // ... a second screen: of this rider (mate.go)
}

func (h *hub) serveWS(w http.ResponseWriter, r *http.Request) {
	ip := h.clientIP(r)
	h.mu.Lock()
	full := h.conns[ip] >= maxConnsIP
	if !full {
		h.conns[ip]++
	}
	h.mu.Unlock()
	if full {
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	defer func() {
		h.mu.Lock()
		if h.conns[ip]--; h.conns[ip] <= 0 {
			delete(h.conns, ip)
		}
		h.mu.Unlock()
	}()
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: h.cfg.Origins})
	if err != nil {
		return
	}
	conn.SetReadLimit(maxMessage)
	ctx, cancel := context.WithCancel(context.Background())
	c := &client{hub: h, conn: conn, ip: ip, out: make(chan []byte, 128), quit: cancel}
	go c.write(ctx)
	c.read(ctx)
	if c.room != nil {
		c.room.gone(c)
	}
	if c.asked != nil {
		c.asked.unask(c)
	}
	cancel()
	conn.CloseNow()
}

func (c *client) write(ctx context.Context) {
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	for {
		var err error
		select {
		case b := <-c.out:
			err = c.timed(ctx, func(ctx context.Context) error { return c.conn.Write(ctx, websocket.MessageText, b) })
		case <-ping.C:
			err = c.timed(ctx, c.conn.Ping)
		case <-ctx.Done():
			return
		}
		if err != nil {
			c.quit()
			return
		}
	}
}

func (c *client) timed(ctx context.Context, fn func(context.Context) error) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return fn(ctx)
}

func (c *client) read(ctx context.Context) {
	tokens, last := float64(2*msgRate), time.Now()
	for {
		_, b, err := c.conn.Read(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		tokens = min(2*msgRate, tokens+now.Sub(last).Seconds()*msgRate) - 1
		last = now
		if tokens < 0 {
			return
		}
		var m message
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		c.handle(&m)
	}
}

func (c *client) send(v any) { c.raw(mustJSON(v)) }

func (c *client) raw(b []byte) {
	select {
	case c.out <- b:
	default:
		c.quit()
	}
}

func mustJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}
