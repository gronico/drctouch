//go:build windows

package audio

import (
	"bytes"
	"errors"
	"image"
	"image/png"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Icône d'un exe en PNG : PrivateExtractIconsW donne l'icône à la taille
// voulue, GetDIBits ses pixels (BGRA), image/png l'encode. Pas besoin de COM.

var (
	user32                   = windows.NewLazySystemDLL("user32.dll")
	gdi32                    = windows.NewLazySystemDLL("gdi32.dll")
	procPrivateExtractIconsW = user32.NewProc("PrivateExtractIconsW")
	procGetIconInfo          = user32.NewProc("GetIconInfo")
	procDestroyIcon          = user32.NewProc("DestroyIcon")
	procGetDC                = user32.NewProc("GetDC")
	procReleaseDC            = user32.NewProc("ReleaseDC")
	procGetDIBits            = gdi32.NewProc("GetDIBits")
	procDeleteObject         = gdi32.NewProc("DeleteObject")
)

// IconSize est la taille des icônes envoyées à la page (pixels).
const IconSize = 64

type iconInfo struct {
	fIcon    int32
	xHotspot uint32
	yHotspot uint32
	hbmMask  uintptr
	hbmColor uintptr
}

type bitmapInfo struct {
	size          uint32
	width, height int32
	planes        uint16
	bitCount      uint16
	compression   uint32
	sizeImage     uint32
	xPels, yPels  int32
	clrUsed       uint32
	clrImportant  uint32
	colors        [4]uint32 // place pour une table de couleurs, inutile en 32 bits
}

var errNoIcon = errors.New("pas d'icône")

func (b *winBackend) Icon(exe string) ([]byte, error) {
	path, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return nil, err
	}
	var hicon uintptr
	n, _, _ := procPrivateExtractIconsW.Call(uintptr(unsafe.Pointer(path)), 0, IconSize, IconSize, uintptr(unsafe.Pointer(&hicon)), 0, 1, 0)
	if n == 0 || n == 0xFFFFFFFF || hicon == 0 {
		return nil, errNoIcon
	}
	defer procDestroyIcon.Call(hicon)
	var ii iconInfo
	if r, _, _ := procGetIconInfo.Call(hicon, uintptr(unsafe.Pointer(&ii))); r == 0 {
		return nil, errNoIcon
	}
	if ii.hbmMask != 0 {
		defer procDeleteObject.Call(ii.hbmMask)
	}
	if ii.hbmColor == 0 {
		return nil, errNoIcon // icône monochrome : rare, ignorée
	}
	defer procDeleteObject.Call(ii.hbmColor)
	hdc, _, _ := procGetDC.Call(0)
	if hdc == 0 {
		return nil, errNoIcon
	}
	defer procReleaseDC.Call(0, hdc)
	color, ok := dibits(hdc, ii.hbmColor)
	if !ok {
		return nil, errNoIcon
	}
	// Les vieilles icônes n'ont pas de transparence dans leurs pixels : on la
	// prend alors dans le masque (noir = opaque).
	transparent := true
	for i := 3; i < len(color); i += 4 {
		if color[i] != 0 {
			transparent = false
			break
		}
	}
	var mask []byte
	if transparent && ii.hbmMask != 0 {
		mask, _ = dibits(hdc, ii.hbmMask)
	}
	img := image.NewNRGBA(image.Rect(0, 0, IconSize, IconSize))
	for i := 0; i+3 < len(color) && i+3 < len(img.Pix); i += 4 {
		img.Pix[i+0] = color[i+2]
		img.Pix[i+1] = color[i+1]
		img.Pix[i+2] = color[i+0]
		a := color[i+3]
		if transparent {
			a = 255
			if mask != nil && mask[i] != 0 {
				a = 0
			}
		}
		img.Pix[i+3] = a
	}
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// dibits lit les pixels d'une image GDI en 32 bits, de haut en bas.
func dibits(hdc, hbm uintptr) ([]byte, bool) {
	bi := bitmapInfo{width: IconSize, height: -IconSize, planes: 1, bitCount: 32}
	bi.size = uint32(unsafe.Offsetof(bi.colors))
	buf := make([]byte, IconSize*IconSize*4)
	r, _, _ := procGetDIBits.Call(hdc, hbm, 0, IconSize, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&bi)), 0)
	return buf, r != 0
}
