// Package state transforme les messages de télémétrie en un état à plat
// (chemin → valeur), calcule les différences entre deux états et en déduit
// des événements (décollage, atterrissage, saut quantique…).
package state

import (
	"math"
	"sort"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// Values est un état à plat : "vehicle.flight.instruments.speed" → 112.4.
// Les valeurs sont des types JSON simples : float64, int64, bool, string,
// []any ou map[string]any (pour les listes de messages).
type Values map[string]any

// Mapping renomme des préfixes de chemin, pour que la page garde des chemins
// stables si CIG réorganise le schéma. Clé = préfixe du jeu, valeur = préfixe
// DRCTouch. Le préfixe le plus long l'emporte.
type Mapping map[string]string

// DefaultMapping raccourcit les chemins les plus utilisés.
var DefaultMapping = Mapping{
	"vehicle.state": "vehicle",
}

// Flatten parcourt un message protobuf et renvoie ses champs renseignés.
// Le jeu omet les valeurs nulles ou fausses : un chemin absent vaut zéro ou
// faux, sauf pour les champs optionnels, où l'absence veut dire « pas de
// valeur ». La partie events n'est pas aplatie : voir Events.
func Flatten(m protoreflect.Message, mapping Mapping) Values {
	out := Values{}
	flattenInto(out, "", m, true)
	if len(mapping) == 0 {
		return out
	}
	return applyMapping(out, mapping)
}

func flattenInto(out Values, prefix string, m protoreflect.Message, root bool) {
	m.Range(func(fd protoreflect.FieldDescriptor, v protoreflect.Value) bool {
		name := string(fd.Name())
		if root && name == "events" {
			return true
		}
		path := name
		if prefix != "" {
			path = prefix + "." + name
		}
		switch {
		case fd.IsList():
			out[path] = listValue(fd, v.List())
		case fd.IsMap():
			// Aucun champ map dans le schéma actuel ; ignoré par prudence.
		case fd.Kind() == protoreflect.MessageKind || fd.Kind() == protoreflect.GroupKind:
			sub := v.Message()
			before := len(out)
			flattenInto(out, path, sub, false)
			if len(out) == before {
				// Message présent mais vide : on note sa présence, utile pour
				// les parties comme vehicle qui n'existent qu'assis.
				out[path] = map[string]any{}
			}
		default:
			out[path] = scalar(fd, v)
		}
		return true
	})
}

func listValue(fd protoreflect.FieldDescriptor, l protoreflect.List) []any {
	res := make([]any, 0, l.Len())
	for i := 0; i < l.Len(); i++ {
		v := l.Get(i)
		if fd.Kind() == protoreflect.MessageKind {
			sub := Values{}
			flattenInto(sub, "", v.Message(), false)
			res = append(res, map[string]any(sub))
		} else {
			res = append(res, scalar(fd, v))
		}
	}
	return res
}

func scalar(fd protoreflect.FieldDescriptor, v protoreflect.Value) any {
	switch fd.Kind() {
	case protoreflect.BoolKind:
		return v.Bool()
	case protoreflect.EnumKind:
		return EnumName(fd.Enum(), v.Enum())
	case protoreflect.FloatKind, protoreflect.DoubleKind:
		return round(v.Float())
	case protoreflect.Int32Kind, protoreflect.Sint32Kind, protoreflect.Sfixed32Kind,
		protoreflect.Int64Kind, protoreflect.Sint64Kind, protoreflect.Sfixed64Kind:
		return v.Int()
	case protoreflect.Uint32Kind, protoreflect.Fixed32Kind,
		protoreflect.Uint64Kind, protoreflect.Fixed64Kind:
		return int64(v.Uint())
	case protoreflect.StringKind:
		return v.String()
	case protoreflect.BytesKind:
		return nil
	}
	return v.Interface()
}

// EnumName renvoie le nom court d'une valeur d'énumération :
// ACTOR_LOCOMOTION_STATE_SEATED devient SEATED.
func EnumName(ed protoreflect.EnumDescriptor, n protoreflect.EnumNumber) string {
	vd := ed.Values().ByNumber(n)
	if vd == nil {
		return "UNKNOWN"
	}
	name := string(vd.Name())
	if zero := ed.Values().ByNumber(0); zero != nil {
		prefix := strings.TrimSuffix(string(zero.Name()), "UNSPECIFIED")
		name = strings.TrimPrefix(name, prefix)
	}
	return name
}

// round limite les flottants à 4 décimales : cela supprime le bruit des
// float32 et évite d'envoyer des changements invisibles à l'écran.
func round(f float64) float64 {
	if math.IsNaN(f) || math.IsInf(f, 0) || math.Abs(f) > 1e30 {
		// 4.10.3 envoie 3.4e38 pour « pas de valeur » (altitude sans planète).
		return 0
	}
	return math.Round(f*1e4) / 1e4
}

func applyMapping(in Values, mapping Mapping) Values {
	prefixes := make([]string, 0, len(mapping))
	for p := range mapping {
		prefixes = append(prefixes, p)
	}
	sort.Slice(prefixes, func(i, j int) bool { return len(prefixes[i]) > len(prefixes[j]) })
	out := make(Values, len(in))
	for k, v := range in {
		nk := k
		for _, p := range prefixes {
			if k == p || strings.HasPrefix(k, p+".") {
				nk = mapping[p] + k[len(p):]
				break
			}
		}
		out[nk] = v
	}
	return out
}
