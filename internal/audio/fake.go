package audio

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math"
	"sync"
	"time"
)

// Fake est un son imaginaire : deux sorties, un micro et quelques
// applications (Star Citizen, Discord avec deux sessions, Chrome, Spotify,
// sons système). Il sert aux tests et au faux jeu (-fake), pour que la page
// Son ait toujours la même allure sur les captures de la documentation.
type Fake struct {
	mu       sync.Mutex
	outputs  []Endpoint
	def      int
	input    Endpoint
	sessions []Session
	start    time.Time
	// Calls compte les réglages reçus (tests).
	Calls int
	// Fail fait échouer Read (tests).
	Fail error
}

// NewFake crée le son imaginaire.
func NewFake() *Fake {
	return &Fake{
		outputs: []Endpoint{
			{ID: "{0.0.0.00000000}.{casque}", Name: "Casque (USB Audio)", Volume: 0.62},
			{ID: "{0.0.0.00000000}.{enceintes}", Name: "Haut-parleurs (Realtek Audio)", Volume: 0.4},
		},
		input: Endpoint{ID: "{0.0.1.00000000}.{micro}", Name: "Microphone (USB Audio)", Volume: 0.8},
		sessions: []Session{
			{Key: "sys", System: true, Volume: 0.5},
			{Key: "spotify", PID: 4100, Exe: `C:\Users\joueur\AppData\Roaming\Spotify\Spotify.exe`, Product: "Spotify", Volume: 0.35, Active: true},
			{Key: "chrome-1", PID: 5200, Exe: `C:\Program Files\Google\Chrome\Application\chrome.exe`, Volume: 0.7},
			{Key: "discord-1", PID: 6100, Exe: `C:\Users\joueur\AppData\Local\Discord\app-1.0.9200\Discord.exe`, Volume: 0.85, Active: true},
			{Key: "discord-2", PID: 6120, Exe: `C:\Users\joueur\AppData\Local\Discord\app-1.0.9200\Discord.exe`, Volume: 0.85},
			{Key: "sc", PID: 7300, Exe: `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE\Bin64\StarCitizen.exe`, Volume: 1, Active: true},
		},
		start: time.Now(),
	}
}

func (f *Fake) Read() (Raw, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.Fail != nil {
		return Raw{}, f.Fail
	}
	outs := make([]Endpoint, len(f.outputs))
	for i, o := range f.outputs {
		outs[i] = Endpoint{ID: o.ID, Name: o.Name}
	}
	out := f.outputs[f.def]
	in := f.input
	return Raw{Outputs: outs, Output: &out, Input: &in, Sessions: append([]Session(nil), f.sessions...)}, nil
}

// Peaks fait bouger les niveaux des sessions actives, pour les vumètres.
func (f *Fake) Peaks() (Peaks, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	t := time.Since(f.start).Seconds()
	p := Peaks{Sessions: map[string]float64{}}
	for i, s := range f.sessions {
		if !s.Active || s.Muted {
			continue
		}
		v := s.Volume * (0.45 + 0.35*math.Abs(math.Sin(t*2.3+float64(i))))
		p.Sessions[s.Key] = v
		if v > p.Output {
			p.Output = v
		}
	}
	out := f.outputs[f.def]
	if out.Muted {
		p.Output = 0
	}
	p.Output *= out.Volume
	if !f.input.Muted {
		p.Input = 0.3 * math.Abs(math.Sin(t*1.7))
	}
	return p, nil
}

func (f *Fake) SetEndpoint(fl Flow, volume *float64, mute *bool) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Calls++
	e := &f.outputs[f.def]
	if fl == Input {
		e = &f.input
	}
	if volume != nil {
		e.Volume = Clamp(*volume)
	}
	if mute != nil {
		e.Muted = *mute
	}
	return nil
}

func (f *Fake) SetSessions(keys []string, volume *float64, mute *bool) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Calls++
	found := false
	for _, k := range keys {
		for i := range f.sessions {
			if f.sessions[i].Key != k {
				continue
			}
			found = true
			if volume != nil {
				f.sessions[i].Volume = Clamp(*volume)
			}
			if mute != nil {
				f.sessions[i].Muted = *mute
			}
		}
	}
	if !found {
		return errors.New("session inconnue")
	}
	return nil
}

func (f *Fake) SetDefaultOutput(id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Calls++
	for i, o := range f.outputs {
		if o.ID == id {
			f.def = i
			return nil
		}
	}
	return errors.New("sortie inconnue")
}

// Icon dessine une pastille de couleur, différente pour chaque exe.
func (f *Fake) Icon(exe string) ([]byte, error) {
	var h uint32 = 2166136261
	for i := 0; i < len(exe); i++ {
		h = (h ^ uint32(exe[i])) * 16777619
	}
	c := color.RGBA{R: uint8(80 + h%150), G: uint8(80 + (h>>8)%150), B: uint8(80 + (h>>16)%150), A: 255}
	const n = 32
	img := image.NewRGBA(image.Rect(0, 0, n, n))
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			dx, dy := float64(x)-15.5, float64(y)-15.5
			if dx*dx+dy*dy <= 15*15 {
				img.SetRGBA(x, y, c)
			}
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func (f *Fake) Close() {}
