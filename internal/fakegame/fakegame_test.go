package fakegame

import "testing"

// Le constructeur suit la classe du vaisseau : c'est lui qui choisit l'habillage de la page.
func TestMaker(t *testing.T) {
	for class, want := range map[string]string{
		"AEGS_Gladius":        "Aegis Dynamics",
		"ANVL_Hornet_F7C":     "Anvil Aerospace",
		"ARGO_MOLE":           "Argo Astronautics",
		"CNOU_Mustang_Alpha":  "Consolidated Outland",
		"DRAK_Clipper":        "Drake Interplanetary",
		"KRIG_L21_Wolf":       "Kruger Intergalactic",
		"MRAI_Fury":           "Mirai",
		"ORIG_300i":           "Origin Jumpworks",
		"BANU_Defender":       "Banu",
		"GAMA_Syulen":         "Gatac Manufacture",
		"CRUS_Spirit_C1":      "Crusader Industries",
		"MISC_Starlancer_MAX": "Musashi Industrial & Starflight Concern",
		"ESPR_Glaive":         "Esperia",
		"GRIN_ROC":            "Greycat Industrial",
		"XNAA_SanTokYai":      "Aopoa",
		"VNCL_Scythe":         "Vanduul",
		"TMBL_Storm":          "Tumbril Land Systems",
		"RSI_Aurora_MR":       "Roberts Space Industries",
		"inconnu":             "Roberts Space Industries",
	} {
		if got := maker(class); got != want {
			t.Errorf("maker(%q) = %q, %q attendu", class, got, want)
		}
	}
}
