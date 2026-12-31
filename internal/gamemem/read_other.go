//go:build !windows

package gamemem

// workingSet : la mémoire du jeu n'est lue que sous Windows.
func workingSet() uint64 { return 0 }
