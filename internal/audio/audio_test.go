package audio

import (
	"encoding/json"
	"math"
	"strings"
	"testing"
)

func TestParseCommand(t *testing.T) {
	ok := []struct {
		in   string
		want Command
	}{
		{`{"op":"volume","target":"output","value":0.5}`, Command{Op: "volume", Target: "output", Value: 0.5}},
		{`{"op":"volume","target":"input","value":1.7}`, Command{Op: "volume", Target: "input", Value: 1}},
		{`{"op":"volume","target":"app","app":"discord","value":-3}`, Command{Op: "volume", Target: "app", App: "discord", Value: 0}},
		{`{"op":"volume","target":"output","app":"ignorée","value":0.333}`, Command{Op: "volume", Target: "output", Value: 0.33}},
		{`{"op":"mute","target":"app","app":"chrome","on":true}`, Command{Op: "mute", Target: "app", App: "chrome", On: true}},
		{`{"op":"device","device":"{0.0.0.00000000}.{abc}"}`, Command{Op: "device", Device: "{0.0.0.00000000}.{abc}"}},
		{`{"op":"media","app":"spotify","action":"next"}`, Command{Op: "media", App: "spotify", Action: "next"}},
	}
	for _, c := range ok {
		got, err := ParseCommand([]byte(c.in))
		if err != nil || got != c.want {
			t.Errorf("%s : %+v, %v ; attendu %+v", c.in, got, err, c.want)
		}
	}
	bad := []string{
		`pas du json`,
		`{"op":"volume","target":"output"`,
		`{"op":"effacer"}`,
		`{"op":"volume","target":"tout","value":1}`,
		`{"op":"volume","target":"app","value":1}`,
		`{"op":"mute","target":"app","app":"` + strings.Repeat("x", 201) + `"}`,
		`{"op":"device"}`,
		`{"op":"media","action":"next"}`,
		`{"op":"media","app":"spotify"}`,
		`{"op":"media","app":"spotify","action":"effacer"}`,
	}
	for _, in := range bad {
		if _, err := ParseCommand([]byte(in)); err == nil {
			t.Errorf("%s : erreur attendue", in)
		}
	}
}

func TestClamp(t *testing.T) {
	for in, want := range map[float64]float64{-1: 0, 0: 0, 0.004: 0, 0.006: 0.01, 0.5: 0.5, 0.999: 1, 2: 1} {
		if got := Clamp(in); got != want {
			t.Errorf("Clamp(%v) = %v, attendu %v", in, got, want)
		}
	}
	if Clamp(math.NaN()) != 0 {
		t.Error("NaN doit donner 0")
	}
}

func TestAppIDAndName(t *testing.T) {
	cases := []struct {
		s        Session
		id, name string
	}{
		{Session{System: true}, SystemID, "Sons système"},
		{Session{PID: 1, Exe: `C:\Program Files\RSI\StarCitizen\LIVE\Bin64\StarCitizen.exe`}, "starcitizen", "Star Citizen"},
		{Session{PID: 1, Exe: `C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe`, Product: "Brave Browser"}, "brave", "Brave"},
		{Session{PID: 1, Exe: `C:\Apps\Lecteur.EXE`, Display: "Ma musique"}, "lecteur", "Ma musique"},
		{Session{PID: 1, Exe: `C:\Apps\jeu.exe`, Display: "@%SystemRoot%\\System32\\x.dll,-1", Product: "Super Jeu"}, "jeu", "Super Jeu"},
		{Session{PID: 1, Exe: `C:\Apps\outil.exe`}, "outil", "Outil"},
		{Session{PID: 42}, "pid-42", "Processus 42"},
		{Session{Key: "k", Display: "Flux"}, "nom-flux", "Flux"},
		{Session{Key: "k"}, "session-k", "Application"},
	}
	for _, c := range cases {
		id := AppID(c.s)
		if id != c.id || AppName(id, c.s) != c.name {
			t.Errorf("%+v : %q %q, attendu %q %q", c.s, id, AppName(id, c.s), c.id, c.name)
		}
	}
}

func TestBuildGroupsAndOrders(t *testing.T) {
	raw := Raw{
		Output: &Endpoint{ID: "o", Name: "Casque", Volume: 0.5},
		Sessions: []Session{
			{Key: "sys", System: true, Volume: 1},
			{Key: "z", PID: 9, Exe: `C:\z\Zoo.exe`, Volume: 0.2},
			{Key: "a", PID: 8, Exe: `C:\a\Audacity.exe`, Volume: 0.3, Muted: true},
			{Key: "c1", PID: 3, Exe: `C:\c\chrome.exe`, Volume: 0.4, Muted: true},
			{Key: "d1", PID: 1, Exe: `C:\d\Discord.exe`, Volume: 0.6, Muted: true},
			{Key: "d2", PID: 2, Exe: `C:\d\Discord.exe`, Volume: 0.9, Active: true},
			{Key: "sc", PID: 4, Exe: `C:\sc\StarCitizen.exe`, Volume: 1, Active: true},
		},
	}
	st, groups := Build(raw, DefaultPriority)
	var names []string
	for _, a := range st.Apps {
		names = append(names, a.Name)
	}
	if got := strings.Join(names, ","); got != "Star Citizen,Discord,Chrome,Audacity,Zoo,Sons système" {
		t.Fatalf("ordre : %s", got)
	}
	d := st.Apps[1]
	if d.ID != "discord" || d.Sessions != 2 || d.Volume != 0.9 || d.Muted || !d.Active || !d.Pinned || !d.Icon {
		t.Errorf("Discord regroupé : %+v", d)
	}
	if len(groups["discord"].keys) != 2 || groups["discord"].exe != `C:\d\Discord.exe` {
		t.Errorf("sessions de Discord : %+v", groups["discord"])
	}
	if c := st.Apps[2]; !c.Muted || c.Active || !c.Pinned {
		t.Errorf("Chrome : %+v", c)
	}
	if a := st.Apps[3]; a.Pinned {
		t.Errorf("Audacity ne doit pas être épinglé : %+v", a)
	}
	if s := st.Apps[5]; s.Icon || s.ID != SystemID {
		t.Errorf("sons système : %+v", s)
	}
	if !st.Available || st.Outputs == nil {
		t.Errorf("état : %+v", st)
	}
	// Priorité personnalisée : casse et « .exe » ignorés, doublons sans effet.
	st, _ = Build(raw, []string{"ZOO.exe", "audacity", "zoo"})
	if st.Apps[0].ID != "zoo" || st.Apps[1].ID != "audacity" || st.Apps[2].ID != "chrome" {
		t.Errorf("priorité personnalisée : %v %v %v", st.Apps[0].ID, st.Apps[1].ID, st.Apps[2].ID)
	}
}

func TestBuildPrefersBestName(t *testing.T) {
	raw := Raw{Sessions: []Session{
		{Key: "1", PID: 1, Exe: `C:\x\lecteur.exe`},
		{Key: "2", PID: 1, Exe: `C:\x\lecteur.exe`, Display: "Radio"},
		{Key: "3", PID: 1, Exe: `C:\x\lecteur.exe`, Product: "Lecteur Pro"},
	}}
	st, _ := Build(raw, nil)
	if len(st.Apps) != 1 || st.Apps[0].Name != "Radio" {
		t.Errorf("nom : %+v", st.Apps)
	}
}

func TestAppLevels(t *testing.T) {
	groups := map[string]group{"discord": {keys: []string{"d1", "d2"}}, "chrome": {keys: []string{"c"}}}
	lv := AppLevels(Peaks{Output: 0.5, Input: 1.2, Sessions: map[string]float64{"d1": 0.2, "d2": 0.75}}, groups)
	b, _ := json.Marshal(lv)
	if string(b) != `{"output":50,"input":100,"apps":{"chrome":0,"discord":75}}` {
		t.Errorf("niveaux : %s", b)
	}
}
