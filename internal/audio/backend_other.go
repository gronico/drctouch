//go:build !windows

package audio

// System renvoie le son du système : seulement sous Windows.
func System() (Backend, error) { return nil, ErrUnavailable }
