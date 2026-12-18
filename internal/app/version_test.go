package app

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// Le fichier VERSION doit rester un numéro x.y.z : scripts/build.sh et la CI
// le collent devant le commit (0.5.4-0e096b2).
func TestVersionFile(t *testing.T) {
	b, err := os.ReadFile("../../VERSION")
	if err != nil {
		t.Fatal(err)
	}
	v := strings.TrimSpace(string(b))
	if !regexp.MustCompile(`^\d+\.\d+\.\d+$`).MatchString(v) {
		t.Fatalf("VERSION = %q, attendu x.y.z", v)
	}
}
