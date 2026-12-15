package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const maxFit = 6 << 20

// strava passes on what a browser cannot ask Strava itself (Strava answers
// no browser from another site): linking, its tokens, and uploads. Each
// rider links an API app of their own: its client id and secret, and their
// tokens, stay on their phone and travel along with the requests that need
// them. This server keeps none of them, nor the code Strava sends back: that
// goes on to the browser that went to Strava, which knows the state it sent.
type strava struct {
	base      string // https://www.strava.com; a test sets its own
	mu        sync.Mutex
	up        *gate
	who       func(*http.Request) string // the address asking (clientIP)
	ask       *limit                     // token requests, which carry an app's secret
	sent      *limit                     // uploads: with any token of the right form
	ups, acts map[string]relayed         // uploads passed on, and the activities they became (status, virtual)
}

// relayed: an upload this server passed on, or the activity Strava made of
// it, and how often it was asked after. Only those are asked after (status,
// virtual), so often, for an hour: not any number anyone makes up.
type relayed struct {
	at time.Time
	n  int
}

const (
	relayFor    = time.Hour
	statusMost  = 40 // the app asks 20 times at most, 1.5 s apart
	virtualMost = 3
	relayedMost = 10000 // of each, under way
)

func newStrava() *strava {
	return &strava{base: "https://www.strava.com", ups: map[string]relayed{}, acts: map[string]relayed{}}
}

var (
	hexHash   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	number    = regexp.MustCompile(`^[0-9]{1,20}$`)
	appSecret = regexp.MustCompile(`^[A-Za-z0-9]{20,100}$`)           // a Strava app's client secret: 40 hex digits, for now
	oneTime   = regexp.MustCompile(`^[A-Za-z0-9]{10,200}$`)           // the code Strava sends back, and a refresh token
	bearer    = regexp.MustCompile(`^Bearer [A-Za-z0-9._-]{20,200}$`) // a Strava token: 40 hex digits, for now
	upstream  = &http.Client{Timeout: 30 * time.Second}
)

func (s *strava) routes(mux *http.ServeMux) {
	if s.up == nil {
		s.up = newGate(nil)
	}
	if s.who == nil {
		s.who = peer
	}
	if s.ask == nil {
		s.ask = relayLimit()
	}
	if s.sent == nil {
		s.sent = relayLimit()
	}
	mux.HandleFunc("GET /api/strava/start", s.start)
	mux.HandleFunc("GET /api/strava/back", s.back)
	mux.HandleFunc("POST /api/strava/claim", s.claim)
	mux.HandleFunc("POST /api/strava/refresh", s.refresh)
	mux.HandleFunc("POST /api/strava/upload", s.upload)
	mux.HandleFunc("GET /api/strava/upload/{id}", s.status)
	mux.HandleFunc("PUT /api/strava/virtual/{id}", s.virtual)
}

// onThisMachine: reached as this machine itself: http.
func onThisMachine(r *http.Request) bool {
	return strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost")
}

// start sends the browser to Strava, to let the rider's own app (c, its
// client id) in. s is a random state the browser keeps: what comes back
// with another state, it does not take. Strava asks every time, so that
// nobody is linked without seeing it.
func (s *strava) start(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	state, id := q.Get("s"), q.Get("c")
	if !hexHash.MatchString(state) || !number.MatchString(id) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	scheme := "https"
	if onThisMachine(r) {
		scheme = "http"
	}
	v := url.Values{"client_id": {id}, "response_type": {"code"}, "approval_prompt": {"force"}, "scope": {"read,activity:write"},
		"state": {state}, "redirect_uri": {scheme + "://" + r.Host + "/api/strava/back"}}
	http.Redirect(w, r, s.base+"/oauth/authorize?"+v.Encode(), http.StatusFound)
}

// back: from Strava, to the app, with the code and the state after the #:
// the app's page loads without them. Only a code that may upload; else no.
// The code alone gets nobody anything: it takes the app's secret, on the
// rider's phone, to turn it into tokens (claim).
func (s *strava) back(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	state, code := q.Get("state"), q.Get("code")
	to := "/#strava=no"
	if hexHash.MatchString(state) && oneTime.MatchString(code) && strings.Contains(q.Get("scope"), "activity:write") {
		to = "/#" + url.Values{"strava": {"ok"}, "code": {code}, "state": {state}}.Encode()
	}
	http.Redirect(w, r, to, http.StatusFound)
}

// tidy: uploads and activities passed on an hour ago go.
func (s *strava) tidy() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, m := range []map[string]relayed{s.ups, s.acts} {
		for k, v := range m {
			if time.Since(v.at) > relayFor {
				delete(m, k)
			}
		}
	}
}

// keep: an upload or activity id in Strava's answer (the first of keys
// there is) may be asked after. Past relayedMost under way, not.
func (s *strava) keep(m map[string]relayed, answer []byte, keys ...string) {
	d := json.NewDecoder(bytes.NewReader(answer))
	d.UseNumber()
	var v map[string]any
	if d.Decode(&v) != nil {
		return
	}
	for _, k := range keys {
		id := ""
		switch x := v[k].(type) {
		case json.Number:
			id = x.String()
		case string:
			id = x
		}
		if !number.MatchString(id) {
			continue
		}
		s.tidy()
		s.mu.Lock()
		if _, ok := m[id]; !ok && len(m) < relayedMost {
			m[id] = relayed{at: time.Now()}
		}
		s.mu.Unlock()
		return
	}
}

// asked: the id was passed on here within the hour and is asked after once
// more, at most so often; else a 404 or a 429, and Strava is not asked.
func (s *strava) asked(w http.ResponseWriter, m map[string]relayed, id string, most int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	x, ok := m[id]
	if !ok || time.Since(x.at) > relayFor {
		http.Error(w, "not passed on here", http.StatusNotFound)
		return false
	}
	if x.n >= most {
		http.Error(w, "asked too often", http.StatusTooManyRequests)
		return false
	}
	x.n++
	m[id] = x
	return true
}

// app: the rider's own app, its client id and secret, as they came along
// in a request's body; ok when they are of the right form.
type app struct {
	Client, Secret string
}

func (a app) ok() bool { return number.MatchString(a.Client) && appSecret.MatchString(a.Secret) }

// token asks Strava for tokens as the rider's own app, and passes on the
// three the app needs: not the athlete Strava names with them.
func (s *strava) token(a app, v url.Values) (json.RawMessage, int) {
	v.Set("client_id", a.Client)
	v.Set("client_secret", a.Secret)
	res, err := upstream.PostForm(s.base+"/oauth/token", v)
	if err != nil {
		return nil, http.StatusBadGateway
	}
	defer res.Body.Close()
	var t struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
		Expires int64  `json:"expires_at"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 1<<16)).Decode(&t) != nil || t.Access == "" {
		return nil, http.StatusUnauthorized
	}
	return mustJSON(map[string]any{"access": t.Access, "refresh": t.Refresh, "expires": t.Expires}), http.StatusOK
}

// tokens: {code} or {refresh}, with the app, made into tokens (grant);
// counted, as each asks Strava.
func (s *strava) tokens(w http.ResponseWriter, r *http.Request, grant string) {
	var in struct {
		app
		Code, Refresh string
	}
	if json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in) != nil || !in.app.ok() {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	v := url.Values{"grant_type": {grant}}
	if grant == "authorization_code" {
		v.Set("code", in.Code)
	} else {
		v.Set("refresh_token", in.Refresh)
	}
	if !oneTime.MatchString(v.Get("code") + v.Get("refresh_token")) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	done := s.ask.let(w, s.who(r))
	if done == nil {
		return
	}
	defer done()
	b, status := s.token(in.app, v)
	if status != http.StatusOK {
		http.Error(w, "refused", status)
		return
	}
	writeJSON(w, b)
}

// claim: the code back from Strava made into tokens, for the browser that
// asked; they go to nobody else, and stay nowhere here.
func (s *strava) claim(w http.ResponseWriter, r *http.Request) { s.tokens(w, r, "authorization_code") }

// refresh: new tokens for ones that ran out.
func (s *strava) refresh(w http.ResponseWriter, r *http.Request) { s.tokens(w, r, "refresh_token") }

// upload passes a FIT file on, with its name and a few lines about it. The
// external id makes a second try of the same ride a duplicate at Strava, not
// a second activity.
func (s *strava) upload(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if !bearer.MatchString(r.Header.Get("Authorization")) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	if !rideID.MatchString(q.Get("id")) {
		http.Error(w, "not a FIT file", http.StatusBadRequest)
		return
	}
	done := s.sent.let(w, s.who(r))
	if done == nil {
		return
	}
	defer done()
	leave := s.up.enter(w, r)
	if leave == nil {
		return
	}
	defer leave()
	fit := readFit(w, r)
	if fit == nil {
		return
	}
	fields := [][2]string{{"data_type", "fit"}, {"name", most(q.Get("name"), 100)}}
	if d := most(q.Get("description"), 1000); d != "" {
		fields = append(fields, [2]string{"description", d})
	}
	fields = append(fields, [2]string{"external_id", "waaier-" + q.Get("id")}, [2]string{"trainer", "1"})
	body, n, kind := form(fields, "ride.fit", fit)
	if b := s.pass(w, r, "POST", "/api/v3/uploads", kind, sized{body, n}); b != nil {
		s.keep(s.ups, b, "id_str", "id")
		s.keep(s.acts, b, "activity_id")
	}
}

// status: how an upload passed on here is getting on, and the activity it became.
func (s *strava) status(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !number.MatchString(id) || !keyed(w, r) || !s.asked(w, s.ups, id, statusMost) {
		return
	}
	if b := s.pass(w, r, "GET", "/api/v3/uploads/"+id, "", nil); b != nil {
		s.keep(s.acts, b, "activity_id")
	}
}

// virtual makes an activity a virtual ride: one on a real road must not
// count for its segments. Only one that came of an upload passed on here.
func (s *strava) virtual(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); number.MatchString(id) && keyed(w, r) && s.asked(w, s.acts, id, virtualMost) {
		s.pass(w, r, "PUT", "/api/v3/activities/"+id, "application/json", strings.NewReader(`{"sport_type":"VirtualRide"}`))
	}
}

// keyed: a token of the right form comes with the request, else a 401.
func keyed(w http.ResponseWriter, r *http.Request) bool {
	if !bearer.MatchString(r.Header.Get("Authorization")) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return false
	}
	return true
}

// pass asks Strava as the rider, and passes the answer back; a good one
// (2xx) is returned too, for the ids in it.
func (s *strava) pass(w http.ResponseWriter, r *http.Request, method, path, kind string, body io.Reader) []byte {
	if !keyed(w, r) {
		return nil
	}
	req := request(r, method, s.base+path, body)
	req.Header.Set("Authorization", r.Header.Get("Authorization"))
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	res, err := upstream.Do(req)
	if err != nil {
		http.Error(w, "strava does not answer", http.StatusBadGateway)
		return nil
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(res.StatusCode)
	w.Write(b)
	if res.StatusCode/100 != 2 {
		return nil
	}
	return b
}
