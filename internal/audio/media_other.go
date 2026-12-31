//go:build !windows

package audio

// SystemMedia renvoie les lecteurs du système : seulement sous Windows.
func SystemMedia() (MediaBackend, error) { return nil, ErrNoMedia }
