package main

import "crypto/subtle"

// A second screen: a phone beside the laptop a rider rides with. The rider
// asks for a key (mate), the phone comes in with it (join with mate): it
// hears what the room says, the rider's numbers among the rest, and works
// the rider's call on the laptop (remote). It takes no place, and is no one
// in the room. One for each rider; a new key ends the old.
//
// The key travels in a link, shared and kept in a history: it works once.
// The phone that comes in with it gets a key of its own to come back with
// after a lost connection (mateR), and the rider a new link.

// mateKey: 16 random bytes, not to be guessed.
func mateKey() string { return randomHex(16) }

// pair comes in as the second screen of the rider whose key it has. A wrong
// key counts as a wrong code.
func (c *client) pair(m *message) {
	if c.hub.guessing(c.ip) {
		c.fail("slow")
		return
	}
	code := norm(m.Code)
	r := c.hub.find(code)
	if r == nil {
		c.hub.missed(c.ip)
		c.fail("unknown")
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	var p *rider
	link := false
	same := func(a, b string) bool { return a != "" && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }
	for _, o := range r.riders {
		if same(o.mate, m.Mate) {
			p, link = o, true
		} else if same(o.mateR, m.Mate) {
			p = o
		}
	}
	if p == nil {
		c.hub.missed(c.ip)
		c.fail("mate")
		return
	}
	if old := p.mateC; old != nil {
		old.fail("elsewhere")
	}
	if link { // used up: a new one for the rider, and one of its own for this phone
		p.mate, p.mateR = mateKey(), mateKey()
		if p.client != nil {
			p.client.send(map[string]string{"t": "mate", "key": p.mate})
		}
	}
	p.mateC = c
	c.room, c.mate = r, p
	c.send(map[string]any{"t": "joined", "code": code, "you": p.ID, "mate": true, "key": p.mateR})
	c.raw(r.sees(p, r.state()))
	if r.routeV > 0 {
		c.raw(r.routeMsg())
	}
}

// remote: what a second screen may do: the rider's call, on the rider's screen.
func (c *client) remote(m *message) {
	p := c.mate
	if p.mateC != c || p.client == nil {
		return
	}
	switch m.Op {
	case "mic", "cam", "call", "hangup":
		p.client.send(map[string]string{"t": "remote", "op": m.Op})
	}
}

// unmate: the rider is gone, and so is their second screen.
func (p *rider) unmate() {
	if p.mateC != nil {
		p.mateC.fail("gone")
	}
	p.mateC, p.mate, p.mateR = nil, "", ""
}
