package web

import (
	"strings"
	"testing"
)

// La carte Vaisseau garde son canvas d'un vaisseau à l'autre : la vue 3D en
// cours s'arrête dès que le vaisseau change, et avant d'en ouvrir une autre
// (l'arrêt lui-même est vérifié par tests/vaisseau).
func TestShipChangeStopsHolo(t *testing.T) {
	_, ship, ok := strings.Cut(pageFile(t, "ship.js"), "function makeShip(w) {")
	if !ok {
		t.Fatal("ship.js : carte Vaisseau absente")
	}
	ship, _, _ = strings.Cut(ship, "\n}\n")
	if !strings.Contains(ship, "stopHolo();\n        stopHolo = holoView(canvas, mesh);") {
		t.Error("ship.js : la vue précédente doit être arrêtée avant d'en ouvrir une autre")
	}
	_, update, _ := strings.Cut(ship, "if (c === cls) return;")
	stop, load := strings.Index(update, "stopHolo();"), strings.Index(update, "tryModel(c, name, my, 0);")
	if stop < 0 || load < stop {
		t.Error("ship.js : un changement de vaisseau doit arrêter la vue 3D avant de chercher le nouveau modèle")
	}
}
