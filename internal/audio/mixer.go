package audio

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"
)

// Options règle le mélangeur.
type Options struct {
	// Refresh : relecture complète du son (applications, volumes), 500 ms par défaut.
	Refresh time.Duration
	// LevelsEvery : lecture des niveaux tant qu'une page Son est ouverte, 100 ms par défaut.
	LevelsEvery time.Duration
	// Priority renvoie les applications mises en premier (noms d'exe) ;
	// DefaultPriority si nil.
	Priority func() []string
	// Media lit et pilote les lecteurs (Spotify, navigateurs…) ; nil = sans.
	Media  MediaBackend
	Logger *slog.Logger
}

// Mixer relit le son du PC, publie l'état pour les pages Son et applique
// leurs commandes. Tout passe par sa tâche Run : les commandes sont mises en
// file et regroupées (en faisant glisser un curseur, seule la dernière
// valeur compte), puis le son est relu aussitôt.
type Mixer struct {
	b   Backend
	opt Options

	mu      sync.Mutex
	version uint64
	state   json.RawMessage
	groups  map[string]group
	levels  json.RawMessage
	pending map[string]Command
	order   []string // ordre d'arrivée des commandes en attente

	// Lecteurs, remplis par runMedia (voir media_mixer.go) :
	players    []Player
	covers     map[string]cover  // par Player.Key
	appPlayers map[string]Player // par application
	mediaQueue []Command
	mediaWake  chan struct{}
	mediaErr   string // dernière erreur notée ; seulement sur la tâche runMedia

	watchers atomic.Int32
	wake     chan struct{}

	iconMu sync.Mutex
	icons  map[string][]byte // par chemin d'exe ; nil = pas d'icône
}

// NewMixer crée un mélangeur. b peut être nil : le son est alors indisponible.
func NewMixer(b Backend, opt Options) *Mixer {
	if opt.Refresh <= 0 {
		opt.Refresh = 500 * time.Millisecond
	}
	if opt.LevelsEvery <= 0 {
		opt.LevelsEvery = 100 * time.Millisecond
	}
	if opt.Priority == nil {
		opt.Priority = func() []string { return DefaultPriority }
	}
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	m := &Mixer{b: b, opt: opt, pending: map[string]Command{}, wake: make(chan struct{}, 1), mediaWake: make(chan struct{}, 1), icons: map[string][]byte{}}
	msg := "Lecture du son…"
	if b == nil {
		msg = ErrUnavailable.Error()
	}
	m.publish(State{Error: msg, Outputs: []Endpoint{}, Apps: []App{}}, nil)
	return m
}

// Snapshot renvoie l'état courant (JSON) et son numéro de version, qui
// change à chaque modification.
func (m *Mixer) Snapshot() (uint64, json.RawMessage) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.version, m.state
}

// Levels renvoie les derniers niveaux (JSON), nil si aucun.
func (m *Mixer) Levels() json.RawMessage {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.levels
}

// Watch signale qu'une page Son est ouverte : les niveaux sont lus tant
// qu'au moins une page regarde. stop arrête la lecture pour cette page.
func (m *Mixer) Watch() (stop func()) {
	m.watchers.Add(1)
	m.poke()
	m.pokeMedia()
	var once sync.Once
	return func() { once.Do(func() { m.watchers.Add(-1) }) }
}

// Apply met une commande de la page en file. Elle ne bloque pas ; seule une
// commande invalide renvoie une erreur.
func (m *Mixer) Apply(raw []byte) error {
	c, err := ParseCommand(raw)
	if err != nil {
		return err
	}
	if m.b == nil {
		return ErrUnavailable
	}
	if c.Op == "media" {
		return m.queueMedia(c)
	}
	m.mu.Lock()
	k := c.slot()
	if _, ok := m.pending[k]; !ok {
		m.order = append(m.order, k)
	}
	m.pending[k] = c
	m.mu.Unlock()
	m.poke()
	return nil
}

func (m *Mixer) poke() {
	select {
	case m.wake <- struct{}{}:
	default:
	}
}

// Run relit le son et applique les commandes jusqu'à l'annulation de ctx.
func (m *Mixer) Run(ctx context.Context) {
	if m.b == nil {
		<-ctx.Done()
		return
	}
	defer m.b.Close()
	if m.opt.Media != nil {
		done := make(chan struct{})
		go func() { defer close(done); m.runMedia(ctx) }()
		defer func() { <-done }()
	}
	m.refresh()
	full := time.NewTicker(m.opt.Refresh)
	defer full.Stop()
	lv := time.NewTicker(m.opt.LevelsEvery)
	defer lv.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-m.wake:
			m.applyPending()
			m.refresh() // réglage appliqué, page ouverte ou lecteur changé
			if m.watchers.Load() > 0 {
				m.readLevels()
			}
		case <-full.C:
			m.refresh()
		case <-lv.C:
			if m.watchers.Load() > 0 {
				m.readLevels()
			} else {
				m.mu.Lock()
				m.levels = nil
				m.mu.Unlock()
			}
		}
	}
}

// applyPending applique les commandes en attente, dans leur ordre d'arrivée.
func (m *Mixer) applyPending() bool {
	m.mu.Lock()
	cmds := make([]Command, 0, len(m.order))
	for _, k := range m.order {
		cmds = append(cmds, m.pending[k])
	}
	m.pending = map[string]Command{}
	m.order = nil
	groups := m.groups
	m.mu.Unlock()
	for _, c := range cmds {
		if err := m.do(c, groups); err != nil {
			m.opt.Logger.Warn("réglage du son refusé", "commande", c.Op, "cible", c.Target, "application", c.App, "erreur", err)
		}
	}
	return len(cmds) > 0
}

func (m *Mixer) do(c Command, groups map[string]group) error {
	var vol *float64
	var mute *bool
	switch c.Op {
	case "volume":
		v := c.Value
		vol = &v
	case "mute":
		on := c.On
		mute = &on
	case "device":
		m.opt.Logger.Info("sortie audio par défaut changée", "sortie", c.Device)
		return m.b.SetDefaultOutput(c.Device)
	}
	switch c.Target {
	case "output":
		return m.b.SetEndpoint(Output, vol, mute)
	case "input":
		return m.b.SetEndpoint(Input, vol, mute)
	}
	g, ok := groups[c.App]
	if !ok {
		return errors.New("application inconnue (fermée ?)")
	}
	return m.b.SetSessions(g.keys, vol, mute)
}

func (m *Mixer) refresh() {
	raw, err := m.b.Read()
	if err != nil {
		m.publish(State{Error: err.Error(), Outputs: []Endpoint{}, Apps: []App{}}, nil)
		return
	}
	st, groups := Build(raw, m.opt.Priority())
	m.attachPlayers(&st)
	m.publish(st, groups)
}

// publish remplace l'état ; la version ne change que si l'état change.
func (m *Mixer) publish(st State, groups map[string]group) {
	b, err := json.Marshal(st)
	if err != nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.groups = groups
	if bytes.Equal(b, m.state) {
		return
	}
	m.state = b
	m.version++
}

func (m *Mixer) readLevels() {
	p, err := m.b.Peaks()
	m.mu.Lock()
	defer m.mu.Unlock()
	if err != nil {
		m.levels = nil
		return
	}
	b, err := json.Marshal(AppLevels(p, m.groups))
	if err == nil {
		m.levels = b
	}
}

// Icon renvoie l'icône PNG d'une application du mélangeur. Elle est lue une
// fois par exe puis gardée.
func (m *Mixer) Icon(id string) ([]byte, error) {
	if m.b == nil {
		return nil, ErrUnavailable
	}
	m.mu.Lock()
	g, ok := m.groups[id]
	m.mu.Unlock()
	if !ok || g.exe == "" {
		return nil, errors.New("pas d'icône pour cette application")
	}
	m.iconMu.Lock()
	png, done := m.icons[g.exe]
	m.iconMu.Unlock()
	if done {
		if png == nil {
			return nil, errors.New("pas d'icône pour cette application")
		}
		return png, nil
	}
	png, err := m.b.Icon(g.exe)
	m.iconMu.Lock()
	if len(m.icons) > 500 { // garde-fou : on ne garde pas tout indéfiniment
		m.icons = map[string][]byte{}
	}
	m.icons[g.exe] = png
	m.iconMu.Unlock()
	if err != nil || png == nil {
		return nil, errors.New("pas d'icône pour cette application")
	}
	return png, nil
}
