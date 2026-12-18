package state

import (
	"reflect"
	"strings"
)

// Diff renvoie les chemins qui ont changé entre prev et next. Un chemin
// disparu vaut nil dans le résultat, pour que la page l'efface.
// Si filter n'est pas nil, seuls les chemins qu'il accepte sont comparés.
func Diff(prev, next Values, filter func(string) bool) Values {
	out := Values{}
	for k, v := range next {
		if filter != nil && !filter(k) {
			continue
		}
		if old, ok := prev[k]; !ok || !equal(old, v) {
			out[k] = v
		}
	}
	for k := range prev {
		if filter != nil && !filter(k) {
			continue
		}
		if _, ok := next[k]; !ok {
			out[k] = nil
		}
	}
	return out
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
			if p == "" || path == p || strings.HasPrefix(path, p+".") {
				return true
			}
		}
		return false
	}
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
