package main

import (
	"bytes"
	"encoding/base64"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"regexp"
)

// intervals passes rides on to intervals.icu, and brings back the day's
// planned workouts. As with Endurain, the rider's athlete id and API key stay
// on their own phone and travel along with each request; this server keeps
// nothing, and reaches no other host than intervals.icu.
type intervals struct {
	base string // https://intervals.icu; a test sets its own
}

var (
	athlete     = regexp.MustCompile(`^i?[0-9]{1,12}$`)
	intervalKey = regexp.MustCompile(`^[A-Za-z0-9_-]{16,80}$`)
	day         = regexp.MustCompile(`^20[0-9]{2}-[01][0-9]-[0-3][0-9]$`)
)

func (i *intervals) routes(mux *http.ServeMux) {
	if i.base == "" {
		return
	}
	mux.HandleFunc("GET /api/intervals/check", i.check)
	mux.HandleFunc("POST /api/intervals/upload", i.upload)
	mux.HandleFunc("GET /api/intervals/today", i.today)
	mux.HandleFunc("GET /api/intervals/workout/{id}", i.workout)
}

// check tells whether the id and the key go together. What intervals.icu
// knows about the athlete does not come back: only whether it answered.
func (i *intervals) check(w http.ResponseWriter, r *http.Request) {
	i.pass(w, r, "GET", "", nil, "", "")
}

// upload passes a FIT file on, with the ride's name and a few lines about it.
// The external id is the same each time a ride is sent.
func (i *intervals) upload(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	id := q.Get("id")
	fit, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFit))
	if err != nil || len(fit) < 14 || string(fit[8:12]) != ".FIT" || !rideID.MatchString(id) {
		http.Error(w, "not a FIT file", http.StatusBadRequest)
		return
	}
	var body bytes.Buffer
	f := multipart.NewWriter(&body)
	part, _ := f.CreateFormFile("file", "waaier-"+id+".fit")
	part.Write(fit)
	f.Close()
	v := url.Values{"external_id": {"waaier-" + id}}
	if s := most(q.Get("name"), 100); s != "" {
		v.Set("name", s)
	}
	if s := most(q.Get("description"), 1000); s != "" {
		v.Set("description", s)
	}
	i.pass(w, r, "POST", "/activities?"+v.Encode(), &body, f.FormDataContentType(), "application/json")
}

// today: the workouts on the rider's calendar that day, each also as a .zwo.
func (i *intervals) today(w http.ResponseWriter, r *http.Request) {
	d := r.URL.Query().Get("day")
	if !day.MatchString(d) {
		http.Error(w, "bad day", http.StatusBadRequest)
		return
	}
	v := url.Values{"oldest": {d}, "newest": {d}, "category": {"WORKOUT"}, "ext": {"zwo"}}
	i.pass(w, r, "GET", "/events?"+v.Encode(), nil, "", "application/json")
}

// workout: one planned workout as a .zwo, where the list did not bring it.
func (i *intervals) workout(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); number.MatchString(id) {
		i.pass(w, r, "GET", "/events/"+id+"/download.zwo", nil, "", "text/plain; charset=utf-8")
		return
	}
	http.NotFound(w, r)
}

// pass asks intervals.icu, under /api/v1/athlete/{id}, as the rider: Basic
// auth with the name API_KEY and their key. The answer comes back as `as`;
// with "" only its status.
func (i *intervals) pass(w http.ResponseWriter, r *http.Request, method, path string, body io.Reader, kind, as string) {
	id, key := r.Header.Get("X-Athlete"), r.Header.Get("X-API-Key")
	if !athlete.MatchString(id) || !intervalKey.MatchString(key) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	req, _ := http.NewRequestWithContext(r.Context(), method, i.base+"/api/v1/athlete/"+id+path, body)
	req.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte("API_KEY:"+key)))
	req.Header.Set("Accept", "application/json")
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	res, err := upstream.Do(req)
	if err != nil {
		http.Error(w, "intervals.icu does not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	if as != "" {
		w.Header().Set("Content-Type", as)
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(res.StatusCode)
	if as != "" {
		io.Copy(w, io.LimitReader(res.Body, 1<<20))
	}
}

// most: at most n letters.
func most(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
