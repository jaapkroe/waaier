package main

import (
	"bytes"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"sync"
	"time"
)

// A ride going up to Strava, intervals.icu or an Endurain is a FIT file of
// up to maxFit, held in memory while it comes in and goes on. So the form
// of the key is checked before the file is read, and not too many are under
// way at once, nor for long: the file has to keep coming.
const (
	maxUploads  = 8           // under way at once, of everyone,
	ipUploads   = 2           // ... of one address (an IPv6 /64), and of one IPv6 /56, a home's,
	wideUploads = 4           // ... and of one IPv6 /48
	upFor       = time.Minute // to send the file in, at most
)

// The file comes in upStart, and upRate a second after that: a ride of an
// hour, some 200 KB, in 16 s; a slow phone line does more.
var (
	upStart = 10 * time.Second
	upRate  = 32 << 10
)

// gate counts the uploads under way.
type gate struct {
	who func(*http.Request) string // the address asking (clientIP)
	mu  sync.Mutex
	n   int
	by  map[string]int
}

func newGate(who func(*http.Request) string) *gate {
	if who == nil {
		who = peer
	}
	return &gate{who: who, by: map[string]int{}}
}

// peer: the address of the connection itself, where no clientIP is given.
func peer(r *http.Request) string {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

// enter: room for one more upload, else a 429 and nil. Who enters leaves
// once the file has gone on.
func (g *gate) enter(w http.ResponseWriter, r *http.Request) func() {
	ip := g.who(r)
	keys, most := []string{netOf(ip, 32, 64)}, []int{ipUploads}
	for _, n := range [][2]int{{56, ipUploads}, {48, wideUploads}} {
		if k := netOf(ip, 32, n[0]); k != keys[len(keys)-1] {
			keys, most = append(keys, k), append(most, n[1])
		}
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	full := g.n >= maxUploads
	for i, k := range keys {
		full = full || g.by[k] >= most[i]
	}
	if full {
		w.Header().Set("Retry-After", "30")
		http.Error(w, "too many uploads at once", http.StatusTooManyRequests)
		return nil
	}
	g.n++
	for _, k := range keys {
		g.by[k]++
	}
	return func() {
		g.mu.Lock()
		defer g.mu.Unlock()
		g.n--
		for _, k := range keys {
			if g.by[k]--; g.by[k] <= 0 {
				delete(g.by, k)
			}
		}
	}
}

// paced: a body that has to keep coming (upStart, upRate), within upFor.
type paced struct {
	io.Reader
	rc    *http.ResponseController
	start time.Time
	n     int
}

func (p *paced) Read(b []byte) (int, error) {
	n, err := p.Reader.Read(b)
	p.n += n
	p.rc.SetReadDeadline(p.start.Add(min(upFor, upStart+time.Duration(p.n)*time.Second/time.Duration(upRate))))
	return n, err
}

// readFit: the FIT file of an upload, sent as it should (paced); nil, and
// answered, when it is none.
func readFit(w http.ResponseWriter, r *http.Request) []byte {
	rc, now := http.NewResponseController(w), time.Now()
	rc.SetReadDeadline(now.Add(upStart))
	var b bytes.Buffer
	if n := r.ContentLength; n > 0 && n <= maxFit {
		b.Grow(int(n) + bytes.MinRead) // and no more: ReadFrom wants room past the end
	}
	_, err := b.ReadFrom(&paced{http.MaxBytesReader(w, r.Body, maxFit), rc, now, 0})
	if fit := b.Bytes(); err == nil && len(fit) >= 14 && string(fit[8:12]) == ".FIT" {
		return fit
	}
	http.Error(w, "not a FIT file", http.StatusBadRequest)
	return nil
}

// form: a multipart form of these fields, and the file last, read from fit
// itself: the file is not copied.
func form(fields [][2]string, name string, fit []byte) (io.Reader, int64, string) {
	var b bytes.Buffer
	f := multipart.NewWriter(&b)
	for _, x := range fields {
		f.WriteField(x[0], x[1])
	}
	f.CreateFormFile("file", name)
	head := bytes.Clone(b.Bytes())
	b.Reset()
	f.Close()
	n := int64(len(head) + len(fit) + b.Len())
	return io.MultiReader(bytes.NewReader(head), bytes.NewReader(fit), &b), n, f.FormDataContentType()
}

// sized: a body whose length is known, so that it goes up in one piece and
// not in chunks.
type sized struct {
	io.Reader
	n int64
}

// request: a request to pass on, of the asking one's context; a sized body
// with its length.
func request(r *http.Request, method, to string, body io.Reader) *http.Request {
	req, _ := http.NewRequestWithContext(r.Context(), method, to, body)
	if b, ok := body.(sized); ok {
		req.ContentLength = b.n
	}
	return req
}
