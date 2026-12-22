//go:build !windows

package tray

// Tray n'existe que sous Windows.
type Tray struct{}

// Start renvoie toujours ErrUnsupported hors de Windows.
func Start(Options) (*Tray, error) { return nil, ErrUnsupported }

// Close, SetTooltip, Notify et ShowLogs ne font rien hors de Windows.
func (*Tray) Close()                {}
func (*Tray) SetTooltip(string)     {}
func (*Tray) Notify(string, string) {}
func (*Tray) ShowLogs()             {}

// CopyText renvoie ErrUnsupported hors de Windows.
func (*Tray) CopyText(string) error { return ErrUnsupported }
