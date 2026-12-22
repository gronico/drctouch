// Package autostart règle le lancement de DRCTouch à l'ouverture de la
// session Windows : valeur « DRCTouch » de la clé
// HKCU\Software\Microsoft\Windows\CurrentVersion\Run (celle que liste
// l'onglet Démarrage du Gestionnaire des tâches), sans droits
// d'administrateur. Case « Démarrer avec Windows » du menu de l'icône.
package autostart

import "errors"

// ErrUnsupported : pas de lancement automatique sur ce système.
var ErrUnsupported = errors.New("lancement avec Windows indisponible sur ce système")

// ValueName est le nom de la valeur dans la clé Run.
const ValueName = "DRCTouch"

// Command renvoie la ligne de commande enregistrée pour exe : le chemin entre
// guillemets (il peut contenir des espaces), sans option.
func Command(exe string) string { return `"` + exe + `"` }
