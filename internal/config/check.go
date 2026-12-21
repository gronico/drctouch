package config

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"slices"
)

// DefaultState dit ce que DRCTouch fera, au démarrage, d'un fichier par défaut
// déjà présent dans le dossier de données (voir installDefault).
type DefaultState int

const (
	// DefaultMissing : absent, il sera écrit au démarrage.
	DefaultMissing DefaultState = iota
	// DefaultCurrent : identique à la version intégrée.
	DefaultCurrent
	// DefaultPrevious : ancienne version par défaut connue, remplacée au démarrage.
	DefaultPrevious
	// DefaultModified : inconnu ou modifié à la main, jamais remplacé.
	DefaultModified
)

// DefaultStatus est le résultat de CheckDefault.
type DefaultStatus struct {
	Path  string
	State DefaultState
	// Sum est l'empreinte SHA-256 du fichier présent (vide s'il est absent).
	Sum string
	// Glyphs compte les icônes ("glyph") du fichier présent ; utile pour deck.json.
	Glyphs int
}

// CheckDefault classe le fichier par défaut name du dossier dir, sans jamais
// le modifier : c'est le même classement que installDefault.
func CheckDefault(dir, name string) (DefaultStatus, error) {
	st := DefaultStatus{Path: filepath.Join(dir, name)}
	have, err := os.ReadFile(st.Path)
	if errors.Is(err, os.ErrNotExist) {
		return st, nil
	}
	if err != nil {
		return st, err
	}
	sum := sha256.Sum256(have)
	st.Sum = hex.EncodeToString(sum[:])
	st.Glyphs = bytes.Count(have, []byte(`"glyph"`))
	want, _ := defaults.ReadFile("defaults/" + name)
	switch {
	case bytes.Equal(have, want):
		st.State = DefaultCurrent
	case slices.Contains(previousDefaults[name], st.Sum):
		st.State = DefaultPrevious
	default:
		st.State = DefaultModified
	}
	return st, nil
}

// DataDirNoMigrate renvoie le dossier de données comme DefaultDir, mais sans
// renommer l'ancien dossier GroTouch : pour un contrôle en lecture seule.
func DataDirNoMigrate() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, "DRCTouch")
	old := filepath.Join(base, "GroTouch")
	if _, err := os.Stat(dir); err != nil {
		if fi, err := os.Stat(old); err == nil && fi.IsDir() {
			return old, nil // sera renommé en DRCTouch au démarrage
		}
	}
	return dir, nil
}
