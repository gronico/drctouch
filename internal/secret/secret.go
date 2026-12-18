// Package secret protège les données sensibles enregistrées sur le disque
// (phrase secrète du jeu, clé de l'autorité). Sous Windows elles sont
// chiffrées par DPAPI, liées au compte Windows de l'utilisateur.
package secret

// Box chiffre et déchiffre de petits secrets.
type Box interface {
	Seal(plain []byte) ([]byte, error)
	Open(sealed []byte) ([]byte, error)
}

// Plain ne chiffre rien : réservé aux tests et aux systèmes sans DPAPI, où
// les fichiers restent lisibles par le seul utilisateur (droits 0600).
type Plain struct{}

func (Plain) Seal(p []byte) ([]byte, error) { return append([]byte(nil), p...), nil }
func (Plain) Open(s []byte) ([]byte, error) { return append([]byte(nil), s...), nil }
