package main

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

var le = binary.LittleEndian

// icoEntries lit un .ico : taille (0 = 256), nombre de bits, et l'image PNG de chaque entrée.
func icoEntries(t *testing.T, ico []byte) (dims []int, imgs [][]byte) {
	t.Helper()
	if len(ico) < 6 || le.Uint16(ico[0:]) != 0 || le.Uint16(ico[2:]) != 1 {
		t.Fatalf("en-tête .ico invalide")
	}
	n := int(le.Uint16(ico[4:]))
	for i := 0; i < n; i++ {
		e := ico[6+16*i:]
		d := int(e[0])
		if d == 0 {
			d = 256
		}
		if e[0] != e[1] || le.Uint16(e[6:]) != 32 {
			t.Errorf("entrée %d : %d×%d, %d bits", i, e[0], e[1], le.Uint16(e[6:]))
		}
		size, off := le.Uint32(e[8:]), le.Uint32(e[12:])
		if int(off+size) > len(ico) {
			t.Fatalf("entrée %d hors du fichier", i)
		}
		dims, imgs = append(dims, d), append(imgs, ico[off:off+size])
	}
	return dims, imgs
}

func TestBuildICO(t *testing.T) {
	pngs := [][]byte{[]byte("A"), []byte("BB"), []byte("CCC")}
	dims, imgs := icoEntries(t, buildICO([]int{256, 32, 16}, pngs))
	if len(dims) != 3 || dims[0] != 256 || dims[1] != 32 || dims[2] != 16 {
		t.Fatalf("tailles : %v", dims)
	}
	for i := range pngs {
		if !bytes.Equal(imgs[i], pngs[i]) {
			t.Errorf("image %d : %q", i, imgs[i])
		}
	}
}

func TestBuildSyso(t *testing.T) {
	pngs := [][]byte{bytes.Repeat([]byte{1}, 11), bytes.Repeat([]byte{2}, 5)}
	o := buildSyso([]int{256, 16}, pngs)
	if le.Uint16(o[0:]) != 0x8664 || le.Uint16(o[2:]) != 1 {
		t.Fatalf("en-tête COFF : machine %#x, %d sections", le.Uint16(o[0:]), le.Uint16(o[2:]))
	}
	sh := o[20:60]
	if string(sh[:5]) != ".rsrc" {
		t.Fatalf("section %q", sh[:8])
	}
	size, raw := le.Uint32(sh[16:]), le.Uint32(sh[20:])
	nrel := le.Uint16(sh[32:])
	sec := o[raw : raw+size]
	if nrel != 3 {
		t.Errorf("relocations : %d, 3 attendues (2 icônes + le groupe)", nrel)
	}
	// Racine : RT_ICON (3) puis RT_GROUP_ICON (14).
	if le.Uint16(sec[14:]) != 2 || le.Uint32(sec[16:]) != rtIcon || le.Uint32(sec[24:]) != rtGroupIcon {
		t.Fatalf("racine des ressources : %v", sec[:32])
	}
	// Suit RT_GROUP_ICON → ID 1 → langue → données : GRPICONDIR de 2 images.
	sub := func(at int, i int) (id, target uint32) {
		e := sec[at+16+8*i:]
		return le.Uint32(e), le.Uint32(e[4:]) &^ 0x80000000
	}
	_, g := sub(0, 1)
	id, l := sub(int(g), 0)
	if id != groupID {
		t.Errorf("groupe d'icônes : ID %d", id)
	}
	lang, de := sub(int(l), 0)
	if lang != langEnUS {
		t.Errorf("langue : %#x", lang)
	}
	at, n := le.Uint32(sec[de:]), le.Uint32(sec[de+4:])
	grp := sec[at : at+n]
	if le.Uint16(grp[2:]) != 1 || le.Uint16(grp[4:]) != 2 || grp[6] != 0 || grp[6+14] != 16 || le.Uint16(grp[6+12:]) != 1 || le.Uint16(grp[6+14+12:]) != 2 {
		t.Errorf("groupe d'icônes : %v", grp)
	}
	// Première icône : les octets du PNG.
	_, ic := sub(0, 0)
	_, l1 := sub(int(ic), 0)
	_, de1 := sub(int(l1), 0)
	at1, n1 := le.Uint32(sec[de1:]), le.Uint32(sec[de1+4:])
	if !bytes.Equal(sec[at1:at1+n1], pngs[0]) {
		t.Error("données de la première icône")
	}
}

// Fichiers committés : l'icône a ses 7 tailles en PNG, le .syso est là pour windows/amd64.
func TestCommittedIcon(t *testing.T) {
	root := filepath.Join("..", "..")
	ico, err := os.ReadFile(filepath.Join(root, "assets", "icone", "drctouch.ico"))
	if err != nil {
		t.Fatal(err)
	}
	dims, imgs := icoEntries(t, ico)
	want := []int{256, 128, 64, 48, 32, 24, 16}
	if len(dims) != len(want) {
		t.Fatalf("tailles : %v, attendu %v", dims, want)
	}
	for i, d := range dims {
		if d != want[i] {
			t.Errorf("taille %d : %d, attendu %d", i, d, want[i])
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(imgs[i]))
		if err != nil || cfg.Width != d || cfg.Height != d {
			t.Errorf("image %d : %v, %d×%d", d, err, cfg.Width, cfg.Height)
		}
	}
	syso, err := os.ReadFile(filepath.Join(root, "cmd", "drctouch", "rsrc_windows_amd64.syso"))
	if err != nil {
		t.Fatal(err)
	}
	if le.Uint16(syso[0:]) != 0x8664 || string(syso[20:25]) != ".rsrc" {
		t.Error("rsrc_windows_amd64.syso : objet COFF amd64 avec section .rsrc attendu")
	}
	if !bytes.Contains(syso, imgs[0]) {
		t.Error("rsrc_windows_amd64.syso ne contient pas l'icône 256 de drctouch.ico : relancer go run ./scripts/icone")
	}
}

// Détourage : intérieur du contour opaque, extérieur et trou transparents, bord en biais adouci.
func TestCutout(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 20, 20))
	red := color.RGBA{200, 10, 20, 255}
	draw.Draw(src, src.Bounds(), image.NewUniform(red), image.Point{}, draw.Src)
	got := cutout(src, [][]image.Point{
		{{2, 2}, {12, 2}, {12, 12}, {2, 12}},
		{{5, 5}, {8, 5}, {8, 8}, {5, 8}}, // trou
		{{14, 0}, {20, 0}, {20, 6}},      // bord en biais
	})
	for _, c := range []struct {
		x, y   int
		lo, hi uint8
	}{{2, 2, 255, 255}, {11, 11, 255, 255}, {4, 6, 255, 255}, {5, 5, 0, 0}, {7, 7, 0, 0}, {1, 6, 0, 0}, {12, 6, 0, 0}, {0, 19, 0, 0}, {19, 1, 255, 255}, {16, 2, 110, 145}, {15, 2, 0, 0}} {
		p := got.NRGBAAt(c.x, c.y)
		if p.A < c.lo || p.A > c.hi {
			t.Errorf("(%d, %d) : opacité %d, attendu %d à %d", c.x, c.y, p.A, c.lo, c.hi)
		}
		if p.R != red.R || p.G != red.G || p.B != red.B {
			t.Errorf("(%d, %d) : couleur %v changée", c.x, c.y, p)
		}
	}
}

// Contour du blason : dans le recadrage de blason.png, qui le serre à quelques pixels près.
func TestOutlineFitsCrop(t *testing.T) {
	box := image.Rectangle{Min: outline[0][0], Max: outline[0][0]}
	for _, p := range outline[0] {
		box.Min.X, box.Min.Y = min(box.Min.X, p.X), min(box.Min.Y, p.Y)
		box.Max.X, box.Max.Y = max(box.Max.X, p.X), max(box.Max.Y, p.Y)
	}
	if !box.In(cropCutout) || !cropCutout.In(box.Inset(-5)) {
		t.Errorf("contour %v, recadrage %v", box, cropCutout)
	}
	for _, hole := range outline[1:] {
		for _, p := range hole {
			if !p.In(box) {
				t.Errorf("trou hors du blason : %v", p)
			}
		}
	}
}
