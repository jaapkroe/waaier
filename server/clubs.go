package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"maps"
	"os"
	"slices"
	"sync"
	"time"
)

// The clubs made in the app, in one small file (CLUBS_FILE), so that their
// links outlive a restart (docs/server.md, "Clubs").

const saveEvery = 5 * time.Second // the clubs are written at most once in this long (keepClubs)

// kept is a club in that file, a line of JSON each: what it keeps while it
// sleeps (room.sleep), but each rider's level. No names, addresses or rides:
// its host and coach are a hash of a number their browsers made (hashed).
type kept struct {
	Name  string          `json:"name"`
	Code  string          `json:"code"`
	When  *when           `json:"when,omitempty"`
	Open  bool            `json:"open,omitempty"`
	Host  string          `json:"host,omitempty"`
	Coach string          `json:"coach,omitempty"`
	Rode  bool            `json:"rode,omitempty"`
	Empty time.Time       `json:"empty,omitzero"` // asleep, and empty since then
	Paid  time.Time       `json:"paid,omitzero"`  // a pass was shown there, and counts until then (pass.go)
	Plan  json.RawMessage `json:"plan"`
	Route json.RawMessage `json:"route,omitempty"` // the road the plan rides
}

func (k *kept) ok() bool {
	return validClub(k.Name) && validCode(k.Code) && k.When.ok() && len(k.Plan) > 0 && k.Plan[0] == '{' && (len(k.Route) == 0 || k.Route[0] == '{')
}

// clubFile is the file; nil: none, and clubs made in the app go with a restart.
type clubFile struct {
	path   string
	news   chan struct{} // a club may have changed (touch)
	mu     sync.Mutex    // one write at a time
	was    []byte        // what the file holds; nil: not known yet
	failed bool          // the last write failed, and the log says so
}

// touch: a club may have changed. Never waits, so that a room may call it.
func (f *clubFile) touch() {
	if f == nil {
		return
	}
	select {
	case f.news <- struct{}{}:
	default:
	}
}

// writeWhole puts b in the place of a file, whole: a crash on the way leaves the old one.
func writeWhole(path string, b []byte) error {
	tmp := path + ".tmp"
	w, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	_, err = w.Write(b)
	if err == nil {
		err = w.Sync()
	}
	if e := w.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(tmp, path)
	}
	return err
}

// loadClubs brings back the clubs of the file, asleep, after those of CLUBS,
// which go first. A file with lines that are no club is set aside, and the
// others are there; one that cannot be read or written is left as it is,
// and the server goes on without.
func (h *hub) loadClubs(path string) {
	b, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		log.Printf("CLUBS_FILE: %v; clubs made in the app go with a restart", err)
		return
	}
	bad, n := 0, 0
	for line := range bytes.Lines(b) {
		var k kept
		if json.Unmarshal(line, &k) != nil || !k.ok() || h.clubs >= maxClubs {
			bad++
			continue
		}
		if h.rooms[k.Name] != nil { // of CLUBS now
			continue
		}
		if h.rooms[k.Code] != nil {
			k.Code = h.fresh()
		}
		r := newRoom(h, k.Code)
		r.club, r.when, r.open, r.hostP, r.coachP, r.rode, r.idle = k.Name, k.When, k.Open, k.Host, k.Coach, k.Rode, true
		r.plan, r.shows = k.Plan, showing(k.Plan)
		r.paid = k.Paid
		if k.Route != nil {
			r.route, r.named, r.routeV = k.Route, routeName(k.Route), 1
		}
		if !k.Empty.IsZero() {
			r.empty = k.Empty
		}
		h.rooms[r.code], h.rooms[r.club] = r, r
		h.clubs++
		n++
	}
	if bad > 0 {
		log.Printf("CLUBS_FILE: %d lines of %s are no club, or one too many; it is kept as %s.bad", bad, path, path)
		if err := os.Rename(path, path+".bad"); err != nil {
			log.Printf("CLUBS_FILE: %v; clubs made in the app go with a restart", err)
			return
		}
	}
	h.kept = &clubFile{path: path, news: make(chan struct{}, 1)}
	if !h.saveClubs() { // may it write there? The log says why not
		h.kept = nil
		log.Print("CLUBS_FILE: clubs made in the app go with a restart")
		return
	}
	log.Printf("%d clubs made in the app, from %s", n, path)
}

// keepClubs writes them when one was made, changed or went, once in every at most.
func (h *hub) keepClubs(every time.Duration) {
	if h.kept == nil {
		return
	}
	for range h.kept.news {
		h.saveClubs()
		time.Sleep(every)
	}
}

// saveClubs writes the clubs made in the app, when the file holds others.
// False when that did not go: the log says so once, and the next change
// tries again.
func (h *hub) saveClubs() bool {
	f := h.kept
	if f == nil {
		return false
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	clubs := h.appClubs()
	b := []byte{}
	for _, name := range slices.Sorted(maps.Keys(clubs)) {
		if k := clubs[name].kept(); k != nil {
			b = append(append(b, mustJSON(k)...), '\n')
		}
	}
	if f.was != nil && bytes.Equal(b, f.was) {
		return true
	}
	if err := writeWhole(f.path, b); err != nil {
		if !f.failed {
			log.Printf("CLUBS_FILE: %v", err)
		}
		f.failed = true
		return false
	}
	f.was, f.failed = b, false
	return true
}

// appClubs: the clubs made in the app, by name.
func (h *hub) appClubs() map[string]*room {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := map[string]*room{}
	for k, r := range h.rooms {
		if k != r.code && !r.fixed {
			out[k] = r
		}
	}
	return out
}

// kept: this club for the file; nil once it went.
func (r *room) kept() *kept {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed.Load() {
		return nil
	}
	k := &kept{Name: r.club, Code: r.code, When: r.when, Open: r.open, Host: r.hostP, Coach: r.coachP, Rode: r.rode, Paid: r.paid, Plan: r.plan}
	if r.idle {
		k.Empty = r.empty
	}
	if !r.shows.open {
		k.Route = r.route
	}
	return k
}
