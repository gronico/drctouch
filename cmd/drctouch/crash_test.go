package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Un plantage (panique dans une goroutine) arrête le programme mais laisse sa
// cause et sa pile dans le journal. Le plantage a lieu dans un sous-processus :
// ce même binaire de test, relancé avec DRCTOUCH_TEST_CRASH.
func TestCrashGoesToLog(t *testing.T) {
	if path := os.Getenv("DRCTOUCH_TEST_CRASH"); path != "" {
		f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
		if err != nil {
			os.Exit(9)
		}
		f.WriteString("time=… level=INFO msg=\"DRCTouch démarre\"\n")
		crashToLog(f)
		go func() { panic("plantage de test dans l'icône") }()
		// Une simple attente, sans rien que la goroutine puisse réveiller : ses defer s'exécutent pendant la
		// panique, et un canal fermé par l'un d'eux laisserait os.Exit(0) passer avant le plantage.
		time.Sleep(10 * time.Second)
		os.Exit(0) // jamais atteint
	}
	log := filepath.Join(t.TempDir(), "drctouch.log")
	cmd := exec.Command(os.Args[0], "-test.run=^TestCrashGoesToLog$")
	cmd.Env = append(os.Environ(), "DRCTOUCH_TEST_CRASH="+log)
	if err := cmd.Run(); err == nil {
		t.Fatal("le sous-processus n'a pas planté")
	}
	b, err := os.ReadFile(log)
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	for _, want := range []string{`msg="DRCTouch démarre"`, "panic: plantage de test dans l'icône", "goroutine", "crash_test.go"} {
		if !strings.Contains(s, want) {
			t.Errorf("journal sans %q :\n%s", want, s)
		}
	}
}
