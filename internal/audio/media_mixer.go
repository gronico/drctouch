package audio

import (
	"context"
	"errors"
	"maps"
	"slices"
	"time"
)

// Lecteurs dans le mélangeur : lus et pilotés par leur propre tâche
// (runMedia), seulement tant qu'une page Son est ouverte. Un lecteur qui
// tarde à répondre ne retient ni les volumes ni les vumètres.

// maxMediaQueue borne les appuis en attente si un lecteur ne répond plus.
const maxMediaQueue = 20

// mediaSettle : délai avant de relire un lecteur après un appui, le temps
// qu'il change de morceau.
const mediaSettle = 150 * time.Millisecond

func (m *Mixer) queueMedia(c Command) error {
	if m.opt.Media == nil {
		return ErrNoMedia
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.mediaQueue) >= maxMediaQueue {
		return errors.New("le lecteur ne répond pas")
	}
	// Pas de regroupement : deux appuis sur « suivant » passent deux morceaux.
	m.mediaQueue = append(m.mediaQueue, c)
	m.pokeMedia()
	return nil
}

func (m *Mixer) pokeMedia() {
	select {
	case m.mediaWake <- struct{}{}:
	default:
	}
}

// runMedia lit les lecteurs et leur envoie les appuis jusqu'à l'annulation de ctx.
func (m *Mixer) runMedia(ctx context.Context) {
	defer m.opt.Media.Close()
	tick := time.NewTicker(m.opt.Refresh)
	defer tick.Stop()
	for {
		var settle <-chan time.Time
		select {
		case <-ctx.Done():
			return
		case <-m.mediaWake:
			if m.applyMedia() {
				settle = time.After(mediaSettle)
			}
		case <-tick.C:
		}
		if settle != nil {
			select {
			case <-ctx.Done():
				return
			case <-settle:
			}
		}
		m.refreshMedia()
	}
}

// applyMedia envoie les appuis en attente, dans l'ordre.
func (m *Mixer) applyMedia() bool {
	m.mu.Lock()
	cmds := m.mediaQueue
	m.mediaQueue = nil
	current := m.appPlayers
	m.mu.Unlock()
	for _, c := range cmds {
		p, ok := current[c.App]
		err := errors.New("aucun lecteur pour cette application (fermée ?)")
		if ok {
			err = m.opt.Media.Control(p.Key, c.Action)
		}
		if err != nil {
			m.opt.Logger.Warn("action du lecteur refusée", "action", c.Action, "application", c.App, "erreur", err)
		}
	}
	return len(cmds) > 0
}

// refreshMedia relit les lecteurs et leurs pochettes ; sans page Son ouverte,
// il les oublie.
func (m *Mixer) refreshMedia() {
	var players []Player
	if m.watchers.Load() > 0 {
		var err error
		players, err = m.opt.Media.Players()
		if err != nil {
			if text := err.Error(); text != m.mediaErr { // une fois, pas deux fois par seconde
				m.mediaErr = text
				m.opt.Logger.Warn("lecteurs multimédias illisibles", "erreur", err)
			}
			players = nil
		} else {
			m.mediaErr = ""
		}
	}
	m.mu.Lock()
	old := m.covers
	m.mu.Unlock()
	covers := make(map[string]cover, len(players))
	for _, p := range players {
		covers[p.Key] = m.readCover(p, old[p.Key])
	}
	m.mu.Lock()
	changed := !slices.Equal(players, m.players) || !maps.EqualFunc(covers, m.covers, func(a, b cover) bool { return a.hash == b.hash })
	m.players, m.covers = players, covers
	m.mu.Unlock()
	if changed {
		m.poke()
	}
}

func (m *Mixer) readCover(p Player, c cover) cover {
	if c.track != p.track() {
		c = cover{track: p.track()}
	}
	if c.reads >= coverReads {
		return c
	}
	c.reads++
	if data, err := m.opt.Media.Cover(p.Key); err == nil {
		c.set(data)
	}
	return c
}

// attachPlayers pose les lecteurs sur les lignes de leurs applications.
func (m *Mixer) attachPlayers(st *State) {
	ids := make([]string, len(st.Apps))
	for i, a := range st.Apps {
		ids[i] = a.ID
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.appPlayers = assignPlayers(m.players, ids)
	for i := range st.Apps {
		if p, ok := m.appPlayers[st.Apps[i].ID]; ok {
			st.Apps[i].Media = p.media(m.covers[p.Key].hash)
		}
	}
}

// Cover renvoie la pochette du morceau en cours d'une application.
func (m *Mixer) Cover(id string) ([]byte, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.appPlayers[id]
	if c := m.covers[p.Key]; ok && c.data != nil {
		return c.data, nil
	}
	return nil, errors.New("pas de pochette pour cette application")
}
