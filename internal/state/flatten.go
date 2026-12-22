// Package state transforme les messages de télémétrie en un état à plat
// (chemin → valeur), calcule les différences entre deux états et en déduit
// des événements (décollage, atterrissage, saut quantique…).
package state

import (
	"math"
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
//
// Pour des messages qui se suivent (télémétrie), un Flattener évite de refaire
// les mêmes chemins à chaque fois.
func Flatten(m protoreflect.Message, mapping Mapping) Values {
	return NewFlattener(mapping).Flatten(m)
}

// Flattener aplatit les messages d'un même flux. Il retient le chemin de
// chaque champ déjà rencontré, renommage compris : d'une trame à l'autre, les
// chemins sont les mêmes. À utiliser depuis une seule tâche.
type Flattener struct {
	root *msgNode
	size int // nombre de valeurs du message précédent
}

// msgNode est un emplacement de message dans l'état : la racine, un
// sous-message, ou un élément de liste (chemins relatifs à l'élément).
type msgNode struct {
	src, dst string  // chemin dans le jeu, et chemin DRCTouch
	mapping  Mapping // nil dans un élément de liste : ses champs gardent leur nom
	fields   map[protoreflect.FieldNumber]*fieldNode
}

type fieldNode struct {
	path string
	sub  *msgNode // champ message, ou liste de messages
}

// NewFlattener prépare l'aplatissement d'un flux.
func NewFlattener(mapping Mapping) *Flattener {
	return &Flattener{root: newNode("", "", mapping)}
}

func newNode(src, dst string, mapping Mapping) *msgNode {
	return &msgNode{src: src, dst: dst, mapping: mapping, fields: map[protoreflect.FieldNumber]*fieldNode{}}
}

// Flatten renvoie un nouvel état : les précédents ne sont jamais modifiés.
func (f *Flattener) Flatten(m protoreflect.Message) Values {
	out := make(Values, f.size)
	f.root.flatten(out, m, true)
	f.size = len(out)
	return out
}

// field renvoie le chemin du champ, calculé à sa première apparition.
func (n *msgNode) field(fd protoreflect.FieldDescriptor) *fieldNode {
	if f := n.fields[fd.Number()]; f != nil {
		return f
	}
	name := string(fd.Name())
	src := join(n.src, name)
	// Un préfixe renommé vaut pour tout ce qui est dessous, sauf si un préfixe
	// plus long l'est aussi : il est rencontré plus bas et l'emporte.
	dst, renamed := n.mapping[src]
	if !renamed {
		dst = join(n.dst, name)
	}
	f := &fieldNode{path: dst}
	switch {
	case fd.Kind() != protoreflect.MessageKind && fd.Kind() != protoreflect.GroupKind:
	case fd.IsList():
		f.sub = newNode("", "", nil)
	default:
		f.sub = newNode(src, dst, n.mapping)
	}
	n.fields[fd.Number()] = f
	return f
}

func join(prefix, name string) string {
	if prefix == "" {
		return name
	}
	return prefix + "." + name
}

// flatten ajoute les champs de m à out ; false si le message est vide.
func (n *msgNode) flatten(out Values, m protoreflect.Message, root bool) bool {
	found := false
	m.Range(func(fd protoreflect.FieldDescriptor, v protoreflect.Value) bool {
		if root && fd.Name() == "events" || fd.IsMap() {
			return true // aucun champ map dans le schéma actuel ; ignoré par prudence
		}
		found = true
		f := n.field(fd)
		switch {
		case fd.IsList():
			out[f.path] = f.list(fd, v.List())
		case f.sub == nil:
			out[f.path] = scalar(fd, v)
		case !f.sub.flatten(out, v.Message(), false):
			// Message présent mais vide : on note sa présence, utile pour
			// les parties comme vehicle qui n'existent qu'assis.
			out[f.path] = map[string]any{}
		}
		return true
	})
	return found
}

func (f *fieldNode) list(fd protoreflect.FieldDescriptor, l protoreflect.List) []any {
	res := make([]any, 0, l.Len())
	for i := range l.Len() {
		if f.sub == nil {
			res = append(res, scalar(fd, l.Get(i)))
			continue
		}
		item := Values{}
		f.sub.flatten(item, l.Get(i).Message(), false)
		res = append(res, map[string]any(item))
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
