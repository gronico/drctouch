package config

import (
	"encoding/xml"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// StarCitizenDirs renvoie les dossiers d'installation probables, en
// commençant par celui configuré.
func StarCitizenDirs(configured string) []string {
	var out []string
	if configured != "" {
		out = append(out, configured)
	}
	for _, drive := range []string{"C:", "D:", "E:", "F:"} {
		for _, p := range []string{
			`\Program Files\Roberts Space Industries\StarCitizen`,
			`\Roberts Space Industries\StarCitizen`,
			`\Games\Roberts Space Industries\StarCitizen`,
		} {
			out = append(out, drive+p)
		}
	}
	return out
}

// ProfilePath renvoie le chemin du fichier attributes.xml d'un canal.
func ProfilePath(root, channel string) string {
	return filepath.Join(root, channel, "user", "client", "0", "Profiles", "default", "attributes.xml")
}

// ReadProfilePassphrase lit la phrase secrète que le jeu a générée et
// enregistrée dans attributes.xml (attribut GameTelemetryPassphrase).
func ReadProfilePassphrase(root, channel string) (string, error) {
	b, err := os.ReadFile(ProfilePath(root, channel))
	if err != nil {
		return "", err
	}
	return ParseAttributes(b)
}

// ParseAttributes extrait GameTelemetryPassphrase d'un attributes.xml.
func ParseAttributes(b []byte) (string, error) {
	var doc struct {
		Attrs []struct {
			Name  string `xml:"name,attr"`
			Value string `xml:"value,attr"`
		} `xml:"Attr"`
	}
	if err := xml.Unmarshal(b, &doc); err != nil {
		return "", err
	}
	for _, a := range doc.Attrs {
		if a.Name == "GameTelemetryPassphrase" {
			return strings.TrimSpace(a.Value), nil
		}
	}
	return "", errors.New("aucune phrase secrète dans le profil")
}

// TelemetrySettings sont les lignes USER.cfg nécessaires à GroTouch.
var TelemetrySettings = []string{
	"server.game.telemetry.enabled = 1",
	"server.game.telemetry.trigger.actions.enabled = 1",
}

// EnsureUserCfg ajoute les lignes manquantes à USER.cfg (après une copie de
// sauvegarde) et renvoie celles qui ont été ajoutées.
func EnsureUserCfg(root, channel string) ([]string, error) {
	p := filepath.Join(root, channel, "USER.cfg")
	old, err := os.ReadFile(p)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	have := map[string]bool{}
	for _, line := range strings.Split(string(old), "\n") {
		k, _, _ := strings.Cut(strings.TrimSpace(line), "=")
		have[strings.ToLower(strings.TrimSpace(k))] = true
	}
	var added []string
	for _, s := range TelemetrySettings {
		k, _, _ := strings.Cut(s, "=")
		if !have[strings.ToLower(strings.TrimSpace(k))] {
			added = append(added, s)
		}
	}
	if len(added) == 0 {
		return nil, nil
	}
	if len(old) > 0 {
		if err := os.WriteFile(p+".grotouch-sauvegarde", old, 0o644); err != nil {
			return nil, err
		}
	}
	content := string(old)
	if content != "" && !strings.HasSuffix(content, "\n") {
		content += "\r\n"
	}
	content += strings.Join(added, "\r\n") + "\r\n"
	return added, os.WriteFile(p, []byte(content), 0o644)
}
