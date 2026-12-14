package main

import (
	"crypto/sha256"
	"encoding/hex"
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

// strava does what needs the app's secret, and passes uploads on (Strava
// answers no browser from another site). A person's tokens stay on their own
// phone: here they wait at most five minutes to be picked up, by the
// browser that went to Strava for them.
type strava struct {
	id, secret string
	base       string // https://www.strava.com; a test sets its own
	mu         sync.Mutex
	wait       map[string]waiting
	up         *gate
	who        func(*http.Request) string // the address asking (clientIP)
	ask        *limit                     // token requests, which carry the app's secret
}

type waiting struct {
	tokens json.RawMessage
	at     time.Time
}

func newStrava(c config) *strava {
	return &strava{id: c.StravaID, secret: c.StravaSecret, base: "https://www.strava.com", wait: map[string]waiting{}}
}

var (
	hexHash  = regexp.MustCompile(`^[0-9a-f]{64}$`)
	number   = regexp.MustCompile(`^[0-9]{1,20}$`)
	bearer   = regexp.MustCompile(`^Bearer [A-Za-z0-9._-]{20,200}$`) // a Strava token: 40 hex digits, for now
	upstream = &http.Client{Timeout: 30 * time.Second}
)

func (s *strava) routes(mux *http.ServeMux) {
	if s.id == "" || s.secret == "" {
		return
	}
	if s.up == nil {
		s.up = newGate(nil)
	}
	if s.who == nil {
		s.who = peer
	}
	if s.ask == nil {
		s.ask = relayLimit()
	}
	mux.HandleFunc("GET /api/strava/start", s.start)
	mux.HandleFunc("GET /api/strava/back", s.back)
	mux.HandleFunc("POST /api/strava/claim", s.claim)
	mux.HandleFunc("POST /api/strava/refresh", s.refresh)
	mux.HandleFunc("POST /api/strava/upload", s.upload)
	mux.HandleFunc("GET /api/strava/upload/{id}", s.status)
	mux.HandleFunc("PUT /api/strava/virtual/{id}", s.virtual)
}

// onThisMachine: reached as this machine itself: http, no Secure cookie.
func onThisMachine(r *http.Request) bool {
	return strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost")
}

// cookie: the one cookie, which ties the way back from Strava to the
// browser that went there (start).
func cookie(r *http.Request) string {
	if onThisMachine(r) {
		return "waaier-strava"
	}
	return "__Host-waaier-strava"
}

// start sends the browser to Strava. s is the hash of a secret the browser
// keeps, and a cookie gets a random number of the server's own: the tokens
// wait for both. A link to here with someone else's hash in it ends at the
// browser that followed it, which knows no secret, and the one who knows it
// has not the cookie. Strava asks every time, so that nobody is linked
// without seeing it.
func (s *strava) start(w http.ResponseWriter, r *http.Request) {
	state := r.URL.Query().Get("s")
	if !hexHash.MatchString(state) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	scheme := "https"
	if onThisMachine(r) {
		scheme = "http"
	}
	s.tidy()
	http.SetCookie(w, &http.Cookie{Name: cookie(r), Value: randomHex(16), Path: "/", MaxAge: 600, HttpOnly: true, Secure: !onThisMachine(r), SameSite: http.SameSiteLaxMode})
	q := url.Values{"client_id": {s.id}, "response_type": {"code"}, "approval_prompt": {"force"}, "scope": {"read,activity:write"},
		"state": {state}, "redirect_uri": {scheme + "://" + r.Host + "/api/strava/back"}}
	http.Redirect(w, r, s.base+"/oauth/authorize?"+q.Encode(), http.StatusFound)
}

// waits: where the tokens of this state wait, for the browser of this
// request; "" without its cookie.
func waits(r *http.Request, state string) string {
	c, err := r.Cookie(cookie(r))
	if err != nil || len(c.Value) != 32 {
		return ""
	}
	return state + c.Value
}

func (s *strava) back(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	state, code := q.Get("state"), q.Get("code")
	result := "no"
	ip := s.who(r)
	if k := waits(r, state); k != "" && hexHash.MatchString(state) && code != "" && strings.Contains(q.Get("scope"), "activity:write") && s.ask.take(ip) {
		b, status := s.token(url.Values{"grant_type": {"authorization_code"}, "code": {code}})
		s.ask.done(ip)
		if status == http.StatusOK {
			s.tidy()
			s.mu.Lock()
			s.wait[k] = waiting{b, time.Now()}
			s.mu.Unlock()
			result = "ok"
		}
	}
	http.Redirect(w, r, "/?strava="+result, http.StatusFound)
}

// tidy: tokens nobody picked up in five minutes go.
func (s *strava) tidy() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, v := range s.wait {
		if time.Since(v.at) > 5*time.Minute {
			delete(s.wait, k)
		}
	}
}

func (s *strava) token(v url.Values) (json.RawMessage, int) {
	v.Set("client_id", s.id)
	v.Set("client_secret", s.secret)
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

func (s *strava) claim(w http.ResponseWriter, r *http.Request) {
	var in struct{ Secret string }
	if json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	h := sha256.Sum256([]byte(in.Secret))
	k := waits(r, hex.EncodeToString(h[:]))
	http.SetCookie(w, &http.Cookie{Name: cookie(r), Path: "/", MaxAge: -1, HttpOnly: true, Secure: !onThisMachine(r), SameSite: http.SameSiteLaxMode})
	s.tidy()
	s.mu.Lock()
	t, ok := s.wait[k]
	delete(s.wait, k)
	s.mu.Unlock()
	if k == "" || !ok || time.Since(t.at) > 5*time.Minute {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	writeJSON(w, t.tokens)
}

func (s *strava) refresh(w http.ResponseWriter, r *http.Request) {
	var in struct{ Refresh string }
	if json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in) != nil || in.Refresh == "" {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	done := s.ask.let(w, s.who(r))
	if done == nil {
		return
	}
	defer done()
	b, status := s.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {in.Refresh}})
	if status != http.StatusOK {
		http.Error(w, "refused", status)
		return
	}
	writeJSON(w, b)
}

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
	s.pass(w, r, "POST", "/api/v3/uploads", kind, sized{body, n})
}

func (s *strava) status(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); number.MatchString(id) {
		s.pass(w, r, "GET", "/api/v3/uploads/"+id, "", nil)
	}
}

// virtual makes an activity a virtual ride: one on a real road must not
// count for its segments.
func (s *strava) virtual(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); number.MatchString(id) {
		s.pass(w, r, "PUT", "/api/v3/activities/"+id, "application/json", strings.NewReader(`{"sport_type":"VirtualRide"}`))
	}
}

func (s *strava) pass(w http.ResponseWriter, r *http.Request, method, path, kind string, body io.Reader) {
	if !bearer.MatchString(r.Header.Get("Authorization")) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	req := request(r, method, s.base+path, body)
	req.Header.Set("Authorization", r.Header.Get("Authorization"))
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	res, err := upstream.Do(req)
	if err != nil {
		http.Error(w, "strava does not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(res.StatusCode)
	io.Copy(w, io.LimitReader(res.Body, 1<<20))
}
