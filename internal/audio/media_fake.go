package audio

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"sync"
)

// FakeMedia est un faux Spotify (trois morceaux inventés) et un faux lecteur
// dans Chrome, en pause : tests et faux jeu (-fake).
type FakeMedia struct {
	mu      sync.Mutex
	track   int
	playing map[string]bool
	// Calls retient les actions reçues, Reads compte les lectures (tests).
	Calls []string
	Reads int
	// Fail fait échouer Players (tests).
	Fail error
}

var fakeTracks = [][3]string{
	{"Au-delà de Stanton", "Les Horizons", "Point de saut"},
	{"Nébuleuse rouge", "Dark Red Crew", "Pyro"},
	{"Dernier appontage", "Port Tressler", "Orbite basse"},
}

// NewFakeMedia crée les lecteurs imaginaires.
func NewFakeMedia() *FakeMedia {
	return &FakeMedia{playing: map[string]bool{"Spotify.exe": true}}
}

func (f *FakeMedia) Players() ([]Player, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Reads++
	if f.Fail != nil {
		return nil, f.Fail
	}
	t := fakeTracks[f.track]
	return []Player{
		{Key: "Spotify.exe", Source: "Spotify.exe", Title: t[0], Artist: t[1], Album: t[2], Playing: f.playing["Spotify.exe"],
			CanPlay: true, CanPause: true, CanNext: true, CanPrevious: true},
		{Key: "Chrome", Source: "Chrome", Title: "Visite guidée du Carrack", Artist: "Chaîne imaginaire", Playing: f.playing["Chrome"],
			CanPlay: true, CanPause: true, CanNext: true, CanPrevious: true},
	}, nil
}

// Cover dessine un dégradé, différent pour chaque morceau ; Chrome n'en a pas.
func (f *FakeMedia) Cover(key string) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if key != "Spotify.exe" {
		return nil, nil
	}
	const n = 96
	img := image.NewRGBA(image.Rect(0, 0, n, n))
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			img.SetRGBA(x, y, color.RGBA{R: uint8(200 - y), G: uint8(30 + 60*f.track), B: uint8(40 + x), A: 255})
		}
	}
	var b bytes.Buffer
	err := png.Encode(&b, img)
	return b.Bytes(), err
}

func (f *FakeMedia) Control(key, action string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Calls = append(f.Calls, key+" "+action)
	switch action {
	case "play", "pause":
		f.playing[key] = action == "play"
	case "next":
		f.track = (f.track + 1) % len(fakeTracks)
	case "previous":
		f.track = (f.track + len(fakeTracks) - 1) % len(fakeTracks)
	default:
		return errors.New("action inconnue")
	}
	return nil
}

func (f *FakeMedia) Close() {}
