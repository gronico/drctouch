package autostart

import "testing"

// Le chemin est mis entre guillemets : il peut contenir des espaces.
func TestCommand(t *testing.T) {
	if got := Command(`C:\Users\Joueur\Mes jeux\DRCTouch.exe`); got != `"C:\Users\Joueur\Mes jeux\DRCTouch.exe"` {
		t.Fatalf("Command = %s", got)
	}
}
