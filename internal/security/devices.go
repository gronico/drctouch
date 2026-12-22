// Package security gère l'appairage des appareils, leurs jetons et les
// contrôles faits sur chaque requête venant du réseau local.
package security

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Rôles d'un appareil.
const (
	RoleControl = "control" // affichage et boutons
	RoleRead    = "read"    // affichage seulement
)

// maxName : longueur du nom d'un appareil, la même que sur la page (index.html).
const maxName = 40

// Device est un appareil appairé.
type Device struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Role      string    `json:"role"`
	TokenHash string    `json:"token_hash"` // SHA-256 du jeton ; le jeton n'est jamais stocké
	Created   time.Time `json:"created"`
	LastSeen  time.Time `json:"last_seen"`
}

// CanAct indique si l'appareil peut appuyer sur des boutons.
func (d Device) CanAct() bool { return d.Role == RoleControl }

// Erreurs d'appairage et d'authentification.
var (
	ErrBadCode      = errors.New("code d'appairage invalide ou expiré")
	ErrBadToken     = errors.New("appareil inconnu ou révoqué")
	ErrTooManyTries = errors.New("trop d'essais, attendez une minute")
)

// Pairing est un code d'appairage affiché sur le PC.
type Pairing struct {
	Code    string    `json:"code"`   // 6 chiffres, à taper à la main
	Secret  string    `json:"secret"` // long, contenu dans le QR code
	Role    string    `json:"role"`
	Expires time.Time `json:"expires"`
}

// Registry garde les appareils appairés dans devices.json.
type Registry struct {
	path    string
	codeTTL time.Duration

	mu       sync.Mutex
	devices  map[string]*Device
	pairing  *Pairing
	failures []time.Time
}

// OpenRegistry charge la liste des appareils (ou la crée vide).
func OpenRegistry(dir string) (*Registry, error) {
	r := &Registry{path: filepath.Join(dir, "devices.json"), codeTTL: 2 * time.Minute, devices: map[string]*Device{}}
	b, err := os.ReadFile(r.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return r, nil
	case err != nil:
		return nil, err
	}
	var list []*Device
	if err := json.Unmarshal(b, &list); err != nil {
		return nil, fmt.Errorf("devices.json illisible : %w", err)
	}
	for _, d := range list {
		r.devices[d.ID] = d
	}
	return r, nil
}

// NewPairing crée un code d'appairage valable 2 minutes (remplace le précédent).
func (r *Registry) NewPairing(role string) Pairing {
	if role != RoleRead {
		role = RoleControl
	}
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000))
	p := &Pairing{
		Code:    fmt.Sprintf("%06d", n.Int64()),
		Secret:  randomString(24),
		Role:    role,
		Expires: time.Now().Add(r.codeTTL),
	}
	r.mu.Lock()
	r.pairing = p
	r.mu.Unlock()
	return *p
}

// CurrentPairing renvoie le code en cours, s'il est encore valable.
func (r *Registry) CurrentPairing() (Pairing, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.pairing == nil || time.Now().After(r.pairing.Expires) {
		return Pairing{}, false
	}
	return *r.pairing, true
}

// Pair échange un code (6 chiffres ou secret du QR) contre un jeton d'appareil.
// Le code ne sert qu'une fois. Cinq échecs par minute bloquent l'appairage.
func (r *Registry) Pair(code, name string) (Device, string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	recent := r.failures[:0]
	for _, f := range r.failures {
		if now.Sub(f) < time.Minute {
			recent = append(recent, f)
		}
	}
	r.failures = recent
	if len(r.failures) >= 5 {
		return Device{}, "", ErrTooManyTries
	}
	p := r.pairing
	if p == nil || now.After(p.Expires) || !(equalStr(code, p.Code) || equalStr(code, p.Secret)) {
		r.failures = append(r.failures, now)
		return Device{}, "", ErrBadCode
	}
	r.pairing = nil
	if name == "" {
		name = "Appareil"
	}
	if letters := []rune(name); len(letters) > maxName {
		name = string(letters[:maxName]) // en caractères, pour ne pas couper une lettre accentuée
	}
	token := randomString(32)
	d := &Device{ID: randomHex(8), Name: name, Role: p.Role, TokenHash: hash(token), Created: now, LastSeen: now}
	r.devices[d.ID] = d
	if err := r.saveLocked(); err != nil {
		delete(r.devices, d.ID)
		return Device{}, "", err
	}
	return *d, token, nil
}

// Authenticate retrouve l'appareil d'un jeton.
func (r *Registry) Authenticate(token string) (Device, error) {
	if token == "" {
		return Device{}, ErrBadToken
	}
	h := hash(token)
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, d := range r.devices {
		if equalStr(h, d.TokenHash) {
			d.LastSeen = time.Now()
			return *d, nil
		}
	}
	return Device{}, ErrBadToken
}

// Devices renvoie les appareils, du plus récemment vu au plus ancien.
func (r *Registry) Devices() []Device {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]Device, 0, len(r.devices))
	for _, d := range r.devices {
		out = append(out, *d)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].LastSeen.After(out[j].LastSeen) })
	return out
}

// Revoke supprime un appareil : son jeton ne marche plus.
func (r *Registry) Revoke(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.devices[id]; !ok {
		return ErrBadToken
	}
	delete(r.devices, id)
	return r.saveLocked()
}

// SetRole change les droits d'un appareil.
func (r *Registry) SetRole(id, role string) error {
	if role != RoleRead && role != RoleControl {
		return fmt.Errorf("rôle %q inconnu", role)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	d, ok := r.devices[id]
	if !ok {
		return ErrBadToken
	}
	d.Role = role
	return r.saveLocked()
}

// Save enregistre la liste (dates de dernière connexion comprises).
func (r *Registry) Save() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.saveLocked()
}

func (r *Registry) saveLocked() error {
	list := make([]*Device, 0, len(r.devices))
	for _, d := range r.devices {
		list = append(list, d)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Created.Before(list[j].Created) })
	b, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	tmp := r.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, r.path)
}

func hash(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func equalStr(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func randomString(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
