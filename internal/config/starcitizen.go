package config

import (
	"encoding/xml"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// installDrives : lecteurs où chercher une installation standard du jeu. Les
// tests le vident, pour ne pas trouver le vrai jeu installé sur le PC.
var installDrives = []string{"C:", "D:", "E:", "F:"}

// StarCitizenDirs renvoie les dossiers d'installation probables, en
// commençant par celui configuré.
func StarCitizenDirs(configured string) []string {
	var out []string
	if configured != "" {
		out = append(out, configured)
	}
	for _, drive := range installDrives {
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
	CfgEnabled + " = 1",
	CfgActions + " = 1",
}

// Variables de USER.cfg documentées par CIG (SDK 5.0.4).
const (
	CfgEnabled    = "server.game.telemetry.enabled"
	CfgActions    = "server.game.telemetry.trigger.actions.enabled"
	CfgPassphrase = "server.game.telemetry.passphrase"
	CfgPort       = "grpc.client.server.port"
)

// ParseUserCfg lit les variables d'un USER.cfg. Les deux formes sont
// acceptées : « nom = valeur » et « nom valeur » (forme de la console).
// Les noms sont rendus en minuscules ; les commentaires (; -- //) ignorés.
func ParseUserCfg(b []byte) map[string]string {
	out := map[string]string{}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "--") || strings.HasPrefix(line, "//") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			k, v, _ = strings.Cut(line, " ")
		}
		k = strings.ToLower(strings.TrimSpace(k))
		if k != "" {
			out[k] = strings.TrimSpace(v)
		}
	}
	return out
}

// UserCfgPath renvoie le chemin de USER.cfg d'un canal.
func UserCfgPath(root, channel string) string { return filepath.Join(root, channel, "USER.cfg") }

// ReadUserCfg lit USER.cfg ; un fichier absent donne une table vide.
func ReadUserCfg(root, channel string) (map[string]string, error) {
	b, err := os.ReadFile(UserCfgPath(root, channel))
	if errors.Is(err, os.ErrNotExist) {
		return map[string]string{}, nil
	}
	if err != nil {
		return nil, err
	}
	return ParseUserCfg(b), nil
}

// EnsureUserCfg met à 1 les variables nécessaires à GroTouch dans USER.cfg
// (après une copie de sauvegarde) : les lignes absentes sont ajoutées, celles
// qui valent 0 sont corrigées. Renvoie les lignes ajoutées ou modifiées.
func EnsureUserCfg(root, channel string) ([]string, error) {
	p := UserCfgPath(root, channel)
	old, err := os.ReadFile(p)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	want := map[string]string{}
	for _, s := range TelemetrySettings {
		k, _, _ := strings.Cut(s, "=")
		want[strings.ToLower(strings.TrimSpace(k))] = s
	}
	var changed []string
	lines := strings.Split(strings.ReplaceAll(string(old), "\r\n", "\n"), "\n")
	seen := map[string]bool{}
	for i, line := range lines {
		t := strings.TrimSpace(line)
		k, v, ok := strings.Cut(t, "=")
		if !ok {
			k, v, _ = strings.Cut(t, " ")
		}
		k = strings.ToLower(strings.TrimSpace(k))
		target, needed := want[k]
		if !needed {
			continue
		}
		seen[k] = true
		if strings.TrimSpace(v) != "1" {
			lines[i] = target
			changed = append(changed, target)
		}
	}
	for _, s := range TelemetrySettings {
		k, _, _ := strings.Cut(s, "=")
		if !seen[strings.ToLower(strings.TrimSpace(k))] {
			if n := len(lines); n > 0 && lines[n-1] == "" {
				lines = lines[:n-1]
			}
			lines = append(lines, s)
			changed = append(changed, s)
		}
	}
	if len(changed) == 0 {
		return nil, nil
	}
	if len(old) > 0 {
		if err := os.WriteFile(p+".grotouch-sauvegarde", old, 0o644); err != nil {
			return nil, err
		}
	}
	content := strings.Join(lines, "\r\n")
	if !strings.HasSuffix(content, "\r\n") {
		content += "\r\n"
	}
	return changed, os.WriteFile(p, []byte(content), 0o644)
}
