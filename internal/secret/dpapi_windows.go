//go:build windows

package secret

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

// DPAPI chiffre avec la clé du compte Windows courant.
type DPAPI struct{}

// System renvoie la protection du système : DPAPI sous Windows.
func System() Box { return DPAPI{} }

var entropy = []byte("DRCTouch v1")

func blob(b []byte) *windows.DataBlob {
	if len(b) == 0 {
		return &windows.DataBlob{}
	}
	return &windows.DataBlob{Size: uint32(len(b)), Data: &b[0]}
}

func take(out *windows.DataBlob) []byte {
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	return append([]byte(nil), unsafe.Slice(out.Data, out.Size)...)
}

func (DPAPI) Seal(p []byte) ([]byte, error) {
	var out windows.DataBlob
	if err := windows.CryptProtectData(blob(p), nil, blob(entropy), 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out); err != nil {
		return nil, err
	}
	return take(&out), nil
}

func (DPAPI) Open(s []byte) ([]byte, error) {
	var out windows.DataBlob
	if err := windows.CryptUnprotectData(blob(s), nil, blob(entropy), 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out); err != nil {
		return nil, err
	}
	return take(&out), nil
}
