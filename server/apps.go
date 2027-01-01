package main

import (
	"net/http"
	"net/url"
	"path"
	"strings"
)

// The apps for phones and tablets (docs/apps.md) have the web app in them:
// their pages come from the app, not from this server, so the browser in
// them asks each time whether this server lets them in (CORS). It does, for
// /api and the websocket; and so for the sites of ORIGINS, which serve the
// app from another address. There are no cookies here, so nobody's page can
// do more than any program can that asks this server.

// appOrigins: where the apps' own pages come from: on an iPhone the scheme
// of ios/IndoorTourist/SiteFiles.swift, on Android the address WebViewAssetLoader
// keeps for what is in an app, which is on no network.
var appOrigins = []string{"waaier://app", "https://appassets.androidplatform.net"}

// oldestApp is the oldest app (app/version.txt) that still works with this
// server; an older one says so and rides alone. An app stays as it was made
// while the server moves on: raise both with a change an older one cannot
// follow.
const oldestApp = "1.2"

// lets: a page of this origin may ask, by ORIGINS and the apps: matched as
// the websocket matches them, by the host, or with the scheme when it has one.
func (c config) lets(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	for _, o := range c.origins() {
		at := u.Host
		if strings.Contains(o, "://") {
			at = u.Scheme + "://" + u.Host
		}
		if ok, _ := path.Match(strings.ToLower(o), strings.ToLower(at)); ok {
			return true
		}
	}
	return false
}

func (c config) origins() []string {
	return append(appOrigins[:len(appOrigins):len(appOrigins)], c.Origins...)
}

// cors answers the browser's question for /api, and lets the app read when
// to try again (Retry-After).
func cors(c config, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		h := w.Header()
		h.Add("Vary", "Origin")
		if o := r.Header.Get("Origin"); o != "" && c.lets(o) {
			h.Set("Access-Control-Allow-Origin", o)
			h.Set("Access-Control-Expose-Headers", "Retry-After")
			if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
				h.Set("Access-Control-Allow-Methods", "GET, POST, PUT")
				h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-API-Key, X-Athlete, X-Endurain")
				h.Set("Access-Control-Max-Age", "86400")
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
