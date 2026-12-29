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

// overture tells a bake of this server (worlds.go) where in Overture Maps'
// GeoParquet the parts round a box lie: GET /api/overture/plan says which
// row groups of a theme meet a box and where their columns lie, and the
// bake fetches those bytes from S3 itself. The plan comes from an index of
// the files' footers, which the server builds once per release and theme
// (some 850 MB of footers for all ten), keeps on disk and holds in memory,
// so a bake never reads a footer. docs/server.md has the plan's JSON.
type overture struct {
	pinned  string // OVERTURE_RELEASE; empty: the bucket says which (current)
	base    string // the bucket, over HTTPS
	dir     string // TILE_DIR/overture: the index of a release in <release>/
	get     *http.Client
	slots   chan struct{} // footers fetched and read at once, of all themes
	look    sync.Mutex    // one asks the bucket at a time; guards looked
	looked  time.Time     // when it last said which release
	mu      sync.Mutex    // guards release and themes
	release string        // the one the themes are of
	themes  map[string]*oState
}

// The themes and their columns that a bake reads (THEMES in
// web/js/engine/bake.js), by Overture's type; bbox too, by which it picks rows.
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

// The bucket in Amazon's us-west-2, which anyone may read. It keeps a
// release 60 days, so the server asks it once a day for the newest that has
// been out a week: one just out may still be on its way there. As release in
// routes/bake.mjs. A plan waits 40 s for an index being built, then
// says 503: the bake asks again. 16 footers are fetched at once.
const (
	overtureBucket  = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
	overtureWait    = 40 * time.Second
	overtureFetches = 16
	overtureLook    = 24 * time.Hour
	overtureAge     = 7 * 24 * time.Hour
)

var overtureRel = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$`)

// overtureOf: OVERTURE_RELEASE, or empty for the one the bucket says.
func overtureOf(v string) string {
	if v = strings.TrimSpace(v); v != "" && !overtureRel.MatchString(v) {
		log.Printf("OVERTURE_RELEASE: %q is no release as 2026-11-18.0; the newest it is", v)
		return ""
	}
	return v
}

// newOverture: nothing is fetched until a bake asks.
func newOverture(c config) *overture {
	tr := http.DefaultTransport.(*http.Transport).Clone()
	tr.ResponseHeaderTimeout, tr.MaxIdleConnsPerHost = 20*time.Second, overtureFetches
	return &overture{pinned: c.Overture, base: overtureBucket, dir: filepath.Join(c.TileDir, "overture"),
		get: &http.Client{Transport: tr}, slots: make(chan struct{}, overtureFetches), themes: map[string]*oState{}}
}

// newestOf: of the releases there are, the newest that has been out for
// overtureAge, else the oldest; empty of none.
func newestOf(there []string, now time.Time) string {
	there = slices.DeleteFunc(slices.Clone(there), func(r string) bool { return !overtureRel.MatchString(r) })
	slices.Sort(there)
	for _, r := range slices.Backward(there) {
		if day, err := time.Parse(time.DateOnly, r[:10]); err == nil && now.Sub(day) >= overtureAge {
			return r
		}
	}
	if len(there) == 0 {
		return ""
	}
	return there[0]
}

// current: the release to bake from now. With another one than before, the
// indexes of the old one go, in memory and on disk. When the bucket does
// not answer, the one there was stays.
func (o *overture) current(now time.Time) (string, error) {
	o.look.Lock()
	defer o.look.Unlock()
	o.mu.Lock()
	rel := o.release
	o.mu.Unlock()
	if rel != "" && (o.pinned != "" || now.Sub(o.looked) < overtureLook) {
		return rel, nil
	}
	found := o.pinned
	if found == "" {
		b, err := o.fetch(o.base+"?"+url.Values{"list-type": {"2"}, "prefix": {"release/"}, "delimiter": {"/"}}.Encode(), "", 1<<20)
		var page struct {
			CommonPrefixes []struct{ Prefix string }
		}
		if err == nil {
			err = xml.Unmarshal(b, &page)
		}
		var there []string
		for _, p := range page.CommonPrefixes {
			there = append(there, strings.Trim(strings.TrimPrefix(p.Prefix, "release/"), "/"))
		}
		if found = newestOf(there, now); err == nil && found == "" {
			err = errors.New("no release in the bucket")
		}
		if err != nil {
			if rel != "" {
				log.Printf("overture: %v; still %s", err, rel)
				return rel, nil
			}
			return "", fmt.Errorf("overture: %w", err)
		}
	}
	o.looked = now
	if found == rel {
		return rel, nil
	}
	log.Printf("overture: release %s", found)
	o.mu.Lock()
	o.release, o.themes = found, map[string]*oState{}
	o.mu.Unlock()
	old, _ := os.ReadDir(o.dir)
	for _, d := range old {
		if overtureRel.MatchString(d.Name()) && d.Name() != found {
			os.RemoveAll(filepath.Join(o.dir, d.Name()))
		}
	}
	return found, nil
}

// The heights of a bake: Mapterhorn's tiles (MAPTERHORN in routes/bake.mjs),
// at zoom 9 (its far land) to 14, through a tile proxy of their own, kept
// in TILE_DIR/dem: GET /api/dem/{z}/{x}/{y}.webp, 404 where Mapterhorn has
// none. Only the runner asks, a bake or a profile, as much as it needs: no
// allowance per address.
const mapterhorn = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"

func newHeights(c config) *tiles {
	t := openTiles("heights", mapterhorn, "", filepath.Join(c.TileDir, "dem"), c.TileMB, 9, 14, peer)
	if t != nil {
		t.end, t.free = ".webp", true
	}
	return t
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

// index: the theme's index of the release there is now, being built or
// loaded or there.
func (o *overture) index(theme string) *oState {
	_, err := o.current(time.Now())
	if err != nil {
		s := &oState{done: make(chan struct{}), err: err}
		close(s.done)
		return s
	}
	o.mu.Lock()
	defer o.mu.Unlock()
	if s := o.themes[theme]; s != nil {
		return s
	}
	s := &oState{done: make(chan struct{})}
	o.themes[theme] = s
	rel := o.release
	go func() {
		idx, err := o.load(rel, theme)
		if err != nil {
			idx, err = o.build(rel, theme)
		}
		debug.FreeOSMemory() // the footers or the file read: gone
		o.mu.Lock()
		if s.idx, s.err = idx, err; err != nil && o.themes[theme] == s {
			delete(o.themes, theme) // the next plan tries again
		}
		o.mu.Unlock()
		close(s.done)
	}()
	return s
}

// load: the index of a release kept on disk.
func (o *overture) load(rel, theme string) (*oIndex, error) {
	f, err := os.Open(filepath.Join(o.dir, rel, theme+".gob"))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var idx oIndex
	if err := gob.NewDecoder(f).Decode(&idx); err != nil || idx.Release != rel || idx.Theme != theme ||
		!slices.Equal(idx.Cols, overtureThemes[theme].cols) {
		return nil, fmt.Errorf("overture: %s is not the index of %s", f.Name(), theme)
	}
	return &idx, nil
}

// save puts the index on disk, in its place at once; a folder it cannot
// write only means the index is built again after a restart.
func (o *overture) save(idx *oIndex) {
	dir := filepath.Join(o.dir, idx.Release)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Printf("overture: %v; the index is not kept", err)
		return
	}
	f, err := os.CreateTemp(dir, ".tmp-")
	if err != nil {
		log.Printf("overture: %v; the index is not kept", err)
		return
	}
	err = gob.NewEncoder(f).Encode(idx)
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), filepath.Join(dir, idx.Theme+".gob"))
	}
	if err != nil {
		os.Remove(f.Name())
		log.Printf("overture: %v; the index is not kept", err)
	}
}

// build lists the theme's files and reads each one's footer by byte range,
// 16 at once of all themes, keeping only what a plan needs: some 31 MB of
// all ten, from 850 MB of footers.
func (o *overture) build(rel, theme string) (*oIndex, error) {
	t0 := time.Now()
	th := overtureThemes[theme]
	files, err := o.list(rel, th.path)
	if err != nil {
		return nil, err
	}
	log.Printf("overture: indexing %s of %s, %d files", theme, rel, len(files))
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
				b, err := o.footer(rel, files[i])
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
	idx := &oIndex{Release: rel, Theme: theme, Cols: th.cols, Schema: schemas[0], Repeated: repeated[0], Files: files}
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
func (o *overture) list(rel, path string) ([]oFile, error) {
	var out []oFile
	prefix := "release/" + rel + "/" + path + "/"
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
				out = append(out, oFile{Path: strings.TrimPrefix(c.Key, "release/"+rel+"/"), Size: c.Size})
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
func (o *overture) footer(rel string, f oFile) ([]byte, error) {
	at := func(start, n int64) ([]byte, error) {
		return o.fetch(o.base+"release/"+rel+"/"+f.Path, fmt.Sprintf("bytes=%d-%d", start, start+n-1), n)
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
		http.Error(w, "theme: one of Overture's types that a bake reads; bbox: w,s,e,n in degrees, 2° on a side at most", http.StatusBadRequest)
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

// boxOf: w,s,e,n in degrees, w < e and s < n, at most 2° on a side: a
// world of 20 km a side and the 25 km round it a bake looks for its
// country in (bake.js's LANDS), up to 70° north.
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
	return b, b[0] < b[2] && b[1] < b[3] && b[2]-b[0] <= 2 && b[3]-b[1] <= 2 && b[1] >= -90 && b[3] <= 90
}

// What a plan says (docs/server.md, "Worlds of one's own").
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
// groupsInBox picks them (xmin < e, xmax > w, ymin < n, ymax > s).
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
