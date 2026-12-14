package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"mime/multipart"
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
// phone: here they wait at most five minutes to be picked up.
type strava struct {
	id, secret string
	base       string // https://www.strava.com; a test sets its own
	mu         sync.Mutex
	wait       map[string]waiting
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
	upstream = &http.Client{Timeout: 30 * time.Second}
)

func (s *strava) routes(mux *http.ServeMux) {
	if s.id == "" || s.secret == "" {
		return
	}
	mux.HandleFunc("GET /api/strava/start", s.start)
	mux.HandleFunc("GET /api/strava/back", s.back)
	mux.HandleFunc("POST /api/strava/claim", s.claim)
	mux.HandleFunc("POST /api/strava/refresh", s.refresh)
	mux.HandleFunc("POST /api/strava/upload", s.upload)
	mux.HandleFunc("GET /api/strava/upload/{id}", s.status)
	mux.HandleFunc("PUT /api/strava/virtual/{id}", s.virtual)
}

// start sends the browser to Strava. s is the hash of a secret the browser
// keeps: only who started can pick up the tokens.
func (s *strava) start(w http.ResponseWriter, r *http.Request) {
	state := r.URL.Query().Get("s")
	if !hexHash.MatchString(state) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	scheme := "https"
	if strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost") {
		scheme = "http"
	}
	q := url.Values{"client_id": {s.id}, "response_type": {"code"}, "approval_prompt": {"auto"}, "scope": {"read,activity:write"},
		"state": {state}, "redirect_uri": {scheme + "://" + r.Host + "/api/strava/back"}}
	http.Redirect(w, r, s.base+"/oauth/authorize?"+q.Encode(), http.StatusFound)
}

func (s *strava) back(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	state, code := q.Get("state"), q.Get("code")
	result := "no"
	if hexHash.MatchString(state) && code != "" && strings.Contains(q.Get("scope"), "activity:write") {
		if b, status := s.token(url.Values{"grant_type": {"authorization_code"}, "code": {code}}); status == http.StatusOK {
			s.mu.Lock()
			for k, v := range s.wait {
				if time.Since(v.at) > 5*time.Minute {
					delete(s.wait, k)
				}
			}
			s.wait[state] = waiting{b, time.Now()}
			s.mu.Unlock()
			result = "ok"
		}
	}
	http.Redirect(w, r, "/?strava="+result, http.StatusFound)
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
	state := hex.EncodeToString(h[:])
	s.mu.Lock()
	t, ok := s.wait[state]
	delete(s.wait, state)
	s.mu.Unlock()
	if !ok || time.Since(t.at) > 5*time.Minute {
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
	fit, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFit))
	if err != nil || len(fit) < 14 || string(fit[8:12]) != ".FIT" || !rideID.MatchString(q.Get("id")) {
		http.Error(w, "not a FIT file", http.StatusBadRequest)
		return
	}
	var body bytes.Buffer
	f := multipart.NewWriter(&body)
	f.WriteField("data_type", "fit")
	f.WriteField("name", most(q.Get("name"), 100))
	if d := most(q.Get("description"), 1000); d != "" {
		f.WriteField("description", d)
	}
	f.WriteField("external_id", "waaier-"+q.Get("id"))
	f.WriteField("trainer", "1")
	part, _ := f.CreateFormFile("file", "ride.fit")
	part.Write(fit)
	f.Close()
	s.pass(w, r, "POST", "/api/v3/uploads", f.FormDataContentType(), &body)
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
	req, _ := http.NewRequestWithContext(r.Context(), method, s.base+path, body)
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
