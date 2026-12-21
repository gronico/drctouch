package main

import (
	"fmt"
	"io"
	"os"

	"drctouch/internal/config"
)

// runCheckDeck affiche ce que DRCTouch fera du deck.json installé au prochain
// démarrage, sans rien modifier (option -check-deck, lancée par
// scripts\verifier-et-lancer.ps1). Code de sortie : 0 rien à signaler,
// 3 avertissement (fichier qui ne sera pas mis à jour, ou sans icônes),
// 1 erreur de lecture.
func runCheckDeck(dataDir string) int {
	if dataDir == "" {
		d, err := config.DataDirNoMigrate()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		dataDir = d
	}
	st, err := config.CheckDefault(dataDir, "deck.json")
	if err != nil {
		fmt.Fprintln(os.Stderr, "deck.json illisible :", err)
		return 1
	}
	return reportDeck(os.Stdout, st)
}

func reportDeck(w io.Writer, st config.DefaultStatus) int {
	code := 0
	switch st.State {
	case config.DefaultMissing:
		fmt.Fprintf(w, "deck.json absent : il sera créé au démarrage (%s).\n", st.Path)
		return 0
	case config.DefaultCurrent:
		fmt.Fprintf(w, "deck.json à jour (%s).\n", st.Path)
	case config.DefaultPrevious:
		fmt.Fprintf(w, "deck.json : ancienne version connue, remplacée au démarrage (%s).\n", st.Path)
	default:
		fmt.Fprintf(w, "ATTENTION : deck.json inconnu ou modifié à la main : il ne sera PAS mis à jour, des icônes peuvent manquer.\n"+
			"  Fichier : %s\n  Empreinte SHA-256 : %s\n"+
			"  Le supprimer pour recevoir la version intégrée, ou ajouter l'empreinte à previousDefaults si c'est une version par défaut.\n",
			st.Path, st.Sum)
		code = 3
	}
	if st.Glyphs == 0 {
		fmt.Fprintln(w, "ATTENTION : deck.json ne contient aucun \"glyph\" (aucune icône).")
		if st.State == config.DefaultPrevious {
			fmt.Fprintln(w, "  La version intégrée, écrite au démarrage, en contient.")
		} else {
			code = 3
		}
	}
	return code
}
