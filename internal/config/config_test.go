package config

import (
	"crypto/sha256"
	"encoding/hex"
	"os/exec"
	"slices"

	"drctouch/internal/schema"

	"encoding/json"
	"google.golang.org/protobuf/reflect/protoreflect"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"drctouch/internal/actions"
	"drctouch/internal/secret"
)

func TestOpenWritesDefaults(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{"config.json", "actions.json", "layout.json", "deck.json"} {
		if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
			t.Errorf("%s non créé", f)
		}
	}
	if s.Settings().HTTPSPort != 8443 {
		t.Error("réglages par défaut attendus")
	}
	if err := s.Update(func(st *Settings) { st.Channel = "PTU" }); err != nil {
		t.Fatal(err)
	}
	s2, _ := Open(dir, secret.Plain{})
	if s2.Settings().Channel != "PTU" {
		t.Error("le réglage doit être enregistré")
	}
}

// layoutWidget décrit un widget de layout.json pour les tests ; une zone
// (« panel ») en contient d'autres.
type layoutWidget struct {
	Type      string
	Label     string
	Button    string
	Path      string
	StatePath string `json:"state_path"`
	MaxPath   string `json:"max_path"`
	ClockPath string `json:"clock_path"`
	Level     string
	Style     string
	// group
	Items []struct{ Kind, Label, Path, Unit string }
	// power_panel
	Strip   []struct{ Path string }
	Columns []struct {
		StatePath                  string `json:"state_path"`
		Toggle, Up, Down, Max, Min string
	}
	Global *struct {
		Power, Reset string
		StatePath    string `json:"state_path"`
		ThrottleUp   string `json:"throttle_up"`
		ThrottleDown string `json:"throttle_down"`
	}

	// panel, stack
	W       int
	Widgets []layoutWidget

	// mfd
	Slots   []string
	Screens []struct {
		ID, Title string
		Widgets   []layoutWidget
	}
	Missile *layoutWidget

	// ship_status : modèle 3D au milieu de l'anneau
	Ship *struct {
		Path     string
		NamePath string `json:"name_path"`
	}
}

// flattenWidgets renvoie les widgets d'une page, y compris ceux rangés dans
// une zone (« panel »), une pile (« stack »), un écran de la page MFD ou son
// panneau de missile, à toute profondeur.
func flattenWidgets(ws []layoutWidget) []layoutWidget {
	out := []layoutWidget{}
	for _, w := range ws {
		out = append(out, w)
		if w.Type == "panel" || w.Type == "stack" {
			out = append(out, flattenWidgets(w.Widgets)...)
		}
		for _, s := range w.Screens {
			out = append(out, flattenWidgets(s.Widgets)...)
		}
		if w.Missile != nil {
			out = append(out, *w.Missile)
			out = append(out, flattenWidgets(w.Missile.Widgets)...)
		}
	}
	return out
}

// Les fichiers par défaut doivent être valides : boutons acceptés par le
// moteur, et chaque bouton cité par une page doit exister.
func TestDefaultFilesAreConsistent(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := actions.NewEngine(buttons, nil, nil, actions.Options{}); err != nil {
		t.Fatalf("actions.json refusé : %v", err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	if len(layout.Pages) < 5 {
		t.Fatalf("%d pages", len(layout.Pages))
	}
	for _, p := range layout.Pages {
		for _, w := range flattenWidgets(p.Widgets) {
			if (w.Type == "panel" || w.Type == "stack") && len(w.Widgets) == 0 {
				t.Errorf("page %s : %s %q vide", p.ID, w.Type, w.Label)
			}
		}
		for _, w := range flattenWidgets(p.Widgets) {
			btns := []string{}
			if w.Type == "button" {
				btns = append(btns, w.Button)
			}
			paths := []string{w.Path, w.StatePath, w.MaxPath, w.ClockPath, w.Level}
			if w.Type == "group" || len(w.Items) > 0 {
				if len(w.Items) == 0 {
					t.Errorf("page %s : groupe vide", p.ID)
				}
				for _, x := range w.Items {
					if x.Path == "" || (x.Kind != "" && x.Kind != "value" && x.Kind != "indicator") {
						t.Errorf("page %s : ligne de groupe invalide %+v", p.ID, x)
					}
					paths = append(paths, x.Path)
				}
			}
			if w.Style != "" && !(w.Type == "gauge" && w.Style == "ring") && !(w.Type == "group" && w.Style == "inline") {
				t.Errorf("page %s : style %q inconnu pour %s", p.ID, w.Style, w.Type)
			}
			if w.Type == "power_panel" {
				if len(w.Columns) != 3 || w.Global == nil || len(w.Strip) == 0 {
					t.Fatalf("page %s : panneau d'énergie incomplet", p.ID)
				}
				for _, x := range w.Strip {
					paths = append(paths, x.Path)
				}
				for _, c := range w.Columns {
					paths = append(paths, c.StatePath)
					btns = append(btns, c.Toggle, c.Up, c.Down, c.Max, c.Min)
				}
				paths = append(paths, w.Global.StatePath)
				btns = append(btns, w.Global.Power, w.Global.Reset, w.Global.ThrottleUp, w.Global.ThrottleDown)
			}
			if w.Type == "power_levels" {
				if len(w.Columns) != 3 || w.Global == nil || w.Path != "vehicle.class_name" {
					t.Fatalf("page %s : niveaux d'énergie incomplets", p.ID)
				}
				for _, c := range w.Columns {
					paths = append(paths, c.StatePath)
					btns = append(btns, c.Toggle, c.Up, c.Down, c.Max, c.Min)
				}
				paths = append(paths, w.Global.StatePath)
				btns = append(btns, w.Global.Reset)
			}
			if w.Type == "ship_status" {
				if w.Ship == nil || w.Ship.Path != "vehicle.class_name" || w.Ship.NamePath != "vehicle.name" {
					t.Errorf("page %s : état du vaisseau sans son modèle 3D", p.ID)
				}
			}
			if w.Type == "flight" {
				if w.Path == "" || len(w.Strip) == 0 {
					t.Errorf("page %s : instruments de vol incomplets", p.ID)
				}
				paths = append(paths, w.Path+".heading", w.Path+".vertical_speed_indicator")
				for _, x := range w.Strip {
					paths = append(paths, x.Path)
				}
			}
			if w.Type == "mfd" {
				if w.Missile == nil || w.Missile.Path == "" || len(w.Missile.Widgets) == 0 {
					t.Errorf("page %s : panneau de missile absent", p.ID)
				}
				ids := map[string]bool{}
				for _, s := range w.Screens {
					if s.ID == "" || s.Title == "" || len(s.Widgets) == 0 || ids[s.ID] {
						t.Errorf("page %s : écran %q en double ou incomplet", p.ID, s.ID)
					}
					ids[s.ID] = true
				}
				if len(w.Slots) != 4 {
					t.Errorf("page %s : %d places, attendu 4", p.ID, len(w.Slots))
				}
				for _, id := range w.Slots {
					if !ids[id] {
						t.Errorf("page %s : place vers un écran inconnu, %q", p.ID, id)
					}
				}
			}
			for _, b := range btns {
				if buttons[b] == nil {
					t.Errorf("page %s : bouton %q absent d'actions.json", p.ID, b)
				}
			}
			for _, path := range paths {
				if path != "" && !schemaHasPath(path) {
					t.Errorf("page %s : chemin %q absent du schéma officiel", p.ID, path)
				}
			}
		}
	}
	for id, b := range buttons {
		if strings.HasPrefix(b.Native, "v_self_destruct") && b.Protect != actions.ProtectConfirm {
			t.Errorf("%s : l'autodestruction doit demander une confirmation", id)
		}
		if b.Native == "v_eject" && b.Protect == actions.ProtectNone {
			t.Errorf("%s : l'éjection doit être protégée", id)
		}
	}
}

func TestPassphraseManualThenProfile(t *testing.T) {
	dir := t.TempDir()
	s, _ := Open(dir, secret.Plain{})
	root := t.TempDir()
	prof := ProfilePath(root, "PTU")
	os.MkdirAll(filepath.Dir(prof), 0o755)
	os.WriteFile(prof, []byte(`<Attributes Version="1"><Attr name="Foo" value="1"/><Attr name="GameTelemetryPassphrase" value="pilot-vanguard-missile"/></Attributes>`), 0o644)
	s.Update(func(st *Settings) { st.StarCitizenDir = root; st.Channel = "PTU" })

	if p, src := s.Passphrase(); p != "pilot-vanguard-missile" || !strings.Contains(src, "PTU") {
		t.Fatalf("détection : %q (%s)", p, src)
	}
	s.SetPassphrase("ma-phrase")
	if p, src := s.Passphrase(); p != "ma-phrase" || src != "saisie" {
		t.Fatalf("saisie : %q (%s)", p, src)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "config.json"))
	if strings.Contains(string(b), "\"ma-phrase\"") {
		t.Error("la phrase ne doit pas apparaître telle quelle dans config.json")
	}
}

func TestEnsureUserCfg(t *testing.T) {
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "LIVE"), 0o755)
	p := filepath.Join(root, "LIVE", "USER.cfg")
	os.WriteFile(p, []byte("r_displayInfo = 0\nserver.game.telemetry.enabled = 1"), 0o644)
	added, err := EnsureUserCfg(root, "LIVE")
	if err != nil {
		t.Fatal(err)
	}
	if len(added) != 1 || !strings.Contains(added[0], "trigger.actions") {
		t.Fatalf("ajouts = %v", added)
	}
	b, _ := os.ReadFile(p)
	if !strings.Contains(string(b), "r_displayInfo = 0") || !strings.Contains(string(b), "trigger.actions.enabled = 1") {
		t.Errorf("USER.cfg = %q", b)
	}
	if _, err := os.Stat(p + ".drctouch-sauvegarde"); err != nil {
		t.Error("sauvegarde attendue")
	}
	if again, _ := EnsureUserCfg(root, "LIVE"); len(again) != 0 {
		t.Error("rien à ajouter la deuxième fois")
	}
}

func TestEnsureUserCfgFixesZero(t *testing.T) {
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "LIVE"), 0o755)
	p := filepath.Join(root, "LIVE", "USER.cfg")
	os.WriteFile(p, []byte("server.game.telemetry.enabled = 0\r\nserver.game.telemetry.trigger.actions.enabled 0\r\nr_displayInfo = 1\r\n"), 0o644)
	changed, err := EnsureUserCfg(root, "LIVE")
	if err != nil || len(changed) != 2 {
		t.Fatalf("corrections = %v, %v", changed, err)
	}
	cfg, _ := ReadUserCfg(root, "LIVE")
	if cfg[CfgEnabled] != "1" || cfg[CfgActions] != "1" || cfg["r_displayinfo"] != "1" {
		t.Fatalf("USER.cfg après correction : %v", cfg)
	}
	b, _ := os.ReadFile(p)
	if strings.Count(string(b), "telemetry.enabled") != 1 {
		t.Fatalf("ligne dupliquée : %q", b)
	}
}

func TestParseUserCfg(t *testing.T) {
	cfg := ParseUserCfg([]byte("; commentaire\nServer.Game.Telemetry.Passphrase = Ma Phrase 42 \ngrpc.client.server.port 3000\n-- autre\n"))
	if cfg[CfgPassphrase] != "Ma Phrase 42" || cfg[CfgPort] != "3000" || len(cfg) != 2 {
		t.Fatalf("lecture : %#v", cfg)
	}
}

func TestPassphraseAndPortFromUserCfg(t *testing.T) {
	root := t.TempDir()
	dir := t.TempDir()
	s, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	s.Update(func(st *Settings) { st.StarCitizenDir = root })
	os.MkdirAll(filepath.Join(root, "LIVE"), 0o755)
	if a := s.GameAddress(); a != "127.0.0.1:2942" {
		t.Fatalf("adresse par défaut : %s", a)
	}
	os.WriteFile(filepath.Join(root, "LIVE", "USER.cfg"), []byte("server.game.telemetry.passphrase = depuis-cfg\ngrpc.client.server.port = 3001\n"), 0o644)
	if p, src := s.Passphrase(); p != "depuis-cfg" || !strings.HasPrefix(src, "USER.cfg") {
		t.Fatalf("phrase : %q (%s)", p, src)
	}
	if a := s.GameAddress(); a != "127.0.0.1:3001" {
		t.Fatalf("port de USER.cfg ignoré : %s", a)
	}
	// Une adresse choisie dans config.json reste prioritaire.
	s.Update(func(st *Settings) { st.GameAddress = "192.168.1.5:2942" })
	if a := s.GameAddress(); a != "192.168.1.5:2942" {
		t.Fatalf("adresse configurée ignorée : %s", a)
	}
}

// schemaHasPath vérifie qu'un chemin de la page existe dans le schéma
// officiel (avec le raccourci vehicle = vehicle.state).
func schemaHasPath(path string) bool {
	if strings.HasPrefix(path, "vehicle.") {
		path = "vehicle.state." + strings.TrimPrefix(path, "vehicle.")
	}
	md := schema.MustEmbedded().StreamResponse
	parts := strings.Split(path, ".")
	for i, part := range parts {
		fd := md.Fields().ByName(protoreflect.Name(part))
		if fd == nil {
			return false
		}
		if i == len(parts)-1 {
			return true
		}
		if fd.Message() == nil || fd.IsList() {
			return false
		}
		md = fd.Message()
	}
	return true
}

func TestButtonsMatchOfficialActions(t *testing.T) {
	official := map[string]OfficialAction{}
	for _, a := range OfficialActions() {
		official[a.Name] = a
	}
	if len(official) < 190 {
		t.Fatalf("liste officielle incomplète : %d actions", len(official))
	}
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, _ := s.Buttons()
	for id, b := range buttons {
		if b.Native == "" {
			continue
		}
		a, ok := official[b.Native]
		if !ok {
			t.Errorf("%s : action %q absente de la liste officielle", id, b.Native)
			continue
		}
		if b.Mode == actions.ModeHold && !a.Holdable && b.Keys == "" {
			t.Errorf("%s : %q n'accepte pas l'appui long dans le jeu", id, b.Native)
		}
	}
}

func TestDefaultsUpgrade(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "actions.json")
	// Ancien fichier par défaut, jamais modifié : remplacé.
	old, _ := exec.Command("git", "show", "5ded24f:internal/config/defaults/actions.json").Output()
	if len(old) == 0 {
		t.Skip("historique git indisponible")
	}
	os.WriteFile(p, old, 0o644)
	if _, err := Open(dir, secret.Plain{}); err != nil {
		t.Fatal(err)
	}
	now, _ := os.ReadFile(p)
	want, _ := defaults.ReadFile("defaults/actions.json")
	if string(now) != string(want) {
		t.Fatal("l'ancien fichier par défaut aurait dû être mis à jour")
	}
	// Fichier modifié par le joueur : jamais touché.
	os.WriteFile(p, append(old, ' '), 0o644)
	Open(dir, secret.Plain{})
	now, _ = os.ReadFile(p)
	if string(now) != string(old)+" " {
		t.Fatal("un fichier modifié à la main ne doit pas être remplacé")
	}
}

// deck.json écrit par une construction intermédiaire jamais commitée
// (libellés raccourcis, vitesse en km/h) : absent de l'historique git, il
// doit quand même être reconnu pour recevoir les icônes.
func TestDeckIntermediateBuildKnown(t *testing.T) {
	const sum = "aab90a169bf71fb2bf5aacabf81c5c97ef1006780490b0edc7625751a0ae473a"
	if !slices.Contains(previousDefaults["deck.json"], sum) {
		t.Fatalf("deck.json %s absent de previousDefaults", sum)
	}
}

// layout.json juste avant l'onglet Cockpit, de la page MFD avec l'écran Quantique, et de la
// première page Cockpit (feature/auxhud, absente de l'historique de develop) : reconnus tous
// les trois, pour être remplacés au démarrage. Sinon le nouvel onglet n'apparaîtrait pas.
func TestLayoutBeforeCockpitKnown(t *testing.T) {
	for _, sum := range []string{
		"9e04758d768fdf64bf842c3c82ac1c58e5b135391024073742057ec119074651",
		"fcf760307a827994b69971ce6cdd52c2d17dade4ddaf0682c71ab226a21509e0",
		"8bff40d0313a69b0acc2b72d51f87522d76b4cbe067cb3d2c8c6751d28c794fb",
	} {
		if !slices.Contains(previousDefaults["layout.json"], sum) {
			t.Errorf("layout.json %s absent de previousDefaults", sum)
		}
	}
}

// Diagnostic : la zone « Performances et serveur » en tête, sans répéter ses mesures dans d'autres
// cartes ; liaison, état du jeu, mode et journal restent. L'ancienne version livrée est reconnue.
func TestDiagPerfZone(t *testing.T) {
	b, err := defaults.ReadFile("defaults/layout.json")
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(b, &layout); err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, p := range layout.Pages {
		for _, w := range p.Widgets {
			if p.ID == "diag" {
				got = append(got, strings.TrimSpace(w.Type+" "+w.Path+" "+w.ClockPath))
			}
		}
	}
	if want := []string{"perf game.debug header.game_time_unix_ms", "link", "enum game.state", "value game.game_mode", "events"}; !slices.Equal(got, want) {
		t.Errorf("cartes de Diagnostic : %q, attendu %q", got, want)
	}
	const before = "122799f86d7eda4ad153bc800a1909f2d6f069a7eb2a5844a7780a7ed0b168a0"
	if !slices.Contains(previousDefaults["layout.json"], before) {
		t.Errorf("layout.json %s absent de previousDefaults", before)
	}
}

// Le layout.json livré n'est pas dans la liste des anciens : il serait réécrit
// à chaque démarrage. (actions.json y est, revenu à une version déjà publiée :
// il est réécrit à l'identique.)
func TestCurrentLayoutNotPrevious(t *testing.T) {
	b, err := defaults.ReadFile("defaults/layout.json")
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(b)
	if slices.Contains(previousDefaults["layout.json"], hex.EncodeToString(sum[:])) {
		t.Error("layout.json : la version livrée est dans previousDefaults")
	}
}

// Star Citizen 5.0 est en LIVE : le canal LIVE configuré est pris dès qu'il
// est installé, même si seule une ancienne phrase du PTU existe. USER.cfg
// est alors écrit dans LIVE.
func TestPrefersLiveOverPTU(t *testing.T) {
	root := t.TempDir()
	s, _ := Open(t.TempDir(), secret.Plain{})
	s.Update(func(st *Settings) { st.StarCitizenDir = root }) // canal LIVE par défaut
	os.MkdirAll(filepath.Join(root, "LIVE"), 0o755)
	prof := ProfilePath(root, "PTU")
	os.MkdirAll(filepath.Dir(prof), 0o755)
	os.WriteFile(prof, []byte(`<Attributes><Attr name="GameTelemetryPassphrase" value="phrase-ptu"/></Attributes>`), 0o644)
	if r, c := s.Install(); r != root || c != "LIVE" {
		t.Fatalf("installation détectée : %s %s", r, c)
	}
	if p, src := s.Passphrase(); p != "" || src != "" {
		t.Fatalf("la phrase du PTU ne doit pas servir pour la LIVE : %q (%s)", p, src)
	}
	// Le jeu LIVE crée sa phrase : elle est lue.
	live := ProfilePath(root, "LIVE")
	os.MkdirAll(filepath.Dir(live), 0o755)
	os.WriteFile(live, []byte(`<Attributes><Attr name="GameTelemetryPassphrase" value="phrase-live"/></Attributes>`), 0o644)
	if p, src := s.Passphrase(); p != "phrase-live" || src != "profil LIVE" {
		t.Fatalf("phrase : %q (%s)", p, src)
	}
	changed, err := EnsureUserCfg(s.Install())
	if err != nil || len(changed) != 2 {
		t.Fatal(changed, err)
	}
	if _, err := os.Stat(filepath.Join(root, "LIVE", "USER.cfg")); err != nil {
		t.Fatal("USER.cfg doit être écrit dans LIVE")
	}
	if _, err := os.Stat(filepath.Join(root, "PTU", "USER.cfg")); err == nil {
		t.Fatal("USER.cfg ne doit pas être écrit dans PTU")
	}
}

// Sans LIVE installé, un autre canal sert encore : celui qui a une phrase.
func TestFallsBackToPTUWithoutLive(t *testing.T) {
	root := t.TempDir()
	s, _ := Open(t.TempDir(), secret.Plain{})
	s.Update(func(st *Settings) { st.StarCitizenDir = root })
	os.MkdirAll(filepath.Join(root, "EPTU"), 0o755)
	prof := ProfilePath(root, "PTU")
	os.MkdirAll(filepath.Dir(prof), 0o755)
	os.WriteFile(prof, []byte(`<Attributes><Attr name="GameTelemetryPassphrase" value="phrase-ptu"/></Attributes>`), 0o644)
	if r, c := s.Install(); r != root || c != "PTU" {
		t.Fatalf("installation détectée : %s %s", r, c)
	}
	if p, src := s.Passphrase(); p != "phrase-ptu" || src != "profil PTU" {
		t.Fatalf("phrase : %q (%s)", p, src)
	}
}

// Un config.json écrit avant la 5.0 en LIVE (sans "version") avec le canal
// PTU repasse sur LIVE, une seule fois ; les autres réglages sont gardés.
func TestMigratesOldChannelToLive(t *testing.T) {
	for _, old := range []string{"PTU", "EPTU", "TECH-PREVIEW", "LIVE"} {
		dir := t.TempDir()
		os.WriteFile(filepath.Join(dir, "config.json"),
			[]byte(`{"game_address":"127.0.0.1:2942","channel":"`+old+`","https_port":9443,"setup_port":8080,"interval_ms":100,"require_foreground":false}`), 0o600)
		s, err := Open(dir, secret.Plain{})
		if err != nil {
			t.Fatal(err)
		}
		st := s.Settings()
		if st.Channel != "LIVE" || st.Version != ConfigVersion {
			t.Fatalf("%s : canal %s, version %d", old, st.Channel, st.Version)
		}
		if st.HTTPSPort != 9443 || st.RequireForeground {
			t.Fatalf("%s : réglages perdus : %+v", old, st)
		}
		b, _ := os.ReadFile(filepath.Join(dir, "config.json"))
		var disk Settings
		if err := json.Unmarshal(b, &disk); err != nil || disk.Channel != "LIVE" || disk.Version != ConfigVersion {
			t.Fatalf("%s : config.json non réécrit : %s", old, b)
		}
		// Choix fait après la migration : gardé.
		s.Update(func(st *Settings) { st.Channel = "PTU" })
		s2, _ := Open(dir, secret.Plain{})
		if s2.Settings().Channel != "PTU" {
			t.Fatalf("%s : un canal choisi après la migration doit être gardé", old)
		}
	}
}

// Un nouveau config.json est directement à la version actuelle, sur LIVE.
func TestNewConfigIsLive(t *testing.T) {
	dir := t.TempDir()
	s, _ := Open(dir, secret.Plain{})
	if st := s.Settings(); st.Channel != "LIVE" || st.Version != ConfigVersion {
		t.Fatalf("réglages : %+v", st)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "config.json"))
	if !strings.Contains(string(b), `"version": 1`) || !strings.Contains(string(b), `"channel": "LIVE"`) {
		t.Fatalf("config.json : %s", b)
	}
}

// Install est appelé souvent (statut, phrase relue toutes les 2 s, adresse
// du jeu) : avec LIVE installé, il ne doit plus lire les profils des autres
// canaux.
func BenchmarkInstallLive(b *testing.B) {
	root := b.TempDir()
	for _, c := range Channels {
		prof := ProfilePath(root, c)
		os.MkdirAll(filepath.Dir(prof), 0o755)
		os.WriteFile(prof, []byte(`<Attributes><Attr name="GameTelemetryPassphrase" value="x"/></Attributes>`), 0o644)
	}
	s, _ := Open(b.TempDir(), secret.Plain{})
	s.Update(func(st *Settings) { st.StarCitizenDir = root })
	b.ReportAllocs()
	for b.Loop() {
		if _, c := s.Install(); c != "LIVE" {
			b.Fatal(c)
		}
	}
}

// Chaque ancienne version des fichiers par défaut (historique git) doit être
// connue, sinon un joueur qui ne les a pas modifiés ne reçoit pas les nouveautés.
func TestAllPreviousDefaultsKnown(t *testing.T) {
	for _, name := range []string{"actions.json", "layout.json", "deck.json"} {
		out, err := exec.Command("git", "log", "--format=%H", "--", "defaults/"+name).Output()
		if err != nil || len(out) == 0 {
			t.Skip("historique git indisponible")
		}
		current, _ := defaults.ReadFile("defaults/" + name)
		for _, c := range strings.Fields(string(out)) {
			old, err := exec.Command("git", "show", c+":internal/config/defaults/"+name).Output()
			if err != nil || string(old) == string(current) {
				continue
			}
			sum := sha256.Sum256(old)
			if !slices.Contains(previousDefaults[name], hex.EncodeToString(sum[:])) {
				t.Errorf("%s : version du commit %s absente de previousDefaults (%x)", name, c[:7], sum)
			}
		}
	}
}

// Page Cockpit : un écran par système (boucliers, quantique, armes), puis le même
// panneau d'énergie que la page Énergie.
func TestCockpitPage(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	pages, power := map[string][]layoutWidget{}, map[string]string{}
	for _, p := range layout.Pages {
		pages[p.ID] = p.Widgets
		for _, w := range p.Widgets {
			if w.Type == "power_panel" {
				b, err := json.Marshal(w)
				if err != nil {
					t.Fatal(err)
				}
				power[p.ID] = string(b)
			}
		}
	}
	screens := []string{}
	for _, w := range pages["cockpit"] {
		if w.Type == "panel" {
			screens = append(screens, w.Label)
		}
	}
	if got := strings.Join(screens, ", "); got != "Boucliers, Quantique, Armes" {
		t.Errorf("écrans du Cockpit : %s", got)
	}
	found := map[string]bool{}
	for _, w := range flattenWidgets(pages["cockpit"]) {
		found[w.Type] = true
	}
	for _, want := range []string{"shield_map", "quantum_drive", "weapons", "countermeasures", "power_panel"} {
		if !found[want] {
			t.Errorf("page Cockpit : %s absent", want)
		}
	}
	if power["cockpit"] == "" || power["cockpit"] != power["energie"] {
		t.Error("le panneau d'énergie du Cockpit doit être celui de la page Énergie")
	}
}

// Page Énergie : sous le panneau, les autres boutons liés à l'énergie sont
// regroupés par zones : Allumage (Prêt au vol seul), Quantique, Radar. La zone
// « Systèmes un par un » et les boutons Allumer et Tout éteindre ont été
// retirés : le bouton ON / OFF des colonnes et l'éclair suffisent.
func TestEnergyPageExtraButtons(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	zones := map[string][]string{}
	order := []string{}
	for _, p := range layout.Pages {
		if p.ID != "energie" {
			continue
		}
		if len(p.Widgets) == 0 || p.Widgets[0].Type != "power_panel" {
			t.Fatal("le panneau d'énergie doit rester en haut de la page")
		}
		for _, w := range p.Widgets[1:] {
			if w.Type != "panel" {
				t.Errorf("widget %q inattendu sous le panneau", w.Type)
				continue
			}
			order = append(order, w.Label)
			for _, x := range w.Widgets {
				zones[w.Label] = append(zones[w.Label], x.Button)
			}
		}
	}
	want := map[string][]string{
		"Allumage":  {"flightready"},
		"Quantique": {"quantum_mode", "quantum"},
		"Radar":     {"scan_mode", "ping"},
	}
	if strings.Join(order, ",") != "Allumage,Quantique,Radar" {
		t.Errorf("zones : %v", order)
	}
	for z, ids := range want {
		if strings.Join(zones[z], ",") != strings.Join(ids, ",") {
			t.Errorf("zone %s : %v, attendu %v", z, zones[z], ids)
		}
	}
	for _, id := range []string{"weapons_on", "weapons_off", "thrusters_on", "thrusters_off", "shields_on", "shields_off"} {
		if buttons[id] != nil {
			t.Errorf("%s ne doit plus exister (zone « Systèmes un par un » retirée)", id)
		}
	}
	// Allumer et Tout éteindre restent disponibles hors des pages ; « Tout
	// éteindre » doit rester protégé si quelqu'un le replace.
	if buttons["power_off"] == nil || buttons["power_off"].Protect == actions.ProtectNone {
		t.Error("« Tout éteindre » doit rester protégé par un appui long")
	}
}

// Page Personnage : la lampe est rangée avec l'interface (mobiGlas, carte
// stellaire), la radio et la proximité ont leur propre zone Communication,
// empilée sous Position (moitié de hauteur chacune) ; la zone Interactions ne
// garde que les gestes du personnage. Keep Alive tient sur une colonne et
// Interface sur trois.
func TestCharacterPageZones(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	zones := map[string]string{}
	widths := map[string]int{}
	stacked := ""
	for _, p := range layout.Pages {
		if p.ID != "perso" {
			continue
		}
		for _, w := range p.Widgets {
			widths[w.Label] = w.W
			if w.Type == "stack" {
				for _, x := range w.Widgets {
					stacked += x.Label + ","
				}
			}
		}
		for _, w := range flattenWidgets(p.Widgets) {
			if w.Type != "panel" {
				continue
			}
			ids := []string{}
			for _, x := range w.Widgets {
				ids = append(ids, x.Button)
			}
			zones[w.Label] = strings.Join(ids, ",")
		}
	}
	if zones["Interface"] != "mobiglas,starmap,flashlight" {
		t.Errorf("zone Interface : %s", zones["Interface"])
	}
	if zones["Communication"] != "ptt,ptt_proximity" {
		t.Errorf("zone Communication : %s", zones["Communication"])
	}
	for _, id := range []string{"flashlight", "ptt", "ptt_proximity"} {
		if slices.Contains(strings.Split(zones["Interactions"], ","), id) {
			t.Errorf("%s ne doit plus être dans la zone Interactions", id)
		}
	}
	if stacked != "Position,Communication," {
		t.Errorf("pile sous Position : %q", stacked)
	}
	if widths["Keep Alive"] > 1 || widths["Interface"] != 3 {
		t.Errorf("largeurs : Keep Alive %d, Interface %d", widths["Keep Alive"], widths["Interface"])
	}
	if !strings.HasPrefix(zones["Interactions"], "crouch,") {
		t.Errorf("zone Interactions : %s", zones["Interactions"])
	}
}

// Page Vol : les mesures sont réunies par blocs, dans cet ordre : Propulsion
// (Vitesse, Boost), Altitudes (Altitude, Alt. radar), Instruments de vol
// (Cap, Vit. verticale, G), Carburant (Hydrogène, Quantique) et Défense
// (Boucliers, Coque). Aucune de ces mesures n'a plus de case à elle.
func TestFlightPageBlocks(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []layoutWidget
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	type block struct {
		label, typ, style string
		w                 int
		kids              []string // « nom=chemin »
	}
	const fi = "vehicle.flight.instruments."
	want := []block{
		{"Propulsion", "panel", "", 2, []string{"Vitesse=" + fi + "speed", "Boost=" + fi + "boost.reserves"}},
		{"Altitudes", "group", "inline", 2, []string{"Altitude=" + fi + "altitude", "Alt. radar=" + fi + "radar_altitude"}},
		{"Instruments de vol", "group", "inline", 3, []string{"Cap=" + fi + "heading", "Vit. verticale=" + fi + "vertical_speed_indicator", "G=" + fi + "g_meter.current"}},
		{"Carburant", "panel", "", 2, []string{"Hydrogène=" + fi + "hydrogen_fuel", "Quantique=" + fi + "quantum_fuel"}},
		{"Défense", "panel", "", 2, []string{"Boucliers=vehicle.shields.faces", "Coque=vehicle.health"}},
	}
	var vol []layoutWidget
	for _, p := range layout.Pages {
		if p.ID == "vol" {
			vol = p.Widgets
		}
	}
	if len(vol) < len(want) {
		t.Fatalf("page Vol : %d widgets", len(vol))
	}
	grouped := map[string]bool{}
	for i, b := range want {
		w := vol[i]
		if w.Label != b.label || w.Type != b.typ || w.Style != b.style || w.W != b.w {
			t.Errorf("bloc %d : %s %q style %q largeur %d, attendu %+v", i, w.Type, w.Label, w.Style, w.W, b)
			continue
		}
		kids := []string{}
		for _, x := range w.Items {
			kids = append(kids, x.Label+"="+x.Path)
			grouped[x.Path] = true
		}
		for _, x := range w.Widgets {
			kids = append(kids, x.Label+"="+x.Path)
			grouped[x.Path] = true
			if x.W > 1 {
				t.Errorf("%s : %s ne doit pas déborder de sa zone (largeur %d)", b.label, x.Label, x.W)
			}
		}
		if strings.Join(kids, ",") != strings.Join(b.kids, ",") {
			t.Errorf("bloc %s : %v, attendu %v", b.label, kids, b.kids)
		}
	}
	for _, w := range vol[len(want):] {
		if w.Path != "" && grouped[w.Path] {
			t.Errorf("%s (%s) a encore sa propre case sur la page Vol", w.Label, w.Path)
		}
	}
	// Unités gardées dans les cartes groupées.
	units := map[string]string{fi + "heading": "°", fi + "altitude": "m", fi + "radar_altitude": "m", fi + "vertical_speed_indicator": "m/s", fi + "g_meter.current": ""}
	for _, w := range vol[:len(want)] {
		for _, x := range w.Items {
			if u, ok := units[x.Path]; ok && x.Unit != u {
				t.Errorf("%s : unité %q, attendu %q", x.Label, x.Unit, u)
			}
		}
	}
}
