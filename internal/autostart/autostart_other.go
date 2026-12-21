//go:build !windows

package autostart

// Enabled renvoie toujours ErrUnsupported hors de Windows.
func Enabled() (bool, error) { return false, ErrUnsupported }

// Set renvoie toujours ErrUnsupported hors de Windows.
func Set(bool, string) error { return ErrUnsupported }
