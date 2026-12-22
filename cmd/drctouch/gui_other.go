//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
)

func attachConsole() bool { return true }

func stderrUsable() bool { return true }

func fatalBox(title, text string) { fmt.Fprintln(os.Stderr, title+" :", text) }

func openFolder(dir string) { _ = exec.Command("xdg-open", dir).Start() }

func openFile(path string) { _ = exec.Command("xdg-open", path).Start() }
