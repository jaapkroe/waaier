package main

import (
	"slices"
	"time"
)

// Blocking and reporting (docs/server.md, "Blocking and reporting"), as in
// jannie: a rider blocks another, and from then on neither gets the other's
// messages and the two are not in each other's call; or reports one to the
// owner, through the game log, which blocks them too. The room's lock is
// held in all of this.

const (
	maxBlocks   = 8 * mostRiders // the blocks a room keeps: past it the oldest goes
	maxReport   = 300            // characters in a report
	reportLines = 10             // the last lines each one typed, kept for a report,
	maxTyped    = 40 * mostRiders
	maxLeavers  = 8 // ... and who left last, to be reported still
	safetyBurst = 6 // blocks and reports from one address in the game log at once,
	safetyEvery = 10 * time.Second
)

// reasons are the codes of why a rider is reported; the app has the words
// (screens/safety.js), and jannie's admin reads the same codes.
var reasons = map[string]bool{"grof": true, "seksueel": true, "bedreigend": true, "anders": true}

// block is one person's block of another, for as long as the room is there.
type block struct {
	By string `json:"by"`
	Of string `json:"of"`
}

// typed is a line someone typed.
type typed struct {
	person string
	line   logLine
}

// leaver is one whose place went, as a report names them.
type leaver struct {
	id, person string
	player     logPlayer
}

// blocked: did the one person block the other?
func (r *room) blocked(by, of string) bool { return slices.Contains(r.blocks, block{by, of}) }

// apart: did one of the two block the other?
func (r *room) apart(a, b string) bool { return r.blocked(a, b) || r.blocked(b, a) }

// tellFrom: what p says, to everyone who is not apart from them.
func (r *room) tellFrom(p *rider, b []byte) {
	for _, o := range r.riders {
		if !r.apart(p.person, o.person) {
			o.tell(b)
		}
	}
}

// sees: the state as this rider gets it; all is the one of who has no part
// in a block. Whom they blocked is marked, and who is on the other side of a
// block is out of the call for them, so that both phones close their
// connection: to who is blocked, the other seems to have hung up.
func (r *room) sees(p *rider, all []byte) []byte {
	if !slices.ContainsFunc(r.blocks, func(b block) bool { return b.By == p.person || b.Of == p.person }) {
		return all
	}
	riders := slices.Clone(r.riders)
	for i, o := range riders {
		if by := r.blocked(p.person, o.person); by || r.blocked(o.person, p.person) {
			x := *o
			x.Call, x.Blocked = nil, by
			riders[i] = &x
		}
	}
	return r.stateOf(riders)
}

// types keeps what p typed: of each person the last reportLines.
func (r *room) types(p *rider, text string) {
	mine := func(t typed) bool { return t.person == p.person }
	if len(r.linesOf(p.person)) >= reportLines {
		i := slices.IndexFunc(r.typed, mine)
		r.typed = slices.Delete(r.typed, i, i+1)
	} else if len(r.typed) >= maxTyped {
		r.typed = slices.Delete(r.typed, 0, 1)
	}
	r.typed = append(r.typed, typed{p.person, logLine{At: time.Now().UTC(), Text: text}})
}

func (r *room) linesOf(person string) []logLine {
	out := []logLine{}
	for _, t := range r.typed {
		if t.person == person {
			out = append(out, t.line)
		}
	}
	return out
}

// leaves: p's place goes; who it was can be reported still.
func (r *room) leaves(p *rider) {
	if len(r.leavers) >= maxLeavers {
		r.leavers = slices.Delete(r.leavers, 0, 1)
	}
	r.leavers = append(r.leavers, leaver{p.ID, p.person, p.named()})
}

// named: the rider as a block or a report names them: player, on their seat
// in the ride, or -1 without one.
func (p *rider) named() logPlayer {
	out := p.player()
	out.Seat = -1
	if p.st != nil {
		out.Seat = p.st.player.Seat
	}
	return out
}

// block: p blocks the person in the place m.ID (ok), or no longer.
func (r *room) block(c *client, p *rider, m *message) {
	if o := r.byID(m.ID); o != nil && r.setBlock(p, o.person, m.Ok) && r.hub.logs(c.ip) {
		r.logBlock(p, o.named(), m.Ok)
	}
}

// setBlock: false when it was so already, or it is p's own other tab.
func (r *room) setBlock(p *rider, person string, on bool) bool {
	b := block{p.person, person}
	i := slices.Index(r.blocks, b)
	if person == p.person || on == (i >= 0) {
		return false
	}
	if !on {
		r.blocks = slices.Delete(r.blocks, i, i+1)
		return true
	}
	if len(r.blocks) >= maxBlocks {
		r.blocks = slices.Delete(r.blocks, 0, 1)
	}
	r.blocks = append(r.blocks, b)
	return true
}

// report: p reports the person in the place m.ID, or who left it a while
// ago, to the owner, and blocks them. The phone hears that it is
// written, or why not.
func (r *room) report(c *client, p *rider, m *message) {
	var of leaver
	left := false
	if o := r.byID(m.ID); o != nil {
		of = leaver{o.ID, o.person, o.named()}
	} else if i := slices.IndexFunc(r.leavers, func(x leaver) bool { return x.id == m.ID }); i >= 0 {
		of, left = r.leavers[i], true
	}
	if of.id == "" {
		c.send(map[string]string{"t": "reported", "no": "gone"})
		return
	}
	if of.person == p.person || !reasons[m.Reason] || r.hub.games == nil {
		return
	}
	if !r.hub.logs(c.ip) {
		c.send(map[string]string{"t": "reported", "no": "slow"})
		return
	}
	r.hub.games.write(logReport{T: "report", Match: r.matchNow(), At: time.Now().UTC(), Room: r.code, Reason: m.Reason, Text: short(m.Text, maxReport),
		By: p.named(), Of: of.player, Left: left, Lines: r.linesOf(of.person)})
	if r.setBlock(p, of.person, true) {
		r.logBlock(p, of.player, true)
	}
	c.send(map[string]string{"t": "reported", "id": of.id})
}

func (r *room) logBlock(p *rider, of logPlayer, on bool) {
	r.hub.games.write(logBlock{T: "block", Match: r.matchNow(), At: time.Now().UTC(), Room: r.code, On: on, By: p.named(), Of: of})
}

// matchNow: the ride in the game log, "" in the lobby.
func (r *room) matchNow() string {
	if !r.logged {
		return ""
	}
	return r.match
}

// logs: may this address have another block or report in the game log now?
// So that nobody fills the month's file with them.
func (h *hub) logs(ip string) bool {
	if !h.safety.take(ip) {
		return false
	}
	h.safety.done(ip)
	return true
}
