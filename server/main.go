// Indoor Tourist's server: the web app, the rooms people ride in, rides passed on
// to Strava, Endurain and intervals.icu with each rider's own keys, and the
// tiles of the map under a ride. Rooms live in memory; there are no
// accounts. With -games, the rides of groups, and those alone that the app
// keeps, go into a game log; without it nothing of a ride is kept.
// docs/server.md has the protocol and the log.
package main

import (
	"context"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"indoortourist"
)

// The commit it was built from: put in by make image, else as Go wrote it in
// the binary. dev for one built with changes, or that serves a folder's files.
var version = "dev"

func builtFrom(info []debug.BuildSetting) string {
	said := map[string]string{}
	for _, s := range info {
		said[s.Key] = s.Value
	}
	if len(said["vcs.revision"]) < 7 || said["vcs.modified"] != "false" {
		return "dev"
	}
	return said["vcs.revision"][:7]
}

// cspFor: the street photos' two hosts, and pictures from any (Mapillary's and
// Panoramax' come from many), only where the server offers them.
func cspFor(photos bool) string {
	street, pictures := "", ""
	if photos {
		street, pictures = " https://graph.mapillary.com https://api.panoramax.xyz", " https:"
	}
	return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
		"connect-src 'self' wss:" + street + "; " +
		"img-src 'self' data: blob:" + pictures + "; media-src 'self' blob: mediastream:; frame-src 'self'; " +
		"frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'none'"
}

// streetview.html alone loads Google's script, in a frame, and only for
// someone who chose Google's street view.
const cspGoogle = "default-src 'self'; script-src 'self' 'unsafe-eval' https://maps.googleapis.com https://*.gstatic.com; " +
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
	"connect-src https://*.googleapis.com https://*.google.com https://*.gstatic.com data: blob:; img-src https: data: blob:; worker-src blob:; frame-ancestors 'self'"

func main() {
	addr := flag.String("addr", "127.0.0.1:8111", "address to listen on")
	dir := flag.String("web", "", "serve the app from this folder instead of the one built in")
	health := flag.Bool("healthcheck", false, "ask the running server whether it is well")
	games := flag.String("games", "", "write the game log, of the rides in groups and alone, into this folder")
	flag.Parse()
	if *health {
		_, port, _ := strings.Cut(*addr, ":")
		res, err := http.Get("http://127.0.0.1:" + port + "/api/health")
		if err != nil || res.StatusCode != 200 {
			os.Exit(1)
		}
		return
	}
	var web fs.FS
	if *dir != "" {
		web = os.DirFS(*dir)
	} else {
		web, _ = fs.Sub(indoortourist.Web, "web")
		if info, ok := debug.ReadBuildInfo(); ok && version == "dev" {
			version = builtFrom(info.Settings)
		}
	}
	// No ReadTimeout: a connection that becomes a WebSocket lasts. An upload
	// has its own (upFor), and a connection idle between requests goes.
	cfg := fromEnv()
	cfg.Addr = *addr
	h := newHub(cfg)
	h.games, h.bans = newGameLog(*games), newBans(*games)
	h.loadRooms(time.Now())
	go func() {
		for now := range time.Tick(time.Minute) {
			h.tidy(now)
		}
	}()
	go h.keepClubs(saveEvery)
	srv := &http.Server{Addr: *addr, Handler: routes(h, web), ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}
	go func() {
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
		<-stop
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		srv.Shutdown(ctx)
	}()
	log.Printf("indoor-tourist %s on http://%s", version, *addr)
	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
	h.saveRooms(time.Now())
	h.games.close() // what is queued, written
	h.saveClubs()
}

// config is what the environment sets; everything is optional.
type config struct {
	Photos              bool           // STREET_PHOTOS: open street photos offered, unless off
	Mapillary           string         // MAPILLARY_TOKEN: street photos, a free token
	Google              string         // GOOGLE_MAPS_KEY: Google Street View, for who picks it
	TurnURL, TurnSecret string         // TURN_URL, TURN_SECRET: coturn's static-auth-secret
	Stun                []string       // STUN_URLS, see stuns
	Proxies             []netip.Prefix // TRUSTED_PROXIES, see proxies
	Origins             []string       // ORIGINS: other sites whose pages may ask, comma-separated (apps.go)
	IOSApp              string         // IOS_APP_URL: where the iPhone app is offered, a TestFlight link
	AndroidApp          string         // ANDROID_APP_URL: where the Android app is offered, its apk or a page about it
	Privacy, Support    string         // PRIVACY_URL, SUPPORT_URL: this server's own pages on them, which the help links to
	Riders              int            // MAX_RIDERS: riders to a room, see riders
	Clubs               []clubConf     // CLUBS: club rooms there from the start, see clubs
	ClubsFile           string         // CLUBS_FILE: where the clubs made in the app are kept (clubs.go), "" for nowhere
	RoomsFile           string         // ROOMS_FILE: where the groups wait while the server restarts (rooms.go), "" for nowhere
	HostPass            bool           // HOST_PASS=on: a group's ride starts once one of them has a pass (pass.go)
	PlayKey             string         // PLAY_KEY: what Google Play signs the passes bought there with
	NoOpen              bool           // OPEN_RIDES=off: no group is on the list of open rides
	TileURL             string         // TILE_URL: the map's tiles, OpenStreetMap's own when not set; "" with TILES=off: none
	TileCredit          string         // TILE_CREDIT: the name of their source, beside OpenStreetMap's
	TileDir             string         // TILE_DIR: where they are kept
	TileMB              int64          // TILE_CACHE_MB: how much of them, at most
	Overture            string         // OVERTURE_RELEASE, else the newest (overture.go)
	Bake                bakeConf       // BAKE and the rest: the 3D worlds of riders' own routes (worlds.go)
	Addr                string         // -addr: where the server listens, for a bake to reach it
}

// clubConf is a club's room of CLUBS: its name, its ride each week, and
// the key its host comes with.
type clubConf struct {
	name string
	when *when
	key  string
}

func fromEnv() config {
	c := config{
		Photos:    !off(os.Getenv("STREET_PHOTOS")),
		Mapillary: os.Getenv("MAPILLARY_TOKEN"), Google: os.Getenv("GOOGLE_MAPS_KEY"),
		TurnURL: os.Getenv("TURN_URL"), TurnSecret: os.Getenv("TURN_SECRET"),
		IOSApp: address(os.Getenv("IOS_APP_URL")), AndroidApp: address(os.Getenv("ANDROID_APP_URL")),
		Privacy: address(os.Getenv("PRIVACY_URL")), Support: address(os.Getenv("SUPPORT_URL")),
		Riders: riders(os.Getenv("MAX_RIDERS")), Clubs: clubs(os.Getenv("CLUBS")), ClubsFile: strings.TrimSpace(os.Getenv("CLUBS_FILE")), RoomsFile: strings.TrimSpace(os.Getenv("ROOMS_FILE")),
		HostPass: on(os.Getenv("HOST_PASS")), PlayKey: os.Getenv("PLAY_KEY"),
		NoOpen:  off(os.Getenv("OPEN_RIDES")),
		TileURL: tileSource(os.Getenv("TILES"), os.Getenv("TILE_URL")), TileCredit: strings.TrimSpace(os.Getenv("TILE_CREDIT")), TileDir: tileDir(os.Getenv("TILE_DIR")), TileMB: tileSize(os.Getenv("TILE_CACHE_MB")),
		Overture: overtureOf(os.Getenv("OVERTURE_RELEASE")), Bake: bakeOf(os.Getenv),
	}
	if o := os.Getenv("ORIGINS"); o != "" {
		for _, o := range strings.Split(o, ",") {
			if o = strings.TrimSpace(o); o != "" {
				c.Origins = append(c.Origins, o)
			}
		}
	}
	stun, set := os.LookupEnv("STUN_URLS")
	c.Stun = stuns(stun, set, c.TurnURL)
	trusted, set := os.LookupEnv("TRUSTED_PROXIES")
	c.Proxies = proxies(trusted, set)
	return c
}

// off: a switch set to no.
func off(v string) bool {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "off", "0", "false", "no":
		return true
	}
	return false
}

// on: a switch set to yes.
func on(v string) bool {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "on", "1", "true", "yes":
		return true
	}
	return false
}

// riders: how many ride in one room, MAX_RIDERS; 16 when it is not set, and
// never more than 24, as more phones in one call do not keep up.
func riders(v string) int {
	if v = strings.TrimSpace(v); v == "" {
		return defRiders
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 2 || n > mostRiders {
		n = min(mostRiders, max(2, n))
		if err != nil {
			n = defRiders
		}
		log.Printf("MAX_RIDERS: %q is not 2 to %d; %d it is", v, mostRiders, n)
	}
	return n
}

// clubs are the club rooms of CLUBS, comma-separated: a name, and when the
// club rides each week a day and a time, as "wtc-de-waaier thu 19:30"; and
// last the key of its host, as "host=<16 to 64 letters and digits>": who
// opens /c/<name>#host=<key> is its host. They are there after a restart
// too, with that time and key; the rest a club keeps (its plan, route,
// coach) only until a restart, CLUBS_FILE or not. Without a key nobody is
// its host for good: who comes first only stands in, after every restart.
func clubs(v string) []clubConf {
	var out []clubConf
	for _, s := range strings.Split(v, ",") {
		f := strings.Fields(strings.ToLower(s))
		if len(f) == 0 {
			continue
		}
		// The key last. Without host= there is none: CutPrefix gives the
		// field back, a name or a time anyone could send.
		var c clubConf
		key, keyed := strings.CutPrefix(f[len(f)-1], "host=")
		if keyed {
			f, c.key = f[:len(f)-1], key
		}
		ok := len(f) > 0 && validClub(f[0]) && (len(f) == 1 || len(f) == 3) && (!keyed || validKey(key))
		if len(f) > 0 {
			c.name = f[0]
		}
		if ok && len(f) == 3 {
			var hh, mm int
			_, err := fmt.Sscanf(f[2], "%d:%d", &hh, &mm)
			c.when = &when{Day: slices.Index(days, f[1]), Min: hh*60 + mm}
			ok = err == nil && c.when.Day >= 0 && hh >= 0 && hh < 24 && mm >= 0 && mm < 60
		}
		if !ok { // without a key, wherever it stands: the log is no place for it
			shown := strings.Fields(strings.ToLower(s))
			for i, x := range shown {
				if strings.HasPrefix(x, "host=") {
					shown[i] = "host=…"
				}
			}
			log.Printf("CLUBS: %q is not a name, or a name, a day (mon to sun) and a time, then host= and a key of 16 to 64 letters and digits; left out",
				strings.Join(shown, " "))
			continue
		}
		out = append(out, c)
	}
	return out
}

var days = []string{"sun", "mon", "tue", "wed", "thu", "fri", "sat"}

// validKey: a club's host key of CLUBS, long enough not to be guessed.
func validKey(s string) bool {
	return len(s) >= 16 && len(s) <= 64 && strings.Trim(s, "abcdefghijklmnopqrstuvwxyz0123456789") == ""
}

// stuns are the STUN servers a call starts with, which see each caller's
// address: STUN_URLS when it is set (empty: none); else your own TURN
// server, which is a STUN server too; else the two public ones jannie uses.
func stuns(v string, set bool, turn string) []string {
	var out []string
	if !set {
		for _, u := range strings.Split(turn, ",") {
			if u, ok := strings.CutPrefix(strings.TrimSpace(u), "turn:"); ok {
				u, _, _ = strings.Cut(u, "?")
				out = append(out, "stun:"+u)
			}
		}
		if turn != "" {
			return out
		}
		return []string{"stun:stun.nextcloud.com:443", "stun:stun.linphone.org:3478"}
	}
	for _, u := range strings.Split(v, ",") {
		if u = strings.TrimSpace(u); strings.HasPrefix(u, "stun:") || strings.HasPrefix(u, "stuns:") {
			out = append(out, u)
		} else if u != "" {
			log.Printf("STUN_URLS: %q is not a stun: address; left out", u)
		}
	}
	return out
}

// proxies are the reverse proxies whose word on the client's address counts:
// TRUSTED_PROXIES, addresses or CIDRs, comma-separated (empty: none); this
// machine alone when it is not set.
func proxies(v string, set bool) []netip.Prefix {
	if !set {
		v = "127.0.0.0/8,::1"
	}
	var out []netip.Prefix
	for _, s := range strings.Split(v, ",") {
		if s = strings.TrimSpace(s); s == "" {
			continue
		}
		p, err := netip.ParsePrefix(s)
		if a, e := netip.ParseAddr(s); e == nil {
			a = a.Unmap()
			p, err = a.Prefix(a.BitLen())
		}
		if err != nil {
			log.Printf("TRUSTED_PROXIES: %q is no address or CIDR; left out", s)
			continue
		}
		out = append(out, p.Masked())
	}
	return out
}

func routes(h *hub, web fs.FS) http.Handler {
	mux := http.NewServeMux()
	tl, ws := newTiles(h.cfg, h.clientIP), newWorlds(h.cfg, h.clientIP)
	mux.HandleFunc("GET /ws", h.serveWS)
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, r *http.Request) {
		mapillary, product := "", ""
		if h.payer != nil {
			product = passProduct
		}
		if h.cfg.Photos {
			mapillary = h.cfg.Mapillary
		}
		writeJSON(w, map[string]any{"photos": h.cfg.Photos, "mapillary": mapillary, "google": h.cfg.Google,
			"stun": h.cfg.Stun, "ios": h.cfg.IOSApp, "android": h.cfg.AndroidApp, "privacy": h.cfg.Privacy, "support": h.cfg.Support, "app": oldestApp, "version": version,
			"riders": h.cfg.Riders, "watchers": maxWatchers, "open": !h.cfg.NoOpen, "games": h.games != nil, "clubs": h.kept != nil, "rooms": h.cfg.RoomsFile != "",
			"tiles": tl.about(), "worlds": ws != nil, "pass": product})
	})
	// The open rides, for everyone's home screen.
	mux.HandleFunc("GET /api/open", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, h.list()) })
	// A ride alone, for the game log; our routes and workouts, for its records.
	h.known = sync.OnceValue(func() known { return knownOf(web) })
	solos := &limit{burst: matchBurst, every: matchEvery, busy: 16, busyIP: 2, wide: true}
	mux.HandleFunc("POST /api/solo", h.logSolo(solos))
	up := newGate(h.clientIP) // the uploads of all three, counted together
	st := newStrava()
	st.up, st.who, st.ask, st.sent = up, h.clientIP, relayLimit(), relayLimit()
	st.routes(mux)
	en := &endurain{out: outward(), who: h.clientIP, up: up}
	en.routes(mux)
	iv := &intervals{base: "https://intervals.icu", up: up, who: h.clientIP, ask: relayLimit()}
	iv.routes(mux)
	h.also = append(h.also, h.safety.tidy, solos.tidy, en.tidy, st.ask.tidy, st.sent.tidy, iv.ask.tidy, func(time.Time) { st.tidy() }) // the allowances of the relays and of rides alone, and what Strava was sent
	if tl != nil {
		tl.routes(mux)
		h.also = append(h.also, tl.tidy)
	}
	if ws != nil {
		ws.routes(mux)
		h.also = append(h.also, ws.tidy, ws.dem.tidy)
	}
	files := http.FileServerFS(web)
	policy := cspFor(h.cfg.Photos)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		head := w.Header()
		head.Set("Content-Security-Policy", policy)
		head.Set("X-Content-Type-Options", "nosniff")
		head.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		head.Set("Permissions-Policy", "bluetooth=(self), camera=(self), microphone=(self), screen-wake-lock=(self), geolocation=(), payment=()")
		head.Set("Cache-Control", "no-cache")
		if version != "dev" { // a build's files never change: the browser only asks
			head.Set("ETag", `"`+version+`"`)
		}
		if r.URL.Path == "/streetview.html" {
			head.Set("Content-Security-Policy", cspGoogle)
		}
		// /ABCD is the app, at that room; /c/<name> at a club's.
		p := strings.Trim(r.URL.Path, "/")
		if name, club := strings.CutPrefix(p, "c/"); validCode(strings.ToUpper(p)) || club && validClub(name) {
			r.URL.Path = "/"
		}
		files.ServeHTTP(w, r)
	})
	return cors(h.cfg, gzipped(mux))
}
