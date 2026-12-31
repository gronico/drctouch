// Package audio règle le son du PC depuis les tablettes, comme le mélangeur
// de volume de Windows : volume et muet de la sortie (haut-parleurs, casque),
// du micro et de chaque application, choix de la sortie par défaut et niveaux
// qui bougent (vumètres).
//
// Le paquet est découpé ainsi :
//   - ce fichier et group.go : types et décisions sans Windows (noms, ordre,
//     regroupement des sessions par application, commandes), testés partout ;
//   - mixer.go : le mélangeur, qui relit le son régulièrement, publie l'état
//     et applique les commandes ;
//   - backend_windows.go : les appels à l'API audio de Windows (Core Audio,
//     COM), sans cgo. Hors Windows, le son est indisponible ; Fake sert aux
//     tests et au faux jeu (-fake) ;
//   - media*.go : morceau en cours et boutons des lecteurs (Spotify, Deezer,
//     navigateurs…), sur la ligne de leur application.
package audio

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
)

// Flow distingue la sortie (haut-parleurs, casque) de l'entrée (micro).
type Flow int

const (
	Output Flow = iota
	Input
)

// Endpoint est un périphérique audio : sortie ou micro.
type Endpoint struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Volume float64 `json:"volume"` // de 0 à 1
	Muted  bool    `json:"muted"`
}

// Session est un flux audio d'une application, tel que Windows le décrit.
// Une application peut en avoir plusieurs (Chrome, Discord) : le mélangeur
// les regroupe sur un seul curseur.
type Session struct {
	Key     string  // identifiant unique de la session (instance)
	PID     uint32  // processus ; 0 pour les sons système
	Exe     string  // chemin complet de l'exécutable, vide si inconnu
	Display string  // nom donné par l'application, souvent vide
	Product string  // description du fichier exe (« Google Chrome »), vide si inconnue
	Volume  float64 // de 0 à 1
	Muted   bool
	Active  bool // en train de jouer
	System  bool // sons système de Windows
}

// Raw est le son du PC à un instant, tel que le backend le lit.
type Raw struct {
	Outputs  []Endpoint // sorties actives (seuls ID et Name servent)
	Output   *Endpoint  // sortie par défaut, nil s'il n'y en a pas
	Input    *Endpoint  // micro par défaut, nil s'il n'y en a pas
	Sessions []Session  // sessions de la sortie par défaut
}

// Peaks donne les niveaux instantanés, de 0 à 1 : sortie, micro et chaque
// session (par Session.Key).
type Peaks struct {
	Output   float64
	Input    float64
	Sessions map[string]float64
}

// Backend lit et règle le son du système. Ses méthodes peuvent être appelées
// depuis n'importe quelle tâche ; elles peuvent bloquer brièvement.
type Backend interface {
	Read() (Raw, error)
	Peaks() (Peaks, error)
	// SetEndpoint règle la sortie ou le micro par défaut ; nil = inchangé.
	SetEndpoint(f Flow, volume *float64, mute *bool) error
	// SetSessions règle d'un coup toutes les sessions d'une application.
	SetSessions(keys []string, volume *float64, mute *bool) error
	// SetDefaultOutput fait d'une sortie la sortie par défaut.
	SetDefaultOutput(id string) error
	// Icon renvoie l'icône d'un exécutable en PNG.
	Icon(exe string) ([]byte, error)
	Close()
}

// ErrUnavailable : pas de son à régler (autre système que Windows, service
// audio arrêté...).
var ErrUnavailable = errors.New("réglage du son indisponible sur ce système")

// App est une application du mélangeur : une ou plusieurs sessions.
type App struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Volume   float64 `json:"volume"`
	Muted    bool    `json:"muted"`
	Active   bool    `json:"active"`
	Sessions int     `json:"sessions"`
	Pinned   bool    `json:"pinned,omitempty"` // dans la liste « en premier » de la configuration
	Icon     bool    `json:"icon"`             // une icône est disponible sur /api/son/icone/{id}
	Media    *Media  `json:"media,omitempty"`  // morceau en cours et boutons, si Windows sait la piloter
}

// State est ce que la page Son affiche.
type State struct {
	Available bool       `json:"available"`
	Error     string     `json:"error,omitempty"`
	Outputs   []Endpoint `json:"outputs"`
	Output    *Endpoint  `json:"output"`
	Input     *Endpoint  `json:"input"`
	Apps      []App      `json:"apps"`
}

// Levels sont les niveaux envoyés à la page Son (vumètres), en pourcentage
// entier pour rester courts : sortie, micro et chaque application.
type Levels struct {
	Output int            `json:"output"`
	Input  int            `json:"input"`
	Apps   map[string]int `json:"apps"`
}

// Command est une demande de la page Son.
//
//	{"op":"volume","target":"output","value":0.5}  volume de la sortie
//	{"op":"volume","target":"input","value":0.8}   volume du micro
//	{"op":"volume","target":"app","app":"discord","value":0.3}
//	{"op":"mute","target":"app","app":"chrome","on":true}
//	{"op":"device","device":"{0.0.0.00000000}.{…}"} sortie par défaut
//	{"op":"media","app":"spotify","action":"next"}  play, pause, next ou previous
type Command struct {
	Op     string  `json:"op"`
	Target string  `json:"target,omitempty"`
	App    string  `json:"app,omitempty"`
	Value  float64 `json:"value,omitempty"`
	On     bool    `json:"on,omitempty"`
	Device string  `json:"device,omitempty"`
	Action string  `json:"action,omitempty"`
}

// ParseCommand lit et vérifie une commande de la page.
func ParseCommand(raw []byte) (Command, error) {
	var c Command
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, fmt.Errorf("commande de son illisible : %w", err)
	}
	switch c.Op {
	case "volume", "mute":
		switch c.Target {
		case "output", "input":
			c.App = ""
		case "app":
			if c.App == "" || len(c.App) > 200 {
				return c, errors.New("application manquante")
			}
		default:
			return c, fmt.Errorf("cible inconnue : %q", c.Target)
		}
		if c.Op == "volume" {
			if math.IsNaN(c.Value) || math.IsInf(c.Value, 0) {
				return c, errors.New("volume invalide")
			}
			c.Value = Clamp(c.Value)
		}
	case "device":
		if c.Device == "" || len(c.Device) > 500 {
			return c, errors.New("sortie manquante")
		}
	case "media":
		if c.App == "" || len(c.App) > 200 {
			return c, errors.New("application manquante")
		}
		if !mediaActions[c.Action] {
			return c, fmt.Errorf("action inconnue : %q", c.Action)
		}
	default:
		return c, fmt.Errorf("commande inconnue : %q", c.Op)
	}
	return c, nil
}

// slot dit quelle commande en attente une nouvelle commande remplace : en
// faisant glisser un curseur, seule la dernière valeur compte.
func (c Command) slot() string {
	return c.Op + "|" + c.Target + "|" + c.App
}

// Clamp ramène un volume entre 0 et 1, au centième près.
func Clamp(v float64) float64 {
	if math.IsNaN(v) || v < 0 {
		return 0
	}
	if v > 1 {
		return 1
	}
	return math.Round(v*100) / 100
}

// percent convertit un niveau de 0 à 1 en pourcentage entier.
func percent(v float64) int {
	return int(math.Round(Clamp(v) * 100))
}

// DefaultPriority est l'ordre par défaut des applications mises en premier :
// Star Citizen, Discord, puis les navigateurs. Ce sont les noms des exe, sans
// « .exe », la casse ne compte pas.
var DefaultPriority = []string{"StarCitizen", "Discord", "brave", "chrome", "msedge", "firefox", "opera", "opera_gx", "vivaldi"}

// knownNames donne un nom lisible aux applications courantes (clé : nom de
// l'exe en minuscules, sans « .exe »).
var knownNames = map[string]string{
	"starcitizen":     "Star Citizen",
	"discord":         "Discord",
	"brave":           "Brave",
	"chrome":          "Chrome",
	"msedge":          "Edge",
	"firefox":         "Firefox",
	"opera":           "Opera",
	"opera_gx":        "Opera GX",
	"vivaldi":         "Vivaldi",
	"spotify":         "Spotify",
	"deezer":          "Deezer",
	"steam":           "Steam",
	"steamwebhelper":  "Steam",
	"teamspeak":       "TeamSpeak",
	"ts3client_win64": "TeamSpeak 3",
	"vlc":             "VLC",
	"obs64":           "OBS Studio",
	"rsi launcher":    "RSI Launcher",
}

// SystemID est l'identifiant de l'application « Sons système ».
const SystemID = "systeme"

// AppID donne l'identifiant d'application d'une session : le nom de l'exe en
// minuscules, sans dossier ni « .exe ».
func AppID(s Session) string {
	if s.System {
		return SystemID
	}
	if stem := exeStem(s.Exe); stem != "" {
		return strings.ToLower(stem)
	}
	if s.PID != 0 {
		return fmt.Sprintf("pid-%d", s.PID)
	}
	if s.Display != "" {
		return "nom-" + strings.ToLower(s.Display)
	}
	return "session-" + s.Key
}

// exeStem renvoie le nom d'un exe sans dossier ni extension (Windows ou non).
func exeStem(path string) string {
	if i := strings.LastIndexAny(path, `\/`); i >= 0 {
		path = path[i+1:]
	}
	if len(path) > 4 && strings.EqualFold(path[len(path)-4:], ".exe") {
		path = path[:len(path)-4]
	}
	return path
}

// AppName choisit le nom affiché d'une application : nom connu, sinon nom
// donné par l'application, sinon description de l'exe, sinon nom de l'exe.
func AppName(id string, s Session) string {
	n, _ := appName(id, s)
	return n
}

// appName renvoie aussi la qualité du nom choisi (plus grand = meilleur).
func appName(id string, s Session) (string, int) {
	if s.System {
		return "Sons système", 5
	}
	if n, ok := knownNames[id]; ok {
		return n, 4
	}
	if d := strings.TrimSpace(s.Display); d != "" && !strings.HasPrefix(d, "@") {
		return d, 3
	}
	if p := strings.TrimSpace(s.Product); p != "" {
		return p, 2
	}
	if stem := exeStem(s.Exe); stem != "" {
		return upperFirst(stem), 1
	}
	if s.PID != 0 {
		return fmt.Sprintf("Processus %d", s.PID), 0
	}
	return "Application", 0
}

func upperFirst(s string) string {
	if s == "" {
		return s
	}
	r := []rune(s)
	return strings.ToUpper(string(r[0])) + string(r[1:])
}
