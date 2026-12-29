package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

// The release a bake reads is the newest that has been out a week; the
// bucket is asked once a day, an index of an older release goes when another
// comes, and with OVERTURE_RELEASE the bucket is not asked.
func TestOvertureRelease(t *testing.T) {
	there, asked := []string{"2026-11-18.0", "2026-12-16.0"}, 0
	bucket := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		w.Write([]byte("<ListBucketResult>"))
		for _, v := range there {
			w.Write([]byte("<CommonPrefixes><Prefix>release/" + v + "/</Prefix></CommonPrefixes>"))
		}
		w.Write([]byte("</ListBucketResult>"))
	}))
	defer bucket.Close()
	dir := t.TempDir()
	for _, d := range []string{"2026-10-21.0", "2026-11-18.0", "chunks"} {
		if err := os.Mkdir(filepath.Join(dir, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	at := func(day string) time.Time {
		d, err := time.Parse(time.DateOnly, day)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	o := &overture{base: bucket.URL + "/", dir: dir, get: bucket.Client(), themes: map[string]*oState{}}
	is := func(day, want string, asks int, kept ...string) {
		t.Helper()
		got, err := o.current(at(day))
		left, _ := os.ReadDir(dir)
		var names []string
		for _, d := range left {
			names = append(names, d.Name())
		}
		if err != nil || got != want || asked != asks || !slices.Equal(names, kept) {
			t.Errorf("%s: %s (%v), asked %d times, kept %v", day, got, err, asked, names)
		}
	}
	is("2026-12-20", "2026-11-18.0", 1, "2026-11-18.0", "chunks")
	is("2026-12-20", "2026-11-18.0", 1, "2026-11-18.0", "chunks")
	is("2026-12-23", "2026-12-16.0", 2, "chunks")
	there = nil // no answer to go by: the one there was
	is("2026-12-25", "2026-12-16.0", 3, "chunks")
	o = &overture{pinned: "2026-11-18.0", dir: dir, themes: map[string]*oState{}}
	is("2026-12-25", "2026-11-18.0", 3, "chunks")
	if got := newestOf([]string{"2026-12-16.0", "x"}, at("2026-12-17")); got != "2026-12-16.0" {
		t.Errorf("the only one there is, a day old: %q", got)
	}
}

// The index reads a Parquet footer as pyarrow does (test/data/make.py made
// the file, overture.json has pyarrow's statistics of it): the columns
// asked for and bbox, the row group's rows and box, where each chunk lies;
// and a plan has the row group for a box it meets, not for one beside it.
func TestOvertureFooter(t *testing.T) {
	b, err := os.ReadFile("../test/data/overture.zstd.parquet")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("no test/data here: the image is built without test/, make test reads it")
	}
	if err != nil {
		t.Fatal(err)
	}
	n := int(binary.LittleEndian.Uint32(b[len(b)-8:]))
	f := oFile{Path: "theme=base/type=land/part-0.parquet", Size: int64(len(b))}
	js, repeated, err := readFooter(b[len(b)-8-n:len(b)-8], []string{"class", "geometry", "names", "bbox", "nothing"}, &f)
	if err != nil {
		t.Fatal(err)
	}
	var schema []map[string]any
	json.Unmarshal(js, &schema)
	var names []any
	for _, e := range schema {
		names = append(names, e["4"])
	}
	// The root with the four columns kept, each with what lies below it.
	if len(schema) == 0 || schema[0]["5"] != 4.0 || names[1] != "bbox" || names[6] != "names" || names[len(names)-2] != "class" ||
		names[len(names)-1] != "geometry" {
		t.Fatalf("schema %v", names)
	}
	// bbox 4, names 7 (primary, common's key and value, rules' variant,
	// language, value and between), class, geometry.
	if len(repeated) != 13 || len(f.Groups) != 1 || f.Groups[0].Rows != 16 || len(f.Chunks) != 13 || len(f.Values) != 6 {
		t.Fatalf("%d leaves, groups %+v, %d chunks, values %v", len(repeated), f.Groups, len(f.Chunks), f.Values)
	}
	want := [4]float32{0.003238327568396926, 50.0002326965332, 0.480442613363266, 50.81612777709961}
	if f.Groups[0].Box != want {
		t.Errorf("box %v, not %v", f.Groups[0].Box, want)
	}
	end := int64(len(b) - 8 - n)
	for i, c := range f.Chunks {
		// ZSTD, within the file, and a page header first: a struct whose
		// first field is the page's type, an i32.
		at := f.Groups[0].Start + int64(c.At)
		if f.Codecs[i] != 6 || at < 4 || at+int64(c.Length) > end || b[at] != 0x15 {
			t.Errorf("chunk %d: %+v, codec %d", i, c, f.Codecs[i])
		}
	}
	idx := &oIndex{Theme: "land", Schema: js, Repeated: repeated, Files: []oFile{f}}
	p := idx.plan([4]float64{0.4, 50.5, 0.6, 51})
	if len(p.Groups) != 1 || len(p.Files) != 1 || len(p.Groups[0].Columns) != 13 || p.Groups[0].NumRows != 16 {
		t.Fatalf("plan %+v", p)
	}
	var sum, ranged int64
	for i, c := range p.Groups[0].Columns {
		sum += c.Length
		// Of names' common and rules (repeated) more values than rows.
		if repeated[i] && c.NumValues < 16 || !repeated[i] && c.NumValues != 16 {
			t.Errorf("column %d: %d values", i, c.NumValues)
		}
	}
	for _, r := range p.Groups[0].Ranges {
		ranged += r[1]
	}
	if sum != ranged || len(p.Groups[0].Ranges) > 4 {
		t.Errorf("%d bytes of columns, %d in ranges %v", sum, ranged, p.Groups[0].Ranges)
	}
	if p := idx.plan([4]float64{0.481, 50, 0.6, 51}); len(p.Groups) != 0 {
		t.Errorf("a box beside it: %+v", p)
	}
}

// The box a bake may ask a plan for: up to 2° on a side, a world of 20 km
// a side with the 25 km round it, far north; not more, nor turned round.
func TestOvertureBox(t *testing.T) {
	for v, ok := range map[string]bool{
		"5.2,51.5,7.1,52.5": true, "20.1,69.9,22,70.6": true, "5,51,7.1,52": false, "5,51,6,53.5": false,
		"6,51,5,52": false, "5,51,6": false, "5,51,x,52": false, "5,-91,6,-90": false,
	} {
		if _, got := boxOf(v); got != ok {
			t.Errorf("box %s: %v", v, got)
		}
	}
}
