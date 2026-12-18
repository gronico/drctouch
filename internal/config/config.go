// Package config lit et écrit la configuration de GroTouch dans son dossier
// de données (%APPDATA%\GroTouch sous Windows) : réglages, boutons, pages.
package config

import (
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"grotouch/internal/actions"
	"grotouch/internal/secret"
)

//go:embed defaults/*.json
var defaults embed.FS

// Settings est le contenu de config.json.
type Settings struct {
	GameAddress string `json:"game_address"`
	// Channel est le canal du jeu dont on lit la phrase secrète : PTU ou LIVE.
	Channel string `json:"channel"`
	// StarCitizenDir est le dossier d'installation ; vide = détection.
	StarCitizenDir string `json:"star_citizen_dir,omitempty"`
	HTTPSPort      int    `json:"https_port"`
	SetupPort      int    `json:"setup_port"`
	IntervalMs     int    `json:"interval_ms"`
	// RequireForeground : les touches ne partent que si le jeu est au premier plan.
	RequireForeground bool `json:"require_foreground"`
	// PassphraseSealed est la phrase secrète saisie à la main, chiffrée (DPAPI).
	PassphraseSealed string `json:"passphrase_sealed,omitempty"`
}

// Defaults renvoie les réglages par défaut.
func Defaults() Settings {
	return Settings{
		GameAddress:       "127.0.0.1:2942",
		Channel:           "LIVE",
		HTTPSPort:         8443,
		SetupPort:         8080,
		IntervalMs:        100,
		RequireForeground: true,
	}
}

// Layout est le contenu de layout.json : les pages et leurs widgets. Le
// serveur ne l'interprète pas, il le transmet tel quel à la page web.
type Layout = json.RawMessage

// Store donne accès aux fichiers du dossier de données.
type Store struct {
	Dir string
	box secret.Box

	mu       sync.Mutex
	settings Settings
}

// DefaultDir renvoie %APPDATA%\GroTouch (ou ~/.config/GroTouch).
func DefaultDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "GroTouch"), nil
}

// Open prépare le dossier et y copie les fichiers par défaut manquants.
func Open(dir string, box secret.Box) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{Dir: dir, box: box, settings: Defaults()}
	for _, name := range []string{"actions.json", "layout.json"} {
		p := filepath.Join(dir, name)
		if _, err := os.Stat(p); errors.Is(err, os.ErrNotExist) {
			b, _ := defaults.ReadFile("defaults/" + name)
			if err := os.WriteFile(p, b, 0o644); err != nil {
				return nil, err
			}
		}
	}
	p := filepath.Join(dir, "config.json")
	b, err := os.ReadFile(p)
	switch {
	case errors.Is(err, os.ErrNotExist):
		if err := s.save(); err != nil {
			return nil, err
		}
	case err != nil:
		return nil, err
	default:
		if err := json.Unmarshal(b, &s.settings); err != nil {
			return nil, fmt.Errorf("config.json illisible : %w", err)
		}
	}
	return s, nil
}

// Settings renvoie une copie des réglages.
func (s *Store) Settings() Settings {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.settings
}

// Update modifie les réglages et les enregistre.
func (s *Store) Update(f func(*Settings)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(&s.settings)
	return s.save()
}

func (s *Store) save() error {
	b, err := json.MarshalIndent(s.settings, "", "  ")
	if err != nil {
		return err
	}
	p := filepath.Join(s.Dir, "config.json")
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

// SetPassphrase enregistre une phrase secrète saisie à la main (chiffrée).
// Une chaîne vide revient à la détection automatique.
func (s *Store) SetPassphrase(p string) error {
	sealed := ""
	if p != "" {
		b, err := s.box.Seal([]byte(p))
		if err != nil {
			return err
		}
		sealed = base64.StdEncoding.EncodeToString(b)
	}
	return s.Update(func(st *Settings) { st.PassphraseSealed = sealed })
}

// Passphrase renvoie la phrase secrète du jeu et d'où elle vient : saisie à
// la main, sinon lue dans le profil Star Citizen (attributes.xml).
func (s *Store) Passphrase() (string, string) {
	st := s.Settings()
	if st.PassphraseSealed != "" {
		if b, err := base64.StdEncoding.DecodeString(st.PassphraseSealed); err == nil {
			if p, err := s.box.Open(b); err == nil {
				return string(p), "saisie"
			}
		}
	}
	for _, root := range StarCitizenDirs(st.StarCitizenDir) {
		if p, err := ReadProfilePassphrase(root, st.Channel); err == nil && p != "" {
			return p, "profil " + st.Channel
		}
	}
	return "", ""
}

// Buttons lit actions.json.
func (s *Store) Buttons() (map[string]*actions.Button, error) {
	b, err := os.ReadFile(filepath.Join(s.Dir, "actions.json"))
	if err != nil {
		return nil, err
	}
	var f struct {
		Buttons map[string]*actions.Button `json:"buttons"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("actions.json illisible : %w", err)
	}
	return f.Buttons, nil
}

// Layout lit layout.json.
func (s *Store) Layout() (Layout, error) {
	b, err := os.ReadFile(filepath.Join(s.Dir, "layout.json"))
	if err != nil {
		return nil, err
	}
	if !json.Valid(b) {
		return nil, errors.New("layout.json n'est pas du JSON valide")
	}
	return b, nil
}

// SchemaDir est le dossier où déposer un schéma .proto plus récent.
func (s *Store) SchemaDir() string { return filepath.Join(s.Dir, "proto") }
