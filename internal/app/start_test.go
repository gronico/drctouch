package app

import (
	"encoding/json"
	"log/slog"
	"maps"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/config"
	"drctouch/internal/state"
)

// État lu par la garde du mode : le dernier reçu, jamais un état vide (jeu coupé) ni trop vieux.
func TestGameState(t *testing.T) {
	a := &App{Store: state.NewStore()}
	missile := state.Values{"actor.state.operator_mode": "MISSILE", "vehicle.class_name": "AEGS_Gladius"}
	if _, ok := a.gameState(); ok {
		t.Error("rien reçu : état inconnu attendu")
	}
	a.Store.Publish(missile, 1)
	if st, ok := a.gameState(); !ok || st != (actions.GameState{Mode: "MISSILE", Ship: "AEGS_Gladius"}) {
		t.Errorf("état reçu : %+v, %v", st, ok)
	}
	a.Store.Current().Received = time.Now().Add(-stateFresh - time.Second)
	if _, ok := a.gameState(); ok {
		t.Error("état trop vieux : inconnu attendu")
	}
	a.Store.Publish(state.Values{"vehicle.class_name": "AEGS_Gladius"}, 2)
	if _, ok := a.gameState(); ok {
		t.Error("mode absent : inconnu attendu")
	}
	a.Store.Publish(missile, 3)
	a.Store.Publish(state.Values{}, 4)
	if _, ok := a.gameState(); ok {
		t.Error("jeu coupé : inconnu attendu")
	}
}

// L'arrêt défait le démarrage en commençant par la fin, une seule fois.
func TestStopInReverseOrder(t *testing.T) {
	a := &App{}
	a.stop() // rien de lancé
	var got []string
	for _, n := range []string{"journal", "jeu", "son", "hub"} {
		a.onStop(func() { got = append(got, n) })
	}
	a.stop()
	a.stop()
	if want := []string{"hub", "son", "jeu", "journal"}; !slices.Equal(got, want) {
		t.Errorf("arrêt : %v, attendu %v", got, want)
	}
}

func TestJournalOneLinePerAction(t *testing.T) {
	path := filepath.Join(t.TempDir(), journalFile)
	j := openJournal(path)
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			j.add("tab", "gear", actions.Result{Button: "gear", Status: "OK", Via: "native", Message: "sur\ndeux lignes"})
		})
	}
	wg.Wait()
	j.close()
	j.add("tab", "gear", actions.Result{Status: "OK"}) // action finie après l'arrêt : ignorée
	j.close()
	j = openJournal(path) // au démarrage suivant, le journal continue
	j.add("phone", "eject", actions.Result{Status: "CANCELLED"})
	j.close()

	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSuffix(string(b), "\n"), "\n")
	if len(lines) != 21 {
		t.Fatalf("%d lignes, 21 attendues", len(lines))
	}
	for i, l := range lines {
		var m map[string]string
		if err := json.Unmarshal([]byte(l), &m); err != nil {
			t.Fatalf("ligne %d : %v", i, err)
		}
		if want := map[bool]string{true: "phone", false: "tab"}[i == 20]; m["device"] != want || m["t"] == "" {
			t.Errorf("ligne %d : %v", i, m)
		}
	}
}

// Un journal impossible à ouvrir (ici, un dossier porte son nom) n'empêche
// rien.
func TestJournalUnavailable(t *testing.T) {
	j := openJournal(t.TempDir())
	j.add("tab", "gear", actions.Result{Status: "OK"})
	j.close()
}

func TestOpenPort(t *testing.T) {
	first, err := openPort("port HTTPS", nil, "127.0.0.1:0", 1)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	given, err := openPort("port", first, "adresse ignorée", 1)
	if err != nil || given != first {
		t.Errorf("écoute déjà ouverte : %v, %v", given, err)
	}
	addr := first.Addr().String()
	ln, err := openPort("port HTTPS", nil, addr, 1)
	if err == nil {
		ln.Close()
		t.Fatal("port occupé accepté")
	}
	if ln != nil || !strings.Contains(err.Error(), "port HTTPS "+addr+" occupé ?") {
		t.Errorf("message = %v (écoute %v)", err, ln)
	}
}

// La page Diagnostic connaît la liste officielle et les actions ajoutées par un
// patch, vues à la dernière connexion.
func TestDebugActionsFromLastGameList(t *testing.T) {
	dir := t.TempDir()
	official := debugActions(dir)
	if len(official) != len(config.OfficialActions()) {
		t.Fatalf("%d actions sans le jeu, %d officielles", len(official), len(config.OfficialActions()))
	}
	known := official[0].Name
	write := func(s string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, gameActionsFile), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(`{"actions": [{"name": "` + known + `"}, {"name": ""}, {"name": "v_nouvelle"}, {"name": "v_nouvelle"}]}`)
	if got := debugActions(dir); len(got) != len(official)+1 || got[len(got)-1].Name != "v_nouvelle" {
		t.Errorf("%d actions, la dernière %+v", len(got), got[len(got)-1])
	}
	write(`{"actions": [`)
	if got := debugActions(dir); len(got) != len(official) {
		t.Errorf("liste du jeu illisible : %d actions, %d attendues", len(got), len(official))
	}
}

// Énergie coupée : valeur omise mais groupe présent. Sans le groupe, on ne sait pas.
func TestPowerOff(t *testing.T) {
	a := &App{Store: state.NewStore()}
	for _, c := range []struct {
		v    state.Values
		want bool
	}{
		{state.Values{}, false},
		{state.Values{"vehicle.type": "SPACESHIP", "vehicle.powered": true}, false},
		{state.Values{"vehicle.power.powerplants": true}, false},
		{state.Values{"vehicle.power.powerplants": false}, true},
		{state.Values{"vehicle.power.life_support": true}, true},
		{state.Values{"vehicle.power": map[string]any{}}, true},
	} {
		a.Store.Publish(c.v, 0)
		if got := a.powerOff(); got != c.want {
			t.Errorf("%v : %v", c.v, got)
		}
	}
}

// Les automatismes annoncés à la page Diagnostic sont ceux du hub, éteints au
// démarrage.
func TestModesMatchDebugTab(t *testing.T) {
	a := &App{log: slog.New(slog.DiscardHandler)}
	modes := a.modes()
	defer a.stop()
	names := slices.Sorted(maps.Keys(modes))
	listed := slices.Clone(a.debugHello(nil, []state.PathInfo{})["modes"].([]string))
	slices.Sort(listed)
	if !slices.Equal(names, listed) {
		t.Errorf("hub %v, page Diagnostic %v", names, listed)
	}
	for name, m := range modes {
		b, _ := json.Marshal(m.Status())
		if !strings.Contains(string(b), `"on":false`) {
			t.Errorf("%s au démarrage : %s", name, b)
		}
	}
}

func TestURLs(t *testing.T) {
	urls := (&App{}).urls("https", &net.TCPAddr{IP: net.IPv4zero, Port: 8443})
	if len(urls) == 0 {
		t.Fatal("aucune adresse")
	}
	for _, u := range urls {
		if !strings.HasPrefix(u, "https://") || !strings.HasSuffix(u, ":8443/") {
			t.Errorf("adresse = %q", u)
		}
	}
}
