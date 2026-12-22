package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// prefsFile garde les réglages du menu de l'icône dans le dossier de données.
const prefsFile = "icone.json"

// prefs : réglages du menu de l'icône qui survivent à un redémarrage.
type prefs struct {
	// NotifyGame : notification à la connexion et à la déconnexion du jeu
	// (coupée par défaut).
	NotifyGame bool `json:"notify_game"`
}

// loadPrefs lit icone.json ; absent ou illisible : réglages par défaut.
func loadPrefs(dir string) prefs {
	var p prefs
	if b, err := os.ReadFile(filepath.Join(dir, prefsFile)); err == nil {
		_ = json.Unmarshal(b, &p)
	}
	return p
}

func savePrefs(dir string, p prefs) error {
	b, _ := json.MarshalIndent(p, "", "  ")
	return os.WriteFile(filepath.Join(dir, prefsFile), append(b, '\n'), 0o600)
}
