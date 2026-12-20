package main

import (
	"strings"
	"testing"

	"drctouch/internal/config"
)

// Message et code de sortie de -check-deck pour chaque cas.
func TestReportDeck(t *testing.T) {
	for _, c := range []struct {
		st   config.DefaultStatus
		code int
		want []string
	}{
		{config.DefaultStatus{Path: "d", State: config.DefaultMissing}, 0, []string{"absent", "sera créé"}},
		{config.DefaultStatus{Path: "d", State: config.DefaultCurrent, Glyphs: 5}, 0, []string{"à jour"}},
		{config.DefaultStatus{Path: "d", State: config.DefaultPrevious, Glyphs: 5}, 0, []string{"ancienne version connue", "remplacée"}},
		{config.DefaultStatus{Path: "d", State: config.DefaultPrevious}, 0, []string{"aucun \"glyph\"", "La version intégrée"}},
		{config.DefaultStatus{Path: "C:\\x\\deck.json", State: config.DefaultModified, Sum: "abc", Glyphs: 5}, 3,
			[]string{"ne sera PAS mis à jour", "C:\\x\\deck.json", "abc"}},
		{config.DefaultStatus{Path: "d", State: config.DefaultCurrent}, 3, []string{"aucun \"glyph\""}},
	} {
		var b strings.Builder
		if code := reportDeck(&b, c.st); code != c.code {
			t.Errorf("%+v : code %d, attendu %d", c.st, code, c.code)
		}
		for _, w := range c.want {
			if !strings.Contains(b.String(), w) {
				t.Errorf("%+v : %q absent de %q", c.st, w, b.String())
			}
		}
	}
}
