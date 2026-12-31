// Package gamemem donne la mémoire vive occupée par Star Citizen, pour la page
// Diagnostic. Le chiffre vient de la liste des processus de Windows : le
// processus du jeu n'est jamais ouvert, et sa mémoire jamais lue.
package gamemem

import (
	"sync"
	"time"
)

// Every est le temps entre deux mesures, quel que soit le nombre d'appareils.
const Every = 5 * time.Second

// Reader mesure la mémoire du jeu à la demande et garde le dernier résultat.
type Reader struct {
	read func() uint64
	now  func() time.Time

	mu    sync.Mutex
	taken bool
	at    time.Time
	bytes uint64
}

// New lit la mémoire du vrai jeu.
func New() *Reader { return &Reader{read: workingSet, now: time.Now} }

// Fixed renvoie toujours la même valeur (faux jeu, captures de la documentation).
func Fixed(n uint64) *Reader { return &Reader{read: func() uint64 { return n }, now: time.Now} }

// Bytes renvoie la mémoire du jeu en octets, 0 si elle est inconnue : jeu
// absent, refus de Windows, autre système.
func (r *Reader) Bytes() uint64 {
	r.mu.Lock()
	defer r.mu.Unlock()
	if now := r.now(); !r.taken || now.Sub(r.at) >= Every {
		r.bytes, r.at, r.taken = r.read(), now, true
	}
	return r.bytes
}
