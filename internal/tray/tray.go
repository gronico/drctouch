// Package tray met DRCTouch dans la zone de notification de Windows (à côté
// de l'horloge) : DRCTouch.exe n'ouvre plus de console. Clic droit sur
// l'icône : menu (Menu) ; double-clic : Admin.
//
// Appels Win32 directs (golang.org/x/sys/windows), sans cgo ni module en
// plus. Sur les autres systèmes, Start renvoie ErrUnsupported et DRCTouch
// garde son fonctionnement en console.
package tray

import (
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"strings"

	"drctouch/internal/logbuf"
)

// ErrUnsupported : pas d'icône de notification sur ce système.
var ErrUnsupported = errors.New("icône de notification indisponible sur ce système")

// Identifiants des commandes du menu (0 : séparateur ou ligne d'état).
const (
	CmdAdmin = 1 + iota
	CmdLogs
	CmdPair
	CmdSetup
	CmdCopyURL
	CmdNotifyGame
	CmdDeck
	CmdDataDir
	CmdActionsLog
	CmdHelp
	CmdAutostart
	CmdVerbose
	CmdRestart
	CmdDemo
	CmdUpdate
	CmdQuit
)

// Item est une entrée du menu. Sans Label : séparateur. Avec Sub : sous-menu.
type Item struct {
	ID    int
	Label string
	// Default : entrée en gras, celle du double-clic sur l'icône.
	Default bool
	// Disabled : grisée, non cliquable (ligne d'état, réglage indisponible).
	Disabled bool
	// Checkable : case à cocher, cochée si Checked.
	Checkable bool
	Checked   bool
	Sub       []Item
}

// Separator dit si l'entrée est un séparateur.
func (it Item) Separator() bool { return it.Label == "" }

// State est ce que le menu affiche de DRCTouch au moment du clic.
type State struct {
	Version string
	// Link : état de la liaison avec le jeu (game.Link) ; "" pendant le démarrage.
	Link string
	// Devices : nombre d'appareils connectés (tablettes, téléphones).
	Devices int
	// Autostart : lancement avec Windows actif ; AutostartOK : réglage possible.
	Autostart   bool
	AutostartOK bool
	// NotifyGame : notification quand le jeu se déconnecte.
	NotifyGame bool
	// Verbose : journal détaillé (niveau Debug).
	Verbose bool
	// Fake : DRCTouch tourne avec le faux jeu (mode démo).
	Fake bool
}

// StatusLine est la ligne d'état du menu, reprise par l'infobulle de l'icône :
// « DRCTouch 0.6.0 · Jeu connecté ».
func StatusLine(version, link string) string {
	s := "DRCTouch"
	if version != "" {
		s += " " + version
	}
	switch link {
	case "connected":
		s += " · Jeu connecté"
	case "":
		s += " · démarrage…"
	default:
		s += " · Jeu non détecté"
	}
	return s
}

// DevicesLine est la deuxième ligne d'état : « 2 tablettes connectées ».
func DevicesLine(n int) string {
	switch {
	case n <= 0:
		return "Aucune tablette connectée"
	case n == 1:
		return "1 tablette connectée"
	}
	return fmt.Sprintf("%d tablettes connectées", n)
}

// DemoLabel est l'entrée qui passe du vrai jeu au faux (mode démo) et retour.
func DemoLabel(fake bool) string {
	if fake {
		return "Redémarrer en mode normal (vrai jeu)"
	}
	return "Redémarrer en mode démo (faux jeu)"
}

// Menu renvoie le menu du clic droit, dans l'ordre d'affichage : deux lignes
// d'état, les deux actions de tous les jours, trois sous-menus par sujet.
func Menu(st State) []Item {
	return []Item{
		{Label: StatusLine(st.Version, st.Link), Disabled: true},
		{Label: DevicesLine(st.Devices), Disabled: true},
		{},
		{ID: CmdAdmin, Label: "Admin", Default: true},
		{ID: CmdLogs, Label: "Logs"},
		{},
		{Label: "Tablettes", Sub: []Item{
			{ID: CmdPair, Label: "Appairer un appareil…"},
			{ID: CmdSetup, Label: "Connecter une tablette"},
			{ID: CmdCopyURL, Label: "Copier l'adresse de la tablette"},
		}},
		{Label: "Ouvrir", Sub: []Item{
			{ID: CmdDeck, Label: "Deck sur ce PC"},
			{ID: CmdDataDir, Label: "Dossier des données"},
			{ID: CmdActionsLog, Label: "Journal des actions"},
			{ID: CmdHelp, Label: "Aide"},
		}},
		{Label: "Système", Sub: []Item{
			{ID: CmdAutostart, Label: "Démarrer avec Windows", Checkable: true, Checked: st.Autostart, Disabled: !st.AutostartOK},
			{ID: CmdNotifyGame, Label: "Prévenir quand le jeu se déconnecte", Checkable: true, Checked: st.NotifyGame},
			{ID: CmdVerbose, Label: "Journal détaillé", Checkable: true, Checked: st.Verbose},
			{ID: CmdRestart, Label: "Redémarrer DRCTouch"},
			{ID: CmdDemo, Label: DemoLabel(st.Fake)},
			{ID: CmdUpdate, Label: "Rechercher une mise à jour"},
		}},
		{},
		{ID: CmdQuit, Label: "Quitter"},
	}
}

// DefaultCmd renvoie la commande en gras du menu (celle du double-clic).
func DefaultCmd(items []Item) int {
	for _, it := range items {
		if it.Default {
			return it.ID
		}
		if id := DefaultCmd(it.Sub); id != 0 {
			return id
		}
	}
	return 0
}

// Options règle l'icône.
type Options struct {
	// Tooltip s'affiche au survol de l'icône (127 caractères au plus).
	Tooltip string
	// State donne l'état affiché, relu à chaque ouverture du menu.
	State func() State
	// Logs alimente la fenêtre « Logs » (CmdLogs, gérée par le paquet).
	Logs *logbuf.Buffer
	// OnCommand reçoit les autres commandes, dans une goroutine à part.
	OnCommand func(id int)
}

// LogsTitle est le titre de la fenêtre du journal.
const LogsTitle = "DRCTouch — journal en direct"

// editText prépare des lignes pour un contrôle d'édition Windows, qui veut
// des fins de ligne "\r\n". Avec trailing, le texte finit par un retour à la
// ligne (pour y ajouter les lignes suivantes).
func editText(lines []string, trailing bool) string {
	if len(lines) == 0 {
		return ""
	}
	s := strings.Join(lines, "\r\n")
	if trailing {
		s += "\r\n"
	}
	return s
}

// truncateUTF16 coupe s pour tenir dans n unités UTF-16, zéro final compris
// (champs de taille fixe de NOTIFYICONDATA).
func truncateUTF16(s string, n int) string {
	used := 0
	for i, r := range s {
		w := 1
		if r >= 0x10000 {
			w = 2
		}
		if used+w > n-1 {
			return s[:i]
		}
		used += w
	}
	return s
}

// Recover, en defer, rattrape une panique d'une goroutine de l'icône
// (commande du menu) et l'écrit dans le journal au lieu d'arrêter DRCTouch.
func Recover(where string) {
	if r := recover(); r != nil {
		logPanic(where, r)
	}
}

func logPanic(where string, r any) {
	slog.Error("plantage rattrapé", "où", where, "erreur", fmt.Sprint(r), "pile", string(debug.Stack()))
}
