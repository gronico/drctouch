// Package update cherche une version plus récente de DRCTouch parmi les
// releases GitHub (gronico/drctouch), seulement quand on clique sur
// « Rechercher une mise à jour » dans le menu de l'icône : rien au démarrage,
// rien en arrière-plan.
package update

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// LatestURL est l'API GitHub de la dernière release publiée.
const LatestURL = "https://api.github.com/repos/gronico/drctouch/releases/latest"

// Release est la dernière version publiée.
type Release struct {
	Tag  string `json:"tag_name"` // v0.6.0
	Page string `json:"html_url"` // page de la release (notes, DRCTouch.exe)
}

// Latest lit la dernière release à l'adresse url (LatestURL en service).
func Latest(ctx context.Context, url string) (Release, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return Release{}, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "DRCTouch")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return Release{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return Release{}, fmt.Errorf("aucune release publiée trouvée")
	}
	if resp.StatusCode != http.StatusOK {
		return Release{}, fmt.Errorf("GitHub répond %s", resp.Status)
	}
	var r Release
	if err := json.NewDecoder(resp.Body).Decode(&r); err != nil {
		return Release{}, err
	}
	if _, ok := parse(r.Tag); !ok {
		return Release{}, fmt.Errorf("numéro de version illisible : %q", r.Tag)
	}
	return r, nil
}

// parse lit « v0.6.0 » ou « 0.6.0-0e096b2-modifie » (version suivie du
// commit, comme scripts/build.ps1) en trois nombres.
func parse(v string) ([3]int, bool) {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	v, _, _ = strings.Cut(v, "-")
	parts := strings.Split(v, ".")
	var out [3]int
	if len(parts) == 0 || len(parts) > 3 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return out, false
		}
		out[i] = n
	}
	return out, true
}

// Newer dit si la release tag est plus récente que la version current.
// Une version illisible (« dev », go run) est toujours plus ancienne.
func Newer(current, tag string) bool {
	t, ok := parse(tag)
	if !ok {
		return false
	}
	c, ok := parse(current)
	if !ok {
		return true
	}
	for i := range t {
		if t[i] != c[i] {
			return t[i] > c[i]
		}
	}
	return false
}
