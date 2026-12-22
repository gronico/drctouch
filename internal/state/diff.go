package state

import (
	"reflect"
	"strings"
)

// Diff renvoie les chemins qui ont changé entre prev et next. Un chemin
// disparu vaut nil dans le résultat, pour que la page l'efface. Rien n'a
// changé : le résultat est vide (nil).
// Si filter n'est pas nil, seuls les chemins qu'il accepte sont comparés.
func Diff(prev, next Values, filter func(string) bool) Values {
	var out Values
	// Le filtre passe en dernier : il coûte plus cher que la comparaison, et la
	// plupart des valeurs ne changent pas d'un envoi à l'autre.
	add := func(k string, v any) {
		if filter != nil && !filter(k) {
			return
		}
		if out == nil {
			out = Values{}
		}
		out[k] = v
	}
	for k, v := range next {
		if old, ok := prev[k]; !ok || !equal(old, v) {
			add(k, v)
		}
	}
	for k := range prev {
		if _, ok := next[k]; !ok {
			add(k, nil)
		}
	}
	return out
}

// Apply applique à v un résultat de Diff : v devient l'état d'après.
func (v Values) Apply(diff Values) {
	for k, x := range diff {
		if x == nil {
			delete(v, k)
		} else {
			v[k] = x
		}
	}
}

// Select renvoie la partie de v acceptée par filter (tout si filter est nil).
func Select(v Values, filter func(string) bool) Values {
	out := make(Values, len(v))
	for k, val := range v {
		if filter == nil || filter(k) {
			out[k] = val
		}
	}
	return out
}

// PrefixFilter accepte un chemin s'il est égal à l'un des préfixes ou s'il
// se trouve dessous. Une liste vide accepte tout.
func PrefixFilter(prefixes []string) func(string) bool {
	if len(prefixes) == 0 {
		return nil
	}
	ps := append([]string(nil), prefixes...)
	return func(path string) bool {
		for _, p := range ps {
			if p == "" || under(path, p) {
				return true
			}
		}
		return false
	}
}

// under dit si path est prefix ou se trouve dessous (« a.b » sous « a », pas
// « ab »). Sans concaténation : appelé pour chaque chemin à chaque envoi.
func under(path, prefix string) bool {
	return strings.HasPrefix(path, prefix) && (len(path) == len(prefix) || path[len(prefix)] == '.')
}

func equal(a, b any) bool {
	switch x := a.(type) {
	case float64:
		y, ok := b.(float64)
		return ok && x == y
	case bool:
		y, ok := b.(bool)
		return ok && x == y
	case string:
		y, ok := b.(string)
		return ok && x == y
	case int64:
		y, ok := b.(int64)
		return ok && x == y
	}
	return reflect.DeepEqual(a, b)
}
