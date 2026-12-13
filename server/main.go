// Waaier's server: the web app, the rooms people ride in, and the parts of
// Strava that need a secret. Rooms live in memory; there are no accounts.
// With -games, the rides of groups go into a game log that jannie's admin
// reads. docs/server.md has the protocol and the log.
package main

import (
	"context"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"waaier"
)

var version = "dev"

const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
	"connect-src 'self' wss: https://graph.mapillary.com https://api.panoramax.xyz; " +
	"img-src 'self' data: blob: https:; media-src 'self' blob: mediastream:; frame-src 'self'; " +
	"frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'none'"

// streetview.html alone loads Google's script, in a frame, and only for
// someone who chose Google's street view.
const cspGoogle = "default-src 'self'; script-src 'self' 'unsafe-eval' https://maps.googleapis.com https://*.gstatic.com; " +
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
	"connect-src https://*.googleapis.com https://*.google.com https://*.gstatic.com data: blob:; img-src https: data: blob:; worker-src blob:; frame-ancestors 'self'"

func main() {
	addr := flag.String("addr", "127.0.0.1:8111", "address to listen on")
	dir := flag.String("web", "", "serve the app from this folder instead of the one built in")
	health := flag.Bool("healthcheck", false, "ask the running server whether it is well")
	games := flag.String("games", "", "write the game log, of the rides of groups, into this folder")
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
		web, _ = fs.Sub(waaier.Web, "web")
	}
	h := newHub(fromEnv())
	h.games = newGameLog(*games)
	srv := &http.Server{Addr: *addr, Handler: routes(h, web), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
		<-stop
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		srv.Shutdown(ctx)
	}()
	log.Printf("waaier %s on http://%s", version, *addr)
	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
	h.games.close() // what is queued, written
}

// config is what the environment sets; everything is optional.
type config struct {
	StravaID, StravaSecret string   // STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET
	Mapillary              string   // MAPILLARY_TOKEN: street photos, a free token
	Google                 string   // GOOGLE_MAPS_KEY: Google Street View, for who picks it
	TurnURL, TurnSecret    string   // TURN_URL, TURN_SECRET: coturn's static-auth-secret
	Origins                []string // ORIGINS: other sites that may connect, comma-separated
	Endurain               string   // ENDURAIN_URL: the Endurain rides may be sent to
	IOSApp                 string   // IOS_APP_URL: where the iPhone app is offered, a TestFlight link
}

func fromEnv() config {
	c := config{
		StravaID: os.Getenv("STRAVA_CLIENT_ID"), StravaSecret: os.Getenv("STRAVA_CLIENT_SECRET"),
		Mapillary: os.Getenv("MAPILLARY_TOKEN"), Google: os.Getenv("GOOGLE_MAPS_KEY"),
		TurnURL: os.Getenv("TURN_URL"), TurnSecret: os.Getenv("TURN_SECRET"),
		Endurain: address(os.Getenv("ENDURAIN_URL")), IOSApp: address(os.Getenv("IOS_APP_URL")),
	}
	if os.Getenv("ENDURAIN_URL") != "" && c.Endurain == "" {
		log.Printf("ENDURAIN_URL is not an http(s) address; Endurain is off")
	}
	if o := os.Getenv("ORIGINS"); o != "" {
		c.Origins = strings.Split(o, ",")
	}
	return c
}

func routes(h *hub, web fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws", h.serveWS)
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"strava": h.cfg.StravaID != "" && h.cfg.StravaSecret != "", "mapillary": h.cfg.Mapillary, "google": h.cfg.Google, "endurain": h.cfg.Endurain, "ios": h.cfg.IOSApp, "version": version})
	})
	newStrava(h.cfg).routes(mux)
	(&endurain{base: h.cfg.Endurain}).routes(mux)
	files := http.FileServerFS(web)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		head := w.Header()
		head.Set("Content-Security-Policy", csp)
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
		// /ABCD is the app, at that room.
		if validCode(strings.ToUpper(strings.Trim(r.URL.Path, "/"))) {
			r.URL.Path = "/"
		}
		files.ServeHTTP(w, r)
	})
	return mux
}
