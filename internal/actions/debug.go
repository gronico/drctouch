package actions

import "strings"

// NativeAction est une action déclenchable du jeu : liste officielle de CIG
// ou liste renvoyée par ListTriggerableActions.
type NativeAction struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Holdable bool   `json:"holdable"`
}

// DebugPrefix préfixe les boutons ajoutés pour la page Diagnostic : un bouton
// par action native, en plus de ceux d'actions.json.
const DebugPrefix = "sdk:"

// DebugButtonID renvoie l'identifiant du bouton Debug d'une action native.
func DebugButtonID(action string) string { return DebugPrefix + action }

// IsDebugButton dit si un identifiant est un bouton ajouté pour la page Diagnostic.
func IsDebugButton(id string) bool { return strings.HasPrefix(id, DebugPrefix) }

// riskyActions sont protégées dans la page Diagnostic même si actions.json ne
// les déclare pas (ou les déclare sans protection) : on ne déclenche pas une
// autodestruction d'un appui distrait en parcourant une longue liste.
var riskyActions = map[string]string{
	"v_self_destruct":           ProtectConfirm,
	"v_jettison_volatile_cargo": ProtectConfirm,
	"v_eject":                   ProtectHold,
	"v_emergency_exit":          ProtectHold,
	"v_power_set_off":           ProtectHold,
	"v_open_all_doors":          ProtectHold,
	"v_toggle_all_doors":        ProtectHold,
	"v_unlock_all_doors":        ProtectHold,
	"v_unlock_all_ports":        ProtectHold,
	"v_toggle_all_doorlocks":    ProtectHold,
	"v_toggle_all_portlocks":    ProtectHold,
}

func protectRank(p string) int {
	switch p {
	case ProtectConfirm:
		return 2
	case ProtectHold:
		return 1
	}
	return 0
}

// WithDebugButtons renvoie une nouvelle table : les boutons d'actions.json
// tels quels, plus un bouton « sdk:<action> » par action native (sans
// doublon). Chaque bouton ajouté ne fait que cette action native, sans
// touches de secours. Il reprend la protection la plus forte d'un bouton
// d'actions.json qui fait la même action, ou celle de riskyActions. Une
// action maintenable devient un bouton maintenu (durée réelle de l'appui).
// La liste blanche reste fermée : la page envoie toujours un identifiant de
// bouton connu, jamais un nom d'action libre.
func WithDebugButtons(buttons map[string]*Button, acts []NativeAction) map[string]*Button {
	out := make(map[string]*Button, len(buttons)+len(acts))
	protect := map[string]*Button{}
	for id, b := range buttons {
		out[id] = b
		if b.Native == "" || b.Protect == ProtectNone {
			continue
		}
		if cur := protect[b.Native]; cur == nil || protectRank(b.Protect) > protectRank(cur.Protect) {
			protect[b.Native] = b
		}
	}
	for _, a := range acts {
		if a.Name == "" {
			continue
		}
		id := DebugButtonID(a.Name)
		if _, dup := out[id]; dup {
			continue
		}
		b := &Button{Label: a.Name, Native: a.Name}
		if p := protect[a.Name]; p != nil {
			b.Protect, b.HoldMs = p.Protect, p.HoldMs
		}
		if r := riskyActions[a.Name]; protectRank(r) > protectRank(b.Protect) {
			b.Protect, b.HoldMs = r, 0
		}
		if b.Protect == ProtectNone && a.Holdable {
			b.Mode = ModeHold
		}
		out[id] = b
	}
	return out
}
