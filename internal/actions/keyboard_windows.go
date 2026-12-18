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
	inputKeyboard       = 1
	keyeventfExtended   = 0x0001
	keyeventfKeyUp      = 0x0002
	keyeventfScanCode   = 0x0008
	gameExecutableLower = "starcitizen.exe"
)

// keyboardInput reproduit la structure INPUT de Windows (64 bits : 40 octets).
type keyboardInput struct {
	typ   uint32
	_     uint32
	wVk   uint16
	wScan uint16
	flags uint32
	time  uint32
	_     uint32
	extra uintptr
	_     [8]byte
}

// SystemKeyboard envoie de vraies frappes via SendInput, en codes de scan.
type SystemKeyboard struct{}

// NewSystemKeyboard renvoie le clavier du système.
func NewSystemKeyboard() Keyboard { return SystemKeyboard{} }

func send(keys []Key, up bool) error {
	if len(keys) == 0 {
		return nil
	}
	in := make([]keyboardInput, len(keys))
	for i, k := range keys {
		flags := uint32(keyeventfScanCode)
		if k.Extended {
			flags |= keyeventfExtended
		}
		if up {
			flags |= keyeventfKeyUp
		}
		in[i] = keyboardInput{typ: inputKeyboard, wScan: k.Scan, flags: flags}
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
