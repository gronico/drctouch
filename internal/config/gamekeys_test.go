package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"drctouch/internal/actions"
	"drctouch/internal/secret"
)

// Exemple réduit, écrit à la main.
const sampleActionMaps = `<ActionMaps>
 <ActionProfiles version="1" optionsVersion="2" rebindVersion="2" profileName="default">
  <options type="joystick" instance="1" Product="Manette ` + "\xe9" + `  {0000}"/>
  <actionmap name="player">
   <action name="crouch"><rebind input="js1_button3"/><rebind input="kb1_rctrl"/></action>
   <action name="combo"><rebind input="kb1_lalt+np_5"/></action>
   <action name="maintien"><rebind input="kb1_lshift" activationMode="hold"/></action>
   <action name="double"><rebind input="kb1_r" activationMode="double_tap"/></action>
   <action name="vide"><rebind input="kb1_ "/></action>
   <action name="souris"><rebind input="kb1_mouse4"/></action>
   <action name="manette"><rebind input="gp1_shoulderl"/></action>
   <action name="autre"><rebind input="kb1_x"/></action>
  </actionmap>
 </ActionProfiles>
</ActionMaps>`

func keyNames(k actions.GameKey) string {
	var n []string
	for _, x := range k.Keys {
		n = append(n, x.Name)
	}
	return strings.Join(n, "+")
}

func TestReadGameKeys(t *testing.T) {
	root := t.TempDir()
	p := GameKeysPath(root, "PTU")
	if want := filepath.Join(root, "PTU", "user", "client", "0", "Profiles", "default", "actionmaps.xml"); p != want {
		t.Fatalf("chemin : %s", p)
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(sampleActionMaps), 0o644); err != nil {
		t.Fatal(err)
	}
	keys, notes, err := ReadGameKeys(p, []string{"crouch", "combo", "maintien", "double", "vide", "souris", "manette", "absente"})
	if err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"crouch": "RCtrl", "combo": "LAlt+Num5", "maintien": "LShift"} {
		if got := keyNames(keys[name]); got != want {
			t.Errorf("%s : %q, attendu %q", name, got, want)
		}
	}
	if !keys["maintien"].Hold || keys["crouch"].Hold {
		t.Error("seule l'action réglée sur « hold » est à maintenir")
	}
	if len(keys) != 3 {
		t.Errorf("touches reprises en trop : %v", keys)
	}
	// Présentes mais inutilisables : dites, sans erreur. La manette et l'action absente ne disent rien.
	if len(notes) != 3 || !strings.Contains(strings.Join(notes, "|"), "vide : aucune touche") {
		t.Errorf("notes : %q", notes)
	}
}

func TestReadGameKeysFailures(t *testing.T) {
	if _, _, err := ReadGameKeys(filepath.Join(t.TempDir(), "absent.xml"), nil); !os.IsNotExist(err) {
		t.Errorf("fichier absent : %v", err)
	}
	if _, _, err := parseGameKeys([]byte("CryXmlB\x00\x01"), []string{"crouch"}); err == nil {
		t.Error("fichier illisible : erreur attendue")
	}
	if keys, _, err := parseGameKeys([]byte("<ActionMaps/>"), []string{"crouch"}); err != nil || len(keys) != 0 {
		t.Errorf("fichier vide : %v, %v", keys, err)
	}
}

// Noms de touches du jeu : tous ceux-ci existent dans keys.go.
func TestGameKeyNames(t *testing.T) {
	for in, want := range map[string]string{"lctrl": "LCtrl", "ralt": "RAlt", "rshift": "RShift", "lalt+n": "LAlt+N", "pgdn": "PageDown", "np_add": "NumPlus",
		"np_divide": "NumDivide", "np_0": "Num0", "f12": "F12", "space": "Space", "escape": "Esc", "7": "7", "tilde": "Grave"} {
		k, err := gameKey(in, "")
		if err != nil || keyNames(k) != want {
			t.Errorf("%s : %q, %v (attendu %s)", in, keyNames(k), err, want)
		}
	}
}

// Seuls la lampe, l'accroupi, le boost et le type de missile suivent les touches du jeu ; ils gardent une touche de secours.
func TestGameActionButtons(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for id, b := range buttons {
		if b.GameAction != "" {
			got[id] = b.GameAction + " " + b.Keys
		}
	}
	if len(got) != 5 || got["turret_exit"] != "turret_remote_exit Y" || got["missile_type"] != "v_weapon_cycle_missile_fwd WheelUp" || got["boost"] != "v_afterburner LShift" || got["crouch"] != "crouch C" || got["flashlight"] != "toggle_flashlight T" {
		t.Errorf("boutons qui suivent le jeu : %v", got)
	}
}
