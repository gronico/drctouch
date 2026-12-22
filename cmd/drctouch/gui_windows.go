package main

import (
	"os"
	"os/exec"

	"golang.org/x/sys/windows"
)

// DRCTouch.exe est compilé en sous-système Windows (-H windowsgui) : pas de
// console au double-clic. Pour les options qui écrivent un résultat
// (-version, -h…), lancées depuis un terminal, il se rattache à la console
// du terminal.

var pAttachConsole = windows.NewLazySystemDLL("kernel32.dll").NewProc("AttachConsole")

const attachParentProcess = ^uintptr(0) // ATTACH_PARENT_PROCESS = (DWORD)-1

func stdValid(which uint32) bool {
	h, err := windows.GetStdHandle(which)
	return err == nil && h != 0 && h != windows.InvalidHandle
}

// attachConsole rend la sortie visible : déjà redirigée (script, exe console
// des tests), ou console du terminal parent. Renvoie false sans console.
func attachConsole() bool {
	if stdValid(windows.STD_OUTPUT_HANDLE) {
		return true
	}
	if r, _, _ := pAttachConsole.Call(attachParentProcess); r == 0 {
		return false
	}
	out, err := os.OpenFile("CONOUT$", os.O_WRONLY, 0)
	if err != nil {
		return false
	}
	os.Stdout, os.Stderr = out, out
	return true
}

// stderrUsable dit si le journal peut aussi aller sur la sortie d'erreur
// (exe console des tests, sortie redirigée) ; faux au double-clic.
func stderrUsable() bool { return stdValid(windows.STD_ERROR_HANDLE) }

// fatalBox affiche une erreur dans une boîte de message Windows : sans
// console, c'est le seul moyen de la voir au double-clic.
func fatalBox(title, text string) {
	t, _ := windows.UTF16PtrFromString(title)
	m, _ := windows.UTF16PtrFromString(text)
	windows.MessageBox(0, m, t, windows.MB_OK|windows.MB_ICONERROR|windows.MB_SETFOREGROUND)
}

// openFolder ouvre un dossier dans l'Explorateur.
func openFolder(dir string) { _ = exec.Command("explorer.exe", dir).Start() }

// openFile ouvre un fichier texte (journal des actions) dans le Bloc-notes :
// .jsonl n'a souvent pas d'application associée.
func openFile(path string) { _ = exec.Command("notepad.exe", path).Start() }
