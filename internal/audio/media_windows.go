//go:build windows

package audio

// Lecteurs de Windows par Windows.Media.Control (WinRT, Windows 10 1809 et
// suivants), sans cgo : ce sont les contrôles multimédias que Windows affiche
// lui-même. Mêmes appels par la vtable que backend_windows.go ; une interface
// WinRT a six méthodes communes (0 à 5), les siennes commencent à 6.
//
// Tout se passe sur une tâche système à part de celle du son : une
// application qui tarde à répondre ne retient pas les volumes.

import (
	"errors"
	"fmt"
	"runtime"
	"strconv"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	combase                    = windows.NewLazySystemDLL("combase.dll")
	procRoGetActivationFactory = combase.NewProc("RoGetActivationFactory")
	procWindowsCreateString    = combase.NewProc("WindowsCreateString")
	procWindowsDeleteString    = combase.NewProc("WindowsDeleteString")
	procWindowsGetStringRaw    = combase.NewProc("WindowsGetStringRawBuffer")
	shcore                     = windows.NewLazySystemDLL("shcore.dll")
	procCreateStreamOverRandom = shcore.NewProc("CreateStreamOverRandomAccessStream")
	iidIMediaManagerStatics    = mustGUID("{2050C4EE-11A0-57DE-AED7-C97C70338245}")
	iidIAsyncInfo              = mustGUID("{00000036-0000-0000-C000-000000000046}")
	iidIStream                 = mustGUID("{0000000C-0000-0000-C000-000000000046}")
)

const mediaManagerClass = "Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager"

// mediaTimeout : attente maximale de la réponse d'une application.
const mediaTimeout = 2 * time.Second

// Places des méthodes dans les vtables.
const (
	// IAsyncInfo
	vAsyncStatus    = 7
	vAsyncErrorCode = 8
	vAsyncCancel    = 9
	// IAsyncOperation<T>
	vAsyncGetResults = 8
	// GlobalSystemMediaTransportControlsSessionManager (statiques, puis objet)
	vManagerRequestAsync = 6
	vManagerGetSessions  = 7
	// IVectorView<T>
	vVectorGetAt = 6
	vVectorSize  = 7
	// GlobalSystemMediaTransportControlsSession
	vSessionSource        = 6
	vSessionProperties    = 7
	vSessionPlaybackInfo  = 9
	vSessionPlay          = 10
	vSessionPause         = 11
	vSessionNext          = 16
	vSessionPrevious      = 17
	vSessionTogglePlaying = 20
	// GlobalSystemMediaTransportControlsSessionMediaProperties
	vPropsTitle     = 6
	vPropsArtist    = 9
	vPropsAlbum     = 10
	vPropsThumbnail = 15
	// GlobalSystemMediaTransportControlsSessionPlaybackInfo
	vInfoControls = 6
	vInfoStatus   = 7
	// GlobalSystemMediaTransportControlsSessionPlaybackControls
	vControlsPlay     = 6
	vControlsPause    = 7
	vControlsNext     = 12
	vControlsPrevious = 13
	vControlsToggle   = 16
	// IRandomAccessStreamReference
	vOpenRead = 6
	// IStream (COM classique)
	vStreamRead = 3
)

const (
	asyncStarted   = 0
	asyncCompleted = 1
	mediaPlaying   = 4 // GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing
)

type winMedia struct {
	reqs chan func()
	quit chan struct{}

	// Seulement sur la tâche COM :
	manager  unsafe.Pointer
	sessions map[string]unsafe.Pointer // par Player.Key
}

// SystemMedia ouvre les contrôles multimédias de Windows. Le gestionnaire
// n'est demandé qu'à la première lecture, page Son ouverte.
func SystemMedia() (MediaBackend, error) {
	b := &winMedia{reqs: make(chan func()), quit: make(chan struct{}), sessions: map[string]unsafe.Pointer{}}
	ready := make(chan error, 1)
	go b.loop(ready)
	if err := <-ready; err != nil {
		return nil, err
	}
	return b, nil
}

func (b *winMedia) loop(ready chan<- error) {
	runtime.LockOSThread()
	for _, p := range []*windows.LazyProc{procRoGetActivationFactory, procWindowsCreateString, procWindowsDeleteString, procWindowsGetStringRaw, procCreateStreamOverRandom} {
		if err := p.Find(); err != nil {
			ready <- fmt.Errorf("%w : %v", ErrNoMedia, err)
			return
		}
	}
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err != nil {
		ready <- fmt.Errorf("COM indisponible : %w", err)
		return
	}
	defer windows.CoUninitialize()
	ready <- nil
	for {
		select {
		case f := <-b.reqs:
			f()
		case <-b.quit:
			b.forget()
			return
		}
	}
}

// do exécute f sur la tâche COM et attend son résultat.
func (b *winMedia) do(f func() error) error {
	done := make(chan error, 1)
	select {
	case b.reqs <- func() { done <- f() }:
		return <-done
	case <-b.quit:
		return ErrNoMedia
	}
}

func (b *winMedia) Close() {
	select {
	case <-b.quit:
	default:
		close(b.quit)
	}
}

// forget libère tout ; le gestionnaire est redemandé à la lecture suivante.
func (b *winMedia) forget() {
	b.dropSessions()
	release(b.manager)
	b.manager = nil
}

func (b *winMedia) dropSessions() {
	for k, s := range b.sessions {
		release(s)
		delete(b.sessions, k)
	}
}

// getObject appelle une méthode qui rend un objet ; nil si elle n'en rend pas.
func getObject(obj unsafe.Pointer, n int) (unsafe.Pointer, error) {
	var out unsafe.Pointer
	if err := check(call(obj, n, uintptr(unsafe.Pointer(&out)))); err != nil {
		return nil, err
	}
	return out, nil
}

// getString lit une propriété texte (HSTRING) ; vide si elle est illisible.
func getString(obj unsafe.Pointer, n int) string {
	var h uintptr
	if check(call(obj, n, uintptr(unsafe.Pointer(&h)))) != nil || h == 0 {
		return ""
	}
	defer syscall.SyscallN(procWindowsDeleteString.Addr(), h)
	var size uint32
	r, _, _ := syscall.SyscallN(procWindowsGetStringRaw.Addr(), h, uintptr(unsafe.Pointer(&size)))
	if r == 0 || size == 0 {
		return ""
	}
	// Mémoire de Windows, pas de Go : lue par son adresse.
	p := *(*unsafe.Pointer)(unsafe.Pointer(&r))
	return windows.UTF16ToString(unsafe.Slice((*uint16)(p), size))
}

// getBool lit une propriété booléenne (un octet) ; faux si elle est illisible.
func getBool(obj unsafe.Pointer, n int) bool {
	var v uint8
	return check(call(obj, n, uintptr(unsafe.Pointer(&v)))) == nil && v != 0
}

// await attend la fin d'une opération WinRT. L'opération reste à libérer.
func await(op unsafe.Pointer) error {
	info, err := queryInterface(op, &iidIAsyncInfo)
	if err != nil {
		return err
	}
	defer release(info)
	end := time.Now().Add(mediaTimeout)
	for {
		var status int32
		if err := check(call(info, vAsyncStatus, uintptr(unsafe.Pointer(&status)))); err != nil {
			return err
		}
		switch status {
		case asyncCompleted:
			return nil
		case asyncStarted:
			if time.Now().After(end) {
				call(info, vAsyncCancel)
				return errors.New("l'application ne répond pas")
			}
			time.Sleep(2 * time.Millisecond)
		default:
			var code int32
			if check(call(info, vAsyncErrorCode, uintptr(unsafe.Pointer(&code)))) == nil && code < 0 {
				return hresultError(uint32(code))
			}
			return errors.New("opération annulée par l'application")
		}
	}
}

// awaitObject lance la méthode n, attend, et rend son objet (nil possible).
func awaitObject(obj unsafe.Pointer, n int) (unsafe.Pointer, error) {
	op, err := getObject(obj, n)
	if err != nil {
		return nil, err
	}
	defer release(op)
	if err := await(op); err != nil {
		return nil, err
	}
	return getObject(op, vAsyncGetResults)
}

// awaitBool lance la méthode n, attend, et rend son résultat.
func awaitBool(obj unsafe.Pointer, n int) (bool, error) {
	op, err := getObject(obj, n)
	if err != nil {
		return false, err
	}
	defer release(op)
	if err := await(op); err != nil {
		return false, err
	}
	return getBool(op, vAsyncGetResults), nil
}

func (b *winMedia) openManager() error {
	if b.manager != nil {
		return nil
	}
	name, err := windows.UTF16FromString(mediaManagerClass)
	if err != nil {
		return err
	}
	var class uintptr
	r, _, _ := syscall.SyscallN(procWindowsCreateString.Addr(), uintptr(unsafe.Pointer(&name[0])), uintptr(len(name)-1), uintptr(unsafe.Pointer(&class)))
	if err := check(r); err != nil {
		return err
	}
	defer syscall.SyscallN(procWindowsDeleteString.Addr(), class)
	var statics unsafe.Pointer
	r, _, _ = syscall.SyscallN(procRoGetActivationFactory.Addr(), class, uintptr(unsafe.Pointer(&iidIMediaManagerStatics)), uintptr(unsafe.Pointer(&statics)))
	if err := check(r); err != nil {
		return fmt.Errorf("contrôles multimédias de Windows indisponibles : %w", err)
	}
	defer release(statics)
	manager, err := awaitObject(statics, vManagerRequestAsync)
	if err != nil {
		return err
	}
	if manager == nil {
		return ErrNoMedia
	}
	b.manager = manager
	return nil
}

func (b *winMedia) Players() ([]Player, error) {
	var out []Player
	err := b.do(func() error {
		if err := b.openManager(); err != nil {
			return err
		}
		list, err := getObject(b.manager, vManagerGetSessions)
		if err != nil {
			b.forget()
			return err
		}
		if list == nil {
			b.dropSessions()
			return nil
		}
		defer release(list)
		var n uint32
		if err := check(call(list, vVectorSize, uintptr(unsafe.Pointer(&n)))); err != nil {
			return err
		}
		b.dropSessions()
		for i := uint32(0); i < n; i++ {
			var s unsafe.Pointer
			if check(call(list, vVectorGetAt, uintptr(i), uintptr(unsafe.Pointer(&s)))) != nil || s == nil {
				continue
			}
			p, ok := readPlayer(s)
			if !ok {
				release(s) // lecteur en train de se fermer
				continue
			}
			// Une application peut annoncer plusieurs lecteurs.
			p.Key = p.Source
			for k := 2; b.sessions[p.Key] != nil; k++ {
				p.Key = p.Source + "#" + strconv.Itoa(k)
			}
			b.sessions[p.Key] = s
			out = append(out, p)
		}
		return nil
	})
	return out, err
}

func readPlayer(s unsafe.Pointer) (Player, bool) {
	p := Player{Source: getString(s, vSessionSource)}
	if p.Source == "" {
		return p, false
	}
	info, err := getObject(s, vSessionPlaybackInfo)
	if err != nil || info == nil {
		return p, false
	}
	defer release(info)
	var status int32
	if check(call(info, vInfoStatus, uintptr(unsafe.Pointer(&status)))) == nil {
		p.Playing = status == mediaPlaying
	}
	if c, err := getObject(info, vInfoControls); err == nil && c != nil {
		toggle := getBool(c, vControlsToggle)
		p.CanPlay = toggle || getBool(c, vControlsPlay)
		p.CanPause = toggle || getBool(c, vControlsPause)
		p.CanNext = getBool(c, vControlsNext)
		p.CanPrevious = getBool(c, vControlsPrevious)
		release(c)
	}
	// Sans titre lisible, les boutons restent utiles.
	if props, err := awaitObject(s, vSessionProperties); err == nil && props != nil {
		p.Title = getString(props, vPropsTitle)
		p.Artist = getString(props, vPropsArtist)
		p.Album = getString(props, vPropsAlbum)
		release(props)
	}
	return p, true
}

func (b *winMedia) Cover(key string) ([]byte, error) {
	var out []byte
	err := b.do(func() error {
		s := b.sessions[key]
		if s == nil {
			return errors.New("lecteur fermé")
		}
		props, err := awaitObject(s, vSessionProperties)
		if err != nil || props == nil {
			return err
		}
		defer release(props)
		ref, err := getObject(props, vPropsThumbnail)
		if err != nil || ref == nil {
			return err // nil : morceau sans pochette
		}
		defer release(ref)
		random, err := awaitObject(ref, vOpenRead)
		if err != nil || random == nil {
			return err
		}
		defer release(random)
		out, err = readStream(random)
		return err
	})
	return out, err
}

// readStream lit un flux WinRT en entier, jusqu'à maxCover, par un IStream.
func readStream(random unsafe.Pointer) ([]byte, error) {
	var stream unsafe.Pointer
	r, _, _ := syscall.SyscallN(procCreateStreamOverRandom.Addr(), uintptr(random), uintptr(unsafe.Pointer(&iidIStream)), uintptr(unsafe.Pointer(&stream)))
	if err := check(r); err != nil {
		return nil, err
	}
	defer release(stream)
	var out []byte
	buf := make([]byte, 64<<10)
	for {
		var n uint32
		if err := check(call(stream, vStreamRead, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), uintptr(unsafe.Pointer(&n)))); err != nil {
			return nil, err
		}
		if n == 0 {
			return out, nil
		}
		out = append(out, buf[:n]...)
		if len(out) > maxCover {
			return nil, errors.New("pochette trop grande")
		}
	}
}

func (b *winMedia) Control(key, action string) error {
	return b.do(func() error {
		s := b.sessions[key]
		if s == nil {
			return errors.New("lecteur fermé")
		}
		var n int
		switch action {
		case "play":
			n = vSessionPlay
		case "pause":
			n = vSessionPause
		case "next":
			n = vSessionNext
		case "previous":
			n = vSessionPrevious
		default:
			return fmt.Errorf("action inconnue : %q", action)
		}
		ok, err := awaitBool(s, n)
		if err == nil && !ok && (action == "play" || action == "pause") {
			// Certains lecteurs n'acceptent que la bascule lecture/pause.
			ok, err = awaitBool(s, vSessionTogglePlaying)
		}
		if err == nil && !ok {
			err = errors.New("refusée par l'application")
		}
		return err
	})
}
