package update

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNewer(t *testing.T) {
	for _, c := range []struct {
		current, tag string
		want         bool
	}{
		{"0.6.0-0e096b2", "v0.6.1", true},
		{"0.6.0-0e096b2-modifie", "v0.6.0", false},
		{"0.6.0", "v0.5.9", false},
		{"0.9.9", "v0.10.0", true},
		{"1.2", "v1.2.0", false},
		{"0.6.0", "v1.0", true},
		{"dev", "v0.1.0", true},
		{"0.6.0", "nightly", false},
		{"0.6.0", "", false},
	} {
		if got := Newer(c.current, c.tag); got != c.want {
			t.Errorf("Newer(%q, %q) = %v", c.current, c.tag, got)
		}
	}
}

// Lecture de la dernière release contre un faux GitHub.
func TestLatest(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("User-Agent") != "DRCTouch" {
			http.Error(w, "sans User-Agent", http.StatusForbidden)
			return
		}
		switch r.URL.Path {
		case "/ok":
			w.Write([]byte(`{"tag_name":"v0.7.0","html_url":"https://github.com/gronico/drctouch/releases/tag/v0.7.0","body":"…"}`))
		case "/illisible":
			w.Write([]byte(`{"tag_name":"nightly"}`))
		case "/erreur":
			http.Error(w, "limite atteinte", http.StatusForbidden)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	r, err := Latest(context.Background(), srv.URL+"/ok")
	if err != nil || r.Tag != "v0.7.0" || r.Page != "https://github.com/gronico/drctouch/releases/tag/v0.7.0" {
		t.Fatalf("release %+v, %v", r, err)
	}
	for _, path := range []string{"/absente", "/illisible", "/erreur"} {
		if _, err := Latest(context.Background(), srv.URL+path); err == nil {
			t.Errorf("%s : pas d'erreur", path)
		}
	}
}
