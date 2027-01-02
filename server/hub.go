package main

import (
	"cmp"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"indoortourist/server/words"
)

const (
	maxRooms    = 300
	roomsIP     = 5                // rooms one address (an IPv6 /64) has opened and that are still there, clubs aside,
	wideRooms   = 20               // ... or one network, an IPv4 /24 or an IPv6 /48
	maxClubs    = 50               // club rooms stay when empty, so not too many
	clubsIP     = 5                // ... and one network (netOf: an IPv4 /24, an IPv6 /48) names at most this many of them
	defRiders   = 16               // riders to a room, unless MAX_RIDERS says otherwise,
	mostRiders  = 24               // ... up to this: the call connects each to at most 8 (call.js)
	maxWatchers = 4                // who watch or coach, without a place on the road
	maxMessage  = 400 << 10        // a long GPX route is the largest
	maxConnsIP  = 64               // a club in one hall shares one address: 24 riders, each with a second screen, watchers and a tab or two;
	homeConns   = 128              // ... an IPv6 /56, a home's,
	wideConns   = 256              // ... an IPv6 /48 (wide), a home's or a hoster's,
	maxConns    = 8000             // ... and everyone's, some 35 KiB each when idle: well under the server's memory
	smallMsg    = 16 << 10         // a message of more, a route, is read only while there is room for it (big)
	bigBytes    = 64 << 20         // ... of everyone at once,
	bigIP       = 8                // ... and only so many under way of one address (an IPv6 /64, and its /56),
	bigWide     = 16               // ... and of one network, an IPv4 /24 or an IPv6 /48;
	bigWithin   = 20 * time.Second // ... each whole within this long, or the connection ends
	maxListed   = 30               // open rides on the list (hub.list),
	listFor     = time.Second      // ... made at most once in this long, however many ask
	msgRate     = 30               // messages a second, for one connection
	missesPer   = 10 * time.Minute // wrong codes are counted over this long
	maxMisses   = 25               // ... and this many is guessing,
	wideMisses  = 100              // ... or this many from one IPv6 /48 (wide), a home's or a hoster's
	codeLetters = "ABCDEFGHJKLMNPRSTUVWXYZ"
)

// hub holds the rooms, and how often an address is here: an IPv6 address
// counts by its /64 (netOf), and for some limits by its /48 too (wide).
type hub struct {
	cfg    config
	games  *gameLog     // nil: no game log
	bans   *bans        // ... and no ban file
	payer  *payer       // nil: nobody needs a pass to start a group's ride (HOST_PASS)
	safety *limit       // the blocks and reports of an address in the game log
	kept   *clubFile    // nil: no file of clubs (CLUBS_FILE)
	known  func() known // what the app has of its own, read once (knownOf); nil: none
	mu     sync.Mutex
	rooms  map[string]*room // by code, and a club's by its name too
	clubs  int
	namers map[string]string // a club named in the app: the network it was named from (an IPv4 /24, an IPv6 /48)
	conns  map[string]int    // connections, by address (an IPv6 /64), /56 and /48, and "" of everyone
	big    int               // bytes of large messages coming in now (bigBytes)
	bigBy  map[string]int    // ... how many of each address and network (bigOf)
	bigFor time.Duration     // ... each whole within this long (bigWithin; a test's own)
	made   map[string]int    // rooms still there, by the address and network that opened them (room.by)
	misses map[string][]time.Time
	also   []func(time.Time) // what else tidy tidies: the relays' allowances (limit)

	lmu     sync.Mutex // the list of open rides, as last made (list): taken before a room's lock
	listAt  time.Time
	listed  []map[string]any
	listFor time.Duration
}

func newHub(cfg config) *hub {
	if cfg.Riders == 0 {
		cfg.Riders = defRiders
	}
	h := &hub{cfg: cfg, payer: newPayer(cfg.HostPass, cfg.PlayKey), safety: &limit{burst: safetyBurst, every: safetyEvery, busy: 1 << 20, busyIP: 1 << 20, wide: true}, rooms: map[string]*room{}, namers: map[string]string{}, conns: map[string]int{}, bigBy: map[string]int{}, bigFor: bigWithin,
		made: map[string]int{}, misses: map[string][]time.Time{}, listFor: listFor}
	// The clubs of CLUBS are there from the start, asleep until someone
	// comes, and stay; as many as there may be clubs.
	for _, c := range cfg.Clubs {
		if h.rooms[c.name] != nil {
			continue
		}
		if h.clubs >= maxClubs {
			log.Printf("CLUBS: more than %d clubs; %s left out", maxClubs, c.name)
			continue
		}
		r := newRoom(h, h.fresh())
		r.club, r.when, r.idle, r.fixed, r.ownKey = c.name, c.when, true, true, c.key
		h.rooms[r.code], h.rooms[c.name] = r, r
		h.clubs++
	}
	if cfg.ClubsFile != "" {
		h.loadClubs(cfg.ClubsFile)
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

// hashed: the number a browser sends to be known again (join), as the server
// keeps it, in a room and in the file of clubs: who sees it there cannot
// come in as that browser.
func hashed(person string) string {
	s := sha256.Sum256([]byte(person))
	return hex.EncodeToString(s[:16])
}

func randomHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// create makes a room with a code nobody has, for one at this address
// (netOf, an IPv6 /64). Else why not: "full", there are rooms enough on the
// server, or "rooms", this address or its network (an IPv4 /24, an IPv6
// /48) has opened enough of them.
func (h *hub) create(ip string) (*room, string) {
	h.sweep(time.Now())
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.rooms)-h.clubs >= maxRooms {
		return nil, "full"
	}
	by := []string{ip}
	if w := netOf(ip, 24, 48); w != ip {
		by = append(by, w)
	}
	if h.made[by[0]] >= roomsIP || len(by) > 1 && h.made[by[1]] >= wideRooms {
		return nil, "rooms"
	}
	r := newRoom(h, h.fresh())
	h.rooms[r.code] = r
	r.by = by
	for _, k := range by {
		h.made[k]++
	}
	go r.run()
	return r, ""
}

// unmade: the room no longer counts for whom opened it: it closed, or became a club.
func (h *hub) unmade(r *room) {
	for _, k := range r.by {
		if h.made[k]--; h.made[k] <= 0 {
			delete(h.made, k)
		}
	}
	r.by = nil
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

// name: a room becomes a club's, found by its name as well as its code.
// Else why not, for the app: "taken", the name is (or is no name), or
// "clubs", there are clubs enough, on the server or named from this address.
func (h *hub) name(r *room, name, ip string) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !validClub(name) || h.rooms[name] != nil || words.Offensive(name) {
		return "taken"
	}
	n, from := 0, netOf(ip, 24, 48)
	for _, by := range h.namers {
		if by == from {
			n++
		}
	}
	if h.clubs >= maxClubs || n >= clubsIP {
		return "clubs"
	}
	h.rooms[name] = r
	h.namers[name] = from
	h.clubs++
	h.unmade(r)
	return ""
}

// sweep: a club named in the app that has slept for clubSleep, nobody
// coming, goes, and its name is free again; one in which nobody rode yet
// after newClub; those of CLUBS stay. Each room is looked at under its own
// lock, before the hub's.
func (h *hub) sweep(now time.Time) {
	for _, r := range h.appClubs() {
		r.mu.Lock()
		if r.idle && (now.Sub(r.empty) > clubSleep || !r.rode && now.Sub(r.empty) > newClub) {
			r.idle = false
			r.closed.Store(true) // who follows it goes their own way; who just found it, finds nothing
			h.mu.Lock()
			delete(h.rooms, r.code)
			delete(h.rooms, r.club)
			delete(h.namers, r.club)
			h.clubs--
			h.mu.Unlock()
			h.kept.touch()
		}
		r.mu.Unlock()
	}
}

// list: the open rides, most riders first; made again only after listFor,
// as every home screen asks for it, and anyone may ask often. The rooms are
// copied out first: a room's lock comes before the hub's, never after.
func (h *hub) list() []map[string]any {
	out := []map[string]any{}
	if h.cfg.NoOpen {
		return out
	}
	h.lmu.Lock()
	defer h.lmu.Unlock()
	if time.Since(h.listAt) < h.listFor {
		return h.listed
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
	h.listed, h.listAt = out[:min(len(out), maxListed)], time.Now()
	return h.listed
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
	h.unmade(r)
}

// missed counts a wrong code, of the address and of its /48 (wide); guessing
// says either had too many. Only the last of each count is kept, and those
// of addresses that went are let go (tidy), or they would be kept for good.
func (h *hub) missed(ip string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	keep := func(k string, most int) {
		m := append(h.misses[k], now)
		h.misses[k] = m[max(0, len(m)-most):]
	}
	keep(ip, maxMisses)
	if w := wide(ip); w != ip {
		keep(w, wideMisses)
	}
}

// tidy, once a minute (main): clubs that slept long enough go, and wrong
// codes older than missesPer: kept no longer than the limits need them.
func (h *hub) tidy(now time.Time) {
	h.sweep(now)
	h.mu.Lock()
	defer h.mu.Unlock()
	for k, m := range h.misses {
		if now.Sub(m[len(m)-1]) > missesPer {
			delete(h.misses, k)
		}
	}
	for _, f := range h.also {
		f(now)
	}
}

// netOf: what the limits count as one address. An IPv6 address by its
// first v6 bits: its /64, which one home or phone has to itself, so that it
// cannot take a new one for each try, or its /48, which a home or a hoster
// may have whole; an IPv4 address by its first v4 bits (32: itself).
func netOf(ip string, v4, v6 int) string {
	a, err := netip.ParseAddr(ip)
	if p, e := netip.ParsePrefix(ip); err != nil && e == nil {
		a, err = p.Addr(), nil
	}
	if err != nil {
		return ip
	}
	bits := v6
	if a = a.Unmap(); a.Is4() {
		bits = v4
	}
	if bits >= a.BitLen() {
		return a.String()
	}
	p, _ := a.Prefix(bits)
	return p.String()
}

// wide: the network of an address that the wrong codes are counted for too:
// of IPv6 its /48, with 65536 /64s in it; of IPv4 the address itself.
func wide(ip string) string { return netOf(ip, 32, 48) }

func (h *hub) guessing(ip string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.recent(ip) >= maxMisses || h.recent(wide(ip)) >= wideMisses
}

// recent: the wrong codes of an address or network in the last missesPer.
func (h *hub) recent(k string) int {
	recent := h.misses[k][:0]
	for _, t := range h.misses[k] {
		if time.Since(t) < missesPer {
			recent = append(recent, t)
		}
	}
	if len(recent) == 0 {
		delete(h.misses, k)
		return 0
	}
	h.misses[k] = recent
	return len(recent)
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
		user := fmt.Sprintf("%d:indoor-tourist", time.Now().Add(12*time.Hour).Unix())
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
	hub    *hub
	conn   *websocket.Conn
	ip     string
	out    chan []byte
	quit   context.CancelFunc
	device string // the browser, as the game log names it
	room   *room  // set by the reader alone
	rider  *rider // ...
	asked  *room  // ... where it asks for a place (join as)
	mate   *rider // ... a second screen: of this rider (mate.go)
}

// connsOf: what a connection from ip counts for, and how many of each may be.
func connsOf(ip string) (keys []string, most []int) {
	keys, most = []string{"", netOf(ip, 32, 64)}, []int{maxConns, maxConnsIP}
	for _, n := range [][2]int{{56, homeConns}, {48, wideConns}} {
		if k := netOf(ip, 32, n[0]); k != keys[len(keys)-1] {
			keys, most = append(keys, k), append(most, n[1])
		}
	}
	return keys, most
}

func (h *hub) serveWS(w http.ResponseWriter, r *http.Request) {
	ip := netOf(h.clientIP(r), 32, 64)
	keys, most := connsOf(ip)
	h.mu.Lock()
	full := false
	for i, k := range keys {
		full = full || h.conns[k] >= most[i]
	}
	if !full {
		for _, k := range keys {
			h.conns[k]++
		}
	}
	h.mu.Unlock()
	if full {
		w.Header().Set("Retry-After", "30")
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	defer func() {
		h.mu.Lock()
		for _, k := range keys {
			if h.conns[k]--; h.conns[k] <= 0 {
				delete(h.conns, k)
			}
		}
		h.mu.Unlock()
	}()
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: h.cfg.origins()})
	if err != nil {
		return
	}
	if h.bans.ip(h.clientIP(r)) {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		conn.Write(ctx, websocket.MessageText, mustJSON(map[string]string{"t": "error", "code": "banned"}))
		conn.Close(websocket.StatusPolicyViolation, "")
		return
	}
	conn.SetReadLimit(maxMessage)
	ctx, cancel := context.WithCancel(context.Background())
	c := &client{hub: h, conn: conn, ip: ip, device: deviceOf(r.UserAgent()), out: make(chan []byte, 128), quit: cancel}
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
		b, done, err := c.message(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		tokens = min(2*msgRate, tokens+now.Sub(last).Seconds()*msgRate) - 1
		last = now
		if tokens < 0 {
			done()
			return
		}
		var m message
		if json.Unmarshal(b, &m) == nil {
			c.handle(&m)
		}
		done()
	}
}

var errBig = errors.New("no room for a large message now")

// bigOf: what a large message from ip counts for, and how many of each may
// be under way: of the address, its /56, its network.
func bigOf(ip string) (keys []string, most []int) {
	keys, most = []string{netOf(ip, 32, 64)}, []int{bigIP}
	for _, n := range [][3]int{{32, 56, bigIP}, {24, 48, bigWide}} {
		if k := netOf(ip, n[0], n[1]); k != keys[len(keys)-1] {
			keys, most = append(keys, k), append(most, n[2])
		}
	}
	return keys, most
}

// message reads the next message: of up to smallMsg at once, a larger one
// (a route, of up to maxMessage) only while the large ones coming in of
// everyone, and of its address and network, have room, else the connection
// ends (and comes back); and the large one must be whole within bigWithin,
// else the connection ends too, so that none holds the room for long. done
// says it is handled.
func (c *client) message(ctx context.Context) (b []byte, done func(), err error) {
	ctx, cancel := context.WithCancel(ctx) // for this message: the reader keeps it to the end
	defer cancel()
	_, rd, err := c.conn.Reader(ctx)
	if err != nil {
		return nil, nil, err
	}
	if b, err = io.ReadAll(io.LimitReader(rd, smallMsg+1)); err != nil || len(b) <= smallMsg {
		return b, func() {}, err
	}
	h := c.hub
	keys, most := bigOf(c.ip)
	h.mu.Lock()
	room := h.big+maxMessage <= bigBytes
	for i, k := range keys {
		room = room && h.bigBy[k] < most[i]
	}
	if room {
		h.big += maxMessage
		for _, k := range keys {
			h.bigBy[k]++
		}
	}
	h.mu.Unlock()
	if !room {
		return nil, nil, errBig
	}
	done = func() {
		h.mu.Lock()
		h.big -= maxMessage
		for _, k := range keys {
			if h.bigBy[k]--; h.bigBy[k] <= 0 {
				delete(h.bigBy, k)
			}
		}
		h.mu.Unlock()
	}
	late := time.AfterFunc(h.bigFor, cancel) // which closes the connection
	rest, err := io.ReadAll(rd)              // the read limit ends it past maxMessage
	late.Stop()
	if err != nil {
		done()
		return nil, nil, err
	}
	return append(b, rest...), done, nil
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
