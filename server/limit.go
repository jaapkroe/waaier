package main

import (
	"net/http"
	"strconv"
	"sync"
	"time"
)

// limit counts what addresses ask of a host elsewhere (Strava, intervals.icu,
// an Endurain), so that nobody makes this server ask it endlessly: an
// address (an IPv6 /64) may ask burst at once and one more each every, an
// IPv6 /56, a home's, twice as much twice as fast; at most busy requests
// are under way of everyone, and busyIP of one /56.
type limit struct {
	burst        float64
	every        time.Duration
	busy, busyIP int

	mu     sync.Mutex
	left   map[string]allowance // per address, an IPv6 /64, and its /56: what it may still ask
	n      int                  // requests under way, of everyone,
	busyBy map[string]int       // ... and of one address, an IPv6 /56
}

type allowance struct {
	n  float64
	at time.Time
}

// A relay that needs no more than a key of the right form to ask: what one
// rider does in a day, a few requests a minute, fits.
func relayLimit() *limit {
	return &limit{burst: 60, every: 2 * time.Second, busy: 16, busyIP: 8}
}

// take counts a request: false when the address asked too much of late, or
// too many are under way. Each taken is done.
func (l *limit) take(ip string) bool { return l.spend(ip, 1) }

// spend counts n at once, as the bytes of /api/overture/bytes.
func (l *limit) spend(ip string, n float64) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if l.left == nil {
		l.left, l.busyBy = map[string]allowance{}, map[string]int{}
	}
	one, home := netOf(ip, 32, 64), netOf(ip, 32, 56)
	a, b := l.fill(one, l.burst, l.every, now), l.fill(home, 2*l.burst, l.every/2, now)
	if a.n < n || b.n < n || l.n >= l.busy || l.busyBy[home] >= l.busyIP {
		return false
	}
	l.left[one] = allowance{a.n - n, now}
	if home != one {
		l.left[home] = allowance{b.n - n, now}
	}
	l.n++
	l.busyBy[home]++
	if len(l.left) > 256 {
		l.forget(now)
	}
	return true
}

// fill: what this address or network may still ask, now.
func (l *limit) fill(k string, most float64, every time.Duration, now time.Time) allowance {
	a, ok := l.left[k]
	if !ok {
		return allowance{most, now}
	}
	a.n = min(most, a.n+now.Sub(a.at).Seconds()/every.Seconds())
	l.left[k] = a
	return a
}

func (l *limit) done(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.n--
	home := netOf(ip, 32, 56)
	if l.busyBy[home]--; l.busyBy[home] <= 0 {
		delete(l.busyBy, home)
	}
}

// tidy, once a minute (hub.tidy): who has all again is not kept.
func (l *limit) tidy(now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.forget(now)
}

func (l *limit) forget(now time.Time) {
	for k, x := range l.left {
		if now.Sub(x.at) > time.Duration(l.burst)*l.every { // a /56 too: twice as much, twice as fast
			delete(l.left, k)
		}
	}
}

// let: the request may go on, and the returned func says it is done; else
// it is answered 429, and nil.
func (l *limit) let(w http.ResponseWriter, ip string) func() {
	if !l.take(ip) {
		w.Header().Set("Retry-After", strconv.Itoa(int(l.every.Seconds())+1))
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return nil
	}
	return func() { l.done(ip) }
}
