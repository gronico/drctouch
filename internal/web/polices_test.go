package web

import (
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

// Polices des thèmes : chaque fichier nommé par polices.css est dans l'exe, servi avec son type et sa licence OFL,
// aucun fichier ne traîne, et rien ne vient d'Internet.
func TestThemeFontsServed(t *testing.T) {
	s, _ := newServer(t)
	css, err := staticFS.ReadFile("static/polices.css")
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(css), "@font-face"); n != 17 {
		t.Errorf("%d polices déclarées, 17 attendues", n)
	}
	used := map[string]bool{}
	for _, m := range regexp.MustCompile(`url\("([^"]*)"\)`).FindAllStringSubmatch(string(css), -1) {
		name, ok := strings.CutPrefix(m[1], "/polices/")
		if !ok {
			t.Errorf("police hors de DRCTouch : %s", m[1])
			continue
		}
		used[name] = true
		w := req(s.HTTPSHandler(), "GET", m[1], "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || w.Header().Get("Content-Type") != "font/woff2" || !strings.HasPrefix(w.Body.String(), "wOF2") {
			t.Errorf("%s : %d %q", m[1], w.Code, w.Header().Get("Content-Type"))
		}
		family := regexp.MustCompile(`-\d+(-italic)?\.woff2$`).ReplaceAllString(name, "")
		lic, err := staticFS.ReadFile("static/polices/" + family + "-LICENSE.txt")
		if err != nil || !strings.Contains(string(lic), "SIL OPEN FONT LICENSE") {
			t.Errorf("licence de %s : %v", family, err)
		}
	}
	files, err := fs.Glob(staticFS, "static/polices/*.woff2")
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		if name := strings.TrimPrefix(f, "static/polices/"); !used[name] {
			t.Errorf("police sans @font-face : %s", name)
		}
	}
	if len(files) != len(used) {
		t.Errorf("%d fichiers, %d utilisés", len(files), len(used))
	}
	if b, _ := staticFS.ReadFile("static/index.html"); !strings.Contains(string(b), `href="/polices.css"`) {
		t.Error("index.html doit charger polices.css")
	}
}
