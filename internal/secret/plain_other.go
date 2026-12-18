//go:build !windows

package secret

// System renvoie la protection du système : aucune hors Windows (fichiers 0600).
func System() Box { return Plain{} }
