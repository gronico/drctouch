package ships

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
)

// La liste testdata/rsi-ship-matrix-noms.json est la vraie liste ship-matrix
// de RSI (décembre 2026), réduite au nom, à la page et au constructeur.
func realRSIList(t testing.TB) []RSIShip {
	t.Helper()
	b, err := os.ReadFile("testdata/rsi-ship-matrix-noms.json")
	if err != nil {
		t.Fatal(err)
	}
	var list []RSIShip
	if err := json.Unmarshal(b, &list); err != nil || len(list) < 200 {
		t.Fatalf("liste : %d vaisseaux, %v", len(list), err)
	}
	return list
}

// gameClasses : classes du jeu (vehicle.class_name) et nom officiel RSI
// attendu, avec seulement la classe (le cas le plus dur : nom affiché vide).
var gameClasses = [][2]string{
	{"AEGS_Avenger_Titan", "Avenger Titan"},
	{"AEGS_Avenger_Stalker", "Avenger Stalker"},
	{"AEGS_Avenger_Warlock", "Avenger Warlock"},
	{"AEGS_Avenger_Titan_Renegade", "Avenger Titan Renegade"},
	{"AEGS_Sabre", "Sabre"},
	{"AEGS_Sabre_Comet", "Sabre Comet"},
	{"AEGS_Hammerhead", "Hammerhead"},
	{"AEGS_Vanguard_Warden", "Vanguard Warden"},
	{"AEGS_Vanguard_Hoplite", "Vanguard Hoplite"},
	{"AEGS_Retaliator", "Retaliator"},
	{"AEGS_Eclipse", "Eclipse"},
	{"AEGS_Redeemer", "Redeemer"},
	{"AEGS_Idris", "Idris-M"},
	{"AEGS_Idris_P", "Idris-P"},
	{"AEGS_Reclaimer", "Reclaimer"},
	{"AEGS_Gladius_Valiant", "Gladius Valiant"},
	{"AEGS_Gladius", "Gladius"},
	{"AEGS_Javelin", "Javelin"},
	{"ANVL_Hornet_F7C", "F7C Hornet Mk I"},
	{"ANVL_Hornet_F7A", "F7A Hornet Mk I"},
	{"ANVL_Hornet_F7C_Mk2", "F7C Hornet Mk II"},
	{"ANVL_Hornet_F7A_Mk2", "F7A Hornet Mk II"},
	{"ANVL_Hornet_F7CM_Mk2", "F7C-M Super Hornet Mk II "},
	{"ANVL_Hornet_F7CM", "F7C-M Super Hornet Mk I"},
	{"ANVL_Hornet_F7CR", "F7C-R Hornet Tracker Mk I"},
	{"ANVL_Hornet_F7CS", "F7C-S Hornet Ghost Mk I"},
	{"ANVL_Hornet_F7CM_Heartseeker", "F7C-M Super Hornet Heartseeker Mk I"},
	{"ANVL_Arrow", "Arrow"},
	{"ANVL_Hawk", "Hawk"},
	{"ANVL_Terrapin", "Terrapin"},
	{"ANVL_Valkyrie", "Valkyrie"},
	{"ANVL_Pisces_C8X", "C8X Pisces Expedition "},
	{"ANVL_Pisces_C8", "C8 Pisces"},
	{"ANVL_C8R_Pisces", "C8R Pisces"},
	{"ANVL_Paladin", "Paladin"},
	{"ANVL_Asgard", "Asgard"},
	{"ANVL_Hurricane", "Hurricane"},
	{"ANVL_Lightning_F8C", "F8C Lightning"},
	{"ANVL_Carrack_Expedition", "Carrack Expedition"},
	{"ANVL_Gladiator", "Gladiator"},
	{"ANVL_Spartan", "HM6 Spartan"},
	{"ANVL_Ballista", "HM6 Ballista"},
	{"ARGO_MOLE", "MOLE"},
	{"ARGO_MOLE_Carbon", "Argo Mole Carbon Edition"},
	{"ARGO_RAFT", "RAFT"},
	{"ARGO_MPUV_Cargo", "MPUV"},
	{"ARGO_MPUV_Passenger", "MPUV"},
	{"ARGO_MPUV_Tractor", "MPUV"},
	{"ARGO_SRV", "SRV"},
	{"ARGO_CSV_SM", "CSV-SM"},
	{"ARGO_ATLS", "ATLS"},
	{"BANU_Defender", "Defender"},
	{"CNOU_Mustang_Alpha", "Mustang Alpha"},
	{"CNOU_Mustang_Beta", "Mustang Beta"},
	{"CNOU_Nomad", "Nomad"},
	{"CNOU_Mustang_Alpha_Vindicator", "Mustang Alpha Vindicator"},
	{"CRUS_Spirit_C1", "C1 Spirit"},
	{"CRUS_Spirit_A1", "A1 Spirit "},
	{"CRUS_Starlifter_C2", "C2 Hercules"},
	{"CRUS_Starlifter_M2", "M2 Hercules"},
	{"CRUS_Starlifter_A2", "A2 Hercules"},
	{"CRUS_Starfighter_Inferno", "Ares Inferno "},
	{"CRUS_Intrepid", "Intrepid"},
	{"CRUS_Mercury_Star_Runner", "Mercury"},
	{"CRUS_Star_Runner", "Mercury"},
	{"DRAK_Buccaneer", "Buccaneer"},
	{"DRAK_Caterpillar", "Caterpillar"},
	{"DRAK_Corsair", "Corsair"},
	{"DRAK_Cutter", "Cutter"},
	{"DRAK_Cutter_Scout", "Cutter Scout"},
	{"DRAK_Cutter_Rambler", "Cutter Rambler"},
	{"DRAK_Dragonfly_Black", "Dragonfly Black"},
	{"DRAK_Dragonfly_Yellowjacket", "Dragonfly Yellowjacket"},
	{"DRAK_Herald", "Herald"},
	{"DRAK_Vulture", "Vulture"},
	{"DRAK_Golem", "Golem"},
	{"DRAK_Golem_OX", "Golem OX"},
	{"DRAK_Mule", "Mule"},
	{"DRAK_Cutlass_Red", "Cutlass Red"},
	{"DRAK_Cutlass_Blue", "Cutlass Blue"},
	{"DRAK_Cutlass_Steel", "Cutlass Steel"},
	{"DRAK_Clipper", "Clipper"},
	{"DRAK_Kraken", "Kraken"},
	{"DRAK_Ironclad", "Ironclad"},
	{"ESPR_Talon", "Talon"},
	{"ESPR_Talon_Shrike", "Talon Shrike"},
	{"ESPR_Prowler", "Prowler"},
	{"ESPR_Prowler_Utility", "Prowler Utility"},
	{"ESPR_Blade", "Blade"},
	{"GAMA_Syulen", "Syulen"},
	{"KRIG_L21_Wolf", "L-21 Wolf"},
	{"KRIG_L22_AlphaWolf", "L-22 Alpha Wolf"},
	{"KRIG_P52_Merlin", "P-52 Merlin"},
	{"KRIG_P72_Archimedes", "P-72 Archimedes"},
	{"KRIG_P72_Archimedes_Emerald", "P-72 Archimedes Emerald"},
	{"MISC_Freelancer", "Freelancer"},
	{"MISC_Freelancer_MAX", "Freelancer MAX"},
	{"MISC_Freelancer_DUR", "Freelancer DUR"},
	{"MISC_Freelancer_MIS", "Freelancer MIS"},
	{"MISC_Hull_A", "Hull A"},
	{"MISC_Hull_C", "Hull C"},
	{"MISC_Starfarer", "Starfarer"},
	{"MISC_Starfarer_Gemini", "Starfarer Gemini"},
	{"MISC_Razor", "Razor"},
	{"MISC_Razor_EX", "Razor EX"},
	{"MISC_Reliant", "Reliant Kore"},
	{"MISC_Reliant_Tana", "Reliant Tana"},
	{"MISC_Reliant_Sen", "Reliant Sen"},
	{"MISC_Fortune", "Fortune"},
	{"MISC_Starlancer_MAX", "Starlancer MAX"},
	{"MISC_Starlancer_TAC", "Starlancer TAC"},
	{"MISC_Prospector", "Prospector"},
	{"MISC_Odyssey", "Odyssey"},
	{"ORIG_100i", "100i"},
	{"ORIG_125a", "125a"},
	{"ORIG_135c", "135c"},
	{"ORIG_315p", "315p"},
	{"ORIG_325a", "325a"},
	{"ORIG_350r", "350r"},
	{"ORIG_600i", "600i Touring"},
	{"ORIG_600i_Touring", "600i Touring"},
	{"ORIG_600i_Explorer", "600i Explorer"},
	{"ORIG_890Jump", "890 Jump"},
	{"ORIG_85X", "85X"},
	{"ORIG_M50", "M50"},
	{"ORIG_X1", "X1"},
	{"ORIG_X1_Force", "X1 Force"},
	{"ORIG_400i", "400i"},
	{"RSI_Aurora_CL", "Aurora Mk I CL"},
	{"RSI_Aurora_LN", "Aurora Mk I LN"},
	{"RSI_Aurora_ES", "Aurora Mk I ES"},
	{"RSI_Aurora_Mk2", "Aurora Mk II"},
	{"RSI_Constellation_Taurus", "Constellation Mk IV Taurus"},
	{"RSI_Constellation_Aquila", "Constellation Mk IV Aquila"},
	{"RSI_Constellation_Phoenix", "Constellation Mk IV Phoenix"},
	{"RSI_Constellation_Phoenix_Emerald", "Constellation Mk IV Phoenix"},
	{"RSI_Polaris", "Polaris"},
	{"RSI_Zeus_CL", "Zeus Mk II CL"},
	{"RSI_Zeus_ES", "Zeus Mk II ES"},
	{"RSI_Zeus_MR", "Zeus Mk II MR"},
	{"RSI_Scorpius", "Scorpius"},
	{"RSI_Scorpius_Antares", "Scorpius Antares"},
	{"RSI_Apollo_Triage", "Apollo Triage"},
	{"RSI_Apollo_Medivac", "Apollo Medivac"},
	{"RSI_Mantis", "Mantis"},
	{"RSI_Perseus", "Perseus"},
	{"RSI_Salvation", "Salvation"},
	{"RSI_Ursa_Rover", "Ursa"},
	{"RSI_Hermes", "Hermes"},
	{"RSI_Galaxy", "Galaxy"},
	{"RSI_Meteor", "Meteor"},
	{"TMBL_Cyclone", "Cyclone"},
	{"TMBL_Nova", "Nova"},
	{"XIAN_Nox", "Nox"},
	{"XNAA_SanTokYai", "San'tok.yāi"},
	{"VNCL_Glaive", "Glaive"},
	{"VNCL_Scythe", "Scythe"},
	{"VNCL_Blade", "Blade"},
	{"VNCL_Stinger", "Stinger"},
}

func TestMatchRealGameClasses(t *testing.T) {
	list := realRSIList(t)
	for _, c := range gameClasses {
		s, ok := MatchRSIShip(list, c[0], "")
		if !ok || s.Name != c[1] {
			t.Errorf("%s → %q (%v), attendu %q", c[0], s.Name, ok, c[1])
		}
	}
}

// Le nom affiché par le jeu (« Drake Clipper ») ne doit jamais faire perdre
// le bon vaisseau.
func TestMatchWithDisplayName(t *testing.T) {
	list := realRSIList(t)
	for _, c := range [][3]string{
		{"DRAK_Clipper", "Drake Clipper", "Clipper"},
		{"ANVL_Hornet_F7C_Mk2", "Anvil Hornet F7C Mk II", "F7C Hornet Mk II"},
		{"ANVL_Hornet_F7CM_Mk2", "Anvil F7C-M Super Hornet Mk II", "F7C-M Super Hornet Mk II "},
		{"CRUS_Starfighter_Ion", "Crusader Ares Star Fighter Ion", "Ares Ion"},
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR", "Aurora Mk I MR"},
		{"MISC_Reliant", "MISC Reliant Kore", "Reliant Kore"},
		{"ORIG_600i", "Origin 600i Explorer", "600i Explorer"},
		{"XNAA_SanTokYai", "Aopoa San'tok.yāi", "San'tok.yāi"},
		{"CRUS_Starlifter_C2", "Crusader C2 Hercules Starlifter", "C2 Hercules"},
		{"DRAK_Clipper", "DRAK_Clipper_1234567", "Clipper"},
	} {
		s, ok := MatchRSIShip(list, c[0], c[1])
		if !ok || s.Name != c[2] {
			t.Errorf("%s (%q) → %q (%v), attendu %q", c[0], c[1], s.Name, ok, c[2])
		}
	}
}

// Chaque vaisseau de la liste RSI se retrouve à partir d'une classe écrite
// comme le jeu les écrit (constructeur_Nom_Variante) et de son nom.
func TestMatchEveryRSIShip(t *testing.T) {
	list := realRSIList(t)
	re := regexp.MustCompile(`[^A-Za-z0-9]+`)
	for _, s := range list {
		class := s.Code + "_" + strings.Trim(re.ReplaceAllString(s.Name, "_"), "_")
		got, ok := MatchRSIShip(list, class, s.Name)
		if !ok || got.URL != s.URL {
			t.Errorf("%s (%q) → %q", class, s.Name, got.Name)
		}
	}
}

func TestGameWords(t *testing.T) {
	for in, want := range map[string]string{
		"ANVL Hornet F7C Mk2": "anvl hornet f7c mk ii",
		"RSI Aurora MkII":     "rsi aurora mk ii",
		"KRIG L22 AlphaWolf":  "krig l22 alpha wolf",
		"ORIG 890Jump":        "orig 890 jump",
		"Anvil F7C-M Mk 2":    "anvil f7c m mk ii",
	} {
		got := strings.Join(gameWords(in)[:len(strings.Fields(want))], " ")
		if got != want {
			t.Errorf("%q → %q, attendu %q", in, got, want)
		}
	}
	if u := officialUnits("San'tok.yāi Carbon Edition"); len(u) != 2 || u[0].joined != "santokyai" || u[1].joined != "carbon" {
		t.Errorf("officialUnits = %+v", u)
	}
	if u := officialUnits("F7C-M Super Hornet"); u[0].joined != "f7cm" || len(u[0].parts) != 2 {
		t.Errorf("officialUnits = %+v", u)
	}
}

// Performance : la correspondance tourne à chaque changement de vaisseau ;
// elle doit rester négligeable (bien moins d'1 ms par vaisseau).
func TestMatchIsFast(t *testing.T) {
	list := realRSIList(t)
	start := time.Now()
	for range 5 {
		for _, c := range gameClasses {
			MatchRSIShip(list, c[0], "")
		}
	}
	per := time.Since(start) / time.Duration(5*len(gameClasses))
	t.Logf("%v par vaisseau", per)
	if per > 2*time.Millisecond {
		t.Fatalf("correspondance trop lente : %v par vaisseau", per)
	}
}

func BenchmarkMatchRSIShip(b *testing.B) {
	list := realRSIList(b)
	for i := 0; b.Loop(); i++ {
		c := gameClasses[i%len(gameClasses)]
		MatchRSIShip(list, c[0], "")
	}
}

// Lecture de la liste ship-matrix complète (256 vaisseaux, ~5 Mo chez RSI).
func BenchmarkParseShipMatrix(b *testing.B) {
	list := realRSIList(b)
	var sb strings.Builder
	sb.WriteString(`{"data":[`)
	for i, s := range list {
		if i > 0 {
			sb.WriteByte(',')
		}
		fmt.Fprintf(&sb, `{"name":%q,"url":%q,"manufacturer":{"code":%q,"name":"X"},"length":"21","beam":17.5,"mass":null,`+
			`"compiled":{"RSIWeapon":{"weapons":[{"size":"3","mounts":"2","quantity":1}],"turrets":[],"missiles":[{"size":"2","mounts":1,"quantity":null}]}}}`, s.Name, s.URL, s.Code)
	}
	sb.WriteString(`]}`)
	raw := []byte(sb.String())
	b.SetBytes(int64(len(raw)))
	for b.Loop() {
		if l, err := parseShipMatrix(raw); err != nil || len(l) != len(list) {
			b.Fatal(len(l), err)
		}
	}
}
