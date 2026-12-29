package main

import (
	"context"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// inCall: this rider in the call, under a session of this letter.
func (p *phone) inCall(letter string) {
	p.say(`{"t":"call","id":"` + strings.Repeat(letter, 8) + `"}`)
	p.said()
}

// A block parts two riders, both ways: neither gets the other's words or
// thumbs, nor is in the other's call, nor gets descriptions for it. Who
// blocks sees whom they blocked marked; who is blocked sees no mark; a third
// rider hears and sees both. It holds for who comes back in a new place, and
// ends when it is lifted.
func TestABlockPartsTwoRiders(t *testing.T) {
	s, _ := serve(t)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	a.inCall("a")
	b.inCall("b")
	c.inCall("c")
	a.say(`{"t":"block","id":"` + b.me + `","ok":true}`)
	if v := a.until("the mark", func(v *view) bool { r := v.rider(b.me); return r != nil && r.Blocked }); v.rider(b.me).Call != nil || v.rider(c.me).Call == nil {
		t.Error("the call as Jaap has it")
	}
	if v := b.until("no call with Jaap", func(v *view) bool {
		return v.T == "room" && v.rider(a.me).Call == nil && v.rider(c.me).Call != nil
	}); v.rider(a.me).Blocked || v.rider(b.me).Call == nil {
		t.Errorf("Sanne sees the block: %+v", v.Room.Riders)
	}
	if v := c.until("both", func(v *view) bool { return v.T == "room" && len(v.Room.Riders) == 3 && v.rider(c.me).Call != nil }); v.rider(a.me).Call == nil || v.rider(b.me).Call == nil || v.rider(b.me).Blocked {
		t.Errorf("Bram sees the block: %+v", v.Room.Riders)
	}
	// Of all this Jaap hears only the last, from Bram; Bram hears Sanne too.
	b.say(`{"t":"chat","text":"hoi"}`)
	b.say(`{"t":"cheer","id":"` + a.me + `"}`)
	b.say(`{"t":"rtc","to":"aaaaaaaa","desc":{"type":"offer","sdp":"x"}}`)
	b.said()
	c.until("Sanne's word", func(v *view) bool { return v.T == "chat" && v.Text == "hoi" })
	c.say(`{"t":"chat","text":"dag"}`)
	words := func(v *view) bool { return v.T == "chat" || v.T == "cheer" || v.T == "rtc" }
	if v := a.until("Bram's word", words); v.Text != "dag" {
		t.Errorf("Jaap got %s %q of Sanne", v.T, v.Text)
	}
	a.say(`{"t":"say","text":"kom op"}`)
	a.say(`{"t":"say","text":"alleen jij","to":"` + b.me + `"}`)
	a.said()
	c.until("the coach", func(v *view) bool { return v.T == "say" && v.Text == "kom op" })
	c.say(`{"t":"chat","text":"ja"}`)
	b.until("Bram's first", func(v *view) bool { return v.T == "chat" && v.Text == "dag" })
	if v := b.until("Bram's second", func(v *view) bool { return words(v) || v.T == "say" }); v.Text != "ja" {
		t.Errorf("Sanne got %q of Jaap", v.Text)
	}
	b.say(`{"t":"leave"}`)
	b.said()
	b, _ = enter(t, s, a.code, "", sanne, "Iemand anders")
	a.until("the mark again", func(v *view) bool { r := v.rider(b.me); return r != nil && r.Blocked })
	a.say(`{"t":"block","id":"` + b.me + `","ok":false}`)
	a.until("no mark", func(v *view) bool { r := v.rider(b.me); return r != nil && !r.Blocked })
	b.say(`{"t":"chat","text":"weer"}`)
	a.until("her word", func(v *view) bool { return v.T == "chat" && v.Text == "weer" })
}

// A report goes into the game log as jannie's admin reads it: both riders
// with their address, browser and key, the reason, the words and what the
// one reported typed last; it blocks them too, with a record of its own.
// Who has just left can be reported; oneself, for no reason or for one not
// known, not; and past a few in a row an address waits.
func TestAReport(t *testing.T) {
	s, h := serve(t)
	dir := t.TempDir()
	h.games = startGameLog(dir, time.Now)
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	for i := range reportLines + 1 {
		b.say(`{"t":"me","rider":{"name":"Sanne"}}`)
		h.find(a.code).mu.Lock()
		h.find(a.code).byID(b.me).talk = talkMost // quicker than the messages allow
		h.find(a.code).mu.Unlock()
		b.say(`{"t":"chat","text":"regel ` + strconv.Itoa(i) + `"}`)
		b.said()
	}
	a.say(`{"t":"report","id":"` + a.me + `","reason":"grof"}`)
	a.say(`{"t":"report","id":"` + b.me + `"}`)
	a.say(`{"t":"report","id":"` + b.me + `","reason":"zomaar"}`)
	a.say(`{"t":"report","id":"` + b.me + `","reason":"grof","text":"  Ze\n scheldt "}`)
	a.until("the mark", func(v *view) bool { r := v.rider(b.me); return r != nil && r.Blocked || v.T == "reported" })
	c, _ := enter(t, s, a.code, "", bram, "Bram")
	c.say(`{"t":"leave"}`)
	c.said()
	a.say(`{"t":"report","id":"` + c.me + `","reason":"anders"}`)
	a.until("the thanks", func(v *view) bool { return v.T == "reported" })
	a.said()
	a.say(`{"t":"start"}`)
	a.said()
	counted(t, h, a.code)
	for range safetyBurst {
		a.say(`{"t":"report","id":"` + b.me + `","reason":"grof"}`)
	}
	a.until("enough", func(v *view) bool { return v.T == "reported" && v.No == "slow" })
	h.games.close()

	recs := records(t, dir)
	if k := kinds(recs); !strings.HasPrefix(k, "report block report block match report") || len(recs) > safetyBurst+3 {
		t.Fatalf("records %s", k)
	}
	r, by, of := recs[0], recs[0]["by"].(map[string]any), recs[0]["of"].(map[string]any)
	if r["match"] != "" || r["room"] != a.code || r["reason"] != "grof" || r["text"] != "Ze scheldt" || r["left"] != nil {
		t.Errorf("report %v", r)
	}
	if by["name"] != "Jaap" || by["key"] != hashed(jaap) || of["name"] != "Sanne" || of["key"] != hashed(sanne) || of["ip"] != "127.0.0.1" || of["device"] == nil || of["seat"] != -1.0 {
		t.Errorf("by %v, of %v", by, of)
	}
	if l := r["lines"].([]any); len(l) != reportLines || l[0].(map[string]any)["text"] != "regel 1" || l[reportLines-1].(map[string]any)["text"] != "regel 10" {
		t.Errorf("lines %v", l)
	}
	if x := recs[1]; x["on"] != true || x["of"].(map[string]any)["name"] != "Sanne" {
		t.Errorf("block %v", x)
	}
	if x := recs[2]; x["left"] != true || x["of"].(map[string]any)["name"] != "Bram" || x["of"].(map[string]any)["ip"] != "127.0.0.1" {
		t.Errorf("report of who left %v", x)
	}
	if x := recs[5]; x["match"] != recs[4]["match"] || x["of"].(map[string]any)["seat"] != 1.0 {
		t.Errorf("report in the ride %v", x)
	}
}

// A block outlives a restart of the server, as the room does.
func TestABlockOutlivesARestart(t *testing.T) {
	file := filepath.Join(t.TempDir(), "rooms.json")
	s, h := serve(t, staying(file))
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	a.say(`{"t":"block","id":"` + b.me + `","ok":true}`)
	a.said()
	s, _ = again(t, h, file)
	a, _ = enter(t, s, a.code, a.key, jaap, "Jaap")
	a.until("the mark", func(v *view) bool { r := v.rider(b.me); return r != nil && r.Blocked })
}

// A name with a word of the list comes into no group, and a rider in one
// keeps the name they had; nor does a club get such a name.
func TestARudeName(t *testing.T) {
	s, _ := serve(t)
	if _, v := enter(t, s, "", "", jaap, "K4nker"); v.Code != "name" {
		t.Errorf("came in: %+v", v)
	}
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	a.say(`{"t":"me","rider":{"name":"K4nker","ftp":300}}`)
	a.until("no", func(v *view) bool { return v.T == "no" && v.Code == "taken" })
	a.until("the rest", func(v *view) bool { r := v.rider(a.me); return r != nil && r.Name == "Jaap" && r.Ftp == 300 })
	a.say(`{"t":"club","code":"kanker-club"}`)
	a.until("no club", func(v *view) bool { return v.T == "no" && v.Code == "taken" })
}

// writeBans writes the ban file, its time set, so that a second one within
// the same tick of the clock counts as changed.
func writeBans(t *testing.T, dir, text string, at time.Time) {
	t.Helper()
	p := filepath.Join(dir, "bans.txt")
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, at, at); err != nil {
		t.Fatal(err)
	}
}

// The ban file: keys, addresses and ranges, with comments, and lines that
// are neither left out. It is looked at again only after a while, and read
// again when it changed; gone, or without a game log, it bans nobody.
func TestTheBanFile(t *testing.T) {
	dir, a, b := t.TempDir(), hashed(jaap), hashed(sanne)
	f := newBans(dir)
	f.every = time.Hour
	if f.key(a) || f.ip("10.9.9.9") {
		t.Fatal("banned without a file")
	}
	f.checked = time.Time{}
	then := time.Now().Add(-time.Hour)
	writeBans(t, dir, "# 29 december\nkey:"+b+"  # automatisch\n\n10.9.9.9\n2001:db8:1::/64\nkey:XYZ\nonzin\n", then)
	for k, want := range map[string]bool{b: true, a: false, "": false} {
		if f.key(k) != want {
			t.Errorf("key %q: %v", k, !want)
		}
	}
	for ip, want := range map[string]bool{"10.9.9.9": true, "::ffff:10.9.9.9": true, "10.9.9.8": false, "2001:db8:1::5": true, "2001:db8:2::5": false, "x": false} {
		if f.ip(ip) != want {
			t.Errorf("ip %s: %v", ip, !want)
		}
	}
	writeBans(t, dir, "key:"+a+"\n", then.Add(time.Minute))
	if !f.key(b) || f.key(a) {
		t.Error("read again too soon")
	}
	f.checked = time.Time{}
	if f.key(b) || !f.key(a) || f.ip("10.9.9.9") {
		t.Error("not read again")
	}
	os.Remove(filepath.Join(dir, "bans.txt"))
	f.checked = time.Time{}
	if f.key(a) {
		t.Error("banned after the file went")
	}
	if none := newBans(""); none.key(a) || none.ip("10.9.9.9") {
		t.Error("banned without a game log")
	}
}

// Who is in the ban file opens no group and comes into none, by the key of
// their browser, also back in their own place; an address of it hears so as
// it connects, and the connection ends. The rest ride on.
func TestWhoIsBanned(t *testing.T) {
	s, h := serve(t, func(c *config) { c.Proxies = proxies("", false) })
	dir := t.TempDir()
	h.bans = newBans(dir)
	h.bans.every = 0
	a, _ := enter(t, s, "", "", jaap, "Jaap")
	b, _ := enter(t, s, a.code, "", sanne, "Sanne")
	writeBans(t, dir, "10.9.9.9\nkey:"+hashed(sanne)+"\n", time.Now().Add(-time.Hour))
	no := func(s *httptest.Server, code, key string) {
		t.Helper()
		if _, v := enter(t, s, code, key, sanne, "Sanne"); v.T != "error" || v.Code != "banned" {
			t.Errorf("a banned one came in: %+v", v)
		}
	}
	no(s, "", "")
	no(s, a.code, "")
	no(s, a.code, b.key)
	x := dialFrom(t, s, "10.9.9.9")
	x.until("the ban", func(v *view) bool { return v.T == "error" && v.Code == "banned" })
	if _, _, err := x.conn.Read(context.Background()); err == nil {
		t.Error("more after the ban")
	}
	if _, v := enter(t, s, a.code, "", bram, "Bram"); v.T != "joined" {
		t.Errorf("Bram: %+v", v)
	}
}
