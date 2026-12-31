//go:build windows

package actions

import (
	"testing"
	"unsafe"
)

// Entrées de SendInput : une touche en code de scan, et le clic droit dans dwFlags de MOUSEINPUT, à l'octet 20, sans déplacement.
func TestSendInputEntries(t *testing.T) {
	if at := unsafe.Offsetof(keyboardInput{}.mouse); at != 20 {
		t.Errorf("dwFlags de la souris à l'octet %d", at)
	}
	keys, err := ParseKeys("LAlt+MouseRight")
	if err != nil {
		t.Fatal(err)
	}
	for up, want := range map[bool][2]keyboardInput{
		false: {{typ: 1, wScan: 0x38, flags: 0x0008}, {typ: 0, mouse: 0x0008}},
		true:  {{typ: 1, wScan: 0x38, flags: 0x000A}, {typ: 0, mouse: 0x0010}},
	} {
		got := inputs(keys, up)
		if len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
			t.Errorf("levé %v : %+v, attendu %+v", up, got, want)
		}
	}
}
