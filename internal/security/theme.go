package security

import (
	"errors"
	"slices"
)

// Theme est le réglage de couleurs d'un appareil, choisi dans le bandeau du bas
// de la page et gardé avec l'appareil dans devices.json.
type Theme struct {
	Choice   string `json:"choice"`   // « auto » ou un thème de Themes
	Fallback string `json:"fallback"` // thème par défaut (l'étoile), de Themes
	At       int64  `json:"at"`       // date du réglage, en ms, à l'horloge de l'appareil
}

// ThemeAuto suit la marque du vaisseau.
const ThemeAuto = "auto"

// Themes liste les thèmes de la page, comme THEMES dans skin-core.js
// (TestThemesMatchPage compare les deux).
var Themes = []string{"drctouch", "anvil", "aegis", "argo", "consolidated", "drake", "kruger", "mirai", "origin", "rsi",
	"banu", "gatac", "crusader", "misc", "esperia", "greycat", "aopoa", "vanduul", "tumbril"}

// ErrBadTheme : thème absent de la liste, ou réglage sans date.
var ErrBadTheme = errors.New("thème inconnu")

func (t Theme) valid() bool {
	return (t.Choice == ThemeAuto || slices.Contains(Themes, t.Choice)) && slices.Contains(Themes, t.Fallback) && t.At > 0
}

// SetTheme enregistre le thème d'un appareil, tout de suite sur le disque.
func (r *Registry) SetTheme(id string, t Theme) error {
	if !t.valid() {
		return ErrBadTheme
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	d, ok := r.devices[id]
	if !ok {
		return ErrBadToken
	}
	old := d.Theme
	if old != nil && *old == t {
		return nil
	}
	d.Theme = &t // remplacé, jamais modifié : les copies de Device le partagent
	if err := r.saveLocked(); err != nil {
		d.Theme = old
		return err
	}
	return nil
}

// themeOfLocked renvoie le thème du dernier appareil vu sous ce nom, nil sinon :
// un appareil appairé de nouveau (adresse du PC changée, navigateur vidé) le retrouve.
func (r *Registry) themeOfLocked(name string) *Theme {
	var last *Device
	for _, d := range r.devices {
		if d.Name == name && d.Theme != nil && (last == nil || d.LastSeen.After(last.LastSeen)) {
			last = d
		}
	}
	if last == nil {
		return nil
	}
	return last.Theme
}
