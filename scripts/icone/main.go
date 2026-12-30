// Icône de DRCTouch.exe et du site, d'après le blason à la pieuvre (trois dessins de assets/icone : blason-pieuvre.png,
// sans fond ; icone-pieuvre.png, carrée ; icone-pieuvre-petite.png, simplifiée et sans fond), sans outil extérieur :
//
//	go run ./scripts/icone
//
// écrit, depuis la racine du dépôt :
//   - assets/icone/drctouch.ico : icône multi-tailles (256, 128, 64, 48 :
//     icône carrée ; 32, 24, 16 : la petite, plus lisible), images PNG
//     redimensionnées en Lanczos ;
//   - assets/icone/apercu-256.png et apercu-32.png : aperçus ;
//   - internal/web/static : favicon.ico (16, 32, 48), icon-32.png,
//     apple-touch-icon.png (180) et icon-192.png, icon-512.png (manifeste),
//     et blason.png : le blason sans fond, pour la page ;
//   - cmd/drctouch/rsrc_windows_amd64.syso : la même icône en ressource
//     Windows (objet COFF), que go build lie tout seul à l'exe pour
//     windows/amd64 (scripts/build.ps1, scripts/build.sh, CI).
//
// Ces fichiers sont committés : la construction n'a pas besoin de ce programme.
// Le relancer seulement si un des trois dessins change.
package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
)

// Hauteur de blason.png : trois fois celle du blason en tête du rail (style.css).
const crestHeight = 3 * 116

// Dessins de départ : le blason, l'icône carrée et la petite.
type drawings struct{ crest, icon, small image.Image }

// Tailles de l'icône, de la plus grande à la plus petite.
var sizes = []int{256, 128, 64, 48, 32, 24, 16}

func main() {
	src, err := loadDrawings(filepath.Join("assets", "icone"))
	if err != nil {
		fail(err)
	}
	pngs := make([][]byte, len(sizes))
	for i, s := range sizes {
		pngs[i] = iconPNG(src, s)
	}
	ico := buildICO(sizes, pngs)
	syso := buildSyso(sizes, pngs)
	static := filepath.Join("internal", "web", "static")
	writes := map[string][]byte{
		filepath.Join("assets", "icone", "drctouch.ico"):            ico,
		filepath.Join("cmd", "drctouch", "rsrc_windows_amd64.syso"): syso,
		filepath.Join("assets", "icone", "apercu-256.png"):          pngs[0],
		filepath.Join("assets", "icone", "apercu-32.png"):           pngs[4],
	}
	// Site web : favicon (16, 32, 48 dans favicon.ico, et icon-32.png), icône de l'écran
	// d'accueil iPad / iPhone (180) et icônes du manifeste (192, 512).
	writes[filepath.Join(static, "favicon.ico")] = buildICO([]int{48, 32, 16}, [][]byte{pngs[3], pngs[4], pngs[6]})
	for name, s := range webIcons {
		writes[filepath.Join(static, name)] = iconPNG(src, s)
	}
	writes[filepath.Join(static, "blason.png")] = crestPNG(src.crest)
	for p, b := range writes {
		if err := os.WriteFile(p, b, 0o644); err != nil {
			fail(err)
		}
		fmt.Printf("%s : %d octets\n", p, len(b))
	}
}

// Icônes du site web (internal/web/static), servies telles quelles.
var webIcons = map[string]int{
	"icon-32.png":          32,
	"apple-touch-icon.png": 180,
	"icon-192.png":         192,
	"icon-512.png":         512,
}

// iconPNG : l'icône carrée de s pixels, en PNG (la petite jusqu'à 32 px).
func iconPNG(src drawings, s int) []byte {
	img := src.icon
	if s <= 32 {
		img = src.small
	}
	return encode(resize(img, img.Bounds(), s, s))
}

// crestPNG : le blason, à ses proportions.
func crestPNG(img image.Image) []byte {
	size := img.Bounds().Size()
	return encode(resize(img, img.Bounds(), int(math.Round(crestHeight*float64(size.X)/float64(size.Y))), crestHeight))
}

func encode(img image.Image) []byte {
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		fail(err)
	}
	return b.Bytes()
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}

func loadDrawings(dir string) (d drawings, err error) {
	for name, img := range map[string]*image.Image{"blason-pieuvre.png": &d.crest, "icone-pieuvre.png": &d.icon, "icone-pieuvre-petite.png": &d.small} {
		if *img, err = loadPNG(filepath.Join(dir, name)); err != nil {
			return d, err
		}
	}
	return d, nil
}

func loadPNG(p string) (image.Image, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return png.Decode(f)
}

// ---------- Redimensionnement (Lanczos 3, en deux passes) ----------

func lanczos(x float64) float64 {
	const a = 3
	x = math.Abs(x)
	if x < 1e-9 {
		return 1
	}
	if x >= a {
		return 0
	}
	px := math.Pi * x
	return a * math.Sin(px) * math.Sin(px/a) / (px * px)
}

// resize redimensionne la zone crop de src en une image de nw × nh.
func resize(src image.Image, crop image.Rectangle, nw, nh int) *image.NRGBA {
	w, h := crop.Dx(), crop.Dy()
	// Pixels source en RGBA flottant (prémultiplié).
	in := make([][4]float64, w*h)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r, g, b, a := src.At(crop.Min.X+x, crop.Min.Y+y).RGBA()
			in[y*w+x] = [4]float64{float64(r), float64(g), float64(b), float64(a)}
		}
	}
	tmp := pass(in, w, h, nw, true)    // largeur : w → nw
	out := pass(tmp, nw, h, nh, false) // hauteur : h → nh
	img := image.NewNRGBA(image.Rect(0, 0, nw, nh))
	for i, p := range out {
		a := clamp(p[3], 0, 65535)
		c := color.NRGBA64{A: uint16(a)}
		if a > 0 {
			c.R = uint16(clamp(p[0]*65535/a, 0, 65535))
			c.G = uint16(clamp(p[1]*65535/a, 0, 65535))
			c.B = uint16(clamp(p[2]*65535/a, 0, 65535))
		}
		img.Set(i%nw, i/nw, c)
	}
	return img
}

// pass redimensionne une dimension (horizontal : largeur w → n, sinon hauteur h → n).
func pass(in [][4]float64, w, h, n int, horizontal bool) [][4]float64 {
	srcLen, other := h, w
	if horizontal {
		srcLen, other = w, h
	}
	scale := float64(srcLen) / float64(n)
	support := 3 * math.Max(scale, 1)
	var out [][4]float64
	if horizontal {
		out = make([][4]float64, n*h)
	} else {
		out = make([][4]float64, w*n)
	}
	for i := 0; i < n; i++ {
		center := (float64(i)+0.5)*scale - 0.5
		lo, hi := int(math.Floor(center-support)), int(math.Ceil(center+support))
		var weights []float64
		var idx []int
		sum := 0.0
		for j := lo; j <= hi; j++ {
			wt := lanczos((float64(j) - center) / math.Max(scale, 1))
			if wt == 0 {
				continue
			}
			k := j
			if k < 0 {
				k = 0
			} else if k >= srcLen {
				k = srcLen - 1
			}
			weights, idx = append(weights, wt), append(idx, k)
			sum += wt
		}
		for o := 0; o < other; o++ {
			var acc [4]float64
			for t, k := range idx {
				var p [4]float64
				if horizontal {
					p = in[o*w+k]
				} else {
					p = in[k*w+o]
				}
				for c := 0; c < 4; c++ {
					acc[c] += p[c] * weights[t] / sum
				}
			}
			if horizontal {
				out[o*n+i] = acc
			} else {
				out[i*w+o] = acc
			}
		}
	}
	return out
}

func clamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

// ---------- Fichier .ico (images PNG) ----------

// buildICO écrit un .ico : ICONDIR, une entrée de 16 octets par taille, puis les PNG.
func buildICO(sizes []int, pngs [][]byte) []byte {
	var b bytes.Buffer
	le := binary.LittleEndian
	binary.Write(&b, le, [3]uint16{0, 1, uint16(len(sizes))})
	off := 6 + 16*len(sizes)
	for i, s := range sizes {
		b.Write([]byte{dim(s), dim(s), 0, 0})
		binary.Write(&b, le, [2]uint16{1, 32})
		binary.Write(&b, le, [2]uint32{uint32(len(pngs[i])), uint32(off)})
		off += len(pngs[i])
	}
	for _, p := range pngs {
		b.Write(p)
	}
	return b.Bytes()
}

// dim : taille dans un octet, 0 pour 256.
func dim(s int) byte {
	if s >= 256 {
		return 0
	}
	return byte(s)
}

// ---------- Ressource Windows (.syso, objet COFF amd64) ----------

const (
	rtIcon      = 3
	rtGroupIcon = 14
	langEnUS    = 0x0409
	groupID     = 1 // premier groupe d'icônes : celle de l'exe dans l'Explorateur
)

// buildSyso écrit un objet COFF avec une section .rsrc : arbre de ressources
// RT_ICON (une par taille, ID 1…n) et RT_GROUP_ICON (ID 1). Les adresses des
// données sont relatives à la section, corrigées par l'éditeur de liens
// (relocations IMAGE_REL_AMD64_ADDR32NB sur le symbole de la section).
func buildSyso(sizes []int, pngs [][]byte) []byte {
	le := binary.LittleEndian
	n := len(sizes)

	// Groupe d'icônes : GRPICONDIR puis une entrée de 14 octets par taille.
	var grp bytes.Buffer
	binary.Write(&grp, le, [3]uint16{0, 1, uint16(n)})
	for i, s := range sizes {
		grp.Write([]byte{dim(s), dim(s), 0, 0})
		binary.Write(&grp, le, [2]uint16{1, 32})
		binary.Write(&grp, le, uint32(len(pngs[i])))
		binary.Write(&grp, le, uint16(i+1))
	}

	// Disposition : racine (2 types), répertoires des types, répertoires des
	// langues, entrées de données, puis les données alignées sur 8 octets.
	dirSize := func(entries int) int { return 16 + 8*entries }
	rootOff := 0
	iconDirOff := rootOff + dirSize(2)
	groupDirOff := iconDirOff + dirSize(n)
	langOff := groupDirOff + dirSize(1) // n+1 répertoires de langue d'une entrée
	dataEntryOff := langOff + (n+1)*dirSize(1)
	blobOff := dataEntryOff + (n+1)*16
	blobs := append(append([][]byte{}, pngs...), grp.Bytes())
	blobAt := make([]int, len(blobs))
	pos := align8(blobOff)
	for i, bl := range blobs {
		blobAt[i] = pos
		pos = align8(pos + len(bl))
	}
	sec := make([]byte, pos)

	dirHeader := func(at, ids int) {
		// Characteristics, TimeDateStamp, Major/MinorVersion à 0 ; entrées par ID.
		le.PutUint16(sec[at+14:], uint16(ids))
	}
	entry := func(at, id, target int, subdir bool) {
		le.PutUint32(sec[at:], uint32(id))
		t := uint32(target)
		if subdir {
			t |= 0x80000000
		}
		le.PutUint32(sec[at+4:], t)
	}
	// Racine : RT_ICON puis RT_GROUP_ICON (triés par ID).
	dirHeader(rootOff, 2)
	entry(rootOff+16, rtIcon, iconDirOff, true)
	entry(rootOff+24, rtGroupIcon, groupDirOff, true)
	// RT_ICON : une entrée par taille, ID i+1 → répertoire de langue i.
	dirHeader(iconDirOff, n)
	for i := 0; i < n; i++ {
		entry(iconDirOff+16+8*i, i+1, langOff+i*dirSize(1), true)
	}
	// RT_GROUP_ICON : ID 1 → dernier répertoire de langue.
	dirHeader(groupDirOff, 1)
	entry(groupDirOff+16, groupID, langOff+n*dirSize(1), true)
	// Langues : une entrée chacune vers son entrée de données.
	var relocs []int
	for i := 0; i <= n; i++ {
		at := langOff + i*dirSize(1)
		dirHeader(at, 1)
		entry(at+16, langEnUS, dataEntryOff+16*i, false)
		de := dataEntryOff + 16*i
		le.PutUint32(sec[de:], uint32(blobAt[i])) // corrigé par l'éditeur de liens
		le.PutUint32(sec[de+4:], uint32(len(blobs[i])))
		relocs = append(relocs, de)
		copy(sec[blobAt[i]:], blobs[i])
	}

	// Objet COFF : en-tête, une section, données, relocations, un symbole.
	const fileHeader, sectionHeader, relocSize, symSize = 20, 40, 10, 18
	rawAt := fileHeader + sectionHeader
	relocAt := rawAt + len(sec)
	symAt := relocAt + relocSize*len(relocs)
	var b bytes.Buffer
	binary.Write(&b, le, uint16(0x8664)) // IMAGE_FILE_MACHINE_AMD64
	binary.Write(&b, le, uint16(1))      // une section
	binary.Write(&b, le, uint32(0))      // date : 0, fichier reproductible
	binary.Write(&b, le, uint32(symAt))
	binary.Write(&b, le, uint32(1)) // un symbole
	binary.Write(&b, le, uint16(0)) // pas d'en-tête optionnel
	binary.Write(&b, le, uint16(0))
	b.Write([]byte(".rsrc\x00\x00\x00"))
	binary.Write(&b, le, [2]uint32{0, 0}) // VirtualSize, VirtualAddress
	binary.Write(&b, le, uint32(len(sec)))
	binary.Write(&b, le, uint32(rawAt))
	binary.Write(&b, le, uint32(relocAt))
	binary.Write(&b, le, uint32(0)) // numéros de ligne
	binary.Write(&b, le, uint16(len(relocs)))
	binary.Write(&b, le, uint16(0))
	binary.Write(&b, le, uint32(0x40000040)) // données initialisées, lecture
	b.Write(sec)
	for _, r := range relocs {
		binary.Write(&b, le, uint32(r))
		binary.Write(&b, le, uint32(0)) // symbole 0 : la section
		binary.Write(&b, le, uint16(3)) // IMAGE_REL_AMD64_ADDR32NB
	}
	b.Write([]byte(".rsrc\x00\x00\x00"))
	binary.Write(&b, le, uint32(0)) // valeur
	binary.Write(&b, le, int16(1))  // section 1
	binary.Write(&b, le, uint16(0)) // type
	b.Write([]byte{3, 0})           // IMAGE_SYM_CLASS_STATIC, pas de symbole auxiliaire
	binary.Write(&b, le, uint32(4)) // table des chaînes vide
	return b.Bytes()
}

func align8(v int) int { return (v + 7) &^ 7 }
