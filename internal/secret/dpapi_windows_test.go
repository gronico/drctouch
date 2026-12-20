//go:build windows

package secret

import (
	"bytes"
	"testing"
)

func TestDPAPIAllerRetour(t *testing.T) {
	plain := []byte("clé de l'autorité")
	sealed, err := DPAPI{}.Seal(plain)
	if err != nil {
		t.Fatal(err)
	}
	got, err := DPAPI{}.Open(sealed)
	if err != nil || !bytes.Equal(got, plain) {
		t.Fatalf("Open = %q, %v", got, err)
	}
}

// Un secret scellé par GroTouch (avant le renommage) doit rester lisible :
// sinon DRCTouch s'arrête au lancement sur « clé de l'autorité : The data is invalid ».
func TestDPAPISecretScelleParGroTouch(t *testing.T) {
	plain := []byte("clé scellée par GroTouch")
	sealed, err := protect(plain, []byte("GroTouch v1"))
	if err != nil {
		t.Fatal(err)
	}
	got, err := DPAPI{}.Open(sealed)
	if err != nil || !bytes.Equal(got, plain) {
		t.Fatalf("Open = %q, %v", got, err)
	}
}

func TestDPAPIEntropieInconnueRefusee(t *testing.T) {
	sealed, err := protect([]byte("x"), []byte("autre application"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := (DPAPI{}).Open(sealed); err == nil {
		t.Fatal("un secret scellé avec une autre entropie ne doit pas s'ouvrir")
	}
}
