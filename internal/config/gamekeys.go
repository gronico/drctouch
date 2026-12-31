package config

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"drctouch/internal/actions"
)

// GameKeysPath renvoie le fichier où Star Citizen garde les touches changées par le joueur. DRCTouch
// le lit seulement : il n'y écrit jamais.
func GameKeysPath(root, channel string) string {
	return filepath.Join(root, channel, "user", "client", "0", "Profiles", "default", "actionmaps.xml")
}

// ReadGameKeys lit les touches de clavier choisies par le joueur pour les actions names. Une action
// absente du fichier garde la touche d'origine du jeu : elle n'est ni dans keys, ni dans notes. notes
// dit pourquoi une action présente n'a pas pu être reprise.
func ReadGameKeys(path string, names []string) (keys map[string]actions.GameKey, notes []string, err error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, err
	}
	return parseGameKeys(b, names)
}

func parseGameKeys(b []byte, names []string) (map[string]actions.GameKey, []string, error) {
	var f struct {
		Profiles []struct {
			Maps []struct {
				Actions []struct {
					Name    string `xml:"name,attr"`
					Rebinds []struct {
						Input string `xml:"input,attr"`
						Mode  string `xml:"activationMode,attr"`
					} `xml:"rebind"`
				} `xml:"action"`
			} `xml:"actionmap"`
		} `xml:"ActionProfiles"`
	}
	// Les noms de manettes ne sont pas toujours en UTF-8 : sans effet sur les touches.
	if err := xml.Unmarshal(bytes.ToValidUTF8(b, []byte("?")), &f); err != nil {
		return nil, nil, fmt.Errorf("réglages des touches du jeu illisibles : %w", err)
	}
	wanted := map[string]bool{}
	for _, n := range names {
		wanted[n] = true
	}
	keys, notes := map[string]actions.GameKey{}, []string(nil)
	if len(f.Profiles) == 0 {
		return keys, nil, nil
	}
	for _, m := range f.Profiles[0].Maps { // le profil en service est le premier
		for _, a := range m.Actions {
			if !wanted[a.Name] {
				continue
			}
			for _, r := range a.Rebinds {
				input, isKeyboard := keyboardInput(r.Input)
				if _, done := keys[a.Name]; done || !isKeyboard {
					continue // manette, joystick, souris
				}
				k, err := gameKey(input, r.Mode)
				if err != nil {
					notes = append(notes, a.Name+" : "+err.Error())
					continue
				}
				keys[a.Name] = k
			}
		}
	}
	return keys, notes, nil
}

// keyboardInput rend « lalt+i » pour « kb1_lalt+i », et false pour un autre appareil.
func keyboardInput(s string) (string, bool) {
	dev, input, ok := strings.Cut(s, "_")
	return strings.TrimSpace(input), ok && strings.HasPrefix(strings.ToLower(dev), "kb")
}

// gameKeyNames : touches que le jeu ne nomme pas comme keys.go.
var gameKeyNames = map[string]string{
	"np_add": "NumPlus", "np_subtract": "NumMinus", "np_multiply": "NumMultiply", "np_divide": "NumDivide",
	"np_period": "NumPeriod", "np_enter": "NumEnter", "tilde": "Grave",
}

func gameKey(input, mode string) (actions.GameKey, error) {
	if input == "" {
		return actions.GameKey{}, fmt.Errorf("aucune touche dans le jeu")
	}
	mode = strings.ToLower(mode)
	if strings.Contains(mode, "double") || strings.Contains(mode, "multi") {
		return actions.GameKey{}, fmt.Errorf("appui %q non géré", mode)
	}
	parts := strings.Split(input, "+")
	for i, p := range parts {
		p = strings.ToLower(strings.TrimSpace(p))
		if n, ok := gameKeyNames[p]; ok {
			p = n
		} else if n, ok := strings.CutPrefix(p, "np_"); ok {
			p = "Num" + n
		}
		parts[i] = p
	}
	k, err := actions.ParseKeys(strings.Join(parts, "+"))
	if err != nil {
		return actions.GameKey{}, err
	}
	return actions.GameKey{Keys: k, Hold: strings.HasPrefix(mode, "hold") || strings.HasPrefix(mode, "delayed")}, nil
}
