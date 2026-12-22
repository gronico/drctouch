//go:build windows

package tray

import (
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// Préférence lue dans une clé de test : 0 → sombre, 1 → clair, absente → clair.
func TestAppsUseDark(t *testing.T) {
	old := personalizeKey
	personalizeKey = `Software\DRCTouch-test-theme\Personalize`
	t.Cleanup(func() {
		personalizeKey = old
		registry.DeleteKey(registry.CURRENT_USER, `Software\DRCTouch-test-theme\Personalize`)
		registry.DeleteKey(registry.CURRENT_USER, `Software\DRCTouch-test-theme`)
	})
	if appsUseDark() {
		t.Fatal("clé absente : sombre")
	}
	k, _, err := registry.CreateKey(registry.CURRENT_USER, personalizeKey, registry.SET_VALUE)
	if err != nil {
		t.Fatal(err)
	}
	defer k.Close()
	if appsUseDark() {
		t.Fatal("valeur absente : sombre")
	}
	k.SetDWordValue("AppsUseLightTheme", 0)
	if !appsUseDark() {
		t.Fatal("AppsUseLightTheme = 0 : clair")
	}
	k.SetDWordValue("AppsUseLightTheme", 1)
	if appsUseDark() {
		t.Fatal("AppsUseLightTheme = 1 : sombre")
	}
}

// WM_SETTINGCHANGE : seul « ImmersiveColorSet » change le mode.
func TestIsColorSetChange(t *testing.T) {
	for s, want := range map[string]bool{"ImmersiveColorSet": true, "Policy": false, "": false} {
		p, _ := windows.UTF16PtrFromString(s)
		if got := isColorSetChange(uintptr(unsafe.Pointer(p))); got != want {
			t.Errorf("%q : %v", s, got)
		}
	}
	if isColorSetChange(0) {
		t.Error("lParam nul")
	}
}
