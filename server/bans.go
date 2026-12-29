package main

import (
	"bufio"
	"bytes"
	"errors"
	"io/fs"
	"log"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// bans is the owner's ban file, bans.txt in the game log's folder
// (docs/server.md, "Blocking and reporting"), as jannie has it: on each line a key as
// the game log has it (key:<32 hex digits>), an address or a range of them;
// after a # a comment. An address is turned away as its connection opens, a
// key when it joins. The file is read when it is first needed and again once
// its time or size changed, looked at no more than once every bansEvery. A
// nil *bans bans nobody: a server without a game log.
type bans struct {
	path  string
	every time.Duration // bansEvery; a test's own

	mu      sync.Mutex
	checked time.Time // when the file was last looked at
	mtime   time.Time // of the file as read
	size    int64
	failed  bool // it could not be read, which the server log heard once
	keys    map[string]bool
	nets    []netip.Prefix
}

const bansEvery = 10 * time.Second

func newBans(dir string) *bans {
	if dir == "" {
		return nil
	}
	return &bans{path: filepath.Join(dir, "bans.txt"), every: bansEvery}
}

// key: is this person banned?
func (b *bans) key(k string) bool {
	if b == nil || k == "" {
		return false
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.fresh(time.Now())
	return b.keys[k]
}

// ip: is this address banned?
func (b *bans) ip(ip string) bool {
	if b == nil {
		return false
	}
	a, err := netip.ParseAddr(ip)
	if err != nil {
		return false
	}
	a = a.Unmap().WithZone("")
	b.mu.Lock()
	defer b.mu.Unlock()
	b.fresh(time.Now())
	for _, p := range b.nets {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// fresh reads the file again when it changed. One that is not there bans
// nobody; one that cannot be read leaves the bans as they were.
func (b *bans) fresh(now time.Time) {
	if !b.checked.IsZero() && now.Sub(b.checked) < b.every {
		return
	}
	b.checked = now
	st, err := os.Stat(b.path)
	if errors.Is(err, fs.ErrNotExist) {
		b.mtime, b.size, b.failed, b.keys, b.nets = time.Time{}, 0, false, nil, nil
		return
	}
	if err == nil && st.ModTime().Equal(b.mtime) && st.Size() == b.size && !b.failed {
		return
	}
	var data []byte
	if err == nil {
		data, err = os.ReadFile(b.path)
	}
	if err != nil {
		if !b.failed {
			log.Printf("bans: cannot read %s: %v", b.path, err)
		}
		b.failed = true
		return
	}
	b.mtime, b.size, b.failed = st.ModTime(), st.Size(), false
	b.keys, b.nets = map[string]bool{}, nil
	sc := bufio.NewScanner(bytes.NewReader(data))
	for n := 1; sc.Scan(); n++ {
		line, _, _ := strings.Cut(sc.Text(), "#")
		if line = strings.TrimSpace(line); line == "" {
			continue
		}
		if k, ok := strings.CutPrefix(line, "key:"); ok && len(k) == 32 && strings.Trim(k, "0123456789abcdef") == "" {
			b.keys[k] = true
		} else if p, ok := addresses(line); ok {
			b.nets = append(b.nets, p)
		} else {
			log.Printf("bans: line %d is no key and no address; left out", n)
		}
	}
	log.Printf("bans: %d keys and %d addresses", len(b.keys), len(b.nets))
}

// addresses: an address (198.51.100.7, 2001:db8::7) or a range of them
// (198.51.100.0/24, 2001:db8::/64).
func addresses(s string) (netip.Prefix, bool) {
	if p, err := netip.ParsePrefix(s); err == nil {
		return p.Masked(), true
	}
	a, err := netip.ParseAddr(s)
	if err != nil || a.Zone() != "" {
		return netip.Prefix{}, false
	}
	a = a.Unmap()
	return netip.PrefixFrom(a, a.BitLen()), true
}
