package audio

import (
	"errors"
	"fmt"
	"hash/fnv"
	"net/http"
	"strings"
	"unicode"
)

// Lecteur d'une application (Spotify, Deezer, navigateur…) : morceau en cours
// et boutons, comme les contrôles multimédias de Windows. Ce fichier décide
// sans Windows (à quelle application va chaque lecteur, quoi afficher) ;
// media_windows.go parle à Windows.

// Player est un lecteur que Windows sait piloter, tel que le backend le lit.
type Player struct {
	Key     string // identifiant du lecteur, valable jusqu'à la lecture suivante
	Source  string // application annoncée à Windows (AppUserModelID)
	Title   string
	Artist  string
	Album   string
	Playing bool
	// Boutons que le lecteur accepte en ce moment.
	CanPlay, CanPause, CanNext, CanPrevious bool
}

// track dit si deux lectures montrent le même morceau.
func (p Player) track() string {
	return p.Source + "\x00" + p.Title + "\x00" + p.Artist + "\x00" + p.Album
}

// MediaBackend lit et pilote les lecteurs du système. Ses méthodes peuvent
// attendre la réponse d'une application : le mélangeur les appelle sur une
// tâche à part, pour ne jamais retarder les volumes.
type MediaBackend interface {
	Players() ([]Player, error)
	// Cover renvoie la pochette du morceau en cours, nil sans pochette.
	Cover(key string) ([]byte, error)
	// Control envoie une action : play, pause, next ou previous.
	Control(key, action string) error
	Close()
}

// ErrNoMedia : pas de contrôles multimédias sur ce système.
var ErrNoMedia = errors.New("contrôles multimédias indisponibles sur ce système")

// Media est le lecteur d'une application, sur sa ligne de la page Son.
type Media struct {
	Title    string `json:"title"`
	Artist   string `json:"artist"`
	Playing  bool   `json:"playing"`
	Play     bool   `json:"play"` // boutons acceptés par le lecteur
	Pause    bool   `json:"pause"`
	Next     bool   `json:"next"`
	Previous bool   `json:"previous"`
	Cover    string `json:"cover,omitempty"` // empreinte de la pochette, servie sur /api/son/pochette/{id}
}

// mediaActions sont les actions acceptées par la commande « media ».
var mediaActions = map[string]bool{"play": true, "pause": true, "next": true, "previous": true}

// mediaAliases relie un lecteur à son exe quand leurs noms n'ont rien en
// commun (clé : mot de l'identifiant annoncé à Windows).
var mediaAliases = map[string]string{
	"308046b0af4a39cb": "firefox", // Firefox installé dans son dossier habituel
	"zunemusic":        "microsoft.media.player",
}

// mediaCommonWords ne désignent aucune application en particulier.
var mediaCommonWords = map[string]bool{"app": true, "com": true, "exe": true, "inc": true, "microsoft": true, "squirrel": true}

// plain garde les lettres et les chiffres, en minuscules : « Opera_GX » → « operagx ».
func plain(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, s)
}

// matchPlayer trouve l'application du mélangeur à laquelle appartient un
// lecteur, "" si aucune. Windows ne donne pas son processus, seulement un
// identifiant choisi par l'application : « Spotify.exe »,
// « SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify », « com.deezer.deezer-desktop »,
// « Chrome »… On y cherche le nom de l'exe : un mot entier d'abord, sinon le
// début d'un mot (« OperaStable »), le nom le plus long l'emportant.
func matchPlayer(source string, ids []string) string {
	words := strings.FieldsFunc(source, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	best, bestScore := "", 0
	for _, id := range ids {
		name := plain(id)
		if id == SystemID || name == "" || mediaCommonWords[name] {
			continue
		}
		score := 0
		if plain(strings.TrimSuffix(strings.ToLower(source), ".exe")) == name {
			score = 2000
		}
		for _, w := range words {
			w = strings.ToLower(w)
			switch {
			case w == name || mediaAliases[w] == id:
				score = max(score, 1000+len(name))
			case len(name) >= 4 && strings.HasPrefix(w, name):
				score = max(score, len(name))
			}
		}
		if score > bestScore {
			best, bestScore = id, score
		}
	}
	return best
}

// assignPlayers donne à chaque application son lecteur : celui qui joue
// d'abord, sinon le premier annoncé par Windows.
func assignPlayers(players []Player, ids []string) map[string]Player {
	out := map[string]Player{}
	for _, p := range players {
		id := matchPlayer(p.Source, ids)
		if id == "" {
			continue
		}
		if old, ok := out[id]; !ok || (p.Playing && !old.Playing) {
			out[id] = p
		}
	}
	return out
}

// media est ce que la page affiche d'un lecteur.
func (p Player) media(cover string) *Media {
	return &Media{Title: p.Title, Artist: p.Artist, Playing: p.Playing,
		Play: p.CanPlay, Pause: p.CanPause, Next: p.CanNext, Previous: p.CanPrevious, Cover: cover}
}

// maxCover borne la taille d'une pochette.
const maxCover = 4 << 20

// cover est une pochette gardée tant que le morceau ne change pas.
type cover struct {
	track string
	reads int // lectures faites pour ce morceau
	data  []byte
	hash  string
}

// coverReads : la pochette est relue quelques fois après un changement de
// morceau, car certains lecteurs l'annoncent après le titre.
const coverReads = 4

// set retient une pochette, seulement si c'est bien une image.
func (c *cover) set(data []byte) {
	if len(data) == 0 || len(data) > maxCover || !strings.HasPrefix(http.DetectContentType(data), "image/") {
		c.data, c.hash = nil, ""
		return
	}
	h := fnv.New64a()
	h.Write(data)
	c.data, c.hash = data, fmt.Sprintf("%016x", h.Sum64())
}
