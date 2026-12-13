package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/binary"
	"fmt"
)

// A second screen: a phone beside the laptop a rider rides with. The rider
// asks for a key (mate), the phone comes in with it (join with mate): it
// hears what the room says, the rider's numbers among the rest, and works
// the rider's call on the laptop (remote). It takes no place, and is no one
// in the room. One for each rider; a new key ends the old.

// mateKey: six digits, to type over from the laptop if need be.
func mateKey() string {
	b := make([]byte, 4)
	rand.Read(b)
	return fmt.Sprintf("%06d", binary.BigEndian.Uint32(b)%1e6)
}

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
	for _, o := range r.riders {
		if o.mate != "" && subtle.ConstantTimeCompare([]byte(o.mate), []byte(m.Mate)) == 1 {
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
	p.mateC = c
	c.room, c.mate = r, p
	c.send(map[string]any{"t": "joined", "code": code, "you": p.ID, "mate": true})
	c.raw(r.state())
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
	p.mateC, p.mate = nil, ""
}
