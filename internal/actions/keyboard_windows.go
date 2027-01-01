//go:build windows

package actions

import (
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	procSendInput = user32.NewProc("SendInput")
)

const (
	inputMouse          = 0
	inputKeyboard       = 1
	keyeventfExtended   = 0x0001
	keyeventfKeyUp      = 0x0002
	keyeventfScanCode   = 0x0008
	mouseeventfWheel    = 0x0800
	wheelDelta          = 120 // un cran vers le haut
	gameExecutableLower = "starcitizen.exe"
)

// keyboardInput reproduit la structure INPUT de Windows (64 bits : 40 octets), avec une touche (KEYBDINPUT).
// Pour la souris (MOUSEINPUT), time est à la place de mouseData (les crans de molette) et mouse à celle de dwFlags,
// où le clavier n'a que du remplissage. Le reste à zéro : le curseur ne bouge pas.
type keyboardInput struct {
	typ   uint32
	_     uint32
	wVk   uint16
	wScan uint16
	flags uint32
	time  uint32
	mouse uint32
	extra uintptr
	_     [8]byte
}

// SystemKeyboard envoie de vraies frappes via SendInput, en codes de scan.
type SystemKeyboard struct{}

// NewSystemKeyboard renvoie le clavier du système.
func NewSystemKeyboard() Keyboard { return SystemKeyboard{} }

// inputs prépare l'appel à SendInput : une entrée par touche, ou par cran de molette, qui part à l'appui et n'a pas de relâchement.
func inputs(keys []Key, up bool) []keyboardInput {
	in := make([]keyboardInput, 0, len(keys))
	for _, k := range keys {
		if k.Wheel {
			if !up {
				in = append(in, keyboardInput{typ: inputMouse, time: wheelDelta, mouse: mouseeventfWheel})
			}
			continue
		}
		flags := uint32(keyeventfScanCode)
		if k.Extended {
			flags |= keyeventfExtended
		}
		if up {
			flags |= keyeventfKeyUp
		}
		in = append(in, keyboardInput{typ: inputKeyboard, wScan: k.Scan, flags: flags})
	}
	return in
}

func send(keys []Key, up bool) error {
	in := inputs(keys, up)
	if len(in) == 0 {
		return nil
	}
	n, _, err := procSendInput.Call(uintptr(len(in)), uintptr(unsafe.Pointer(&in[0])), unsafe.Sizeof(in[0]))
	if int(n) != len(in) {
		return err
	}
	return nil
}

// Down enfonce les touches dans l'ordre donné.
func (SystemKeyboard) Down(keys []Key) error { return send(keys, false) }

// Up relâche les touches dans l'ordre inverse.
func (SystemKeyboard) Up(keys []Key) error { return send(reversed(keys), true) }

// GameForeground vérifie que la fenêtre active appartient à StarCitizen.exe.
func (SystemKeyboard) GameForeground() (bool, error) {
	hwnd := windows.GetForegroundWindow()
	if hwnd == 0 {
		return false, nil
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(hwnd, &pid); err != nil {
		return false, err
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false, err
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, windows.MAX_PATH)
	size := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &size); err != nil {
		return false, err
	}
	name := strings.ToLower(filepath.Base(windows.UTF16ToString(buf[:size])))
	return name == gameExecutableLower, nil
}

// La structure doit faire exactement 40 octets, comme INPUT sous Windows 64 bits.
var (
	_ [40 - unsafe.Sizeof(keyboardInput{})]byte
	_ [unsafe.Sizeof(keyboardInput{}) - 40]byte
)
