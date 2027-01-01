package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/coder/websocket"
)

// The pages of the two apps, and of ORIGINS, may ask /api and open the
// websocket; those of another site may not, and nothing but /api says so.
func TestTheAppsPagesMayAsk(t *testing.T) {
	t.Setenv("ORIGINS", "indoor-tourist.example.org, *.club.example,http://localhost:1234")
	s := httptest.NewServer(routes(newHub(fromEnv()), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
	defer s.Close()
	ask := func(method, path, origin string, more ...string) *http.Response {
		r, _ := http.NewRequest(method, s.URL+path, nil)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		for i := 0; i+1 < len(more); i += 2 {
			r.Header.Set(more[i], more[i+1])
		}
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res
	}
	for origin, want := range map[string]bool{
		"waaier://app": true, "https://appassets.androidplatform.net": true, "https://indoor-tourist.example.org": true, "https://a.club.example": true,
		"http://localhost:1234": true, "http://localhost:1235": false, "https://localhost:1234": false, "http://appassets.androidplatform.net": false,
		"waaier://else": false, "https://evil.example": false, "null": false, "": false,
	} {
		res := ask("GET", "/api/config", origin)
		if got := res.Header.Get("Access-Control-Allow-Origin"); res.StatusCode != 200 || (got == origin && got != "") != want || (got != "") != want {
			t.Errorf("GET of %q: %d, let in %q", origin, res.StatusCode, got)
		}
		if res.Header.Get("Access-Control-Allow-Credentials") != "" || !strings.Contains(strings.Join(res.Header.Values("Vary"), ","), "Origin") {
			t.Errorf("GET of %q: %v", origin, res.Header)
		}
		// Asked before a request with a rider's keys.
		res = ask("OPTIONS", "/api/endurain/check", origin, "Access-Control-Request-Method", "GET", "Access-Control-Request-Headers", "x-api-key,x-endurain")
		if ok := res.StatusCode == 204 && strings.Contains(res.Header.Get("Access-Control-Allow-Headers"), "X-Endurain") && strings.Contains(res.Header.Get("Access-Control-Allow-Methods"), "PUT"); ok != want {
			t.Errorf("the question of %q: %d %v", origin, res.StatusCode, res.Header)
		}
		h := http.Header{}
		if origin != "" {
			h.Set("Origin", origin)
		}
		c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", &websocket.DialOptions{HTTPHeader: h})
		if err == nil {
			c.CloseNow()
		}
		if (err == nil) != (want || origin == "") {
			t.Errorf("the websocket of %q: %v", origin, err)
		}
	}
	// A refusal says when to try again to the app too, and the page itself is nobody else's.
	if res := ask("GET", "/api/intervals/check", "waaier://app"); res.StatusCode != 401 || res.Header.Get("Access-Control-Allow-Origin") != "waaier://app" ||
		res.Header.Get("Access-Control-Expose-Headers") != "Retry-After" {
		t.Errorf("a refusal: %d %v", res.StatusCode, res.Header)
	}
	if res := ask("GET", "/", "waaier://app"); res.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Error("the page is not the apps'")
	}
}

// GET /api/config says where this server's privacy statement and contact page
// are; what is no web address is left out.
func TestThePagesOfTheServer(t *testing.T) {
	t.Setenv("PRIVACY_URL", " https://example.org/pages/privacy.html ")
	t.Setenv("SUPPORT_URL", "javascript:alert(1)")
	s := httptest.NewServer(routes(newHub(fromEnv()), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
	defer s.Close()
	res, err := http.Get(s.URL + "/api/config")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var c struct{ Privacy, Support string }
	json.NewDecoder(res.Body).Decode(&c)
	if c.Privacy != "https://example.org/pages/privacy.html" || c.Support != "" {
		t.Errorf("%+v", c)
	}
}

// GET /api/config says where the apps are and which is the oldest that
// still works: the one built now is not older.
func TestTheOldestApp(t *testing.T) {
	t.Setenv("ANDROID_APP_URL", "https://example.org/indoor-tourist.apk")
	s := httptest.NewServer(routes(newHub(fromEnv()), fstest.MapFS{"index.html": {Data: []byte("the app")}}))
	defer s.Close()
	res, _ := http.Get(s.URL + "/api/config")
	var c struct{ App, Android string }
	json.NewDecoder(res.Body).Decode(&c)
	b, _ := os.ReadFile("../app/version.txt")
	var major, minor, m, n int
	fmt.Sscanf(string(b), "%d.%d", &major, &minor)
	fmt.Sscanf(oldestApp, "%d.%d", &m, &n)
	if c.App != oldestApp || c.Android != "https://example.org/indoor-tourist.apk" || major == 0 || major < m || major == m && minor < n {
		t.Errorf("%+v, app/version.txt %q", c, b)
	}
}
