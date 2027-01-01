package actions

import (
	"errors"
	"fmt"
	"strings"
)

// Key est une touche physique, identifiée par son code de scan (jeu de codes 1),
// que Star Citizen lit comme un vrai clavier.
type Key struct {
	Name     string
	Scan     uint16
	Extended bool // touches du pavé de navigation, flèches, Ctrl et Alt droits…
	Wheel    bool // un cran de molette vers le haut, le seul geste de souris simulé : ni Scan ni Extended, rien à relâcher
}

// ErrUnsupported signale que les touches simulées n'existent pas sur ce système.
var ErrUnsupported = errors.New("touches simulées disponibles seulement sous Windows")

// ErrNotForeground signale que Star Citizen n'est pas la fenêtre active.
var ErrNotForeground = errors.New("Star Citizen n'est pas au premier plan")

// Keyboard envoie des frappes au système.
type Keyboard interface {
	Down(keys []Key) error
	Up(keys []Key) error
	// GameForeground indique si la fenêtre active est celle du jeu.
	GameForeground() (bool, error)
}

var keyTable = map[string]Key{}

func init() {
	add := func(scan uint16, ext bool, names ...string) {
		for _, n := range names {
			keyTable[strings.ToUpper(n)] = Key{Name: names[0], Scan: scan, Extended: ext}
		}
	}
	row := func(start uint16, chars string) {
		for i, c := range chars {
			add(start+uint16(i), false, string(c))
		}
	}
	keyTable["WHEELUP"] = Key{Name: "WheelUp", Wheel: true}
	row(0x02, "1234567890")
	row(0x10, "QWERTYUIOP")
	row(0x1E, "ASDFGHJKL")
	row(0x2C, "ZXCVBNM")
	add(0x01, false, "Esc", "Escape")
	add(0x0C, false, "Minus", "-")
	add(0x0D, false, "Equals", "=")
	add(0x0E, false, "Backspace")
	add(0x0F, false, "Tab")
	add(0x1A, false, "LBracket", "[")
	add(0x1B, false, "RBracket", "]")
	add(0x1C, false, "Enter", "Return")
	add(0x1D, false, "LCtrl", "Ctrl", "Control")
	add(0x27, false, "Semicolon", ";")
	add(0x28, false, "Apostrophe", "'")
	add(0x29, false, "Grave", "`")
	add(0x2A, false, "LShift", "Shift")
	add(0x2B, false, "Backslash", "\\")
	add(0x33, false, "Comma", ",")
	add(0x34, false, "Period", ".")
	add(0x35, false, "Slash", "/")
	add(0x36, false, "RShift")
	add(0x37, false, "NumMultiply", "Num*")
	add(0x38, false, "LAlt", "Alt")
	add(0x39, false, "Space")
	add(0x3A, false, "CapsLock")
	for i := uint16(0); i < 10; i++ {
		add(0x3B+i, false, fmt.Sprintf("F%d", i+1))
	}
	add(0x57, false, "F11")
	add(0x58, false, "F12")
	add(0x45, false, "NumLock")
	add(0x46, false, "ScrollLock")
	num := map[string]uint16{"Num7": 0x47, "Num8": 0x48, "Num9": 0x49, "NumMinus": 0x4A, "Num4": 0x4B, "Num5": 0x4C,
		"Num6": 0x4D, "NumPlus": 0x4E, "Num1": 0x4F, "Num2": 0x50, "Num3": 0x51, "Num0": 0x52, "NumPeriod": 0x53}
	for n, s := range num {
		add(s, false, n)
	}
	add(0x1C, true, "NumEnter")
	add(0x35, true, "NumDivide", "Num/")
	add(0x1D, true, "RCtrl")
	add(0x38, true, "RAlt", "AltGr")
	add(0x47, true, "Home")
	add(0x48, true, "Up")
	add(0x49, true, "PageUp", "PgUp")
	add(0x4B, true, "Left")
	add(0x4D, true, "Right")
	add(0x4F, true, "End")
	add(0x50, true, "Down")
	add(0x51, true, "PageDown", "PgDn")
	add(0x52, true, "Insert", "Ins")
	add(0x53, true, "Delete", "Del")
}

// ParseKeys lit une combinaison comme "LAlt+N" ou "RCtrl+Num5". Les
// modificateurs viennent en premier ; ils sont enfoncés avant la touche
// principale et relâchés après elle.
func ParseKeys(s string) ([]Key, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, errors.New("combinaison vide")
	}
	parts := strings.Split(s, "+")
	if strings.HasSuffix(s, "++") {
		// « Ctrl++ » : la touche plus elle-même.
		parts = append(parts[:len(parts)-2], "+")
	}
	keys := make([]Key, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			return nil, fmt.Errorf("combinaison %q mal formée", s)
		}
		k, ok := keyTable[strings.ToUpper(p)]
		if !ok {
			if p == "+" {
				k = keyTable["NUMPLUS"]
			} else {
				return nil, fmt.Errorf("touche inconnue %q dans %q", p, s)
			}
		}
		keys = append(keys, k)
	}
	return keys, nil
}

// reversed renvoie les touches dans l'ordre inverse, pour les relâcher.
func reversed(keys []Key) []Key {
	out := make([]Key, len(keys))
	for i, k := range keys {
		out[len(keys)-1-i] = k
	}
	return out
}
