//go:build !windows

package actions

type unsupportedKeyboard struct{}

// NewSystemKeyboard renvoie un clavier qui refuse tout : les touches simulées
// n'existent que sous Windows. Le reste de GroTouch marche (développement).
func NewSystemKeyboard() Keyboard { return unsupportedKeyboard{} }

func (unsupportedKeyboard) Down([]Key) error              { return ErrUnsupported }
func (unsupportedKeyboard) Up([]Key) error                { return ErrUnsupported }
func (unsupportedKeyboard) GameForeground() (bool, error) { return false, ErrUnsupported }
