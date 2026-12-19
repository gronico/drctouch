package ships

import (
	"strings"
	"unicode"
)

// Correspondance entre le vaisseau du jeu (classe AEGS_Gladius, nom affiché
// « Aegis Gladius ») et le nom officiel de la liste RSI (« Gladius »).
//
// Le jeu et le site n'écrivent pas les noms de la même façon :
//
//	ANVL_Hornet_F7C_Mk2        → F7C Hornet Mk II     (Mk2 = Mk II, ordre libre)
//	ANVL_Hornet_F7CM_Mk2       → F7C-M Super Hornet Mk II (tiret, mot en plus)
//	KRIG_L22_AlphaWolf         → L-22 Alpha Wolf      (mots collés)
//	ORIG_890Jump               → 890 Jump
//	XNAA_SanTokYai             → San'tok.yāi          (accents, ponctuation)
//	ARGO_CSV_SM                → CSV-SM
//	CRUS_Starlifter_C2         → C2 Hercules          (ancien nom de série)
//	ARGO_MOLE_Carbon           → Argo Mole Carbon Edition
//	MISC_Reliant, AEGS_Idris   → Reliant Kore, Idris-M (nom du jeu plus court)
//
// MatchRSIShip essaie, dans l'ordre :
//  1. un nom officiel dont tous les mots sont dans le nom du jeu ou la
//     classe ; le plus précis gagne (« Aurora Mk I MR » plutôt que « Aurora ») ;
//  2. un nom officiel qui contient tous les mots du modèle du jeu, avec le
//     moins de mots en plus (« Reliant » → « Reliant Kore ») ; même
//     constructeur seulement ;
//  3. au moins deux mots en commun et plus de mots communs que de mots
//     manquants (« Constellation Phoenix Emerald » → « Constellation Mk IV Phoenix »).
//
// D'abord parmi les vaisseaux du même constructeur (préfixe de la classe),
// puis, pour les règles 1 et 3, parmi tous.

// seriesAlias : anciens noms de série encore utilisés par le jeu.
var seriesAlias = map[string][]string{
	"starlifter":  {"hercules"},
	"starfighter": {"ares"},
	"runner":      {"mercury"}, // CRUS_Star_Runner → Mercury
}

// ignored : mots du nom officiel qui ne disent rien du vaisseau.
var ignored = map[string]bool{"edition": true}

// romans : Mk2 → Mk II.
var romans = map[string]string{"1": "i", "2": "ii", "3": "iii", "4": "iv", "5": "v", "6": "vi"}

// accents : lettre sans accent → lettres accentuées courantes.
var accents = map[rune]string{
	'a': "àáâãäåāăą",
	'c': "çćč",
	'e': "èéêëēėęě",
	'i': "ìíîïīį",
	'n': "ñńň",
	'o': "òóôõöøōő",
	'u': "ùúûüūůűų",
	'y': "ýÿ",
	'z': "žźż",
	's': "śš",
	'l': "ł",
}

// foldRune enlève l'accent des lettres latines courantes (ā → a).
func foldRune(r rune) rune {
	if r < 128 {
		return r
	}
	for plain, marked := range accents {
		if strings.ContainsRune(marked, r) {
			return plain
		}
	}
	return r
}

// splitCamel découpe un mot collé du jeu : AlphaWolf → Alpha Wolf,
// 890Jump → 890 Jump. F7CM, C8X, 100i restent entiers.
func splitCamel(s string) string {
	rs := []rune(s)
	var b strings.Builder
	for i, r := range rs {
		if i > 0 && unicode.IsUpper(r) && i+1 < len(rs) && unicode.IsLower(rs[i+1]) &&
			(unicode.IsLower(rs[i-1]) || unicode.IsDigit(rs[i-1])) {
			b.WriteByte(' ')
		}
		b.WriteRune(r)
	}
	return b.String()
}

// unit est un mot du nom officiel. « F7C-M » donne joined = f7cm et
// parts = [f7c m] : il correspond à « F7CM » comme à « F7C M ».
type unit struct {
	joined string
	parts  []string
}

// officialUnits découpe un nom officiel. L'apostrophe et le point collent
// (San'tok.yāi → santokyai), le tiret relie (Idris-M), le reste sépare.
func officialUnits(name string) []unit {
	var out []unit
	for _, f := range strings.FieldsFunc(normalize(name), func(r rune) bool { return r == ' ' }) {
		parts := strings.FieldsFunc(f, func(r rune) bool { return r == '-' })
		if len(parts) == 0 {
			continue
		}
		joined := strings.Join(parts, "")
		if ignored[joined] {
			continue
		}
		out = append(out, unit{joined: joined, parts: parts})
	}
	return out
}

// normalize met en minuscules sans accents ; garde lettres, chiffres,
// espaces et tirets ; enlève apostrophes et points.
func normalize(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		r = foldRune(r)
		switch {
		case 'a' <= r && r <= 'z', '0' <= r && r <= '9', r == '-':
			b.WriteRune(r)
		case r == '\'' || r == '’' || r == '.':
		default:
			b.WriteByte(' ')
		}
	}
	return b.String()
}

// gameWords découpe un nom du jeu : mots séparés et collés (AlphaWolf),
// Mk2 → mk ii, plus chaque paire de mots voisins collée (CSV SM → csvsm,
// Idris P → idrisp) et chaque fin du nom collée (San Tok Yai → santokyai).
func gameWords(s string) []string {
	raw := strings.Fields(strings.ReplaceAll(normalize(splitCamel(s)), "-", " "))
	var ws []string
	for i := 0; i < len(raw); i++ {
		w := raw[i]
		switch {
		case w == "mk" && i+1 < len(raw) && romans[raw[i+1]] != "":
			ws = append(ws, "mk", romans[raw[i+1]])
			i++
		case strings.HasPrefix(w, "mk") && romans[w[2:]] != "":
			ws = append(ws, "mk", romans[w[2:]])
		case strings.HasPrefix(w, "mk") && len(w) > 2 && strings.Trim(w[2:], "iv") == "":
			ws = append(ws, "mk", w[2:])
		default:
			ws = append(ws, w)
		}
	}
	out := append([]string{}, ws...)
	for i := 0; i+1 < len(ws); i++ {
		out = append(out, ws[i]+ws[i+1])
	}
	for i := 0; i+2 < len(ws); i++ { // XNAA San Tok Yai → santokyai
		out = append(out, strings.Join(ws[i:], ""))
	}
	for _, w := range ws {
		out = append(out, seriesAlias[w]...)
	}
	return out
}

// MatchRSIShip choisit le vaisseau de la liste RSI qui correspond au
// vaisseau du jeu (voir les règles en tête de fichier).
func MatchRSIShip(list []RSIShip, class, name string) (RSIShip, bool) {
	code, model := "", class
	if i := strings.IndexByte(class, '_'); i > 0 {
		code, model = strings.ToUpper(class[:i]), class[i+1:]
	}
	model = strings.ReplaceAll(model, "_", " ")
	have := map[string]bool{}
	for _, w := range gameWords(name + " " + strings.ReplaceAll(class, "_", " ")) {
		have[w] = true
	}
	// Mots qui décrivent le modèle d'après la classe (sans le constructeur ni
	// les alias) : la règle 2 exige de tous les retrouver.
	var modelWords []string
	for _, w := range strings.Fields(strings.ReplaceAll(normalize(splitCamel(model)), "-", " ")) {
		if strings.HasPrefix(w, "mk") && len(w) > 2 {
			continue // Mk2 : vérifié par les règles 1 et 3
		}
		modelWords = append(modelWords, w)
	}

	type cand struct {
		ship                     RSIShip
		rule, common, missing, i int
	}
	better := func(a, b cand) bool { // a passe-t-il devant b ?
		if a.rule != b.rule {
			return a.rule < b.rule
		}
		switch a.rule {
		case 1:
			if a.common != b.common {
				return a.common > b.common
			}
		case 2:
			if a.missing != b.missing {
				return a.missing < b.missing
			}
		default:
			if sa, sb := 2*a.common-a.missing, 2*b.common-b.missing; sa != sb {
				return sa > sb
			}
		}
		return a.i < b.i // à égalité, l'ordre de la liste (le modèle de base d'abord)
	}
	pick := func(sameMaker bool) (RSIShip, bool) {
		var best *cand
		for i, s := range list {
			if sameMaker && !strings.EqualFold(s.Code, code) {
				continue
			}
			units := officialUnits(s.Name)
			common, missing := 0, 0
			for _, u := range units {
				ok := have[u.joined]
				if !ok && len(u.parts) > 1 {
					ok = true
					for _, p := range u.parts {
						ok = ok && have[p]
					}
				}
				if ok {
					common++
				} else {
					missing++
				}
			}
			c := cand{ship: s, common: common, missing: missing, i: i}
			switch {
			case common > 0 && missing == 0:
				c.rule = 1
			case sameMaker && len(modelWords) > 0 && containsAll(units, modelWords):
				c.rule = 2
			case common >= 2 && 2*common-missing > 0:
				c.rule = 3
			default:
				continue
			}
			if best == nil || better(c, *best) {
				best = &c
			}
		}
		if best == nil {
			return RSIShip{}, false
		}
		return best.ship, true
	}
	if code != "" {
		if s, ok := pick(true); ok {
			return s, true
		}
	}
	return pick(false)
}

// containsAll dit si chaque mot se retrouve dans le nom officiel, en entier
// (« F7CM ») ou comme partie d'un mot à tiret (« Idris » dans « Idris-M »).
func containsAll(units []unit, ws []string) bool {
	for _, w := range ws {
		found := false
		for _, u := range units {
			if u.joined == w {
				found = true
				break
			}
			for _, p := range u.parts {
				if p == w {
					found = true
				}
			}
		}
		if !found {
			return false
		}
	}
	return true
}
