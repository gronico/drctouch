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

// Seule la clé « DRCTouch v1 » sert : Seal scelle avec elle, et un secret
// scellé avec l'ancienne clé « GroTouch v1 » ne s'ouvre plus.
func TestDPAPISeuleCleDRCTouch(t *testing.T) {
	plain := []byte("clé de l'autorité")
	sealed, err := DPAPI{}.Seal(plain)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := unprotect(sealed, []byte("DRCTouch v1")); err != nil || !bytes.Equal(got, plain) {
		t.Fatalf("pas scellé avec « DRCTouch v1 » : %q, %v", got, err)
	}
	old, err := protect(plain, []byte("GroTouch v1"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := (DPAPI{}).Open(old); err == nil {
		t.Fatal("un secret scellé avec « GroTouch v1 » ne doit plus s'ouvrir")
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
