package main

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

// endurain passes rides on to one Endurain, at ENDURAIN_URL. Endurain lets
// no browser from another site send its key, so the file goes through here.
// Each rider's API key stays on their own phone and only travels along with
// a request; this server keeps nothing. Only that one Endurain is reached.
type endurain struct {
	base string // https://endurain.example.org, without a slash at the end
}

var (
	endurainKey = regexp.MustCompile(`^endurain_[A-Za-z0-9_-]{43}$`)
	uuid        = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	rideID      = regexp.MustCompile(`^[0-9]{1,16}$`)
)

// address checks an address from the environment (ENDURAIN_URL,
// IOS_APP_URL): https, or http, and a host. "" turns it off.
func address(v string) string {
	u, err := url.Parse(strings.TrimRight(strings.TrimSpace(v), "/"))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.RawQuery != "" || u.User != nil {
		return ""
	}
	return u.String()
}

func (e *endurain) routes(mux *http.ServeMux) {
	if e.base == "" {
		return
	}
	mux.HandleFunc("GET /api/endurain/check", e.check)
	mux.HandleFunc("POST /api/endurain/upload", e.upload)
	mux.HandleFunc("GET /api/endurain/jobs/{id}", e.job)
}

// check tells whether a key works: listing one's uploads needs no more than
// the upload scope.
func (e *endurain) check(w http.ResponseWriter, r *http.Request) {
	e.pass(w, r, "GET", "/api/v1/jobs?kind=activity_upload&num_records=1", "", nil, "")
}

// upload passes a FIT file on. Endurain answers 202 with a job to follow.
// The same ride sent twice has the same Idempotency-Key, so it is not
// imported twice.
func (e *endurain) upload(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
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
	e.pass(w, r, "POST", "/api/v1/activities/upload", f.FormDataContentType(), &body, "waaier-"+id)
}

func (e *endurain) job(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); uuid.MatchString(id) {
		e.pass(w, r, "GET", "/api/v1/jobs/"+id, "", nil, "")
		return
	}
	http.NotFound(w, r)
}

func (e *endurain) pass(w http.ResponseWriter, r *http.Request, method, path, kind string, body io.Reader, once string) {
	key := r.Header.Get("X-API-Key")
	if !endurainKey.MatchString(key) {
		http.Error(w, "no key", http.StatusUnauthorized)
		return
	}
	req, _ := http.NewRequestWithContext(r.Context(), method, e.base+path, body)
	req.Header.Set("X-API-Key", key)
	req.Header.Set("Accept", "application/json")
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	if once != "" {
		req.Header.Set("Idempotency-Key", once)
	}
	res, err := upstream.Do(req)
	if err != nil {
		http.Error(w, "endurain does not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	w.Header().Set("Content-Type", "application/json")
	if a := res.Header.Get("Retry-After"); a != "" {
		w.Header().Set("Retry-After", a)
	}
	w.WriteHeader(res.StatusCode)
	io.Copy(w, io.LimitReader(res.Body, 1<<20))
}
