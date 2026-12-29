package web

import (
	"strings"
	"testing"
)

// Zone « Performances et serveur » de Diagnostic : perf-core.js sans DOM, puis perf.js après
// widgets.js, dont il complète la liste de cartes. Le titre des groupes laisse la main aux thèmes.
func TestPerfServed(t *testing.T) {
	order := " " + strings.Join(pageScripts(t), " ") + " "
	core, widgets, perf := strings.Index(order, " perf-core.js "), strings.Index(order, " widgets.js "), strings.Index(order, " perf.js ")
	if core < 0 || widgets < core || perf < widgets {
		t.Fatalf("ordre des scripts : %s", order)
	}
	if strings.Contains(pageFile(t, "perf-core.js"), "document.") {
		t.Error("perf-core.js doit rester sans DOM")
	}
	if !strings.Contains(pageFile(t, "style.css"), `.w:where([data-type="ship_stats"], [data-type="perf"]) .grp-title {`) {
		t.Error("titre des groupes : sans :where, sa couleur passerait devant celle des thèmes")
	}
}
