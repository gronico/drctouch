//go:build windows

package audio

// Son de Windows par l'API Core Audio (COM), sans cgo : chaque méthode COM
// est appelée par sa place dans la table de l'interface (vtable), avec
// syscall.SyscallN.
//
// Tout se passe sur une seule tâche système (runtime.LockOSThread),
// initialisée en COM multithread : les objets COM n'en sortent jamais. Le
// son est relu régulièrement par le mélangeur (pas de rappels de Windows à
// implémenter en Go, plus fragiles) ; les objets des sessions sont gardés
// d'une lecture à l'autre pour lire les niveaux sans tout reprendre.
//
// Les volumes sont des float32 passés par valeur : sous Windows x64, le
// runtime de Go recopie chaque argument entier dans le registre flottant
// correspondant (XMM0 à XMM3), ce qui suffit pour les quatre premiers
// arguments. DRCTouch n'est construit que pour Windows amd64.

import (
	"errors"
	"fmt"
	"math"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	ole32                = windows.NewLazySystemDLL("ole32.dll")
	procCoCreateInstance = ole32.NewProc("CoCreateInstance")
	procPropVariantClear = ole32.NewProc("PropVariantClear")
)

func mustGUID(s string) windows.GUID {
	g, err := windows.GUIDFromString(s)
	if err != nil {
		panic(err)
	}
	return g
}

var (
	clsidMMDeviceEnumerator   = mustGUID("{BCDE0395-E52F-467C-8E3D-C4579291692E}")
	iidIMMDeviceEnumerator    = mustGUID("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
	iidIAudioEndpointVolume   = mustGUID("{5CDF2C82-841E-4546-9722-0CF74078229A}")
	iidIAudioMeterInformation = mustGUID("{C02216F6-8C67-4B5B-9D00-D008E73E0064}")
	iidIAudioSessionManager2  = mustGUID("{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}")
	iidIAudioSessionControl2  = mustGUID("{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}")
	iidISimpleAudioVolume     = mustGUID("{87CE5498-68D6-44E5-9215-6DA47EF883D8}")
	// IPolicyConfig n'est pas documenté : c'est l'interface derrière « Définir
	// comme périphérique par défaut » des paramètres de son. Mêmes CLSID, IID
	// et ordre des méthodes que PcVolumeControl, AudioDeviceCmdlets et
	// AudioEndPointController.
	clsidPolicyConfigClient = mustGUID("{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}")
	iidIPolicyConfig        = mustGUID("{F8679F50-850A-41CF-9C72-430F290290C8}")

	pkeyDeviceFriendlyName = propertyKey{mustGUID("{A45C254E-DF1C-4EFD-8020-67D146A850E0}"), 14}
)

const (
	clsctxAll         = 0x17
	eRender           = 0
	eCapture          = 1
	eConsole          = 0
	eMultimedia       = 1
	eCommunications   = 2
	deviceStateActive = 1
	sessionExpired    = 2
	vtLPWSTR          = 31
	stillActive       = 259
	sOK               = 0
	// E_NOTFOUND : pas de périphérique par défaut (aucune sortie branchée).
	eNotFound = 0x80070490
)

// Places des méthodes dans les vtables (0 à 2 : IUnknown).
const (
	vQueryInterface = 0
	vRelease        = 2

	// IMMDeviceEnumerator
	vEnumAudioEndpoints      = 3
	vGetDefaultAudioEndpoint = 4
	// IMMDeviceCollection
	vCollGetCount = 3
	vCollItem     = 4
	// IMMDevice
	vActivate          = 3
	vOpenPropertyStore = 4
	vGetID             = 5
	// IPropertyStore
	vGetValue = 5
	// IAudioEndpointVolume
	vSetMasterVolumeLevelScalar = 7
	vGetMasterVolumeLevelScalar = 9
	vEndpointSetMute            = 14
	vEndpointGetMute            = 15
	// IAudioMeterInformation
	vGetPeakValue = 3
	// IAudioSessionManager2
	vGetSessionEnumerator = 5
	// IAudioSessionEnumerator
	vEnumGetCount   = 3
	vEnumGetSession = 4
	// IAudioSessionControl / IAudioSessionControl2
	vGetState                     = 3
	vGetDisplayName               = 4
	vGetSessionInstanceIdentifier = 13
	vGetProcessID                 = 14
	vIsSystemSoundsSession        = 15
	// ISimpleAudioVolume
	vSimpleSetMasterVolume = 3
	vSimpleGetMasterVolume = 4
	vSimpleSetMute         = 5
	vSimpleGetMute         = 6
	// IPolicyConfig
	vSetDefaultEndpoint = 13
)

type propertyKey struct {
	fmtid windows.GUID
	pid   uint32
}

// propVariant : 8 octets d'en-tête puis 16 octets de valeur (Windows x64).
type propVariant struct {
	vt       uint16
	reserved [3]uint16
	val      [2]uintptr
}

// hresultError est un code d'erreur COM.
type hresultError uint32

func (h hresultError) Error() string { return fmt.Sprintf("erreur Windows 0x%08X", uint32(h)) }

func check(r uintptr) error {
	if int32(uint32(r)) < 0 {
		return hresultError(uint32(r))
	}
	return nil
}

// call appelle la méthode n de l'objet COM obj. uintptrescapes : les variables
// dont l'adresse est passée restent en place et en vie pendant l'appel.
//
//go:uintptrescapes
func call(obj unsafe.Pointer, n int, args ...uintptr) uintptr {
	vtbl := *(*unsafe.Pointer)(obj)
	fn := *(*uintptr)(unsafe.Add(vtbl, uintptr(n)*unsafe.Sizeof(uintptr(0))))
	all := make([]uintptr, 0, len(args)+1)
	all = append(all, uintptr(obj))
	all = append(all, args...)
	r, _, _ := syscall.SyscallN(fn, all...)
	return r
}

func release(obj unsafe.Pointer) {
	if obj != nil {
		call(obj, vRelease)
	}
}

func queryInterface(obj unsafe.Pointer, iid *windows.GUID) (unsafe.Pointer, error) {
	var out unsafe.Pointer
	if err := check(call(obj, vQueryInterface, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&out)))); err != nil {
		return nil, err
	}
	return out, nil
}

func coCreate(clsid, iid *windows.GUID) (unsafe.Pointer, error) {
	var out unsafe.Pointer
	r, _, _ := syscall.SyscallN(procCoCreateInstance.Addr(), uintptr(unsafe.Pointer(clsid)), 0, clsctxAll, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&out)))
	if err := check(r); err != nil {
		return nil, err
	}
	return out, nil
}

// takeString lit une chaîne allouée par COM et la libère.
func takeString(p *uint16) string {
	if p == nil {
		return ""
	}
	s := windows.UTF16PtrToString(p)
	windows.CoTaskMemFree(unsafe.Pointer(p))
	return s
}

func boolArg(b bool) uintptr {
	if b {
		return 1
	}
	return 0
}

func floatArg(v float64) uintptr { return uintptr(math.Float32bits(float32(Clamp(v)))) }

// endpoint garde les interfaces d'un périphérique par défaut.
type endpoint struct {
	id    string
	name  string
	vol   unsafe.Pointer // IAudioEndpointVolume
	meter unsafe.Pointer // IAudioMeterInformation
	mgr   unsafe.Pointer // IAudioSessionManager2 (sortie seulement)
}

func (e *endpoint) release() {
	release(e.vol)
	release(e.meter)
	release(e.mgr)
	*e = endpoint{}
}

// winSession garde les interfaces d'une session.
type winSession struct {
	ctl2   unsafe.Pointer // IAudioSessionControl2
	simple unsafe.Pointer // ISimpleAudioVolume
	meter  unsafe.Pointer // IAudioMeterInformation, nil si absent
}

func (s *winSession) release() {
	release(s.ctl2)
	release(s.simple)
	release(s.meter)
}

type winBackend struct {
	reqs chan func()
	quit chan struct{}

	// Seulement sur la tâche COM :
	enum     unsafe.Pointer // IMMDeviceEnumerator
	out, in  endpoint
	sessions map[string]*winSession
	products map[string]string // description de chaque exe déjà lu
}

// System ouvre le son de Windows.
func System() (Backend, error) {
	b := &winBackend{reqs: make(chan func()), quit: make(chan struct{}), sessions: map[string]*winSession{}, products: map[string]string{}}
	ready := make(chan error, 1)
	go b.loop(ready)
	if err := <-ready; err != nil {
		return nil, err
	}
	return b, nil
}

func (b *winBackend) loop(ready chan<- error) {
	runtime.LockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err != nil {
		ready <- fmt.Errorf("COM indisponible : %w", err)
		return
	}
	defer windows.CoUninitialize()
	enum, err := coCreate(&clsidMMDeviceEnumerator, &iidIMMDeviceEnumerator)
	if err != nil {
		ready <- fmt.Errorf("service audio de Windows indisponible : %w", err)
		return
	}
	b.enum = enum
	ready <- nil
	for {
		select {
		case f := <-b.reqs:
			f()
		case <-b.quit:
			for _, s := range b.sessions {
				s.release()
			}
			b.sessions = nil
			b.out.release()
			b.in.release()
			release(b.enum)
			return
		}
	}
}

// do exécute f sur la tâche COM et attend son résultat.
func (b *winBackend) do(f func() error) error {
	done := make(chan error, 1)
	select {
	case b.reqs <- func() { done <- f() }:
		return <-done
	case <-b.quit:
		return ErrUnavailable
	}
}

func (b *winBackend) Close() {
	select {
	case <-b.quit:
	default:
		close(b.quit)
	}
}

// deviceID et deviceName lisent l'identifiant et le nom d'un IMMDevice.
func deviceID(dev unsafe.Pointer) (string, error) {
	var p *uint16
	if err := check(call(dev, vGetID, uintptr(unsafe.Pointer(&p)))); err != nil {
		return "", err
	}
	return takeString(p), nil
}

func deviceName(dev unsafe.Pointer) string {
	var store unsafe.Pointer
	if check(call(dev, vOpenPropertyStore, 0, uintptr(unsafe.Pointer(&store)))) != nil {
		return ""
	}
	defer release(store)
	var pv propVariant
	if check(call(store, vGetValue, uintptr(unsafe.Pointer(&pkeyDeviceFriendlyName)), uintptr(unsafe.Pointer(&pv)))) != nil {
		return ""
	}
	defer syscall.SyscallN(procPropVariantClear.Addr(), uintptr(unsafe.Pointer(&pv)))
	if pv.vt != vtLPWSTR {
		return ""
	}
	return windows.UTF16PtrToString(*(**uint16)(unsafe.Pointer(&pv.val[0])))
}

func activate(dev unsafe.Pointer, iid *windows.GUID) (unsafe.Pointer, error) {
	var out unsafe.Pointer
	if err := check(call(dev, vActivate, uintptr(unsafe.Pointer(iid)), clsctxAll, 0, uintptr(unsafe.Pointer(&out)))); err != nil {
		return nil, err
	}
	return out, nil
}

// outputs liste les sorties actives.
func (b *winBackend) outputs() ([]Endpoint, error) {
	var coll unsafe.Pointer
	if err := check(call(b.enum, vEnumAudioEndpoints, eRender, deviceStateActive, uintptr(unsafe.Pointer(&coll)))); err != nil {
		return nil, err
	}
	defer release(coll)
	var n uint32
	if err := check(call(coll, vCollGetCount, uintptr(unsafe.Pointer(&n)))); err != nil {
		return nil, err
	}
	out := make([]Endpoint, 0, n)
	for i := uint32(0); i < n; i++ {
		var dev unsafe.Pointer
		if check(call(coll, vCollItem, uintptr(i), uintptr(unsafe.Pointer(&dev)))) != nil {
			continue
		}
		id, err := deviceID(dev)
		if err == nil {
			out = append(out, Endpoint{ID: id, Name: deviceName(dev)})
		}
		release(dev)
	}
	return out, nil
}

// useDefault met à jour le périphérique par défaut d'un sens (sortie ou
// micro). Il renvoie faux s'il n'y en a pas. Quand il change, ses interfaces
// (et pour la sortie, ses sessions) sont reprises.
func (b *winBackend) useDefault(flow uintptr, e *endpoint) (bool, error) {
	var dev unsafe.Pointer
	r := call(b.enum, vGetDefaultAudioEndpoint, flow, eConsole, uintptr(unsafe.Pointer(&dev)))
	if uint32(r) == eNotFound {
		b.forget(e)
		return false, nil
	}
	if err := check(r); err != nil {
		return false, err
	}
	defer release(dev)
	id, err := deviceID(dev)
	if err != nil {
		return false, err
	}
	if id == e.id && e.vol != nil {
		return true, nil
	}
	b.forget(e)
	ne := endpoint{id: id, name: deviceName(dev)}
	if ne.vol, err = activate(dev, &iidIAudioEndpointVolume); err != nil {
		return false, err
	}
	ne.meter, _ = activate(dev, &iidIAudioMeterInformation) // niveaux : facultatifs
	if flow == eRender {
		if ne.mgr, err = activate(dev, &iidIAudioSessionManager2); err != nil {
			ne.release()
			return false, err
		}
	}
	*e = ne
	return true, nil
}

// forget libère un périphérique ; pour la sortie, aussi ses sessions.
func (b *winBackend) forget(e *endpoint) {
	if e == &b.out {
		for k, s := range b.sessions {
			s.release()
			delete(b.sessions, k)
		}
	}
	e.release()
}

func readEndpoint(e *endpoint) *Endpoint {
	var v float32
	var m int32
	out := &Endpoint{ID: e.id, Name: e.name}
	if check(call(e.vol, vGetMasterVolumeLevelScalar, uintptr(unsafe.Pointer(&v)))) == nil {
		out.Volume = Clamp(float64(v))
	}
	if check(call(e.vol, vEndpointGetMute, uintptr(unsafe.Pointer(&m)))) == nil {
		out.Muted = m != 0
	}
	return out
}

func (b *winBackend) Read() (Raw, error) {
	var raw Raw
	err := b.do(func() error {
		outs, err := b.outputs()
		if err != nil {
			return err
		}
		raw.Outputs = outs
		ok, err := b.useDefault(eRender, &b.out)
		if err != nil {
			return err
		}
		if ok {
			raw.Output = readEndpoint(&b.out)
			raw.Sessions = b.readSessions()
		}
		// Sans micro, la sortie reste réglable.
		if ok, err := b.useDefault(eCapture, &b.in); err == nil && ok {
			raw.Input = readEndpoint(&b.in)
		}
		return nil
	})
	return raw, err
}

// readSessions lit les sessions de la sortie par défaut. Les sessions
// terminées (expirées, ou dont le processus est fermé) sont écartées.
func (b *winBackend) readSessions() []Session {
	var en unsafe.Pointer
	if check(call(b.out.mgr, vGetSessionEnumerator, uintptr(unsafe.Pointer(&en)))) != nil {
		return nil
	}
	defer release(en)
	var n int32
	if check(call(en, vEnumGetCount, uintptr(unsafe.Pointer(&n)))) != nil {
		return nil
	}
	seen := map[string]bool{}
	var out []Session
	for i := int32(0); i < n; i++ {
		var ctl unsafe.Pointer
		if check(call(en, vEnumGetSession, uintptr(i), uintptr(unsafe.Pointer(&ctl)))) != nil {
			continue
		}
		s, ok := b.readSession(ctl, seen)
		release(ctl)
		if ok {
			out = append(out, s)
		}
	}
	for k, s := range b.sessions {
		if !seen[k] {
			s.release()
			delete(b.sessions, k)
		}
	}
	return out
}

func (b *winBackend) readSession(ctl unsafe.Pointer, seen map[string]bool) (Session, bool) {
	ctl2, err := queryInterface(ctl, &iidIAudioSessionControl2)
	if err != nil {
		return Session{}, false
	}
	var state int32
	if check(call(ctl2, vGetState, uintptr(unsafe.Pointer(&state)))) != nil || state == sessionExpired {
		release(ctl2)
		return Session{}, false
	}
	var idp *uint16
	if check(call(ctl2, vGetSessionInstanceIdentifier, uintptr(unsafe.Pointer(&idp)))) != nil {
		release(ctl2)
		return Session{}, false
	}
	key := takeString(idp)
	var pid uint32
	call(ctl2, vGetProcessID, uintptr(unsafe.Pointer(&pid))) // AUDCLNT_S_NO_SINGLE_PROCESS : pid à 0
	s := Session{Key: key, PID: pid, Active: state == 1, System: call(ctl2, vIsSystemSoundsSession) == sOK}
	if !s.System && pid != 0 {
		exe, alive := processExe(pid)
		if !alive {
			release(ctl2)
			return Session{}, false
		}
		s.Exe = exe
		if exe != "" {
			p, ok := b.products[exe]
			if !ok {
				p = fileDescription(exe)
				b.products[exe] = p
			}
			s.Product = p
		}
	}
	var dn *uint16
	if check(call(ctl2, vGetDisplayName, uintptr(unsafe.Pointer(&dn)))) == nil {
		s.Display = takeString(dn)
	}
	ws, ok := b.sessions[key]
	if ok {
		release(ctl2) // déjà gardée
	} else {
		ws = &winSession{ctl2: ctl2}
		if ws.simple, err = queryInterface(ctl2, &iidISimpleAudioVolume); err != nil {
			release(ctl2)
			return Session{}, false
		}
		ws.meter, _ = queryInterface(ctl2, &iidIAudioMeterInformation)
		b.sessions[key] = ws
	}
	seen[key] = true
	var v float32
	var m int32
	if check(call(ws.simple, vSimpleGetMasterVolume, uintptr(unsafe.Pointer(&v)))) == nil {
		s.Volume = Clamp(float64(v))
	}
	if check(call(ws.simple, vSimpleGetMute, uintptr(unsafe.Pointer(&m)))) == nil {
		s.Muted = m != 0
	}
	return s, true
}

func peak(meter unsafe.Pointer) float64 {
	if meter == nil {
		return 0
	}
	var v float32
	if check(call(meter, vGetPeakValue, uintptr(unsafe.Pointer(&v)))) != nil {
		return 0
	}
	return float64(v)
}

func (b *winBackend) Peaks() (Peaks, error) {
	p := Peaks{Sessions: map[string]float64{}}
	err := b.do(func() error {
		p.Output = peak(b.out.meter)
		p.Input = peak(b.in.meter)
		for k, s := range b.sessions {
			p.Sessions[k] = peak(s.meter)
		}
		return nil
	})
	return p, err
}

func (b *winBackend) SetEndpoint(f Flow, volume *float64, mute *bool) error {
	return b.do(func() error {
		e := &b.out
		if f == Input {
			e = &b.in
		}
		if e.vol == nil {
			return errors.New("aucun périphérique par défaut")
		}
		if volume != nil {
			if err := check(call(e.vol, vSetMasterVolumeLevelScalar, floatArg(*volume), 0)); err != nil {
				return err
			}
		}
		if mute != nil {
			return check(call(e.vol, vEndpointSetMute, boolArg(*mute), 0))
		}
		return nil
	})
}

func (b *winBackend) SetSessions(keys []string, volume *float64, mute *bool) error {
	return b.do(func() error {
		var errs []error
		for _, k := range keys {
			s, ok := b.sessions[k]
			if !ok {
				continue // fermée depuis la dernière lecture
			}
			if volume != nil {
				if err := check(call(s.simple, vSimpleSetMasterVolume, floatArg(*volume), 0)); err != nil {
					errs = append(errs, err)
				}
			}
			if mute != nil {
				if err := check(call(s.simple, vSimpleSetMute, boolArg(*mute), 0)); err != nil {
					errs = append(errs, err)
				}
			}
		}
		return errors.Join(errs...)
	})
}

func (b *winBackend) SetDefaultOutput(id string) error {
	return b.do(func() error {
		pc, err := coCreate(&clsidPolicyConfigClient, &iidIPolicyConfig)
		if err != nil {
			return fmt.Errorf("changement de sortie indisponible : %w", err)
		}
		defer release(pc)
		wid, err := windows.UTF16PtrFromString(id)
		if err != nil {
			return err
		}
		for _, role := range []uintptr{eConsole, eMultimedia, eCommunications} {
			if err := check(call(pc, vSetDefaultEndpoint, uintptr(unsafe.Pointer(wid)), role)); err != nil {
				return err
			}
		}
		return nil
	})
}

// processExe renvoie l'exe d'un processus et s'il tourne encore. Un
// processus protégé (accès refusé) est gardé, sans exe.
func processExe(pid uint32) (string, bool) {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return "", !errors.Is(err, windows.ERROR_INVALID_PARAMETER) // pid inconnu : processus fermé
	}
	defer windows.CloseHandle(h)
	var code uint32
	if windows.GetExitCodeProcess(h, &code) == nil && code != stillActive {
		return "", false
	}
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) != nil {
		return "", true
	}
	return windows.UTF16ToString(buf[:n]), true
}

// fileDescription lit la description d'un exe (« Google Chrome »).
func fileDescription(path string) string {
	size, err := windows.GetFileVersionInfoSize(path, nil)
	if err != nil || size == 0 {
		return ""
	}
	buf := make([]byte, size)
	block := unsafe.Pointer(&buf[0])
	if windows.GetFileVersionInfo(path, 0, size, block) != nil {
		return ""
	}
	var p unsafe.Pointer
	var n uint32
	if windows.VerQueryValue(block, `\VarFileInfo\Translation`, unsafe.Pointer(&p), &n) != nil || n < 4 {
		return ""
	}
	lang, cp := *(*uint16)(p), *(*uint16)(unsafe.Add(p, 2))
	sub := fmt.Sprintf(`\StringFileInfo\%04x%04x\FileDescription`, lang, cp)
	if windows.VerQueryValue(block, sub, unsafe.Pointer(&p), &n) != nil || n == 0 {
		return ""
	}
	return strings.TrimSpace(windows.UTF16PtrToString((*uint16)(p)))
}
