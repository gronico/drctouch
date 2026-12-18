package state

import (
	"sync"
	"sync/atomic"
	"time"
)

// Snapshot est un état complet à un instant donné. Il n'est jamais modifié
// après sa publication : plusieurs lecteurs peuvent le lire sans verrou.
type Snapshot struct {
	Seq      uint64
	Values   Values
	TimeMs   int64
	Received time.Time
}

// Store garde le dernier état publié et diffuse les événements. Les lecteurs
// (une tâche par appareil connecté) ne bloquent jamais l'écrivain.
type Store struct {
	cur atomic.Pointer[Snapshot]

	mu   sync.Mutex
	subs map[chan Event]struct{}
}

// NewStore crée un état vide (Seq 0).
func NewStore() *Store {
	s := &Store{subs: map[chan Event]struct{}{}}
	s.cur.Store(&Snapshot{Values: Values{}})
	return s
}

// Current renvoie le dernier état publié.
func (s *Store) Current() *Snapshot { return s.cur.Load() }

// Publish remplace l'état courant et renvoie le nouvel instantané.
func (s *Store) Publish(v Values, timeMs int64) *Snapshot {
	prev := s.cur.Load()
	snap := &Snapshot{Seq: prev.Seq + 1, Values: v, TimeMs: timeMs, Received: time.Now()}
	s.cur.Store(snap)
	return snap
}

// Emit envoie un événement à tous les abonnés. Un abonné dont la file est
// pleine perd l'événement plutôt que de bloquer le jeu.
func (s *Store) Emit(ev Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for ch := range s.subs {
		select {
		case ch <- ev:
		default:
		}
	}
}

// Subscribe renvoie une file d'événements et la fonction qui la ferme.
func (s *Store) Subscribe(buffer int) (<-chan Event, func()) {
	ch := make(chan Event, buffer)
	s.mu.Lock()
	s.subs[ch] = struct{}{}
	s.mu.Unlock()
	return ch, func() {
		s.mu.Lock()
		if _, ok := s.subs[ch]; ok {
			delete(s.subs, ch)
			close(ch)
		}
		s.mu.Unlock()
	}
}
