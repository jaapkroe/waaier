package main

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

// The text goes packed to a browser that takes gzip, as it was to one that
// does not; what is packed already, a part of a file, a little JSON and the
// WebSocket go as they are.
func TestGzip(t *testing.T) {
	big := strings.Repeat(`{"id":"zeeland","name":"Oosterscheldekering"},`, 200)
	world := bytes.Repeat([]byte{0x1f, 0x8b, 8, 0}, 2000)
	s := httptest.NewServer(routes(newHub(config{}), fstest.MapFS{
		"index.html":         {Data: []byte("<!doctype html>" + strings.Repeat("<p>de app</p>", 200))},
		"routes.json":        {Data: []byte("[" + big + "{}]")},
		"js/main.js":         {Data: []byte(strings.Repeat("export const a = 1;\n", 100))},
		"icon.svg":           {Data: []byte("<svg/>")},
		"worlds/posbank.bin": {Data: world},
	}))
	defer s.Close()
	ask := func(method, path string, head ...string) (*http.Response, []byte) {
		t.Helper()
		req, _ := http.NewRequest(method, s.URL+path, nil)
		for i := 0; i < len(head); i += 2 {
			req.Header.Set(head[i], head[i+1])
		}
		res, err := http.DefaultTransport.RoundTrip(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res, b
	}
	get := func(path string, head ...string) (*http.Response, []byte) {
		t.Helper()
		return ask("GET", path, head...)
	}
	unzip := func(b []byte) string {
		t.Helper()
		r, err := gzip.NewReader(bytes.NewReader(b))
		if err != nil {
			t.Fatal(err)
		}
		out, _ := io.ReadAll(r)
		return string(out)
	}
	for _, path := range []string{"/routes.json", "/", "/js/main.js", "/ABCD"} {
		res, b := get(path, "Accept-Encoding", "gzip, deflate, br")
		plainRes, plain := get(path)
		if res.Header.Get("Content-Encoding") != "gzip" || res.Header.Get("Vary") != "Accept-Encoding" {
			t.Errorf("%s: %v", path, res.Header)
			continue
		}
		if unzip(b) != string(plain) || len(b)*3 > len(plain) {
			t.Errorf("%s: %d bytes packed, %d plain, or not the same", path, len(b), len(plain))
		}
		if plainRes.Header.Get("Content-Encoding") != "" || plainRes.Header.Get("Vary") != "Accept-Encoding" {
			t.Errorf("%s without gzip: %v", path, plainRes.Header)
		}
	}
	// gzip;q=0 is no.
	if res, _ := get("/routes.json", "Accept-Encoding", "gzip;q=0, br"); res.Header.Get("Content-Encoding") != "" {
		t.Error("packed for gzip;q=0")
	}
	// A world, a small file, a part of one: as they are.
	if res, b := get("/worlds/posbank.bin", "Accept-Encoding", "gzip"); res.Header.Get("Content-Encoding") != "" || !bytes.Equal(b, world) {
		t.Errorf("world: %v", res.Header)
	}
	if res, b := get("/icon.svg", "Accept-Encoding", "gzip"); res.Header.Get("Content-Encoding") != "" || string(b) != "<svg/>" {
		t.Errorf("small file: %v", res.Header)
	}
	if res, b := get("/routes.json", "Accept-Encoding", "gzip", "Range", "bytes=0-9"); res.StatusCode != 206 || res.Header.Get("Content-Encoding") != "" || string(b) != `[{"id":"ze` {
		t.Errorf("range: %d %v %q", res.StatusCode, res.Header, b)
	}
	// The JSON of /api: a little as it is, with its length.
	if res, b := get("/api/config", "Accept-Encoding", "gzip"); res.Header.Get("Content-Encoding") != "" || res.Header.Get("Content-Length") == "" || b[0] != '{' {
		t.Errorf("/api/config: %v", res.Header)
	}
	// The same file again: the browser asks with the ETag it has.
	version = "test1"
	defer func() { version = "dev" }()
	res, _ := get("/routes.json", "Accept-Encoding", "gzip")
	if e := res.Header.Get("ETag"); e != `W/"test1"` {
		t.Errorf("ETag %q", e)
	}
	if res, b := get("/routes.json", "Accept-Encoding", "gzip", "If-None-Match", `W/"test1"`); res.StatusCode != 304 || len(b) != 0 {
		t.Errorf("again: %d, %d bytes", res.StatusCode, len(b))
	}
	// A HEAD says what its GET would: packed, Vary, the weak ETag; no body.
	if res, b := ask("HEAD", "/routes.json", "Accept-Encoding", "gzip"); res.Header.Get("Content-Encoding") != "gzip" ||
		res.Header.Get("Vary") != "Accept-Encoding" || res.Header.Get("ETag") != `W/"test1"` || res.Header.Get("Content-Length") != "" || len(b) != 0 {
		t.Errorf("HEAD: %v, %d bytes", res.Header, len(b))
	}
}

// A long answer of /api, without a length beforehand, goes packed.
func TestGzipHeld(t *testing.T) {
	h := gzipped(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { writeJSON(w, strings.Repeat("ab", 2000)) }))
	req := httptest.NewRequest("GET", "/api/open", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("not packed: %v", rec.Header())
	}
	r, _ := gzip.NewReader(rec.Body)
	b, _ := io.ReadAll(r)
	if string(b) != `"`+strings.Repeat("ab", 2000)+`"`+"\n" {
		t.Errorf("%d bytes back", len(b))
	}
	// Its HEAD: packed too, without bytes or a length.
	req = httptest.NewRequest("HEAD", "/api/open", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("Content-Encoding") != "gzip" || rec.Header().Get("Content-Length") != "" || rec.Body.Len() != 0 {
		t.Errorf("HEAD: %v, %d bytes", rec.Header(), rec.Body.Len())
	}
}
