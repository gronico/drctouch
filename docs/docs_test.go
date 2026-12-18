package docs

import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestEveryPageRenders(t *testing.T) {
	pages := Pages()
	if len(pages) < 8 || pages[0].Name != "index.md" {
		t.Fatalf("sommaire : %+v", pages)
	}
	for _, p := range pages {
		h, ok := HTML(p.Name)
		if !ok || !strings.Contains(string(h), "<h1") {
			t.Errorf("%s : rendu impossible", p.Name)
		}
		if p.Title == p.Name {
			t.Errorf("%s : pas de titre de niveau 1", p.Name)
		}
	}
}

func TestInternalLinksResolve(t *testing.T) {
	link := regexp.MustCompile(`\]\(([a-z0-9-]+\.md)(#[^)]*)?\)`)
	for _, p := range Pages() {
		src, _ := Source(p.Name)
		for _, m := range link.FindAllStringSubmatch(string(src), -1) {
			if _, ok := Source(m[1]); !ok {
				t.Errorf("%s : lien vers %s introuvable", p.Name, m[1])
			}
		}
	}
}

func TestRejectsOtherFiles(t *testing.T) {
	for _, n := range []string{"../go.mod", "docs.go", "DOCS.MD", "a/b.md", ""} {
		if _, ok := Source(n); ok {
			t.Errorf("%q ne doit pas être servi", n)
		}
	}
}

func TestRawHTMLNotRendered(t *testing.T) {
	var buf strings.Builder
	if err := md.Convert([]byte("<script>alert(1)</script>\n\ntexte"), &buf); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(buf.String(), "<script>") {
		t.Fatal("le HTML brut des fichiers ne doit pas être recopié")
	}
}

// La page « Pages et boutons » doit citer chaque bouton livré.
func TestButtonsPageUpToDate(t *testing.T) {
	b, err := os.ReadFile("../internal/config/defaults/actions.json")
	if err != nil {
		t.Skip(err)
	}
	var f struct {
		Buttons map[string]struct{ Label string } `json:"buttons"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	src, _ := Source("boutons-et-pages.md")
	for id, btn := range f.Buttons {
		if !strings.Contains(string(src), "| "+btn.Label+" |") && !strings.Contains(string(src), "`"+id+"`") {
			t.Errorf("bouton %s (%s) absent de boutons-et-pages.md", id, btn.Label)
		}
	}
}
