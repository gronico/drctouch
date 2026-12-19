package state

import (
	"sort"
	"strings"

	"google.golang.org/protobuf/reflect/protoreflect"
)

// PathInfo décrit un chemin de télémétrie possible d'après le schéma du jeu,
// qu'il soit envoyé en ce moment ou non. L'onglet Debug s'en sert pour
// afficher toutes les valeurs, même celles que le jeu omet (zéro, faux).
type PathInfo struct {
	Path string `json:"path"`
	// Kind vaut bool, number, string, enum ou list.
	Kind string `json:"kind"`
	// Optional : absent veut dire « inconnu », pas zéro ou faux.
	Optional bool `json:"optional,omitempty"`
	// Enum liste les valeurs possibles (noms courts, comme Flatten).
	Enum []string `json:"enum,omitempty"`
	// Item liste les champs d'un élément pour une liste de messages.
	Item []string `json:"item,omitempty"`
	// Doc est le commentaire du schéma (en anglais, écrit par CIG).
	Doc string `json:"doc,omitempty"`
}

// maxPathDepth borne la descente dans un schéma qui deviendrait récursif.
const maxPathDepth = 12

// SchemaPaths liste tous les chemins aplatis que Flatten peut produire pour
// ce message, triés, avec le même renommage (mapping). La partie events,
// non aplatie, est laissée de côté comme dans Flatten.
func SchemaPaths(md protoreflect.MessageDescriptor, mapping Mapping) []PathInfo {
	var out []PathInfo
	walkPaths(&out, "", md, true, nil)
	for i := range out {
		out[i].Path = mapPath(out[i].Path, mapping)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}

// mapPath applique le renommage à un seul chemin (préfixe le plus long).
func mapPath(k string, mapping Mapping) string {
	best := ""
	for p := range mapping {
		if (k == p || strings.HasPrefix(k, p+".")) && len(p) > len(best) {
			best = p
		}
	}
	if best == "" {
		return k
	}
	return mapping[best] + k[len(best):]
}

func walkPaths(out *[]PathInfo, prefix string, md protoreflect.MessageDescriptor, root bool, chain []protoreflect.FullName) {
	if len(chain) >= maxPathDepth {
		return
	}
	for _, n := range chain {
		if n == md.FullName() {
			return // schéma récursif : on s'arrête
		}
	}
	chain = append(chain, md.FullName())
	fields := md.Fields()
	for i := 0; i < fields.Len(); i++ {
		fd := fields.Get(i)
		name := string(fd.Name())
		if root && name == "events" {
			continue
		}
		path := name
		if prefix != "" {
			path = prefix + "." + name
		}
		doc := fieldDoc(fd)
		switch {
		case fd.IsMap():
			// Comme Flatten : aucun champ map dans le schéma actuel.
		case fd.IsList():
			p := PathInfo{Path: path, Kind: "list", Doc: doc}
			if fd.Kind() == protoreflect.MessageKind {
				var items []PathInfo
				walkPaths(&items, "", fd.Message(), false, chain)
				for _, it := range items {
					p.Item = append(p.Item, it.Path)
				}
			}
			*out = append(*out, p)
		case fd.Kind() == protoreflect.MessageKind || fd.Kind() == protoreflect.GroupKind:
			walkPaths(out, path, fd.Message(), false, chain)
		default:
			p := PathInfo{Path: path, Kind: kindOf(fd), Optional: fd.HasOptionalKeyword(), Doc: doc}
			if fd.Kind() == protoreflect.EnumKind {
				vals := fd.Enum().Values()
				for j := 0; j < vals.Len(); j++ {
					if vals.Get(j).Number() == 0 {
						continue // UNSPECIFIED
					}
					p.Enum = append(p.Enum, EnumName(fd.Enum(), vals.Get(j).Number()))
				}
			}
			*out = append(*out, p)
		}
	}
}

func kindOf(fd protoreflect.FieldDescriptor) string {
	switch fd.Kind() {
	case protoreflect.BoolKind:
		return "bool"
	case protoreflect.EnumKind:
		return "enum"
	case protoreflect.StringKind, protoreflect.BytesKind:
		return "string"
	}
	return "number"
}

// fieldDoc renvoie le commentaire placé avant le champ, ou à défaut après.
func fieldDoc(fd protoreflect.FieldDescriptor) string {
	loc := fd.ParentFile().SourceLocations().ByDescriptor(fd)
	c := strings.TrimSpace(loc.LeadingComments)
	if c == "" {
		c = strings.TrimSpace(loc.TrailingComments)
	}
	return strings.Join(strings.Fields(c), " ")
}
