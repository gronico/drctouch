package hub

import (
	"testing"

	"drctouch/internal/state"
)

// La mémoire du jeu n'est mesurée et envoyée qu'à la page Diagnostic, à son
// ouverture puis à chaque changement.
func TestMemoryOnDiagOnly(t *testing.T) {
	n, asked := uint64(0), 0
	r := newRecorder(Options{Link: func() (string, string) { return "", "" }, GameMemory: func() uint64 { asked++; return n }})
	r.publish(state.Values{"a": 1.0})
	const page = `{"seq":1,"t":"state","time_ms":7,"values":{"a":1}}`
	r.want(t, "avant l'abonnement")
	r.subscribe("deck", "a")
	r.want(t, "autre page", page)
	if asked != 0 {
		t.Fatalf("mesurée %d fois hors de Diagnostic", asked)
	}
	r.subscribe(DiagPage, "a")
	r.want(t, "ouverture, mémoire inconnue", page, `{"game":0,"t":"memory"}`)
	r.want(t, "rien de nouveau")
	n = 12345
	r.want(t, "changement", `{"game":12345,"t":"memory"}`)
	r.subscribe("deck", "a")
	r.want(t, "page quittée", page)
	r.subscribe(DiagPage, "a")
	r.want(t, "retour", page, `{"game":12345,"t":"memory"}`)
}
