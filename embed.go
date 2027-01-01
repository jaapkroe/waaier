// Package indoortourist holds the web app, built into the server.
package indoortourist

import "embed"

// Web is the app as the browser gets it.
//
//go:embed all:web
var Web embed.FS
