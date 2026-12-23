package audio

import (
	"sort"
	"strings"
)

// group relie une application du mélangeur à ses sessions.
type group struct {
	keys []string // Session.Key de chaque session
	exe  string   // chemin de l'exe, pour l'icône
}

// Build transforme ce que le backend a lu en état de la page Son : sessions
// regroupées par application, applications de priority d'abord (dans cet
// ordre), puis les autres par nom, les sons système à la fin.
func Build(raw Raw, priority []string) (State, map[string]group) {
	st := State{Available: true, Outputs: raw.Outputs, Output: raw.Output, Input: raw.Input}
	if st.Outputs == nil {
		st.Outputs = []Endpoint{}
	}
	groups := map[string]group{}
	apps := map[string]*App{}
	quality := map[string]int{}
	var order []string
	for _, s := range raw.Sessions {
		id := AppID(s)
		a, ok := apps[id]
		if !ok {
			a = &App{ID: id, Volume: s.Volume, Muted: true}
			a.Name, quality[id] = appName(id, s)
			apps[id] = a
			order = append(order, id)
		}
		g := groups[id]
		g.keys = append(g.keys, s.Key)
		if g.exe == "" {
			g.exe = s.Exe
		}
		groups[id] = g
		a.Sessions++
		// Plusieurs sessions : le curseur montre la plus forte, et
		// l'application n'est muette que si toutes ses sessions le sont.
		if s.Volume > a.Volume {
			a.Volume = s.Volume
		}
		a.Muted = a.Muted && s.Muted
		a.Active = a.Active || s.Active
		// Le nom le plus parlant des sessions l'emporte (nom donné par
		// l'application plutôt que nom de l'exe).
		if n, q := appName(id, s); q > quality[id] {
			a.Name, quality[id] = n, q
		}
	}
	rank := priorityRank(priority)
	st.Apps = make([]App, 0, len(order))
	for _, id := range order {
		a := apps[id]
		a.Volume = Clamp(a.Volume)
		_, a.Pinned = rank[id]
		a.Icon = groups[id].exe != ""
		st.Apps = append(st.Apps, *a)
	}
	sort.SliceStable(st.Apps, func(i, j int) bool { return appBefore(st.Apps[i], st.Apps[j], rank) })
	return st, groups
}

// priorityRank donne la place de chaque application de priority (nom d'exe,
// avec ou sans « .exe »).
func priorityRank(priority []string) map[string]int {
	rank := map[string]int{}
	for i, p := range priority {
		p = strings.ToLower(strings.TrimSpace(strings.TrimSuffix(strings.TrimSuffix(p, ".exe"), ".EXE")))
		if _, dup := rank[p]; p != "" && !dup {
			rank[p] = i
		}
	}
	return rank
}

// appBefore dit si a s'affiche avant b : applications de priority dans leur
// ordre, puis les autres par nom, les sons système à la fin.
func appBefore(a, b App, rank map[string]int) bool {
	ra, pa := rank[a.ID]
	rb, pb := rank[b.ID]
	switch {
	case pa && pb:
		return ra < rb
	case pa != pb:
		return pa
	case (a.ID == SystemID) != (b.ID == SystemID):
		return b.ID == SystemID
	}
	na, nb := strings.ToLower(a.Name), strings.ToLower(b.Name)
	if na != nb {
		return na < nb
	}
	return a.ID < b.ID
}

// AppLevels calcule le niveau de chaque application : le plus fort de ses
// sessions.
func AppLevels(p Peaks, groups map[string]group) Levels {
	lv := Levels{Output: percent(p.Output), Input: percent(p.Input), Apps: make(map[string]int, len(groups))}
	for id, g := range groups {
		m := 0.0
		for _, k := range g.keys {
			if v := p.Sessions[k]; v > m {
				m = v
			}
		}
		lv.Apps[id] = percent(m)
	}
	return lv
}
