//go:build windows

package tray

import (
	"errors"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	pAppendMenu         = user32.NewProc("AppendMenuW")
	pCreatePopupMenu    = user32.NewProc("CreatePopupMenu")
	pCreateWindowEx     = user32.NewProc("CreateWindowExW")
	pDefWindowProc      = user32.NewProc("DefWindowProcW")
	pDestroyMenu        = user32.NewProc("DestroyMenu")
	pDestroyWindow      = user32.NewProc("DestroyWindow")
	pDispatchMessage    = user32.NewProc("DispatchMessageW")
	pGetClientRect      = user32.NewProc("GetClientRect")
	pGetCursorPos       = user32.NewProc("GetCursorPos")
	pGetMessage         = user32.NewProc("GetMessageW")
	pGetSystemMetrics   = user32.NewProc("GetSystemMetrics")
	pLoadCursor         = user32.NewProc("LoadCursorW")
	pLoadImage          = user32.NewProc("LoadImageW")
	pMoveWindow         = user32.NewProc("MoveWindow")
	pPostMessage        = user32.NewProc("PostMessageW")
	pPostQuitMessage    = user32.NewProc("PostQuitMessage")
	pRegisterClassEx    = user32.NewProc("RegisterClassExW")
	pRegisterWindowMsg  = user32.NewProc("RegisterWindowMessageW")
	pSendMessage        = user32.NewProc("SendMessageW")
	pSetForegroundWnd   = user32.NewProc("SetForegroundWindow")
	pSetMenuDefaultItem = user32.NewProc("SetMenuDefaultItem")
	pSetWindowText      = user32.NewProc("SetWindowTextW")
	pShowWindow         = user32.NewProc("ShowWindow")
	pTrackPopupMenu     = user32.NewProc("TrackPopupMenu")
	pTranslateMessage   = user32.NewProc("TranslateMessage")
	pShellNotifyIcon    = shell32.NewProc("Shell_NotifyIconW")
	pCreateFont         = gdi32.NewProc("CreateFontW")
	pGetStockObject     = gdi32.NewProc("GetStockObject")
	pSetBkColor         = gdi32.NewProc("SetBkColor")
	pGetModuleHandle    = kernel32.NewProc("GetModuleHandleW")
	pLstrlen            = kernel32.NewProc("lstrlenW")
	pMoveMemory         = kernel32.NewProc("RtlMoveMemory")
	pGlobalAlloc        = kernel32.NewProc("GlobalAlloc")
	pGlobalFree         = kernel32.NewProc("GlobalFree")
	pGlobalLock         = kernel32.NewProc("GlobalLock")
	pGlobalUnlock       = kernel32.NewProc("GlobalUnlock")
	pOpenClipboard      = user32.NewProc("OpenClipboard")
	pEmptyClipboard     = user32.NewProc("EmptyClipboard")
	pSetClipboardData   = user32.NewProc("SetClipboardData")
	pCloseClipboard     = user32.NewProc("CloseClipboard")
)

const (
	wmNull            = 0x0000
	wmDestroy         = 0x0002
	wmSize            = 0x0005
	wmSetFont         = 0x0030
	wmClose           = 0x0010
	wmGetText         = 0x000D
	wmGetTextLength   = 0x000E
	wmContextMenu     = 0x007B
	wmCtlColorStatic  = 0x0138
	wmLButtonDblClk   = 0x0203
	wmRButtonUp       = 0x0205
	wmApp             = 0x8000
	wmTrayIcon        = wmApp + 1 // message de l'icône (clics)
	wmLogsChanged     = wmApp + 2 // nouvelles lignes dans le journal
	wmTooltip         = wmApp + 3 // infobulle à mettre à jour
	wmShowLogs        = wmApp + 4 // ouvrir la fenêtre du journal
	wmCopyText        = wmApp + 5 // copier clipText dans le presse-papiers
	cfUnicodeText     = 13
	gmemMoveable      = 0x0002
	emSetSel          = 0x00B1
	emScrollCaret     = 0x00B7
	emReplaceSel      = 0x00C2
	emSetLimitText    = 0x00C5
	nimAdd            = 0
	nimModify         = 1
	nimDelete         = 2
	nifMessage        = 0x01
	nifIcon           = 0x02
	nifTip            = 0x04
	nifInfo           = 0x10
	niifInfo          = 0x01
	mfString          = 0x0000
	mfGrayed          = 0x0001
	mfChecked         = 0x0008
	mfPopup           = 0x0010
	mfSeparator       = 0x0800
	tpmRightButton    = 0x0002
	tpmNoNotify       = 0x0080
	tpmReturnCmd      = 0x0100
	wsOverlapped      = 0x00000000
	wsOverlappedWnd   = 0x00CF0000
	wsChild           = 0x40000000
	wsVisible         = 0x10000000
	wsVScroll         = 0x00200000
	wsHScroll         = 0x00100000
	wsExClientEdge    = 0x00000200
	esMultiline       = 0x0004
	esAutoVScroll     = 0x0040
	esAutoHScroll     = 0x0080
	esReadOnly        = 0x0800
	cwUseDefault      = 0x80000000
	swShowNormal      = 1
	swRestore         = 9
	imageIcon         = 1
	lrShared          = 0x8000
	smCxIcon          = 11
	smCyIcon          = 12
	smCxSmIcon        = 49
	smCySmIcon        = 50
	idiApplication    = 32512
	idcArrow          = 32512
	colorWindow       = 5
	whiteBrush        = 0
	errClassExists    = 1410
	maxEditLines      = 6000 // au-delà, la fenêtre repart du contenu du tampon
	mainClassName     = "DRCTouchTray"
	logsClassName     = "DRCTouchLogs"
	appIconResourceID = 1 // RT_GROUP_ICON de rsrc_windows_amd64.syso (scripts/icone)
)

type point struct{ X, Y int32 }

type rect struct{ Left, Top, Right, Bottom int32 }

type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
	Private uint32
}

type wndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}

type notifyIconData struct {
	Size            uint32
	Wnd             uintptr
	ID              uint32
	Flags           uint32
	CallbackMessage uint32
	Icon            uintptr
	Tip             [128]uint16
	State           uint32
	StateMask       uint32
	Info            [256]uint16
	Version         uint32
	InfoTitle       [64]uint16
	InfoFlags       uint32
	GUIDItem        windows.GUID
	BalloonIcon     uintptr
}

// Tray est l'icône en service.
type Tray struct {
	opt      Options
	inst     uintptr
	hwnd     uintptr
	icon     uintptr // 16 px (zone de notification, petite icône de fenêtre)
	iconBig  uintptr // 32 px (Alt+Tab)
	font     uintptr
	taskbarC uint32 // « TaskbarCreated » : l'Explorateur a redémarré

	logWnd     atomic.Uintptr
	logEdit    atomic.Uintptr
	logNext    uint64
	logCount   int
	logCancel  func()
	logPending atomic.Bool

	tipMu sync.Mutex
	tip   string
	done  chan struct{}

	dark      bool    // mode sombre de Windows (fil de l'icône)
	darkBrush uintptr // fond sombre de la fenêtre Logs
	clipText  string  // texte à copier (wmCopyText)
}

var (
	current   atomic.Pointer[Tray]
	classOnce sync.Once
	classErr  error
	mainCB    uintptr
	logsCB    uintptr
)

// Start crée l'icône dans la zone de notification, avec son propre fil
// Windows (boucle de messages). Une seule icône à la fois.
func Start(opt Options) (*Tray, error) {
	t := &Tray{opt: opt, tip: opt.Tooltip, done: make(chan struct{})}
	if !current.CompareAndSwap(nil, t) {
		return nil, errors.New("icône de notification déjà créée")
	}
	errc := make(chan error, 1)
	go t.loop(errc)
	if err := <-errc; err != nil {
		<-t.done
		return nil, err
	}
	return t, nil
}

// Les méthodes de Tray acceptent une icône nil (absente) et ne font alors rien.

// Close retire l'icône et ferme la fenêtre du journal.
func (t *Tray) Close() {
	if t == nil {
		return
	}
	call(pPostMessage, t.hwnd, wmClose, 0, 0)
	select {
	case <-t.done:
	case <-time.After(3 * time.Second):
	}
}

// SetTooltip change l'infobulle de l'icône.
func (t *Tray) SetTooltip(s string) {
	if t == nil {
		return
	}
	t.tipMu.Lock()
	t.tip = s
	t.tipMu.Unlock()
	call(pPostMessage, t.hwnd, wmTooltip, 0, 0)
}

// Notify affiche une notification (bulle) près de l'icône.
func (t *Tray) Notify(title, text string) {
	if t == nil {
		return
	}
	nid := t.nid(nifInfo)
	copyUTF16(nid.InfoTitle[:], title)
	copyUTF16(nid.Info[:], text)
	nid.InfoFlags = niifInfo
	call(pShellNotifyIcon, nimModify, uintptr(unsafe.Pointer(&nid)))
}

// ShowLogs ouvre (ou ramène devant) la fenêtre du journal.
func (t *Tray) ShowLogs() {
	if t != nil {
		call(pPostMessage, t.hwnd, wmShowLogs, 0, 0)
	}
}

func (t *Tray) loop(errc chan<- error) {
	runtime.LockOSThread()
	defer func() {
		current.CompareAndSwap(t, nil)
		close(t.done)
	}()
	t.inst = call(pGetModuleHandle, 0)
	loadThemeAPI()
	t.applyTheme()
	t.icon = loadAppIcon(t.inst, smCxSmIcon, smCySmIcon)
	t.iconBig = loadAppIcon(t.inst, smCxIcon, smCyIcon)
	if err := registerClasses(t); err != nil {
		errc <- err
		return
	}
	cls, _ := windows.UTF16PtrFromString(mainClassName)
	title, _ := windows.UTF16PtrFromString("DRCTouch")
	// Fenêtre cachée (jamais affichée) : reçoit les clics de l'icône. Pas une
	// fenêtre « message seulement », qui ne recevrait pas TaskbarCreated.
	h, _, err := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(cls)), uintptr(unsafe.Pointer(title)),
		wsOverlapped, 0, 0, 0, 0, 0, 0, t.inst, 0)
	if h == 0 {
		errc <- err
		return
	}
	t.hwnd = h
	name, _ := windows.UTF16PtrFromString("TaskbarCreated")
	t.taskbarC = uint32(call(pRegisterWindowMsg, uintptr(unsafe.Pointer(name))))
	if !t.addIcon() {
		call(pDestroyWindow, h)
		errc <- errors.New("Shell_NotifyIcon a refusé l'icône")
		return
	}
	errc <- nil
	var m msg
	for {
		r := call(pGetMessage, uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		call(pTranslateMessage, uintptr(unsafe.Pointer(&m)))
		call(pDispatchMessage, uintptr(unsafe.Pointer(&m)))
	}
}

func registerClasses(t *Tray) error {
	classOnce.Do(func() {
		mainCB = windows.NewCallback(mainProc)
		logsCB = windows.NewCallback(logsProc)
		for _, c := range []struct {
			name string
			proc uintptr
		}{{mainClassName, mainCB}, {logsClassName, logsCB}} {
			n, _ := windows.UTF16PtrFromString(c.name)
			wc := wndClassEx{
				WndProc:    c.proc,
				Instance:   t.inst,
				Icon:       t.iconBig,
				IconSm:     t.icon,
				Cursor:     call(pLoadCursor, 0, idcArrow),
				Background: colorWindow + 1,
				ClassName:  n,
			}
			wc.Size = uint32(unsafe.Sizeof(wc))
			if r, _, err := pRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc))); r == 0 && err != windows.Errno(errClassExists) {
				classErr = err
				return
			}
		}
	})
	return classErr
}

func loadAppIcon(inst uintptr, cx, cy int) uintptr {
	w, h := call(pGetSystemMetrics, uintptr(cx)), call(pGetSystemMetrics, uintptr(cy))
	if ic := call(pLoadImage, inst, appIconResourceID, imageIcon, w, h, 0); ic != 0 {
		return ic
	}
	// Exe sans ressource (go test, go run) : icône standard de Windows.
	return call(pLoadImage, 0, idiApplication, imageIcon, w, h, lrShared)
}

func (t *Tray) nid(flags uint32) notifyIconData {
	nid := notifyIconData{Wnd: t.hwnd, ID: 1, Flags: flags}
	nid.Size = uint32(unsafe.Sizeof(nid))
	return nid
}

func (t *Tray) addIcon() bool {
	nid := t.nid(nifMessage | nifIcon | nifTip)
	nid.CallbackMessage = wmTrayIcon
	nid.Icon = t.icon
	t.tipMu.Lock()
	copyUTF16(nid.Tip[:], t.tip)
	t.tipMu.Unlock()
	return call(pShellNotifyIcon, nimAdd, uintptr(unsafe.Pointer(&nid))) != 0
}

func mainProc(hwnd, m, wp, lp uintptr) (ret uintptr) {
	defer recoverProc("icône", &ret, hwnd, m, wp, lp)
	t := current.Load()
	if t == nil || hwnd != t.hwnd {
		return call(pDefWindowProc, hwnd, m, wp, lp)
	}
	switch {
	case m == wmTrayIcon:
		switch lp & 0xFFFF {
		case wmRButtonUp, wmContextMenu:
			t.showMenu()
		case wmLButtonDblClk:
			t.command(DefaultCmd(Menu(t.state())))
		}
		return 0
	case m == wmLogsChanged:
		t.appendLogs()
		return 0
	case m == wmShowLogs:
		t.showLogs()
		return 0
	case m == wmCopyText:
		if t.copyClipboard(t.clipText) {
			return 1
		}
		return 0
	case m == wmSettingChange:
		if isColorSetChange(lp) {
			t.applyTheme()
		}
		return call(pDefWindowProc, hwnd, m, wp, lp)
	case m == wmTooltip:
		nid := t.nid(nifTip)
		t.tipMu.Lock()
		copyUTF16(nid.Tip[:], t.tip)
		t.tipMu.Unlock()
		call(pShellNotifyIcon, nimModify, uintptr(unsafe.Pointer(&nid)))
		return 0
	case t.taskbarC != 0 && uint32(m) == t.taskbarC:
		t.addIcon()
		return 0
	case m == wmClose:
		nid := t.nid(0)
		call(pShellNotifyIcon, nimDelete, uintptr(unsafe.Pointer(&nid)))
		if w := t.logWnd.Load(); w != 0 {
			call(pDestroyWindow, w)
		}
		call(pDestroyWindow, hwnd)
		return 0
	case m == wmDestroy:
		call(pPostQuitMessage, 0)
		return 0
	}
	return call(pDefWindowProc, hwnd, m, wp, lp)
}

func (t *Tray) state() State {
	if t.opt.State != nil {
		return t.opt.State()
	}
	return State{}
}

func (t *Tray) showMenu() {
	h := buildMenu(Menu(t.state()))
	var pt point
	call(pGetCursorPos, uintptr(unsafe.Pointer(&pt)))
	// Sans cela, le menu ne se ferme pas quand on clique ailleurs.
	call(pSetForegroundWnd, t.hwnd)
	cmd := call(pTrackPopupMenu, h, tpmRightButton|tpmReturnCmd|tpmNoNotify, uintptr(pt.X), uintptr(pt.Y), 0, t.hwnd, 0)
	call(pPostMessage, t.hwnd, wmNull, 0, 0)
	call(pDestroyMenu, h) // détruit aussi les sous-menus
	if cmd != 0 {
		t.command(int(cmd))
	}
}

func buildMenu(items []Item) uintptr {
	h := call(pCreatePopupMenu)
	for _, it := range items {
		if it.Separator() {
			call(pAppendMenu, h, mfSeparator, 0, 0)
			continue
		}
		label, _ := windows.UTF16PtrFromString(it.Label)
		flags := uintptr(mfString)
		if it.Disabled {
			flags |= mfGrayed
		}
		if it.Checkable && it.Checked {
			flags |= mfChecked
		}
		id := uintptr(it.ID)
		if len(it.Sub) > 0 {
			flags |= mfPopup
			id = buildMenu(it.Sub)
		}
		call(pAppendMenu, h, flags, id, uintptr(unsafe.Pointer(label)))
		if it.Default {
			call(pSetMenuDefaultItem, h, uintptr(it.ID), 0)
		}
	}
	return h
}

func (t *Tray) command(id int) {
	switch {
	case id == 0:
	case id == CmdLogs:
		t.showLogs()
	case t.opt.OnCommand != nil:
		go func() {
			defer Recover("commande du menu")
			t.opt.OnCommand(id)
		}()
	}
}

// --- Fenêtre du journal ---

func (t *Tray) showLogs() {
	if w := t.logWnd.Load(); w != 0 {
		call(pShowWindow, w, swRestore)
		call(pSetForegroundWnd, w)
		return
	}
	cls, _ := windows.UTF16PtrFromString(logsClassName)
	title, _ := windows.UTF16PtrFromString(LogsTitle)
	w := call(pCreateWindowEx, 0, uintptr(unsafe.Pointer(cls)), uintptr(unsafe.Pointer(title)),
		wsOverlappedWnd, cwUseDefault, cwUseDefault, 1000, 580, 0, 0, t.inst, 0)
	if w == 0 {
		return
	}
	editCls, _ := windows.UTF16PtrFromString("EDIT")
	e := call(pCreateWindowEx, wsExClientEdge, uintptr(unsafe.Pointer(editCls)), 0,
		wsChild|wsVisible|wsVScroll|wsHScroll|esMultiline|esReadOnly|esAutoVScroll|esAutoHScroll,
		0, 0, 0, 0, w, 1, t.inst, 0)
	call(pSendMessage, e, emSetLimitText, 0, 0) // 0 : le maximum
	if t.font == 0 {
		face, _ := windows.UTF16PtrFromString("Consolas")
		// Hauteur 15 px, normal, jeu de caractères par défaut, ClearType, chasse fixe.
		t.font = call(pCreateFont, ^uintptr(14), 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0x31, uintptr(unsafe.Pointer(face)))
	}
	call(pSendMessage, e, wmSetFont, t.font, 1)
	t.logWnd.Store(w)
	t.logEdit.Store(e)
	t.layoutLogs()
	t.themeLogs()
	t.logNext, t.logCount = 0, 0
	if t.opt.Logs != nil {
		t.logCancel = t.opt.Logs.Subscribe(func() {
			if t.logPending.CompareAndSwap(false, true) {
				call(pPostMessage, t.hwnd, wmLogsChanged, 0, 0)
			}
		})
	}
	t.appendLogs()
	call(pShowWindow, w, swShowNormal)
	call(pSetForegroundWnd, w)
}

func logsProc(hwnd, m, wp, lp uintptr) (ret uintptr) {
	defer recoverProc("fenêtre Logs", &ret, hwnd, m, wp, lp)
	t := current.Load()
	if t == nil || hwnd != t.logWnd.Load() {
		return call(pDefWindowProc, hwnd, m, wp, lp)
	}
	switch m {
	case wmSize:
		t.layoutLogs()
		return 0
	case wmCtlColorStatic:
		// Fond blanc (ou sombre), plutôt que le gris des champs en lecture seule.
		return t.logColors(wp)
	case wmDestroy:
		if t.logCancel != nil {
			t.logCancel()
			t.logCancel = nil
		}
		t.logWnd.Store(0)
		t.logEdit.Store(0)
		return 0
	}
	return call(pDefWindowProc, hwnd, m, wp, lp)
}

func (t *Tray) layoutLogs() {
	w, e := t.logWnd.Load(), t.logEdit.Load()
	if w == 0 || e == 0 {
		return
	}
	var r rect
	call(pGetClientRect, w, uintptr(unsafe.Pointer(&r)))
	call(pMoveWindow, e, 0, 0, uintptr(r.Right), uintptr(r.Bottom), 1)
}

// appendLogs ajoute à la fenêtre les lignes arrivées depuis la dernière fois.
func (t *Tray) appendLogs() {
	t.logPending.Store(false)
	e := t.logEdit.Load()
	if e == 0 || t.opt.Logs == nil {
		return
	}
	lines, next, reset := t.opt.Logs.Since(t.logNext)
	if !reset && t.logCount+len(lines) > maxEditLines {
		lines, next, _ = t.opt.Logs.Since(0)
		reset = true
	}
	t.logNext = next
	if reset || t.logCount == 0 {
		s, _ := windows.UTF16PtrFromString(editText(lines, true))
		call(pSetWindowText, e, uintptr(unsafe.Pointer(s)))
		t.logCount = len(lines)
	} else if len(lines) > 0 {
		s, _ := windows.UTF16PtrFromString(editText(lines, true))
		n := call(pSendMessage, e, wmGetTextLength, 0, 0)
		call(pSendMessage, e, emSetSel, n, n)
		call(pSendMessage, e, emReplaceSel, 0, uintptr(unsafe.Pointer(s)))
		t.logCount += len(lines)
	}
	// Curseur à la fin : la fenêtre suit les dernières lignes.
	n := call(pSendMessage, e, wmGetTextLength, 0, 0)
	call(pSendMessage, e, emSetSel, n, n)
	call(pSendMessage, e, emScrollCaret, 0, 0)
}

// logsText renvoie le texte de la fenêtre du journal ("" si fermée).
func (t *Tray) logsText() string {
	e := t.logEdit.Load()
	if e == 0 {
		return ""
	}
	n := call(pSendMessage, e, wmGetTextLength, 0, 0)
	buf := make([]uint16, n+1)
	call(pSendMessage, e, wmGetText, n+1, uintptr(unsafe.Pointer(&buf[0])))
	return windows.UTF16ToString(buf)
}

// CopyText met s dans le presse-papiers de Windows (« Copier l'adresse de la
// tablette »). Le presse-papiers est ouvert par la fenêtre de l'icône, sur
// son fil.
func (t *Tray) CopyText(s string) error {
	if t == nil {
		return ErrUnsupported
	}
	t.clipText = s
	if call(pSendMessage, t.hwnd, wmCopyText, 0, 0) != 1 {
		return errors.New("presse-papiers indisponible")
	}
	return nil
}

func (t *Tray) copyClipboard(s string) bool {
	u, err := windows.UTF16FromString(s)
	if err != nil {
		return false
	}
	if call(pOpenClipboard, t.hwnd) == 0 {
		return false
	}
	defer call(pCloseClipboard)
	call(pEmptyClipboard)
	size := uintptr(len(u) * 2)
	h := call(pGlobalAlloc, gmemMoveable, size)
	if h == 0 {
		return false
	}
	p := call(pGlobalLock, h)
	if p == 0 {
		call(pGlobalFree, h)
		return false
	}
	call(pMoveMemory, p, uintptr(unsafe.Pointer(&u[0])), size)
	call(pGlobalUnlock, h)
	if call(pSetClipboardData, cfUnicodeText, h) == 0 {
		call(pGlobalFree, h)
		return false
	}
	return true // la mémoire appartient maintenant au presse-papiers
}

// utf16At lit une chaîne UTF-16 terminée par zéro à l'adresse p (message
// Windows), sans convertir l'adresse en pointeur Go.
func utf16At(p uintptr) string {
	if p == 0 {
		return ""
	}
	n := call(pLstrlen, p)
	if n == 0 || n > 1024 {
		return ""
	}
	buf := make([]uint16, n)
	call(pMoveMemory, uintptr(unsafe.Pointer(&buf[0])), p, n*2)
	return windows.UTF16ToString(buf)
}

// recoverProc rattrape une panique dans une procédure de fenêtre : sans
// console, elle arrêterait DRCTouch sans laisser de trace. Elle est écrite
// dans le journal et le message suit son traitement par défaut.
func recoverProc(where string, ret *uintptr, hwnd, m, wp, lp uintptr) {
	if r := recover(); r != nil {
		logPanic(where, r)
		*ret = call(pDefWindowProc, hwnd, m, wp, lp)
	}
}

func copyUTF16(dst []uint16, s string) {
	u, _ := windows.UTF16FromString(truncateUTF16(s, len(dst)))
	copy(dst, u)
}

func call(p *windows.LazyProc, a ...uintptr) uintptr {
	r, _, _ := p.Call(a...)
	return r
}
