package web

import (
	"strings"
	"testing"
)

// Ancien nom (GroTouch) : ancien-nom.js est servi et chargé avant tout autre
// script, pour que app.js et deck.js lisent déjà les clés "drctouch.*".
func TestOldNameStorageMigrationServed(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	tag := "<" + `script src="/`
	an := strings.Index(page, tag+`ancien-nom.js"`)
	first := strings.Index(page, tag)
	if an < 0 || an != first {
		t.Fatalf("ancien-nom.js doit être le premier script : %d, %d", an, first)
	}
	w := req(h, "GET", "/ancien-nom.js", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("ancien-nom.js : %d %s", w.Code, w.Header().Get("Content-Type"))
	}
	js := w.Body.String()
	for _, want := range []string{`"grotouch."`, `"drctouch."`, "migrateStorage(root.localStorage)", "migrateStorage(root.sessionStorage)"} {
		if !strings.Contains(js, want) {
			t.Errorf("ancien-nom.js : %s absent", want)
		}
	}
	if strings.Contains(js, "innerHTML") || strings.Contains(js, "document.") {
		t.Error("ancien-nom.js doit rester sans DOM")
	}
}
