package security

import (
	"errors"
	"testing"
)

func pairNamed(t *testing.T, r *Registry, name string) (Device, string) {
	t.Helper()
	d, token, err := r.Pair(r.NewPairing().Code, name)
	if err != nil {
		t.Fatal(err)
	}
	return d, token
}

func themeOf(t *testing.T, r *Registry, token string) Theme {
	t.Helper()
	d, err := r.Authenticate(token)
	if err != nil {
		t.Fatal(err)
	}
	if d.Theme == nil {
		return Theme{}
	}
	return *d.Theme
}

// Chaque appareil garde son thème après un redémarrage de DRCTouch.
func TestThemeKeptAfterRestart(t *testing.T) {
	dir := t.TempDir()
	r, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	tab, tabToken := pairNamed(t, r, "Tablette")
	tel, telToken := pairNamed(t, r, "Téléphone")
	a, b := Theme{Choice: ThemeAuto, Fallback: "argo", At: 5}, Theme{Choice: "drake", Fallback: "drctouch", At: 6}
	if err := errors.Join(r.SetTheme(tab.ID, a), r.SetTheme(tel.ID, b)); err != nil {
		t.Fatal(err)
	}
	if r, err = OpenRegistry(dir); err != nil { // sans Save : écrit à chaque choix
		t.Fatal(err)
	}
	if x, y := themeOf(t, r, tabToken), themeOf(t, r, telToken); x != a || y != b {
		t.Errorf("thèmes = %+v, %+v", x, y)
	}
}

func TestThemeRefused(t *testing.T) {
	r, err := OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	d, token := pairNamed(t, r, "Tablette")
	good := Theme{Choice: "rsi", Fallback: "argo", At: 5}
	if err := r.SetTheme(d.ID, good); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []Theme{{"zzz", "argo", 6}, {"rsi", "auto", 6}, {"", "", 6}, {"rsi", "argo", 0}} {
		if err := r.SetTheme(d.ID, bad); !errors.Is(err, ErrBadTheme) {
			t.Errorf("%+v : %v", bad, err)
		}
	}
	if got := themeOf(t, r, token); got != good {
		t.Errorf("thème = %+v", got)
	}
	if err := r.SetTheme("inconnu", good); !errors.Is(err, ErrBadToken) {
		t.Errorf("appareil inconnu : %v", err)
	}
}

// Appairé de nouveau sous le même nom (adresse du PC changée, navigateur vidé),
// l'appareil retrouve son thème ; un autre nom, ou un appareil supprimé, non.
func TestThemeAfterNewPairing(t *testing.T) {
	r, err := OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	old, _ := pairNamed(t, r, "Tablette")
	want := Theme{Choice: ThemeAuto, Fallback: "origin", At: 5}
	if err := r.SetTheme(old.ID, want); err != nil {
		t.Fatal(err)
	}
	again, token := pairNamed(t, r, "Tablette")
	if got := themeOf(t, r, token); got != want {
		t.Errorf("même nom : %+v", got)
	}
	if other, _ := pairNamed(t, r, "Téléphone"); other.Theme != nil {
		t.Errorf("autre nom : %+v", other.Theme)
	}
	if err := errors.Join(r.Revoke(old.ID), r.Revoke(again.ID)); err != nil {
		t.Fatal(err)
	}
	if d, _ := pairNamed(t, r, "Tablette"); d.Theme != nil {
		t.Errorf("appareils supprimés, thème resté : %+v", d.Theme)
	}
}
