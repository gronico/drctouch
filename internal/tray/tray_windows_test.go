//go:build windows

package tray

import (
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
	"unsafe"

	"drctouch/internal/logbuf"

	"golang.org/x/sys/windows"
)

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("délai dépassé : %s", what)
}

// Icône créée, fenêtre du journal remplie puis mise à jour en direct, menu
// construit, puis tout est retiré. Sautée si Windows refuse l'icône (session
// sans Explorateur, comme parfois en CI).
func TestTrayAndLogsWindow(t *testing.T) {
	logs := logbuf.New(100)
	l := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{ReplaceAttr: fixedTime}))
	l.Info("DRCTouch démarre", "version", "test")
	tr, err := Start(Options{Tooltip: StatusLine("test", ""), Logs: logs})
	if err != nil {
		t.Skip("icône de notification refusée :", err)
	}
	defer tr.Close()
	if _, err := Start(Options{}); err == nil {
		t.Fatal("deux icônes à la fois")
	}
	tr.SetTooltip(StatusLine("test", "connected"))
	tr.ShowLogs()
	waitFor(t, "fenêtre du journal ouverte avec la première ligne", func() bool {
		return strings.Contains(tr.logsText(), "DRCTouch démarre")
	})
	l.Info("liaison avec le jeu", "état", "connected")
	waitFor(t, "ligne ajoutée en direct", func() bool {
		s := tr.logsText()
		return strings.Contains(s, "DRCTouch démarre") && strings.Contains(s, "liaison avec le jeu") && strings.Count(s, "\r\n") == 2
	})
	// Le menu se construit (sous-menus, case cochée) sans erreur Windows.
	if h := buildMenu(Menu(State{Version: "test", Link: "connected", Autostart: true, AutostartOK: true})); h == 0 {
		t.Fatal("menu non créé")
	} else {
		call(pDestroyMenu, h)
	}
	// Thème appliqué deux fois de suite sans erreur (bascule sombre / clair en direct).
	call(pSendMessage, tr.hwnd, wmSettingChange, 0, uintptr(unsafe.Pointer(windows.StringToUTF16Ptr("ImmersiveColorSet"))))
	if strings.Count(tr.logsText(), "\r\n") != 2 {
		t.Fatal("journal perdu après le changement de thème")
	}
	checkClipboard(t, tr)
	if dir := os.Getenv("DOC_CAPTURES"); dir != "" {
		captureLogs(t, tr, logs, filepath.Join(dir, "logs-fenetre.png"))
	}
	tr.Close()
	if current.Load() != nil || tr.logWnd.Load() != 0 {
		t.Fatal("icône ou fenêtre encore là après Close")
	}
}

// checkClipboard copie une adresse et la relit, puis remet le texte qui
// était dans le presse-papiers avant le test.
func checkClipboard(t *testing.T, tr *Tray) {
	before, err := readClipboard(tr)
	if err != nil && !errors.Is(err, errNoText) {
		// Sans le texte d'avant, impossible de le remettre : rien n'est copié.
		t.Log("presse-papiers occupé, vérification sautée :", err)
		return
	}
	restore := err == nil
	defer func() {
		if !restore {
			return
		}
		if err := retryBusy(func() error { return tr.CopyText(before) }); err != nil {
			t.Log("texte d'avant non remis dans le presse-papiers :", err)
		}
	}()
	const url = "https://192.168.1.20:8443/"
	if err := retryBusy(func() error { return tr.CopyText(url) }); err != nil {
		t.Log("presse-papiers occupé, vérification sautée :", err)
		return
	}
	copied := call(pClipboardSequence)
	got, err := readClipboard(tr)
	if err == nil && got == url {
		return
	}
	if call(pClipboardSequence) != copied {
		restore = false // sa copie est plus récente que le texte d'avant
		t.Log("un autre programme a copié entre-temps, vérification sautée")
		return
	}
	t.Fatalf("presse-papiers : %q (%v)", got, err)
}

var (
	pGetClipboardData  = user32.NewProc("GetClipboardData")
	pClipboardHasText  = user32.NewProc("IsClipboardFormatAvailable")
	pClipboardSequence = user32.NewProc("GetClipboardSequenceNumber") // change à chaque copie
	pGlobalSize        = kernel32.NewProc("GlobalSize")

	errNoText = errors.New("pas de texte dans le presse-papiers")
)

// retryBusy réessaie f pendant deux secondes : après chaque copie, d'autres programmes (historique
// du presse-papiers de Windows, gestionnaire de mots de passe) l'ouvrent un court instant, et
// Windows refuse alors de l'ouvrir ici.
func retryBusy(f func() error) error {
	for end := time.Now().Add(2 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		if err := f(); err == nil || errors.Is(err, errNoText) || time.Now().After(end) {
			return err
		}
	}
}

// readClipboard rend le texte du presse-papiers, errNoText s'il n'en a pas, ou la raison de Windows.
func readClipboard(tr *Tray) (text string, err error) {
	err = retryBusy(func() (err error) {
		text, err = readClipboardOnce(tr)
		return err
	})
	return text, err
}

func readClipboardOnce(tr *Tray) (string, error) {
	// Windows rattache l'ouverture à la tâche système : la goroutine n'en change pas avant la fermeture.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if ok, _, err := pOpenClipboard.Call(tr.hwnd); ok == 0 {
		return "", fmt.Errorf("ouverture refusée : %w", err)
	}
	defer call(pCloseClipboard)
	if call(pClipboardHasText, cfUnicodeText) == 0 {
		return "", errNoText
	}
	h, _, err := pGetClipboardData.Call(cfUnicodeText)
	if h == 0 {
		return "", fmt.Errorf("lecture refusée : %w", err)
	}
	p := call(pGlobalLock, h)
	defer call(pGlobalUnlock, h)
	n := call(pGlobalSize, h)
	if p == 0 || n < 2 {
		return "", fmt.Errorf("texte illisible (%d octets)", n)
	}
	buf := make([]uint16, n/2)
	call(pMoveMemory, uintptr(unsafe.Pointer(&buf[0])), p, n/2*2)
	return windows.UTF16ToString(buf), nil
}

func fixedTime(_ []string, a slog.Attr) slog.Attr {
	if a.Key == slog.TimeKey {
		return slog.String(slog.TimeKey, "2026-12-22T21:04:05.000+01:00")
	}
	return a
}

// captureLogs remplit la fenêtre avec un journal type et l'enregistre en PNG
// pour la documentation (DOC_CAPTURES, posé par scripts\verifier-et-lancer.ps1).
func captureLogs(t *testing.T, tr *Tray, logs *logbuf.Buffer, path string) {
	l := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{ReplaceAttr: fixedTime}))
	l.Info("service de télémétrie du jeu", "adresse", "127.0.0.1:50051", "installation", `C:\Program Files\Roberts Space Industries\StarCitizen`, "canal", "LIVE")
	l.Info("DRCTouch prêt", "https", "https://192.168.1.20:8443/", "installation", "http://192.168.1.20:8080/")
	l.Info("liaison avec le jeu", "état", "connected", "détail", "")
	l.Info("actions natives disponibles", "nombre", 193)
	l.Info("appareil connecté", "appareil", "Tablette du salon", "rôle", "pilote")
	l.Info("action", "bouton", "sdk:v_toggle_landing_system", "voie", "natif", "résultat", "OK")
	l.Warn("liste des actions du jeu indisponible", "erreur", "rpc error: code = Unavailable")
	waitFor(t, "journal type affiché", func() bool { return strings.Contains(tr.logsText(), "Unavailable") })
	time.Sleep(300 * time.Millisecond) // dessin terminé
	img, err := printWindow(tr.logWnd.Load())
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatal(err)
	}
	t.Logf("capture : %s", path)
}

var (
	pGetWindowRect      = user32.NewProc("GetWindowRect")
	pPrintWindow        = user32.NewProc("PrintWindow")
	pGetDC              = user32.NewProc("GetDC")
	pReleaseDC          = user32.NewProc("ReleaseDC")
	pCreateCompatibleDC = gdi32.NewProc("CreateCompatibleDC")
	pCreateCompatBitmap = gdi32.NewProc("CreateCompatibleBitmap")
	pSelectObject       = gdi32.NewProc("SelectObject")
	pGetDIBits          = gdi32.NewProc("GetDIBits")
	pDeleteObject       = gdi32.NewProc("DeleteObject")
	pDeleteDC           = gdi32.NewProc("DeleteDC")
)

type bitmapInfo struct {
	Size          uint32
	Width, Height int32
	Planes        uint16
	BitCount      uint16
	Compression   uint32
	SizeImage     uint32
	XPels, YPels  int32
	ClrUsed       uint32
	ClrImportant  uint32
	Colors        [1]uint32
}

// printWindow copie l'image d'une fenêtre (PrintWindow, cadre compris).
func printWindow(hwnd uintptr) (image.Image, error) {
	var r rect
	call(pGetWindowRect, hwnd, uintptr(unsafe.Pointer(&r)))
	w, h := int(r.Right-r.Left), int(r.Bottom-r.Top)
	if w <= 0 || h <= 0 {
		return nil, fmt.Errorf("fenêtre de taille %dx%d", w, h)
	}
	screen := call(pGetDC, 0)
	defer call(pReleaseDC, 0, screen)
	mem := call(pCreateCompatibleDC, screen)
	defer call(pDeleteDC, mem)
	bmp := call(pCreateCompatBitmap, screen, uintptr(w), uintptr(h))
	defer call(pDeleteObject, bmp)
	old := call(pSelectObject, mem, bmp)
	ok := call(pPrintWindow, hwnd, mem, 2) // PW_RENDERFULLCONTENT
	call(pSelectObject, mem, old)
	if ok == 0 {
		return nil, fmt.Errorf("PrintWindow a échoué")
	}
	bi := bitmapInfo{Width: int32(w), Height: -int32(h), Planes: 1, BitCount: 32}
	bi.Size = 40
	px := make([]byte, w*h*4)
	if call(pGetDIBits, mem, bmp, 0, uintptr(h), uintptr(unsafe.Pointer(&px[0])), uintptr(unsafe.Pointer(&bi)), 0) == 0 {
		return nil, fmt.Errorf("GetDIBits a échoué")
	}
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < w*h; i++ {
		img.Set(i%w, i/w, color.RGBA{px[i*4+2], px[i*4+1], px[i*4], 255})
	}
	return img, nil
}

// Une panique dans une procédure de fenêtre est rattrapée : le message suit
// son traitement par défaut et DRCTouch continue.
func TestRecoverProc(t *testing.T) {
	ret := func() (ret uintptr) {
		defer recoverProc("test", &ret, 0, wmNull, 0, 0)
		panic("boum dans la fenêtre")
	}()
	_ = ret // DefWindowProc d'une fenêtre nulle : 0, sans planter
}
