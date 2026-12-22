// Package logbuf garde en mémoire les dernières lignes du journal, pour la
// fenêtre « Logs » de l'icône de notification : DRCTouch.exe n'a plus de
// console, la fenêtre relit ce tampon et se met à jour à chaque ligne.
package logbuf

import (
	"bytes"
	"strings"
	"sync"
)

// DefaultLines est le nombre de lignes gardées par défaut.
const DefaultLines = 2000

// Buffer est un tampon circulaire de lignes, utilisable comme io.Writer par
// le journal (slog). Chaque ligne reçoit un numéro croissant : un lecteur
// demande les lignes à partir du numéro qu'il a déjà vu.
type Buffer struct {
	mu      sync.Mutex
	lines   []string // tampon circulaire, len(lines) == capacité
	next    uint64   // numéro de la prochaine ligne
	partial []byte   // fin d'écriture sans retour à la ligne
	subs    map[int]func()
	subID   int
}

// New crée un tampon de n lignes (DefaultLines si n <= 0).
func New(n int) *Buffer {
	if n <= 0 {
		n = DefaultLines
	}
	return &Buffer{lines: make([]string, n), subs: map[int]func(){}}
}

// Write ajoute du texte ; seules les lignes terminées par "\n" sont gardées,
// la fin attend l'écriture suivante. Ne renvoie jamais d'erreur.
func (b *Buffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	added := false
	data := append(b.partial, p...)
	for {
		i := bytes.IndexByte(data, '\n')
		if i < 0 {
			break
		}
		line := strings.TrimRight(string(data[:i]), "\r")
		b.lines[b.next%uint64(len(b.lines))] = line
		b.next++
		added = true
		data = data[i+1:]
	}
	b.partial = append([]byte(nil), data...)
	var subs []func()
	if added {
		for _, f := range b.subs {
			subs = append(subs, f)
		}
	}
	b.mu.Unlock()
	for _, f := range subs {
		f()
	}
	return len(p), nil
}

// Since renvoie les lignes de numéro >= from, le numéro à demander la fois
// suivante, et reset = true si des lignes demandées ont déjà été écrasées
// (le lecteur doit alors tout remplacer par lines, qui reprend au début du
// tampon).
func (b *Buffer) Since(from uint64) (lines []string, next uint64, reset bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	n := uint64(len(b.lines))
	first := uint64(0)
	if b.next > n {
		first = b.next - n
	}
	if from > b.next {
		from = b.next
		reset = true
	}
	if from < first {
		from = first
		reset = true
	}
	for i := from; i < b.next; i++ {
		lines = append(lines, b.lines[i%n])
	}
	return lines, b.next, reset
}

// Snapshot renvoie toutes les lignes gardées, de la plus ancienne à la plus récente.
func (b *Buffer) Snapshot() []string {
	l, _, _ := b.Since(0)
	return l
}

// Subscribe appelle f après chaque écriture qui ajoute au moins une ligne
// (hors verrou ; f doit être rapide et ne pas écrire dans le journal).
// La fonction renvoyée désabonne.
func (b *Buffer) Subscribe(f func()) (cancel func()) {
	b.mu.Lock()
	id := b.subID
	b.subID++
	b.subs[id] = f
	b.mu.Unlock()
	return func() {
		b.mu.Lock()
		delete(b.subs, id)
		b.mu.Unlock()
	}
}
