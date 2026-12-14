package main

import (
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"syscall"
	"time"
)

// endurain passes rides on to the Endurain at ENDURAIN_URL, or, with
// ENDURAIN_OPEN, to one a rider names. Endurain lets no browser from another
// site send its key, so the file goes through here. Each rider's API key, and
// the address of their own, stay on their phone and only travel along with a
// request; this server keeps nothing.
type endurain struct {
	base string                     // https://endurain.example.org, without a slash at the end; "" for none
	open bool                       // a rider may name their own, in the X-Endurain header
	out  *http.Client               // to a rider's own: see outward
	who  func(*http.Request) string // the address asking (clientIP), for the limits on a rider's own
	up   *gate                      // uploads under way

	mu     sync.Mutex
	left   map[string]allowance // per address, an IPv6 /64 and its /56: what it may still ask of an Endurain of its own
	busy   int                  // such requests under way, of everyone,
	busyBy map[string]int       // ... and of one address, an IPv6 /56
}

// An Endurain a rider names makes this server ask a host it does not know:
// so not too often, nor too much at once. One ride is a check, an upload
// and its job followed, at most 32 requests.
const (
	ownBurst = 40               // requests one address (an IPv6 /64) may make at once,
	ownEvery = 15 * time.Second // ... and one more each this long; an IPv6 /56, a home's, twice that
	ownBusy  = 8                // under way at once, of everyone,
	ownIP    = 2                // ... and of one address (an IPv6 /56): it does not hold them all
)

type allowance struct {
	n  float64
	at time.Time
}

var (
	endurainKey = regexp.MustCompile(`^endurain_[A-Za-z0-9_-]{43}$`)
	uuid        = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	rideID      = regexp.MustCompile(`^[0-9]{1,16}$`)
)

// address checks an address from the environment (ENDURAIN_URL,
// IOS_APP_URL): https, or http, and a host. "" turns it off.
func address(v string) string {
	u, err := url.Parse(strings.TrimRight(strings.TrimSpace(v), "/"))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.RawQuery != "" || u.User != nil {
		return ""
	}
	return u.String()
}

// own checks the address of a rider's own Endurain: https on its usual port,
// a host name and nothing after it. Where the name leads is checked as it is
// dialled (guard), each time: it can lead elsewhere tomorrow.
func own(v string) string {
	u, err := url.Parse(strings.TrimRight(strings.TrimSpace(v), "/"))
	if err != nil || u.Scheme != "https" || u.User != nil || u.Opaque != "" || u.Path != "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" ||
		!hostName.MatchString(u.Hostname()) || (u.Port() != "" && u.Port() != "443") {
		return ""
	}
	return "https://" + strings.TrimSuffix(u.Host, ":443")
}

var hostName = regexp.MustCompile(`^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$`)

// set apart: blocks that are no address on the internet, besides those the
// netip methods in public know.
var apart = func() (out []netip.Prefix) {
	for _, p := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24",
		"203.0.113.0/24", "240.0.0.0/4", "192.88.99.0/24", "::/96", "::ffff:0:0:0/96", "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/32",
		"2001:db8::/32", "2002::/16", "fec0::/10"} {
		out = append(out, netip.MustParsePrefix(p))
	}
	return out
}()

// public: an address on the internet, not one of this machine or of the
// networks around it: no loopback, private, link-local, shared (CGNAT),
// unique local, multicast, nor one that wraps an IPv4 address. A NAT64 of
// a prefix of its network's own wraps one unseen: docs/server.md.
func public(a netip.Addr) bool {
	a = a.Unmap()
	if !a.IsGlobalUnicast() || a.IsPrivate() || a.IsLoopback() || a.IsLinkLocalUnicast() || a.IsMulticast() || a.IsUnspecified() {
		return false
	}
	for _, p := range apart {
		if p.Contains(a) {
			return false
		}
	}
	return true
}

var errNotPublic = errors.New("not a public address on port 443")

// local lists the networks of this machine's own interfaces.
var local = net.InterfaceAddrs

// ours: an address in one of those. This machine's own public address, and
// a home network of global IPv6 addresses behind a router's firewall, are
// in reach from here but need not be from the internet. Unknown is ours.
func ours(a netip.Addr) bool {
	nets, err := local()
	if err != nil {
		return true
	}
	for _, n := range nets {
		if p, err := netip.ParsePrefix(n.String()); err == nil && p.Masked().Contains(a.Unmap()) {
			return true
		}
	}
	return false
}

// guard runs as each connection to a rider's own Endurain is made, on the
// address the name was resolved to.
func guard(_, address string, _ syscall.RawConn) error {
	ap, err := netip.ParseAddrPort(address)
	if err != nil || ap.Port() != 443 || !public(ap.Addr()) || ours(ap.Addr()) {
		return errNotPublic
	}
	return nil
}

// toOurs reaches the server's own Endurain (ENDURAIN_URL): as upstream, but
// a redirect is not followed, as it would take the rider's key along.
var toOurs = &http.Client{Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// outward reaches a rider's own Endurain: public addresses on port 443 only,
// through no proxy (that would be the address checked), no redirect followed,
// and within set times.
func outward() *http.Client {
	d := &net.Dialer{Timeout: 10 * time.Second, Control: guard}
	return &http.Client{
		Timeout:       30 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{DialContext: d.DialContext, TLSHandshakeTimeout: 10 * time.Second, ResponseHeaderTimeout: 20 * time.Second,
			MaxIdleConns: 16, IdleConnTimeout: time.Minute, ForceAttemptHTTP2: true},
	}
}

func (e *endurain) routes(mux *http.ServeMux) {
	if e.base == "" && !e.open {
		return
	}
	if e.who == nil {
		e.who = peer
	}
	if e.up == nil {
		e.up = newGate(e.who)
	}
	mux.HandleFunc("GET /api/endurain/check", e.check)
	mux.HandleFunc("POST /api/endurain/upload", e.upload)
	mux.HandleFunc("GET /api/endurain/jobs/{id}", e.job)
}

// check tells whether a key works: listing one's uploads needs no more than
// the upload scope.
func (e *endurain) check(w http.ResponseWriter, r *http.Request) {
	e.pass(w, r, "GET", "/api/v1/jobs?kind=activity_upload&num_records=1", "", nil, "")
}

// upload passes a FIT file on. Endurain answers 202 with a job to follow.
// The same ride sent twice has the same Idempotency-Key, so it is not
// imported twice.
func (e *endurain) upload(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	if !endurainKey.MatchString(r.Header.Get("X-API-Key")) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	if !rideID.MatchString(id) {
		http.Error(w, "not a FIT file", http.StatusBadRequest)
		return
	}
	if v := r.Header.Get("X-Endurain"); v == "" && e.base == "" || v != "" && (!e.open || own(v) == "") {
		http.Error(w, "no such Endurain here", http.StatusBadRequest)
		return
	}
	leave := e.up.enter(w, r)
	if leave == nil {
		return
	}
	defer leave()
	fit := readFit(w, r)
	if fit == nil {
		return
	}
	body, n, kind := form(nil, "waaier-"+id+".fit", fit)
	e.pass(w, r, "POST", "/api/v1/activities/upload", kind, sized{body, n}, "waaier-"+id)
}

func (e *endurain) job(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); uuid.MatchString(id) {
		e.pass(w, r, "GET", "/api/v1/jobs/"+id, "", nil, "")
		return
	}
	http.NotFound(w, r)
}

func (e *endurain) pass(w http.ResponseWriter, r *http.Request, method, path, kind string, body io.Reader, once string) {
	key := r.Header.Get("X-API-Key")
	if !endurainKey.MatchString(key) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	base, client := e.base, upstream
	if v := r.Header.Get("X-Endurain"); v != "" {
		// 400 says the address will not do: for the key, 401 and 403.
		if !e.open {
			http.Error(w, "no Endurain of your own here", http.StatusBadRequest)
			return
		}
		if base, client = own(v), e.out; base == "" {
			http.Error(w, "not an https address", http.StatusBadRequest)
			return
		}
		ip := e.who(r)
		if !e.take(ip) {
			w.Header().Set("Retry-After", "60")
			http.Error(w, "too many requests to an Endurain of your own", http.StatusTooManyRequests)
			return
		}
		defer e.done(ip)
	} else if base == "" {
		http.Error(w, "no Endurain", http.StatusNotFound)
		return
	} else {
		client = toOurs // the key goes to no other host
	}
	req := request(r, method, base+path, body)
	req.Header.Set("X-API-Key", key)
	req.Header.Set("Accept", "application/json")
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	if once != "" {
		req.Header.Set("Idempotency-Key", once)
	}
	res, err := client.Do(req)
	if errors.Is(err, errNotPublic) {
		http.Error(w, "not a public address", http.StatusBadRequest)
		return
	}
	if err != nil {
		http.Error(w, "endurain does not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	w.Header().Set("Content-Type", "application/json")
	if a := res.Header.Get("Retry-After"); a != "" {
		w.Header().Set("Retry-After", a)
	}
	w.WriteHeader(res.StatusCode)
	io.Copy(w, io.LimitReader(res.Body, 1<<20))
}

// take counts a request to a rider's own Endurain: false when the address
// asked too much of late, or too many are under way. Each taken is done.
func (e *endurain) take(ip string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	now := time.Now()
	if e.left == nil {
		e.left, e.busyBy = map[string]allowance{}, map[string]int{}
	}
	one, home := netOf(ip, 32, 64), netOf(ip, 32, 56)
	a, b := e.fill(one, ownBurst, ownEvery, now), e.fill(home, 2*ownBurst, ownEvery/2, now)
	if a.n < 1 || b.n < 1 || e.busy >= ownBusy || e.busyBy[home] >= ownIP {
		return false
	}
	e.left[one] = allowance{a.n - 1, now}
	if home != one {
		e.left[home] = allowance{b.n - 1, now}
	}
	e.busy++
	e.busyBy[home]++
	if len(e.left) > 256 {
		e.forget(now)
	}
	return true
}

// fill: what this address or network may still ask, now.
func (e *endurain) fill(k string, most float64, every time.Duration, now time.Time) allowance {
	a, ok := e.left[k]
	if !ok {
		return allowance{most, now}
	}
	a.n = min(most, a.n+now.Sub(a.at).Seconds()/every.Seconds())
	e.left[k] = a
	return a
}

// tidy, once a minute (hub.tidy): who has all again is not kept.
func (e *endurain) tidy(now time.Time) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.forget(now)
}

func (e *endurain) forget(now time.Time) {
	for k, x := range e.left {
		if now.Sub(x.at) > ownBurst*ownEvery { // a /56 too: twice as much, twice as fast
			delete(e.left, k)
		}
	}
}

func (e *endurain) done(ip string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.busy--
	home := netOf(ip, 32, 56)
	if e.busyBy[home]--; e.busyBy[home] <= 0 {
		delete(e.busyBy, home)
	}
}
