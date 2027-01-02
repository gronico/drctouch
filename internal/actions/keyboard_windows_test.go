//go:build windows

package actions

import (
	"slices"
	"testing"
	"unsafe"
)

// Entrées de SendInput : une touche en code de scan, et un cran de molette vers le haut (MOUSEINPUT : mouseData à l'octet 16,
// dwFlags à l'octet 20), sans déplacement, envoyé une seule fois.
func TestSendInputEntries(t *testing.T) {
	if data, flags := unsafe.Offsetof(keyboardInput{}.time), unsafe.Offsetof(keyboardInput{}.mouse); data != 16 || flags != 20 {
		t.Errorf("souris : mouseData à l'octet %d, dwFlags à l'octet %d", data, flags)
	}
	keys, err := ParseKeys("LAlt+WheelUp")
	if err != nil {
		t.Fatal(err)
	}
	for up, want := range map[bool][]keyboardInput{
		false: {{typ: 1, wScan: 0x38, flags: 0x0008}, {typ: 0, time: 120, mouse: 0x0800}},
		true:  {{typ: 1, wScan: 0x38, flags: 0x000A}},
	} {
		if got := inputs(keys, up); !slices.Equal(got, want) {
			t.Errorf("levé %v : %+v, attendu %+v", up, got, want)
		}
	}
	if got := inputs(keys[1:], true); len(got) != 0 {
		t.Errorf("molette seule : rien à relâcher, %+v", got)
	}
}
