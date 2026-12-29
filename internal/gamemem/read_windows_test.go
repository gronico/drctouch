package gamemem

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// La vraie liste de Windows : le programme de test s'y trouve, sans égard aux majuscules.
func TestWorkingSetOfThisProcess(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if n := workingSetOf(strings.ToUpper(filepath.Base(exe))); n < 1<<20 || n > 1<<36 {
		t.Errorf("%s : %d octets", filepath.Base(exe), n)
	}
	if n := workingSetOf("drctouch-programme-absent.exe"); n != 0 {
		t.Errorf("programme absent : %d octets", n)
	}
}
