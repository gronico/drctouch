package ships

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

const userAgent = "DRCTouch (tableau de bord local pour Star Citizen)"

func (f *Finder) client() *http.Client {
	if f.Client != nil {
		return f.Client
	}
	return &http.Client{Timeout: 15 * time.Second}
}

// request interroge un site : GET, ou POST de JSON avec un corps. Toute autre
// réponse que 200 est une erreur, qui commence par what (« wiki », « image »).
// L'appelant ferme Body.
func (f *Finder) request(ctx context.Context, what, u string, body io.Reader) (*http.Response, error) {
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, u, body)
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("User-Agent", userAgent)
	res, err := f.client().Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("%s : HTTP %d", what, res.StatusCode)
	}
	return res, nil
}

// read fait la même requête et lit la réponse, max octets au plus.
func (f *Finder) read(ctx context.Context, what, u string, body io.Reader, max int64) ([]byte, error) {
	res, err := f.request(ctx, what, u, body)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	return io.ReadAll(io.LimitReader(res.Body, max))
}

// getJSON lit une réponse du wiki.
func (f *Finder) getJSON(ctx context.Context, u string, v any) error {
	res, err := f.request(ctx, "wiki", u, nil)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(v)
}

// saveJSON garde v dans un fichier. Un échec est sans gravité : la recherche
// sera refaite la prochaine fois.
func saveJSON(p string, v any) {
	if os.MkdirAll(filepath.Dir(p), 0o755) != nil {
		return
	}
	b, _ := json.MarshalIndent(v, "", "  ")
	_ = os.WriteFile(p, b, 0o644)
}
