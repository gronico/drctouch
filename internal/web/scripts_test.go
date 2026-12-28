package web

import (
	"regexp"
	"slices"
	"strings"
	"testing"

	"drctouch/internal/security"
)

// Un fichier de la page (static/), en texte.
func pageFile(t *testing.T, name string) string {
	t.Helper()
	b, err := staticFS.ReadFile("static/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// Les scripts chargés par index.html, dans l'ordre. Un texte interdit se
// cherche dans tous : il ne doit pas revenir en changeant de fichier.
func pageScripts(t *testing.T) []string {
	t.Helper()
	var names []string
	for _, m := range regexp.MustCompile(`<script src="/([^"]+)"></script>`).FindAllStringSubmatch(pageFile(t, "index.html"), -1) {
		names = append(names, m[1])
	}
	if len(names) == 0 {
		t.Fatal("index.html : aucun script")
	}
	return names
}

// Tous les scripts se partagent la même portée : un nom déclaré deux fois en
// tête de fichier arrête le second fichier (« already been declared »), et rien
// ne le dit avant d'ouvrir la page. Les modules *-core.js gardent leurs noms
// pour eux.
func TestScriptsShareNoName(t *testing.T) {
	decl := regexp.MustCompile(`(?m)^(?:async )?(?:function\*?|const|let|class) ([\w$]+)`)
	group := regexp.MustCompile(`(?m)^(?:const|let) \{ ([^}]+) \} =`) // const { a, b } = …
	owner := map[string]string{}
	for _, name := range pageScripts(t) {
		js := pageFile(t, name)
		if strings.Contains(js, "\n(function (root) {") {
			continue
		}
		var names []string
		for _, m := range decl.FindAllStringSubmatch(js, -1) {
			names = append(names, m[1])
		}
		for _, m := range group.FindAllStringSubmatch(js, -1) {
			names = append(names, strings.Split(m[1], ", ")...)
		}
		for _, n := range names {
			if other, twice := owner[n]; twice {
				t.Errorf("%s est déclaré dans %s et dans %s", n, other, name)
			}
			owner[n] = name
		}
	}
	for _, must := range []string{"app", "deck", "son", "makeWidget", "makeButton", "showPage", "ENUM_FR"} {
		if owner[must] == "" {
			t.Errorf("%s n'est déclaré par aucun script : la recherche ne voit plus rien", must)
		}
	}
}

// Chaque script de static/ sert à une page : aucun oublié après un découpage.
func TestNoOrphanScript(t *testing.T) {
	used := map[string]bool{"admin.js": true, "ship-worker.js": true} // administration ; worker du modèle 3D
	for _, name := range pageScripts(t) {
		if used[name] {
			t.Errorf("%s chargé deux fois", name)
		}
		used[name] = true
	}
	files, err := staticFS.ReadDir("static")
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		if strings.HasSuffix(f.Name(), ".js") && !used[f.Name()] {
			t.Errorf("%s n'est chargé par aucune page", f.Name())
		}
	}
}

// Du HTML brut seulement pour les icônes fixes, jamais pour un texte : deux
// lignes connues dans toute la page.
func TestInnerHTMLOnlyForIcons(t *testing.T) {
	allowed := map[string]string{"icons.js": "s.innerHTML = PP_ICONS[name]", "son.js": "s.innerHTML = SON_ICONS[name]"}
	for _, name := range pageScripts(t) {
		for i, line := range strings.Split(pageFile(t, name), "\n") {
			code, _, _ := strings.Cut(line, "//")
			if !strings.Contains(code, "innerHTML") && !strings.Contains(code, "insertAdjacentHTML") && !strings.Contains(code, "outerHTML") {
				continue
			}
			if want := allowed[name]; want == "" || !strings.Contains(code, want) {
				t.Errorf("%s:%d : HTML brut interdit : %s", name, i+1, strings.TrimSpace(line))
			}
		}
	}
}

// La liste des thèmes que le PC accepte (security.Themes) est celle de la page.
func TestThemesMatchPage(t *testing.T) {
	js := pageFile(t, "skin-core.js")
	table := regexp.MustCompile(`const SKINS = \{([^}]+)\}`).FindStringSubmatch(js)
	if table == nil {
		t.Fatal("skin-core.js : table SKINS introuvable")
	}
	page := []string{"drctouch"}
	for _, m := range regexp.MustCompile(`: "([a-z]+)"`).FindAllStringSubmatch(table[1], -1) {
		page = append(page, m[1])
	}
	if !slices.Equal(page, security.Themes) {
		t.Errorf("page : %v\nPC : %v", page, security.Themes)
	}
}
