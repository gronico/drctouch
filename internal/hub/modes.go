package hub

import "sync"

// modeSwitch règle un automatisme pour tous les appareils. Éteindre attend la fin du geste en
// cours : les réglages sont donc faits un par un, dans une tâche à part, sans retenir la lecture
// des messages. Le dernier demandé l'emporte ; ceux qu'il a remplacés entre-temps sont sautés.
type modeSwitch struct {
	mu      sync.Mutex
	want    bool // dernier réglage demandé
	waiting bool // want n'est pas encore appliqué
	running bool // une tâche applique les réglages
}

// setMode demande un réglage. Appelé dans l'ordre des messages, il ne bloque pas.
func (h *Hub) setMode(name string, md Mode, on bool) {
	h.mu.Lock()
	s := h.switches[name]
	if s == nil {
		s = &modeSwitch{}
		h.switches[name] = s
	}
	h.mu.Unlock()

	s.mu.Lock()
	defer s.mu.Unlock()
	s.want, s.waiting = on, true
	if !s.running {
		s.running = true
		go s.apply(md.Set)
	}
}

// apply fait les réglages demandés jusqu'à ce qu'il n'en reste plus.
func (s *modeSwitch) apply(set func(on bool)) {
	for {
		s.mu.Lock()
		if !s.waiting {
			s.running = false
			s.mu.Unlock()
			return
		}
		on := s.want
		s.waiting = false
		s.mu.Unlock()
		set(on)
	}
}
