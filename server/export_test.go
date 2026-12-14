package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

const fakeFit = "\x0e\x20\x00\x00\x00\x00\x00\x00.FIT\x00\x00"

// intervals.icu played by a small server: the id and key go along as Basic
// auth, the file and its words go through, the day's workouts come back, and
// nothing else is asked.
func TestIntervals(t *testing.T) {
	key := "abcdefghijklmnopqrstuvwx"
	var got []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Method+" "+r.URL.RequestURI())
		if r.Header.Get("Authorization") != "Basic "+base64.StdEncoding.EncodeToString([]byte("API_KEY:"+key)) {
			w.WriteHeader(401)
			return
		}
		switch {
		case r.URL.Path == "/api/v1/athlete/i123":
			w.Write([]byte(`{"id":"i123","name":"Joris","email":"joris@example.org"}`))
		case r.URL.Path == "/api/v1/athlete/i123/activities":
			f, h, err := r.FormFile("file")
			b, _ := io.ReadAll(f)
			if err != nil || h.Filename != "waaier-77.fit" || !strings.Contains(string(b), ".FIT") {
				t.Errorf("upload %v %q", err, b)
			}
			w.WriteHeader(201)
			w.Write([]byte(`{"icu_athlete_id":"i123","id":"i9"}`))
		case r.URL.Path == "/api/v1/athlete/i123/events":
			w.Header().Set("Content-Type", "text/html")
			w.Write([]byte(`[{"id":42,"name":"Sweetspot","workout_file_base64":""}]`))
		case strings.HasSuffix(r.URL.Path, "/download.zwo"):
			w.Write([]byte(`<workout_file><name>Sweetspot</name></workout_file>`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer fake.Close()
	mux := http.NewServeMux()
	(&intervals{base: fake.URL}).routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	do := func(method, path, id, k, body string) (*http.Response, string) {
		req, _ := http.NewRequest(method, s.URL+path, strings.NewReader(body))
		req.Header.Set("X-Athlete", id)
		req.Header.Set("X-API-Key", k)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(res.Body)
		return res, string(b)
	}
	long := strings.Repeat("é", 1200)
	for _, c := range []struct {
		method, path, id, key, body string
		want                        int
	}{
		{"GET", "/api/intervals/check", "i123", key, "", 200},
		{"GET", "/api/intervals/check", "i123", "zyxwvutsrqponmlkjihgfedc", "", 401},
		{"GET", "/api/intervals/check", "../x", key, "", 401},
		{"GET", "/api/intervals/check", "i123", "short", "", 401},
		{"GET", "/api/intervals/check", "i123", key + "!", "", 401},
		{"POST", "/api/intervals/upload?id=77&name=Rit&description=" + url.QueryEscape(long), "i123", key, fakeFit, 201},
		{"POST", "/api/intervals/upload?id=77", "i123", key, "<html>", 400},
		{"POST", "/api/intervals/upload?id=../x", "i123", key, fakeFit, 400},
		{"GET", "/api/intervals/today?day=2026-12-14", "i123", key, "", 200},
		{"GET", "/api/intervals/today?day=gisteren", "i123", key, "", 400},
		{"GET", "/api/intervals/workout/42", "i123", key, "", 200},
		{"GET", "/api/intervals/workout/..%2F..%2Fx", "i123", key, "", 404},
	} {
		res, body := do(c.method, c.path, c.id, c.key, c.body)
		if res.StatusCode != c.want {
			t.Errorf("%s %s: %d, not %d", c.method, c.path, res.StatusCode, c.want)
		}
		switch {
		case strings.HasSuffix(c.path, "/check") && c.want == 200 && body != "":
			t.Errorf("check passes on what intervals.icu knows: %q", body)
		case strings.Contains(c.path, "/today") && c.want == 200 && res.Header.Get("Content-Type") != "application/json":
			t.Errorf("today as %s", res.Header.Get("Content-Type"))
		case strings.Contains(c.path, "/workout/") && c.want == 200 && !strings.HasPrefix(body, "<workout_file>"):
			t.Errorf("workout %q", body)
		}
	}
	short := url.Values{"description": {strings.Repeat("é", 1000)}, "external_id": {"waaier-77"}, "name": {"Rit"}}
	want := []string{
		"GET /api/v1/athlete/i123",
		"GET /api/v1/athlete/i123",
		"POST /api/v1/athlete/i123/activities?" + short.Encode(),
		"GET /api/v1/athlete/i123/events?category=WORKOUT&ext=zwo&newest=2026-12-14&oldest=2026-12-14",
		"GET /api/v1/athlete/i123/events/42/download.zwo",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("intervals.icu got\n%s", strings.Join(got, "\n"))
	}
}

// A rider's own Endurain: only an https name on port 443, and only where the
// server allows it; it must lead to an address on the internet, checked as
// it is dialled; a redirect is not followed.
func TestOwnEndurain(t *testing.T) {
	for v, want := range map[string]string{
		"https://endurain.example.org":      "https://endurain.example.org",
		" https://Endurain.Example.org/ ":   "https://Endurain.Example.org",
		"https://endurain.example.org:443":  "https://endurain.example.org",
		"http://endurain.example.org":       "",
		"https://endurain.example.org:8443": "",
		"https://me@endurain.example.org":   "",
		"https://endurain.example.org/x":    "",
		"https://endurain.example.org?a=b":  "",
		"https://endurain.example.org#x":    "",
		"https://localhost":                 "",
		"https://127.0.0.1":                 "",
		"https://[::1]":                     "",
		"https://169.254.169.254":           "",
		"endurain.example.org":              "",
		"":                                  "",
	} {
		if got := own(v); got != want {
			t.Errorf("own(%q) = %q, not %q", v, got, want)
		}
	}
	for a, want := range map[string]bool{
		"8.8.8.8": true, "2606:4700:4700::1111": true, "185.199.108.153": true,
		"127.0.0.1": false, "10.1.2.3": false, "172.16.0.1": false, "192.168.1.1": false, "169.254.169.254": false,
		"100.64.0.1": false, "0.0.0.0": false, "0.1.2.3": false, "224.0.0.1": false, "255.255.255.255": false, "240.0.0.1": false,
		"198.18.0.1": false, "::1": false, "::": false, "fe80::1": false, "fc00::1": false, "fd12:3456::1": false, "ff02::1": false,
		"::ffff:127.0.0.1": false, "::ffff:10.0.0.1": false, "64:ff9b::7f00:1": false, "2002:7f00:1::1": false, "2001:db8::1": false,
		"::127.0.0.1": false, "fec0::1": false, "::ffff:0:7f00:1": false, "::ffff:0:a00:1": false, "192.88.99.1": false,
	} {
		if public(netip.MustParseAddr(a)) != want {
			t.Errorf("public(%s) is not %v", a, want)
		}
	}
	for a, want := range map[string]bool{"8.8.8.8:443": true, "8.8.8.8:80": false, "127.0.0.1:443": false, "[::1]:443": false, "[2606:4700:4700::1111]:443": true} {
		if (guard("tcp", a, nil) == nil) != want {
			t.Errorf("guard(%s) is not %v", a, want)
		}
	}
	// The real way out refuses this machine before it connects.
	tls := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("reached this machine") }))
	defer tls.Close()
	if _, err := outward().Get(tls.URL); !errors.Is(err, errNotPublic) {
		t.Errorf("to this machine: %v", err)
	}
	if _, err := outward().Get("https://127.0.0.1/"); !errors.Is(err, errNotPublic) {
		t.Errorf("to this machine on 443: %v", err)
	}

	key := "endurain_" + strings.Repeat("a", 43)
	var got []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Method+" "+r.Host+r.URL.RequestURI()+" "+r.Header.Get("X-Endurain"))
		if r.URL.Path == "/secret" {
			t.Error("a redirect was followed")
		}
		if r.Header.Get("X-API-Key") != key {
			http.Redirect(w, r, "/secret", http.StatusFound)
			return
		}
		w.Write([]byte(`{"items":[]}`))
	}))
	defer fake.Close()
	// Here every name leads to the fake Endurain, as if it were on the internet.
	to, _ := url.Parse(fake.URL)
	out := outward()
	out.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		r = r.Clone(r.Context())
		r.Host = r.URL.Host
		r.URL.Scheme, r.URL.Host = "http", to.Host
		return http.DefaultTransport.RoundTrip(r)
	})
	ask := func(e *endurain, at, k string) int {
		mux := http.NewServeMux()
		e.routes(mux)
		s := httptest.NewServer(mux)
		defer s.Close()
		req, _ := http.NewRequest("GET", s.URL+"/api/endurain/check", nil)
		req.Header.Set("X-API-Key", k)
		if at != "" {
			req.Header.Set("X-Endurain", at)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode
	}
	closed := &endurain{base: "https://ours.example.org", out: out}
	open := &endurain{open: true, out: out}
	for _, c := range []struct {
		e      *endurain
		at, k  string
		status int
	}{
		{closed, "https://mine.example.org", key, 400},
		{open, "http://mine.example.org", key, 400},
		{open, "https://mine.example.org:8080", key, 400},
		{open, "https://mine.example.org", "endurain_nope", 401},
		{open, "", key, 404},
		{open, "https://mine.example.org", key, 200},
		{open, "https://mine.example.org", "endurain_" + strings.Repeat("r", 43), 302},
	} {
		if s := ask(c.e, c.at, c.k); s != c.status {
			t.Errorf("%q at %q: %d, not %d", c.k, c.at, s, c.status)
		}
	}
	want := []string{
		"GET mine.example.org/api/v1/jobs?kind=activity_upload&num_records=1 ",
		"GET mine.example.org/api/v1/jobs?kind=activity_upload&num_records=1 ",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("Endurain got\n%s", strings.Join(got, "\n"))
	}
	// Nowhere to send to: no routes at all.
	if s := ask(&endurain{out: out}, "https://mine.example.org", key); s != 404 {
		t.Errorf("no Endurain, yet %d", s)
	}

	// Asked too often from one address, or an IPv6 /64, or with too many
	// under way: 429, and the Endurain is not asked. The server's own
	// Endurain is counted apart.
	from := "198.51.100.7"
	lim := &endurain{base: fake.URL, open: true, out: out, who: func(*http.Request) string { return from }}
	tooMany := func(why string) {
		t.Helper()
		n := len(got)
		if s := ask(lim, "https://mine.example.org", key); s != 429 || len(got) != n {
			t.Errorf("%s: %d, and the Endurain asked %d times", why, s, len(got)-n)
		}
	}
	for i := 0; i < ownBurst; i++ {
		if s := ask(lim, "https://mine.example.org", key); s != 200 {
			t.Fatalf("request %d: %d", i, s)
		}
	}
	tooMany("one address")
	if s := ask(lim, "", key); s != 200 {
		t.Errorf("the server's own Endurain: %d", s)
	}
	for i := 0; i < ownBurst; i++ {
		from = fmt.Sprintf("2001:db8:1:2::%x", i+1)
		if s := ask(lim, "https://mine.example.org", key); s != 200 {
			t.Fatalf("request %d from %s: %d", i, from, s)
		}
	}
	from = "2001:db8:1:2:aaaa::1"
	tooMany("one /64")
	from = "2001:db8:1:3::1"
	if s := ask(lim, "https://mine.example.org", key); s != 200 {
		t.Errorf("another /64: %d", s)
	}
	lim.mine.n = ownBusy
	tooMany("too many under way")
	if lim.mine.n = 0; ask(lim, "https://mine.example.org", key) != 200 || lim.mine.n != 0 || len(lim.mine.busyBy) != 0 {
		t.Errorf("done, yet %d under way", lim.mine.n)
	}
	lim.mine.busyBy["2001:db8:1::/56"] = ownIP
	from = "2001:db8:1:4::1"
	tooMany("too many under way of one /56")
	delete(lim.mine.busyBy, "2001:db8:1::/56")
	// A home with a /56 has more /64s: twice as many for all of them.
	for i := range ownBurst - 2 {
		from = fmt.Sprintf("2001:db8:1:%x::1", 0x10+i)
		if s := ask(lim, "https://mine.example.org", key); s != 200 {
			t.Fatalf("request %d from %s: %d", i, from, s)
		}
	}
	from = "2001:db8:1:ff::1"
	tooMany("one /56")
	// Who has all again is not kept.
	lim.tidy(time.Now().Add(ownBurst*ownEvery + time.Second))
	if len(lim.mine.left) != 0 {
		t.Errorf("kept: %v", lim.mine.left)
	}
	// The server's own is asked with any key of the right form: counted
	// too, more freely.
	from = "198.51.100.9"
	for i := range int(lim.ours.burst) {
		if s := ask(lim, "", key); s != 200 {
			t.Fatalf("request %d to the server's own: %d", i, s)
		}
	}
	if n := len(got); ask(lim, "", key) != 429 || len(got) != n {
		t.Errorf("the server's own Endurain, asked without end")
	}

	// This machine's own networks are not the internet to it: its public
	// address, a home network of global IPv6 addresses. Not known: refused.
	defer func(f func() ([]net.Addr, error)) { local = f }(local)
	local = func() ([]net.Addr, error) {
		return []net.Addr{&net.IPNet{IP: net.ParseIP("185.199.108.10").To4(), Mask: net.CIDRMask(32, 32)},
			&net.IPNet{IP: net.ParseIP("2a02:a46:1:2::5"), Mask: net.CIDRMask(64, 128)}}, nil
	}
	for a, want := range map[string]bool{"185.199.108.10:443": false, "185.199.108.153:443": true, "[2a02:a46:1:2::99]:443": false,
		"[::ffff:185.199.108.10]:443": false, "[2a02:a46:1:3::1]:443": true} {
		if (guard("tcp", a, nil) == nil) != want {
			t.Errorf("guard(%s) is not %v, with this machine's networks", a, want)
		}
	}
	local = func() ([]net.Addr, error) { return nil, errors.New("no interfaces") }
	if guard("tcp", "8.8.8.8:443", nil) == nil {
		t.Error("this machine's networks unknown, yet 8.8.8.8 let through")
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// The switches, and what the app is told of them.
func TestExportConfig(t *testing.T) {
	t.Setenv("ENDURAIN_OPEN", "1")
	t.Setenv("INTERVALS_ICU", "off")
	if c := fromEnv(); !c.EndurainOpen || c.Intervals {
		t.Errorf("ENDURAIN_OPEN, INTERVALS_ICU: %+v", c)
	}
	t.Setenv("ENDURAIN_OPEN", "")
	t.Setenv("INTERVALS_ICU", "")
	if c := fromEnv(); c.EndurainOpen || !c.Intervals {
		t.Errorf("by default: %+v", c)
	}
	for _, intervals := range []bool{true, false} {
		s := httptest.NewServer(routes(newHub(config{EndurainOpen: true, Intervals: intervals}), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
		var c struct {
			OwnEndurain, Intervals bool
		}
		res, _ := http.Get(s.URL + "/api/config")
		json.NewDecoder(res.Body).Decode(&c)
		check, _ := http.Get(s.URL + "/api/intervals/check")
		if !c.OwnEndurain || c.Intervals != intervals || (check.StatusCode == 404) == intervals {
			t.Errorf("config %+v, check %d", c, check.StatusCode)
		}
		s.Close()
	}
}

// To Strava a ride goes with a few lines about it, and its own id.
func TestStravaDescription(t *testing.T) {
	var form url.Values
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.ParseMultipartForm(1 << 20)
		form = r.MultipartForm.Value
		w.WriteHeader(201)
		w.Write([]byte(`{"id":9}`))
	}))
	defer fake.Close()
	st := newStrava(config{StravaID: "1", StravaSecret: "shh"})
	st.base = fake.URL
	mux := http.NewServeMux()
	st.routes(mux)
	s := httptest.NewServer(mux)
	defer s.Close()
	q := url.Values{"id": {"77"}, "name": {"Sweetspot 3×10"}, "description": {"Sweetspot 3×10 op de Posbank. " + strings.Repeat("x", 2000)}}
	post := func(q string) *http.Response {
		req, _ := http.NewRequest("POST", s.URL+"/api/strava/upload?"+q, strings.NewReader(fakeFit))
		req.Header.Set("Authorization", "Bearer "+strings.Repeat("a1", 20))
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	res := post(q.Encode())
	if res.StatusCode != 201 || form.Get("name") != "Sweetspot 3×10" || form.Get("external_id") != "waaier-77" ||
		!strings.HasPrefix(form.Get("description"), "Sweetspot 3×10 op de Posbank.") || len([]rune(form.Get("description"))) != 1000 {
		t.Errorf("%d %v", res.StatusCode, form)
	}
	if res = post("id=x"); res.StatusCode != 400 {
		t.Errorf("an id of anything: %d", res.StatusCode)
	}
}

// An upload is held in memory: the key's form is checked before the file
// is read, and only a few are under way at once, of one address and of all.
func TestUploadsAreHeldIn(t *testing.T) {
	key := "abcdefghijklmnopqrstuvwx"
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.ContentLength <= 0 {
			t.Errorf("an upload of unknown length: %d", r.ContentLength)
		}
		io.Copy(io.Discard, r.Body)
		w.WriteHeader(201)
	}))
	defer fake.Close()
	mux := http.NewServeMux()
	g := newGate(func(r *http.Request) string { return r.Header.Get("X-From") })
	(&intervals{base: fake.URL, up: g}).routes(mux)
	under := func(n int) func() bool {
		return func() bool { g.mu.Lock(); defer g.mu.Unlock(); return g.n == n }
	}
	s := httptest.NewServer(mux)
	defer s.Close()
	var conns []net.Conn
	defer func() { // before the server closes, which waits for them
		for _, c := range conns {
			c.Close()
		}
	}()
	// begin: a request whose file comes slowly, 6 MiB said and 14 bytes sent.
	begin := func(from, key string) (net.Conn, func() string) {
		c, err := net.Dial("tcp", strings.TrimPrefix(s.URL, "http://"))
		if err != nil {
			t.Fatal(err)
		}
		conns = append(conns, c)
		fmt.Fprintf(c, "POST /api/intervals/upload?id=1 HTTP/1.1\r\nHost: x\r\nX-From: %s\r\nX-Athlete: i1\r\nX-API-Key: %s\r\nContent-Length: %d\r\n\r\n%s", from, key, maxFit, fakeFit)
		return c, func() string {
			c.SetReadDeadline(time.Now().Add(time.Second))
			b := make([]byte, 12)
			n, _ := io.ReadFull(c, b)
			return string(b[:n])
		}
	}
	if _, answer := begin("a", "no key"); answer() != "HTTP/1.1 401" {
		t.Error("the file of one without a key is read")
	}
	for i := range ipUploads {
		if _, answer := begin("a", key); i == 0 && answer() != "" {
			t.Error("an upload under way was answered")
		}
	}
	soon(t, "under way", under(ipUploads))
	if _, answer := begin("a", key); answer() != "HTTP/1.1 429" {
		t.Errorf("more than %d of one address", ipUploads)
	}
	for i := ipUploads; i < maxUploads; i++ {
		begin(fmt.Sprint("b", i), key)
	}
	soon(t, "all under way", under(maxUploads))
	if _, answer := begin("c", key); answer() != "HTTP/1.1 429" {
		t.Errorf("more than %d at once", maxUploads)
	}
	// A whole file, of known length, goes on as one.
	whole := func() int {
		req, _ := http.NewRequest("POST", s.URL+"/api/intervals/upload?id=2", strings.NewReader(fakeFit))
		req.Header.Set("X-From", "a")
		req.Header.Set("X-Athlete", "i1")
		req.Header.Set("X-API-Key", key)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode
	}
	if n := whole(); n != 429 {
		t.Errorf("while full: %d", n)
	}
	for _, c := range conns {
		c.Close()
	}
	conns = nil
	soon(t, "room again", func() bool { return whole() == 201 })
}
