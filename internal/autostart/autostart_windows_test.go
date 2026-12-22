//go:build windows

package autostart

import (
	"testing"

	"golang.org/x/sys/windows/registry"
)

// Activer, relire, couper, couper encore : dans une clé de test, pas dans la
// vraie clé Run de la session.
func TestSetEnabled(t *testing.T) {
	old := runKey
	runKey = `Software\DRCTouch-test-autostart\Run`
	t.Cleanup(func() {
		runKey = old
		registry.DeleteKey(registry.CURRENT_USER, `Software\DRCTouch-test-autostart\Run`)
		registry.DeleteKey(registry.CURRENT_USER, `Software\DRCTouch-test-autostart`)
	})
	if on, err := Enabled(); on || err != nil {
		t.Fatalf("clé absente : %v %v", on, err)
	}
	exe := `C:\Program Files\DRCTouch\DRCTouch.exe`
	if err := Set(true, exe); err != nil {
		t.Fatal(err)
	}
	if on, err := Enabled(); !on || err != nil {
		t.Fatalf("après activation : %v %v", on, err)
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		t.Fatal(err)
	}
	v, _, err := k.GetStringValue(ValueName)
	k.Close()
	if err != nil || v != Command(exe) {
		t.Fatalf("valeur %q %v", v, err)
	}
	for i := 0; i < 2; i++ {
		if err := Set(false, exe); err != nil {
			t.Fatalf("coupure %d : %v", i, err)
		}
	}
	if on, err := Enabled(); on || err != nil {
		t.Fatalf("après coupure : %v %v", on, err)
	}
}
