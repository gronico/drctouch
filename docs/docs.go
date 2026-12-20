// Package docs embarque la documentation Markdown de DRCTouch pour la servir
// sur le serveur web (/docs/), rendue en HTML ou telle quelle.
package docs

import (
	"bytes"
	"embed"
	"io/fs"
	"regexp"
	"sort"
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
)

//go:embed *.md captures/*.png
var files embed.FS

// Page est une page de documentation.
type Page struct {
	Name  string // nom du fichier, par exemple "guide.md"
	Title string // premier titre de niveau 1
}

// order fixe l'ordre du sommaire ; les pages non listées viennent ensuite.
var order = []string{"index.md", "guide.md", "boutons-et-pages.md", "configuration.md", "securite.md", "apres-un-patch.md", "architecture.md", "protocole.md", "tests.md"}

var md = goldmark.New(
	// Tableaux, listes de tâches, liens automatiques. Le HTML brut éventuel
	// dans les fichiers n'est pas recopié (mode sûr par défaut de goldmark).
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithParserOptions(parser.WithAutoHeadingID()),
)

// Pages renvoie la liste des pages, dans l'ordre du sommaire.
func Pages() []Page {
	entries, _ := fs.Glob(files, "*.md")
	rank := func(n string) int {
		for i, o := range order {
			if o == n {
				return i
			}
		}
		return len(order)
	}
	sort.Slice(entries, func(i, j int) bool {
		ri, rj := rank(entries[i]), rank(entries[j])
		if ri != rj {
			return ri < rj
		}
		return entries[i] < entries[j]
	})
	out := make([]Page, 0, len(entries))
	for _, n := range entries {
		b, _ := files.ReadFile(n)
		out = append(out, Page{Name: n, Title: Title(b, n)})
	}
	return out
}

// Source renvoie le Markdown d'une page.
func Source(name string) ([]byte, bool) {
	if !valid.MatchString(name) {
		return nil, false
	}
	b, err := files.ReadFile(name)
	return b, err == nil
}

var valid = regexp.MustCompile(`^[a-z0-9-]+\.md$`)

// Title renvoie le premier titre « # … » d'un fichier Markdown.
func Title(b []byte, fallback string) string {
	for _, line := range strings.Split(string(b), "\n") {
		if t, ok := strings.CutPrefix(strings.TrimSpace(line), "# "); ok {
			return strings.TrimSpace(t)
		}
	}
	return fallback
}

// HTML rend une page en HTML (fragment, sans <html>).
func HTML(name string) ([]byte, bool) {
	src, ok := Source(name)
	if !ok {
		return nil, false
	}
	var buf bytes.Buffer
	if err := md.Convert(src, &buf); err != nil {
		return nil, false
	}
	return buf.Bytes(), true
}

// Capture renvoie une capture d'écran de la documentation (captures/<nom>.png),
// prise par le test navigateur.
func Capture(name string) ([]byte, bool) {
	if !validCapture.MatchString(name) {
		return nil, false
	}
	b, err := files.ReadFile("captures/" + name)
	return b, err == nil
}

var validCapture = regexp.MustCompile(`^[a-z0-9-]+\.png$`)
