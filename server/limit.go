package main

import (
	"net/http"
	"strconv"
	"sync"
	"time"
)

// limit counts what addresses ask of a host elsewhere (Strava, intervals.icu,
// an Endurain), or of the game log (rides alone), so that nobody makes this
// server ask or write endlessly: an address (an IPv6 /64) may ask burst at
// once and one more each every, an IPv6 /56, a home's, twice as much twice
// as fast, and with wide its network (an IPv4 /24, an IPv6 /48) four times
// as much four times as fast; at most busy requests are under way of
// everyone, and busyIP of one /56.
type limit struct {
	burst        float64
	every        time.Duration
	busy, busyIP int
	wide         bool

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
func (l *limit) take(ip string) bool { return l.takeAt(ip, time.Now()) }

func (l *limit) takeAt(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.left == nil {
		l.left, l.busyBy = map[string]allowance{}, map[string]int{}
	}
	home := netOf(ip, 32, 56)
	keys, times := l.nets(ip)
	left := make([]float64, len(keys))
	ok := l.n < l.busy && l.busyBy[home] < l.busyIP
	for i, k := range keys {
		left[i] = l.fill(k, times[i]*l.burst, time.Duration(float64(l.every)/times[i]), now)
		ok = ok && left[i] >= 1
	}
	if !ok {
		return false
	}
	for i, k := range keys {
		l.left[k] = allowance{left[i] - 1, now}
	}
	l.n++
	l.busyBy[home]++
	if len(l.left) > 256 {
		l.forget(now)
	}
	return true
}

// nets: what a request from ip counts for, and how many times as much as
// the address each may ask: the address (an IPv6 /64), its IPv6 /56 (an
// IPv4 address is its own), and with wide its network.
func (l *limit) nets(ip string) (keys []string, times []float64) {
	keys, times = []string{netOf(ip, 32, 64)}, []float64{1}
	if k := netOf(ip, 32, 56); k != keys[0] {
		keys, times = append(keys, k), append(times, 2)
	}
	if l.wide {
		keys, times = append(keys, netOf(ip, 24, 48)), append(times, 4)
	}
	return keys, times
}

// fill: what this address or network may still ask, now; kept as of now
// when it is kept already, so that one refused keeps nothing new.
func (l *limit) fill(k string, most float64, every time.Duration, now time.Time) float64 {
	a, ok := l.left[k]
	if !ok {
		return most
	}
	a.n, a.at = min(most, a.n+now.Sub(a.at).Seconds()/every.Seconds()), now
	l.left[k] = a
	return a.n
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
		if now.Sub(x.at) > time.Duration(l.burst)*l.every { // a /56 and a network too: as much more, as much faster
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
