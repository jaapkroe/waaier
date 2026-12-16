package main

import (
	"compress/gzip"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

// The least worth packing: under it the gzip header and the work cost more
// than the bytes saved.
const zipFrom = 1024

var zippers = sync.Pool{New: func() any { w, _ := gzip.NewWriterLevel(io.Discard, gzip.DefaultCompression); return w }}

// gzipped packs the text a browser asks for, when it takes gzip: the pages,
// the code, the styles, routes.json, the manifest and the JSON of /api, to a
// third or less. Not what is packed already (the worlds are gzip inside, the
// pictures, the fonts), not a part of a file (Range) and not the WebSocket.
// A HEAD gets the headers of its GET, but no length when packed.
func gzipped(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/ws" || r.Method != http.MethodGet && r.Method != http.MethodHead {
			next.ServeHTTP(w, r)
			return
		}
		z := &zipWriter{ResponseWriter: w, accept: takesGzip(r.Header.Get("Accept-Encoding")), head: r.Method == http.MethodHead}
		defer z.close()
		next.ServeHTTP(z, r)
	})
}

// takesGzip: the browser lists gzip, and not with q=0.
func takesGzip(v string) bool {
	for _, part := range strings.Split(v, ",") {
		name, q, _ := strings.Cut(part, ";")
		if strings.TrimSpace(strings.ToLower(name)) != "gzip" {
			continue
		}
		q = strings.ReplaceAll(strings.ToLower(q), " ", "")
		if f, err := strconv.ParseFloat(strings.TrimPrefix(q, "q="), 64); q != "" && (err != nil || f <= 0) {
			return false
		}
		return true
	}
	return false
}

// textual: a type that packs well.
func textual(t string) bool {
	t, _, _ = mime.ParseMediaType(t)
	switch t {
	case "application/json", "application/javascript", "application/manifest+json", "image/svg+xml":
		return true
	}
	return strings.HasPrefix(t, "text/")
}

// zipWriter decides at the status: plain, packed, or (without a length, as
// the JSON of /api) held until it knows whether it reaches zipFrom.
type zipWriter struct {
	http.ResponseWriter
	accept bool
	head   bool // a HEAD: the headers of the GET, no bytes and no length
	code   int  // the status, once given
	hold   []byte
	held   bool
	zw     *gzip.Writer
}

func (z *zipWriter) Unwrap() http.ResponseWriter { return z.ResponseWriter }

func (z *zipWriter) WriteHeader(code int) {
	if z.code != 0 {
		return
	}
	z.code = code
	head := z.Header()
	if code != http.StatusOK || head.Get("Content-Encoding") != "" || !textual(head.Get("Content-Type")) {
		z.ResponseWriter.WriteHeader(code)
		return
	}
	head.Add("Vary", "Accept-Encoding")
	n, err := strconv.Atoi(head.Get("Content-Length"))
	switch {
	case !z.accept || err == nil && n < zipFrom:
		z.ResponseWriter.WriteHeader(code)
	case err == nil:
		z.start()
	default:
		z.held = true
	}
}

// start: packed from here on. The ETag is a weak one now: the same file,
// other bytes.
func (z *zipWriter) start() {
	head := z.Header()
	head.Del("Content-Length")
	head.Set("Content-Encoding", "gzip")
	if e := head.Get("ETag"); e != "" && !strings.HasPrefix(e, "W/") {
		head.Set("ETag", "W/"+e)
	}
	z.ResponseWriter.WriteHeader(z.code)
	if z.head {
		return
	}
	z.zw = zippers.Get().(*gzip.Writer)
	z.zw.Reset(z.ResponseWriter)
}

func (z *zipWriter) Write(p []byte) (int, error) {
	if z.code == 0 {
		if z.Header().Get("Content-Type") == "" {
			z.Header().Set("Content-Type", http.DetectContentType(p))
		}
		z.WriteHeader(http.StatusOK)
	}
	if z.held {
		z.hold = append(z.hold, p...)
		if len(z.hold) < zipFrom {
			return len(p), nil
		}
		z.held = false
		z.start()
		if z.head {
			z.hold = nil
			return len(p), nil
		}
		if _, err := z.zw.Write(z.hold); err != nil {
			return 0, err
		}
		z.hold = nil
		return len(p), nil
	}
	if z.zw != nil {
		return z.zw.Write(p)
	}
	if z.head && z.Header().Get("Content-Encoding") == "gzip" {
		return len(p), nil
	}
	return z.ResponseWriter.Write(p)
}

func (z *zipWriter) close() {
	switch {
	case z.held: // short: as it is
		z.Header().Set("Content-Length", strconv.Itoa(len(z.hold)))
		z.ResponseWriter.WriteHeader(z.code)
		z.ResponseWriter.Write(z.hold)
	case z.zw != nil:
		z.zw.Close()
		z.zw.Reset(io.Discard)
		zippers.Put(z.zw)
	}
}
