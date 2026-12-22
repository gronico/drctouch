//go:build windows

package tray

import (
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// Mode sombre ou clair : le menu et la fenêtre Logs suivent le réglage
// « Choisir le mode d'application par défaut » de Windows, et basculent en
// direct quand il change (WM_SETTINGCHANGE « ImmersiveColorSet »).
//
// Les menus contextuels n'ont pas d'API publique pour le mode sombre :
// uxtheme.dll exporte, sans nom, SetPreferredAppMode (ordinal 135, Windows 10
// 1903 et suivants) et FlushMenuThemes (ordinal 136), comme l'utilisent
// l'Explorateur et beaucoup d'applications. Sur un Windows plus ancien, ou si
// les ordinaux manquent, le menu reste clair.

// personalizeKey contient AppsUseLightTheme (variable pour les tests).
var personalizeKey = `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`

// appsUseDark lit la préférence de Windows : AppsUseLightTheme = 0 → sombre.
// Valeur absente (Windows ancien) : clair.
func appsUseDark() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, personalizeKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("AppsUseLightTheme")
	return err == nil && v == 0
}

const (
	minDarkMenuBuild  = 18362 // Windows 10 1903 : SetPreferredAppMode
	appModeForceDark  = 2
	appModeForceLight = 3
	wmSettingChange   = 0x001A
	swpFrameChanged   = 0x0027 // SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER|SWP_FRAMECHANGED
	dwmaDarkOld       = 19     // DWMWA_USE_IMMERSIVE_DARK_MODE avant Windows 10 20H1
	darkBack          = 0x1E1E1E
	darkText          = 0xDCDCDC
	lightBack         = 0xFFFFFF
	lightText         = 0x000000
)

var (
	pSetWindowTheme = windows.NewLazySystemDLL("uxtheme.dll").NewProc("SetWindowTheme")
	pSetWindowPos   = user32.NewProc("SetWindowPos")
	pInvalidateRect = user32.NewProc("InvalidateRect")
	pSetTextColor   = gdi32.NewProc("SetTextColor")
	pCreateBrush    = gdi32.NewProc("CreateSolidBrush")

	setPreferredAppMode uintptr // 0 : indisponible
	flushMenuThemes     uintptr
)

// loadThemeAPI cherche les ordinaux de uxtheme.dll (une fois, depuis loop).
func loadThemeAPI() {
	if windows.RtlGetVersion().BuildNumber < minDarkMenuBuild {
		return
	}
	h, err := windows.LoadLibraryEx("uxtheme.dll", 0, windows.LOAD_LIBRARY_SEARCH_SYSTEM32)
	if err != nil {
		return
	}
	a, err1 := windows.GetProcAddressByOrdinal(h, 135)
	b, err2 := windows.GetProcAddressByOrdinal(h, 136)
	if err1 == nil && err2 == nil {
		setPreferredAppMode, flushMenuThemes = a, b
	}
}

// applyTheme relit la préférence et l'applique aux menus et à la fenêtre Logs.
func (t *Tray) applyTheme() {
	t.dark = appsUseDark()
	if setPreferredAppMode != 0 {
		mode := uintptr(appModeForceLight)
		if t.dark {
			mode = appModeForceDark
		}
		syscall.SyscallN(setPreferredAppMode, mode)
		syscall.SyscallN(flushMenuThemes)
	}
	t.themeLogs()
}

// themeLogs met la fenêtre Logs aux couleurs du mode : barre de titre (DWM),
// barres de défilement (thème DarkMode_Explorer) et fond du texte
// (WM_CTLCOLORSTATIC).
func (t *Tray) themeLogs() {
	w, e := t.logWnd.Load(), t.logEdit.Load()
	if w == 0 {
		return
	}
	var on uint32
	theme := "Explorer"
	if t.dark {
		on, theme = 1, "DarkMode_Explorer"
	}
	if windows.DwmSetWindowAttribute(windows.HWND(w), windows.DWMWA_USE_IMMERSIVE_DARK_MODE, unsafe.Pointer(&on), 4) != nil {
		windows.DwmSetWindowAttribute(windows.HWND(w), dwmaDarkOld, unsafe.Pointer(&on), 4)
	}
	if e != 0 {
		name, _ := windows.UTF16PtrFromString(theme)
		call(pSetWindowTheme, e, uintptr(unsafe.Pointer(name)), 0)
		call(pInvalidateRect, e, 0, 1)
	}
	call(pSetWindowPos, w, 0, 0, 0, 0, 0, swpFrameChanged)
}

// logColors règle les couleurs du texte de la fenêtre Logs (WM_CTLCOLORSTATIC)
// et renvoie le pinceau du fond.
func (t *Tray) logColors(hdc uintptr) uintptr {
	if t.dark {
		if t.darkBrush == 0 {
			t.darkBrush = call(pCreateBrush, darkBack)
		}
		call(pSetTextColor, hdc, darkText)
		call(pSetBkColor, hdc, darkBack)
		return t.darkBrush
	}
	call(pSetTextColor, hdc, lightText)
	call(pSetBkColor, hdc, lightBack)
	return call(pGetStockObject, whiteBrush)
}

// isColorSetChange dit si un WM_SETTINGCHANGE annonce un changement de mode
// sombre ou clair (lParam : chaîne « ImmersiveColorSet »).
func isColorSetChange(lp uintptr) bool {
	return utf16At(lp) == "ImmersiveColorSet"
}
