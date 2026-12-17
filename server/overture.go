package main

import (
	"cmp"
	"encoding/binary"
	"encoding/gob"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// overture lets a device bake a world round a route of its own, as bake.py
// does on a computer (a prototype: docs/world3d.md, "Overture on the
// device"). The device reads Overture Maps' GeoParquet through this server:
// GET /api/overture/plan says which row groups of a theme meet a box and
// where their columns lie, and GET /api/overture/bytes passes those bytes
// on from S3. The plan comes from an index of the files' footers, which
// the server builds once per release and theme (some 850 MB of footers for
// all ten), keeps on disk and holds in memory, so a device never reads a
// footer. docs/server.md has the addresses and the plan's JSON.
type overture struct {
	release string // OVERTURE_RELEASE
	base    string // the bucket, over HTTPS
	dir     string // TILE_DIR/overture/<release>: the index on disk
	get     *http.Client
	who     func(*http.Request) string
	bytes   *limit        // what an address may have passed on, in bytes
	slots   chan struct{} // footers fetched and read at once, of all themes
	mu      sync.Mutex    // guards themes and files
	themes  map[string]*oState
	files   map[string]int64 // the files of the themes indexed: path after the release → size
}

// The themes and their columns that bake.py reads (routes/bake.py, read()
// and its callers), by Overture's type; bbox too, by which it picks rows.
var overtureThemes = map[string]struct {
	path string
	cols []string
}{
	"land_cover":     {"theme=base/type=land_cover", []string{"subtype", "class", "geometry", "is_salt"}},
	"land_use":       {"theme=base/type=land_use", []string{"subtype", "class", "geometry", "is_salt"}},
	"land":           {"theme=base/type=land", []string{"subtype", "class", "geometry", "is_salt"}},
	"water":          {"theme=base/type=water", []string{"subtype", "class", "geometry", "is_salt"}},
	"infrastructure": {"theme=base/type=infrastructure", []string{"subtype", "class", "geometry", "height", "source_tags"}},
	"place":          {"theme=places/type=place", []string{"basic_category", "confidence", "names", "geometry"}},
	"building": {"theme=buildings/type=building", []string{"height", "min_height", "num_floors", "roof_shape", "roof_height",
		"geometry", "facade_color", "roof_color", "id", "subtype", "class", "facade_material", "roof_material", "names", "is_underground"}},
	"building_part": {"theme=buildings/type=building_part", []string{"height", "min_height", "num_floors", "roof_shape", "roof_height",
		"geometry", "facade_color", "roof_color", "building_id"}},
	"segment":  {"theme=transportation/type=segment", []string{"subtype", "class", "subclass", "geometry", "road_surface", "road_flags", "rail_flags"}},
	"division": {"theme=divisions/type=division", []string{"subtype", "class", "names", "geometry", "country"}},
}

// bake.py's release (OVERTURE there); the bucket in Amazon's us-west-2,
// which anyone may read. A plan waits 40 s for an index being built, then
// says 503: the device asks again. 16 footers are fetched at once. One
// request passes 128 MiB at most; an address 512 MiB at once and as much
// again in an hour, an IPv6 /56 twice that, 8 requests at once of one /56
// and 32 of everyone.
const (
	overtureRelease = "2026-11-18.0"
	overtureBucket  = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
	overtureWait    = 40 * time.Second
	overtureFetches = 16
	overtureMost    = 128 << 20
	overtureBudget  = 512 << 20
)

var overtureRel = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$`)

// overtureOf: OVERTURE_RELEASE, or bake.py's; "" with OVERTURE=off.
func overtureOf(onOff, v string) string {
	if off(onOff) {
		return ""
	}
	if v = strings.TrimSpace(v); v == "" {
		return overtureRelease
	}
	if !overtureRel.MatchString(v) {
		log.Printf("OVERTURE_RELEASE: %q is no release as 2026-11-18.0; %s it is", v, overtureRelease)
		return overtureRelease
	}
	return v
}

// newOverture: nil when it is off. Nothing is fetched until a device asks.
func newOverture(c config, who func(*http.Request) string) *overture {
	if c.Overture == "" {
		return nil
	}
	tr := http.DefaultTransport.(*http.Transport).Clone()
	tr.ResponseHeaderTimeout, tr.MaxIdleConnsPerHost = 20*time.Second, overtureFetches
	o := &overture{release: c.Overture, base: overtureBucket, dir: filepath.Join(c.TileDir, "overture", c.Overture),
		get: &http.Client{Transport: tr}, who: who, slots: make(chan struct{}, overtureFetches),
		themes: map[string]*oState{}, files: map[string]int64{},
		bytes: &limit{burst: overtureBudget, every: time.Hour / overtureBudget, busy: 32, busyIP: 8}}
	if o.who == nil {
		o.who = peer
	}
	return o
}

func (o *overture) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/overture/plan", o.plan)
	mux.HandleFunc("GET /api/overture/bytes", o.pass)
}

// about: what GET /api/config says of it, the release; nil when it is off.
func (o *overture) about() any {
	if o == nil {
		return nil
	}
	return o.release
}

// The heights of a bake: Terrarium tiles, as bake.py fetches them (TILES
// there), at zoom 10 (its far land) to 15, through a tile proxy of their
// own, kept in TILE_DIR/dem: GET /api/dem/{z}/{x}/{y}.png.
const terrarium = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

func newHeights(c config, who func(*http.Request) string) *tiles {
	if c.Overture == "" {
		return nil
	}
	return openTiles("heights", terrarium, "", filepath.Join(c.TileDir, "dem"), c.TileMB, 10, 15, who)
}

// The index of one theme: the schema of the columns kept (as JSON, the
// same in every file), which of its leaves are repeated (in a list or a
// map), and its files.
type oIndex struct {
	Release, Theme string
	Cols           []string // the theme's columns it was made with
	Schema         []byte
	Repeated       []bool
	Files          []oFile
}

// A file: of each row group its rows and box, and a chunk of each leaf
// column kept, in the order of the schema. A leaf that is not repeated has
// one value a row; a repeated one's count is in Values.
type oFile struct {
	Path   string // after the release: theme=base/type=land/part-….parquet
	Size   int64
	Codecs []uint8 // of each leaf kept, the same in every row group
	Groups []oGroup
	Chunks []oChunk // one a leaf kept, per group
	Values []uint32 // one a repeated leaf, per group
}

type oGroup struct {
	Start int64 // where its first chunk kept lies
	Rows  uint32
	Box   [4]float32 // the least xmin and ymin and the most xmax and ymax of its rows; ±Inf where the file says nothing
}

type oChunk struct {
	At     uint32 // after the group's Start: its dictionary page, else its first data page
	Length uint32
}

// oState: a theme's index, once done is closed: idx, or err.
type oState struct {
	done chan struct{}
	idx  *oIndex
	err  error
}

// index: the theme's index, being built or loaded or there.
func (o *overture) index(theme string) *oState {
	o.mu.Lock()
	defer o.mu.Unlock()
	if s := o.themes[theme]; s != nil {
		return s
	}
	s := &oState{done: make(chan struct{})}
	o.themes[theme] = s
	go func() {
		idx, err := o.load(theme)
		if err != nil {
			idx, err = o.build(theme)
		}
		debug.FreeOSMemory() // the footers or the file read: gone
		o.mu.Lock()
		if s.idx, s.err = idx, err; err != nil {
			delete(o.themes, theme) // the next plan tries again
		} else {
			for _, f := range idx.Files {
				o.files[f.Path] = f.Size
			}
		}
		o.mu.Unlock()
		close(s.done)
	}()
	return s
}

// load: the index kept on disk, of this release.
func (o *overture) load(theme string) (*oIndex, error) {
	f, err := os.Open(filepath.Join(o.dir, theme+".gob"))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var idx oIndex
	if err := gob.NewDecoder(f).Decode(&idx); err != nil || idx.Release != o.release || idx.Theme != theme ||
		!slices.Equal(idx.Cols, overtureThemes[theme].cols) {
		return nil, fmt.Errorf("overture: %s is not the index of %s", f.Name(), theme)
	}
	return &idx, nil
}

// save puts the index on disk, in its place at once; a folder it cannot
// write only means the index is built again after a restart.
func (o *overture) save(idx *oIndex) {
	if err := os.MkdirAll(o.dir, 0o755); err != nil {
		log.Printf("overture: %v; the index is not kept", err)
		return
	}
	f, err := os.CreateTemp(o.dir, ".tmp-")
	if err != nil {
		log.Printf("overture: %v; the index is not kept", err)
		return
	}
	err = gob.NewEncoder(f).Encode(idx)
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), filepath.Join(o.dir, idx.Theme+".gob"))
	}
	if err != nil {
		os.Remove(f.Name())
		log.Printf("overture: %v; the index is not kept", err)
	}
}

// build lists the theme's files and reads each one's footer by byte range,
// 16 at once of all themes, keeping only what a plan needs: some 31 MB of
// all ten, from 850 MB of footers.
func (o *overture) build(theme string) (*oIndex, error) {
	t0 := time.Now()
	th := overtureThemes[theme]
	files, err := o.list(th.path)
	if err != nil {
		return nil, err
	}
	log.Printf("overture: indexing %s of %s, %d files", theme, o.release, len(files))
	want := append(slices.Clone(th.cols), "bbox")
	schemas := make([][]byte, len(files))
	repeated := make([][]bool, len(files))
	errs := make(chan error, len(files))
	next := make(chan int)
	var wg sync.WaitGroup
	var done, read int64
	var count sync.Mutex
	for range min(overtureFetches, len(files)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range next {
				o.slots <- struct{}{} // a footer in memory: some MB
				b, err := o.footer(files[i])
				if err == nil {
					schemas[i], repeated[i], err = readFooter(b, want, &files[i])
				}
				<-o.slots
				if err != nil {
					errs <- fmt.Errorf("overture: %s: %w", files[i].Path, err)
					continue
				}
				count.Lock()
				done++
				read += int64(len(b))
				if done%100 == 0 {
					log.Printf("overture: %s, %d of %d footers", theme, done, len(files))
				}
				count.Unlock()
			}
		}()
	}
	for i := range files {
		next <- i
	}
	close(next)
	wg.Wait()
	close(errs)
	if err := <-errs; err != nil {
		return nil, err
	}
	idx := &oIndex{Release: o.release, Theme: theme, Cols: th.cols, Schema: schemas[0], Repeated: repeated[0], Files: files}
	groups := 0
	for i, f := range files {
		if string(schemas[i]) != string(idx.Schema) {
			return nil, fmt.Errorf("overture: %s has other columns than %s", f.Path, files[0].Path)
		}
		groups += len(f.Groups)
	}
	o.save(idx)
	log.Printf("overture: %s indexed in %.0f s: %d files, %d row groups, %.0f MB of footers read",
		theme, time.Since(t0).Seconds(), len(files), groups, float64(read)/1e6)
	return idx, nil
}

// list: the theme's Parquet files, by S3's ListObjectsV2.
func (o *overture) list(path string) ([]oFile, error) {
	var out []oFile
	prefix := "release/" + o.release + "/" + path + "/"
	for token := ""; ; {
		q := url.Values{"list-type": {"2"}, "prefix": {prefix}}
		if token != "" {
			q.Set("continuation-token", token)
		}
		b, err := o.fetch(o.base+"?"+q.Encode(), "", 16<<20)
		if err != nil {
			return nil, err
		}
		var page struct {
			Contents []struct {
				Key  string
				Size int64
			}
			IsTruncated           bool
			NextContinuationToken string
		}
		if err := xml.Unmarshal(b, &page); err != nil {
			return nil, err
		}
		for _, c := range page.Contents {
			if strings.HasSuffix(c.Key, ".parquet") && c.Size > 12 {
				out = append(out, oFile{Path: strings.TrimPrefix(c.Key, "release/"+o.release+"/"), Size: c.Size})
			}
		}
		if token = page.NextContinuationToken; !page.IsTruncated || token == "" {
			break
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("overture: no files in %s", prefix)
	}
	slices.SortFunc(out, func(a, b oFile) int { return strings.Compare(a.Path, b.Path) })
	return out, nil
}

// footer: a file's footer, its last 8 bytes first for its length.
func (o *overture) footer(f oFile) ([]byte, error) {
	at := func(start, n int64) ([]byte, error) {
		return o.fetch(o.base+"release/"+o.release+"/"+f.Path, fmt.Sprintf("bytes=%d-%d", start, start+n-1), n)
	}
	end, err := at(f.Size-8, 8)
	if err != nil {
		return nil, err
	}
	n := int64(binary.LittleEndian.Uint32(end))
	if string(end[4:]) != "PAR1" || n > f.Size-12 || n > 64<<20 {
		return nil, errors.New("no Parquet footer")
	}
	return at(f.Size-8-n, n)
}

// fetch: an answer of the bucket whole, of n bytes at most (exactly n for
// a range); three tries.
func (o *overture) fetch(to, rng string, n int64) ([]byte, error) {
	var err error
	for try := range 3 {
		if try > 0 {
			time.Sleep(time.Duration(try) * time.Second)
		}
		var b []byte
		if b, err = o.once(to, rng, n); err == nil {
			return b, nil
		}
	}
	return nil, err
}

func (o *overture) once(to, rng string, n int64) ([]byte, error) {
	req, err := http.NewRequest("GET", to, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", fmt.Sprintf(tileAgent, version))
	if rng != "" {
		req.Header.Set("Range", rng)
	}
	res, err := o.get.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	want := http.StatusOK
	if rng != "" {
		want = http.StatusPartialContent
	}
	if res.StatusCode != want {
		return nil, fmt.Errorf("%s: %s", to, res.Status)
	}
	if rng != "" { // into a buffer of its size: a footer may be some MB
		b := make([]byte, n)
		_, err = io.ReadFull(res.Body, b)
		return b, err
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, n+1))
	if err == nil && int64(len(b)) > n {
		err = fmt.Errorf("%s: more than %d bytes", to, n)
	}
	return b, err
}

// plan answers GET /api/overture/plan?theme=<type>&bbox=w,s,e,n: the row
// groups of the theme whose box meets this one (docs/server.md).
func (o *overture) plan(w http.ResponseWriter, r *http.Request) {
	theme := r.URL.Query().Get("theme")
	box, ok := boxOf(r.URL.Query().Get("bbox"))
	if _, known := overtureThemes[theme]; !known || !ok {
		http.Error(w, "theme: one of Overture's types that a bake reads; bbox: w,s,e,n in degrees, 1° on a side at most", http.StatusBadRequest)
		return
	}
	s := o.index(theme)
	wait := time.NewTimer(overtureWait)
	defer wait.Stop()
	select {
	case <-s.done:
	case <-wait.C:
		w.Header().Set("Retry-After", "10")
		http.Error(w, "the index of "+theme+" is being built", http.StatusServiceUnavailable)
		return
	case <-r.Context().Done():
		return
	}
	if s.err != nil {
		log.Print(s.err)
		http.Error(w, "the index of "+theme+" could not be built", http.StatusBadGateway)
		return
	}
	writeJSON(w, s.idx.plan(box))
}

// boxOf: w,s,e,n in degrees, w < e and s < n, at most 1° on a side.
func boxOf(v string) ([4]float64, bool) {
	var b [4]float64
	part := strings.Split(v, ",")
	if len(part) != 4 {
		return b, false
	}
	for i, p := range part {
		f, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil || math.IsNaN(f) || math.Abs(f) > 180 {
			return b, false
		}
		b[i] = f
	}
	return b, b[0] < b[2] && b[1] < b[3] && b[2]-b[0] <= 1 && b[3]-b[1] <= 1 && b[1] >= -90 && b[3] <= 90
}

// What a plan says (docs/server.md, "Baking on the device").
type oPlan struct {
	Release string          `json:"release"`
	Theme   string          `json:"theme"`
	Schema  json.RawMessage `json:"schema"`
	Files   []string        `json:"files"`
	Groups  []oPlanGroup    `json:"groups"`
}

type oPlanGroup struct {
	File    int          `json:"file"`
	NumRows int          `json:"numRows"`
	Columns []oPlanChunk `json:"columns"`
	Ranges  [][2]int64   `json:"ranges"`
}

type oPlanChunk struct {
	Start     int64 `json:"start"`
	Length    int64 `json:"length"`
	Codec     int   `json:"codec"`
	NumValues int64 `json:"numValues"`
}

// plan: the row groups whose box meets [w, s, e, n], as parquet.js's
// groupsInBox and bake.py pick them (xmin < e, xmax > w, ymin < n, ymax > s).
func (x *oIndex) plan(b [4]float64) oPlan {
	p := oPlan{Release: x.Release, Theme: x.Theme, Schema: x.Schema, Files: []string{}, Groups: []oPlanGroup{}}
	for _, f := range x.Files {
		k := -1
		for g, gr := range f.Groups {
			if float64(gr.Box[0]) >= b[2] || float64(gr.Box[2]) <= b[0] || float64(gr.Box[1]) >= b[3] || float64(gr.Box[3]) <= b[1] {
				continue
			}
			if k < 0 {
				k = len(p.Files)
				p.Files = append(p.Files, f.Path)
			}
			p.Groups = append(p.Groups, f.plan(k, g, x.Repeated))
		}
	}
	return p
}

// plan: row group g of the file, the k-th file of a plan.
func (f *oFile) plan(k, g int, repeated []bool) oPlanGroup {
	gr := f.Groups[g]
	out := oPlanGroup{File: k, NumRows: int(gr.Rows)}
	v := g * (len(f.Values) / len(f.Groups))
	for i, rep := range repeated {
		c, n := f.Chunks[g*len(repeated)+i], int64(gr.Rows)
		if rep {
			n, v = int64(f.Values[v]), v+1
		}
		out.Columns = append(out.Columns, oPlanChunk{gr.Start + int64(c.At), int64(c.Length), int(f.Codecs[i]), n})
	}
	run := slices.Clone(out.Columns)
	slices.SortFunc(run, func(a, b oPlanChunk) int { return cmp.Compare(a.Start, b.Start) })
	for _, c := range run {
		if n := len(out.Ranges); n > 0 && out.Ranges[n-1][0]+out.Ranges[n-1][1] == c.Start {
			out.Ranges[n-1][1] += c.Length
		} else {
			out.Ranges = append(out.Ranges, [2]int64{c.Start, c.Length})
		}
	}
	return out
}

// pass answers GET /api/overture/bytes?file=<path>&start=<n>&length=<n>:
// those bytes of a file of the index, from the bucket, as they come.
func (o *overture) pass(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	file := q.Get("file")
	start, e1 := strconv.ParseInt(q.Get("start"), 10, 64)
	n, e2 := strconv.ParseInt(q.Get("length"), 10, 64)
	o.mu.Lock()
	size, known := o.files[file]
	o.mu.Unlock()
	if !known || e1 != nil || e2 != nil || start < 0 || n < 1 || n > overtureMost || start+n > size {
		http.Error(w, "file: a file of a plan; start and length: bytes within it, 128 MiB at most", http.StatusBadRequest)
		return
	}
	ip := o.who(r)
	if !o.bytes.spend(ip, float64(n)) {
		w.Header().Set("Retry-After", "10")
		http.Error(w, "too many requests at once, or bytes of late", http.StatusTooManyRequests)
		return
	}
	defer o.bytes.done(ip)
	req, err := http.NewRequestWithContext(r.Context(), "GET", o.base+"release/"+o.release+"/"+file, nil)
	if err != nil {
		http.Error(w, "bad file", http.StatusBadRequest)
		return
	}
	req.Header.Set("User-Agent", fmt.Sprintf(tileAgent, version))
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", start, start+n-1))
	res, err := o.get.Do(req)
	if err != nil {
		http.Error(w, "the bucket did not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusPartialContent || res.ContentLength != n {
		http.Error(w, "the bucket answered "+res.Status, http.StatusBadGateway)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Content-Length", strconv.FormatInt(n, 10))
	h.Set("Cache-Control", "public, max-age=604800, immutable") // a release's files never change
	h.Set("X-Content-Type-Options", "nosniff")
	io.CopyN(w, res.Body, n)
}

// readFooter reads a Parquet footer (its FileMetaData, in Thrift's compact
// protocol) as far as the index needs: the schema of the top-level columns
// in want and which of its leaves are repeated; and into f of each row
// group its rows, the box of its bbox column's statistics, and where each
// leaf of want lies.
func readFooter(b []byte, want []string, f *oFile) (schema []byte, repeated []bool, err error) {
	t := &thrift{b: b}
	var el []map[string]any
	var leaf []oLeaf
	t.fields(func(id int, typ byte) {
		switch {
		case id == 2 && typ == 9:
			_, n := t.list()
			for range n {
				m, _ := t.value(12).(map[string]any)
				el = append(el, m)
			}
			var err error
			if schema, leaf, err = prune(el, want); err != nil {
				t.err = err
			}
			for _, l := range leaf {
				if l.keep >= 0 {
					repeated = append(repeated, l.rep)
				}
			}
		case id == 4 && typ == 9 && leaf != nil:
			_, n := t.list()
			reps := len(slices.DeleteFunc(slices.Clone(repeated), func(r bool) bool { return !r }))
			f.Groups, f.Chunks, f.Values = make([]oGroup, 0, n), make([]oChunk, 0, n*len(repeated)), make([]uint32, 0, n*reps)
			for range n {
				t.group(leaf, f)
			}
		default:
			t.skip(typ)
		}
	})
	switch {
	case t.err != nil:
		return nil, nil, t.err
	case leaf == nil:
		return nil, nil, errors.New("no schema")
	case len(f.Chunks) != len(f.Groups)*len(repeated):
		return nil, nil, errors.New("row groups without all their columns")
	}
	return schema, repeated, nil
}

// oLeaf: a leaf column of a file, to the index: its number among those
// kept, else -1; its place in the box (bbox.xmin, ymin, xmax, ymax), else
// -1, and whether that is a FLOAT (else a DOUBLE); whether it is repeated.
type oLeaf struct {
	keep, box  int
	float, rep bool
}

// prune: the schema's root and the subtrees of the top-level columns in
// want, as JSON with the fields parquet.js reads; and its leaves.
func prune(el []map[string]any, want []string) (schema []byte, leaf []oLeaf, err error) {
	if len(el) == 0 {
		return nil, nil, errors.New("an empty schema")
	}
	fields := func(e map[string]any) map[string]any {
		m := map[string]any{}
		for _, k := range []string{"1", "2", "3", "4", "5", "6", "10"} {
			if v, ok := e[k]; ok {
				m[k] = v
			}
		}
		return m
	}
	root := fields(el[0])
	kept := []map[string]any{root}
	k, children, n, boxes := 1, 0, 0, 0
	var walk func(path string, in, rep bool)
	walk = func(path string, in, rep bool) {
		if k >= len(el) {
			err = errors.New("the schema ends early")
			return
		}
		e := el[k]
		k++
		name, _ := e["4"].(string)
		if path != "" {
			name = path + "." + name
		}
		if in {
			kept = append(kept, fields(e))
		}
		rep = rep || e["3"] == int64(2) // REPEATED
		kids, group := e["5"].(int64)
		if !group {
			l := oLeaf{keep: -1, box: slices.Index([]string{"bbox.xmin", "bbox.ymin", "bbox.xmax", "bbox.ymax"}, name), rep: rep}
			if in {
				l.keep, n = n, n+1
			}
			if l.box >= 0 {
				l.float, boxes = e["1"] == int64(4), boxes+1
				if e["1"] != int64(4) && e["1"] != int64(5) {
					err = errors.New(name + " is no FLOAT or DOUBLE")
				}
			}
			leaf = append(leaf, l)
			return
		}
		for range kids {
			walk(name, in, rep)
		}
	}
	top, _ := el[0]["5"].(int64)
	for range top {
		if k >= len(el) {
			break
		}
		name, _ := el[k]["4"].(string)
		in := slices.Contains(want, name)
		if in {
			children++
		}
		walk("", in, false)
	}
	root["5"] = int64(children)
	if err == nil && k != len(el) {
		err = errors.New("the schema goes on after its root")
	}
	if err == nil && boxes != 4 {
		err = errors.New("no bbox column")
	}
	schema, _ = json.Marshal(kept)
	return schema, leaf, err
}

// group reads a RowGroup into f: its rows, box and kept chunks.
func (t *thrift) group(leaf []oLeaf, f *oFile) {
	g := oGroup{Start: math.MaxInt64, Box: [4]float32{float32(math.Inf(-1)), float32(math.Inf(-1)), float32(math.Inf(1)), float32(math.Inf(1))}}
	var start, length, flat []int64 // of the chunks kept; the values of those not repeated
	t.fields(func(id int, typ byte) {
		switch {
		case id == 1 && typ == 9:
			if _, n := t.list(); n != len(leaf) {
				t.err = fmt.Errorf("a row group of %d columns, not %d", n, len(leaf))
				return
			}
			for _, l := range leaf {
				if l.keep < 0 && l.box < 0 {
					t.skip(12)
					continue
				}
				at, n, values, codec, lo, hi := t.chunk(l.box >= 0, l.float)
				// The least of the least for xmin and ymin, the most of
				// the most for xmax and ymax.
				if v := [2]float64{lo, hi}[max(l.box, 0)/2]; l.box >= 0 && !math.IsNaN(v) {
					g.Box[l.box] = rounded(v, l.box < 2)
				}
				switch {
				case l.keep < 0:
					continue
				case len(f.Codecs) == l.keep:
					f.Codecs = append(f.Codecs, codec)
				case f.Codecs[l.keep] != codec:
					t.err = errors.New("a column of two codecs")
				}
				start, length, g.Start = append(start, at), append(length, n), min(g.Start, at)
				if l.rep {
					f.Values = append(f.Values, uint32(values))
				} else {
					flat = append(flat, values)
				}
			}
		case id == 3 && typ == 6:
			rows := t.int()
			if rows < 0 || rows > math.MaxUint32 {
				t.err = errors.New("a row group too big")
			}
			g.Rows = uint32(rows)
		default:
			t.skip(typ)
		}
	})
	for i, at := range start {
		if at-g.Start > math.MaxUint32 {
			t.err = errors.New("a row group of more than 4 GB")
		}
		f.Chunks = append(f.Chunks, oChunk{uint32(at - g.Start), uint32(length[i])})
	}
	for _, v := range flat {
		if v != int64(g.Rows) {
			t.err = errors.New("a column not repeated without one value a row")
		}
	}
	f.Groups = append(f.Groups, g)
}

// rounded: v as a float32 not past it, down for a least, up for a most.
func rounded(v float64, down bool) float32 {
	f := float32(v)
	if down && float64(f) > v {
		f = math.Nextafter32(f, float32(math.Inf(-1)))
	} else if !down && float64(f) < v {
		f = math.Nextafter32(f, float32(math.Inf(1)))
	}
	return f
}

// chunk reads a ColumnChunk: where it lies, its length, values and codec,
// and for a bbox leaf the least and the most of its statistics (NaN where
// it has none).
func (t *thrift) chunk(stats, float bool) (start, length, values int64, codec uint8, lo, hi float64) {
	lo, hi = math.NaN(), math.NaN()
	var data, dict int64
	t.fields(func(id int, typ byte) {
		switch {
		case id == 1 && typ == 8:
			t.err = errors.New("a column chunk in another file")
		case id == 3 && typ == 12:
			t.fields(func(id int, typ byte) {
				switch {
				case id == 4 && typ == 5:
					codec = uint8(t.int())
				case id == 5 && typ == 6:
					values = t.int()
				case id == 7 && typ == 6:
					length = t.int()
				case id == 9 && typ == 6:
					data = t.int()
				case id == 11 && typ == 6:
					dict = t.int()
				case id == 12 && typ == 12 && stats:
					lo, hi = t.stats(float)
				default:
					t.skip(typ)
				}
			})
		default:
			t.skip(typ)
		}
	})
	// As parquet.js: the dictionary page where there is one before the data.
	start = data
	if dict > 0 && dict < data {
		start = dict
	}
	if start < 0 || length < 1 || length > math.MaxUint32 || values < 0 || values > math.MaxUint32 {
		t.err = errors.New("a column chunk out of bounds")
	}
	return
}

// stats: min_value and max_value of Statistics, else the old min and max,
// as parquet.js and pyarrow read them for numbers.
func (t *thrift) stats(float bool) (lo, hi float64) {
	var min, max, min2, max2 []byte
	t.fields(func(id int, typ byte) {
		switch {
		case typ != 8:
			t.skip(typ)
		case id == 1:
			max2 = t.bin()
		case id == 2:
			min2 = t.bin()
		case id == 5:
			max = t.bin()
		case id == 6:
			min = t.bin()
		default:
			t.skip(typ)
		}
	})
	if min == nil || max == nil {
		min, max = min2, max2
	}
	num := func(b []byte) float64 {
		switch {
		case float && len(b) == 4:
			return float64(math.Float32frombits(binary.LittleEndian.Uint32(b)))
		case !float && len(b) == 8:
			return math.Float64frombits(binary.LittleEndian.Uint64(b))
		}
		return math.NaN()
	}
	if min == nil || max == nil {
		return math.NaN(), math.NaN()
	}
	return num(min), num(max)
}

// thrift reads Thrift's compact protocol, in which a Parquet footer is
// written: what the index needs, the rest skipped.
type thrift struct {
	b   []byte
	p   int
	err error
}

func (t *thrift) byte1() byte {
	if t.p >= len(t.b) {
		if t.err == nil {
			t.err = errors.New("the footer ends early")
		}
		return 0
	}
	t.p++
	return t.b[t.p-1]
}

func (t *thrift) uvarint() uint64 {
	var v uint64
	for s := 0; s < 64 && t.err == nil; s += 7 {
		c := t.byte1()
		v |= uint64(c&127) << s
		if c&128 == 0 {
			return v
		}
	}
	return 0
}

func (t *thrift) int() int64 { v := t.uvarint(); return int64(v>>1) ^ -int64(v&1) }

func (t *thrift) bin() []byte {
	n := t.uvarint()
	if n > uint64(len(t.b)-t.p) {
		t.p = len(t.b)
		t.byte1()
		return nil
	}
	t.p += int(n)
	return t.b[t.p-int(n) : t.p]
}

// fields calls f with the id and type of each field of a struct; f reads
// or skips its value.
func (t *thrift) fields(f func(id int, typ byte)) {
	id := 0
	for t.err == nil {
		h := t.byte1()
		if h == 0 {
			return
		}
		if d := int(h >> 4); d != 0 {
			id += d
		} else {
			id = int(int16(t.int()))
		}
		f(id, h&15)
	}
}

// list: a list's element type and length.
func (t *thrift) list() (byte, int) {
	h := t.byte1()
	n := uint64(h >> 4)
	if n == 15 {
		n = t.uvarint()
	}
	if n > uint64(len(t.b)) { // each element a byte at least
		t.err = errors.New("a list too long")
		return 0, 0
	}
	return h & 15, int(n)
}

// value: a value as JSON has it, a struct an object of its field ids.
// For the schema's elements, which are few.
func (t *thrift) value(typ byte) any {
	switch typ {
	case 1, 2:
		return typ == 1
	case 3:
		return int64(int8(t.byte1()))
	case 4, 5, 6:
		return t.int()
	case 7:
		b := t.bin8()
		return math.Float64frombits(binary.LittleEndian.Uint64(b[:]))
	case 8:
		return string(t.bin())
	case 9, 10:
		et, n := t.list()
		out := []any{}
		for range n {
			if et == 1 || et == 2 {
				out = append(out, t.byte1() == 1)
			} else {
				out = append(out, t.value(et))
			}
		}
		return out
	case 12:
		m := map[string]any{}
		t.fields(func(id int, typ byte) { m[strconv.Itoa(id)] = t.value(typ) })
		return m
	}
	t.skip(typ)
	return nil
}

func (t *thrift) bin8() (b [8]byte) {
	for i := range b {
		b[i] = t.byte1()
	}
	return
}

// skip passes over a value of this type.
func (t *thrift) skip(typ byte) {
	one := func(et byte) {
		if et == 1 || et == 2 {
			t.byte1()
		} else {
			t.skip(et)
		}
	}
	switch typ {
	case 1, 2:
	case 3:
		t.byte1()
	case 4, 5, 6:
		t.uvarint()
	case 7:
		t.bin8()
	case 8:
		t.bin()
	case 9, 10:
		et, n := t.list()
		for i := 0; i < n && t.err == nil; i++ {
			one(et)
		}
	case 11:
		n := t.uvarint()
		if n > 0 {
			kv := t.byte1()
			for i := uint64(0); i < n && t.err == nil; i++ {
				one(kv >> 4)
				one(kv & 15)
			}
		}
	case 12:
		t.fields(func(_ int, typ byte) { t.skip(typ) })
	default:
		if t.err == nil {
			t.err = fmt.Errorf("thrift type %d", typ)
		}
	}
}
