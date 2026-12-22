package web

import (
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
)

const (
	tablet = "192.168.1.20:5000"
	pc     = "127.0.0.1:5000"
	public = "8.8.8.8:5000"

	httpsHost = "192.168.1.10:8443"
	setupHost = "192.168.1.10:8080"
	localHost = "localhost:8080"
)

// routes lit dans le code les adresses déclarées par une fonction : une
// adresse ajoutée est contrôlée par les tests ci-dessous sans y penser.
func routes(t *testing.T, file, function string) []string {
	t.Helper()
	src, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	_, body, ok := strings.Cut(string(src), "\nfunc (s *Server) "+function+"(")
	if !ok {
		t.Fatalf("%s : %s absente", file, function)
	}
	body, _, _ = strings.Cut(body, "\n}\n")
	var out []string
	for _, m := range regexp.MustCompile(`"((?:GET|POST) /[^"]*)"`).FindAllStringSubmatch(body, -1) {
		out = append(out, strings.NewReplacer("{$}", "", "{id}", "x", "{name}", "guide.md").Replace(m[1]))
	}
	if len(out) == 0 {
		t.Fatalf("%s, %s : aucune adresse", file, function)
	}
	return out
}

// Le contrôle réseau est posé à la déclaration des adresses : aucune ne doit
// l'oublier, sauf celles qui ont le leur ou ne servent qu'un fichier public.
func TestEveryRouteChecked(t *testing.T) {
	s, _ := newServer(t)
	docs := routes(t, "docs.go", "docRoutes")
	for _, c := range []struct {
		name, host string
		h          http.Handler
		routes     []string
		open       map[string]bool // sans contrôle réseau, exprès
	}{
		{"page", httpsHost, s.HTTPSHandler(), append(routes(t, "server.go", "HTTPSHandler"), docs...),
			map[string]bool{"GET /ws": true}}, // contrôlé par le hub
		{"installation", setupHost, s.SetupHandler(), append(routes(t, "server.go", "SetupHandler"), docs...),
			map[string]bool{"GET /style.css": true}},
	} {
		for _, route := range c.routes {
			method, target, _ := strings.Cut(route, " ")
			fromPublic := req(c.h, method, target, public, c.host, "cle", "{}").Code
			badHost := req(c.h, method, target, tablet, "evil.example.com", "cle", "{}").Code
			if c.open[route] {
				if fromPublic == http.StatusForbidden || badHost == http.StatusForbidden {
					t.Errorf("%s, %s : contrôlée, à retirer de la liste des exceptions", c.name, route)
				}
				continue
			}
			if fromPublic != http.StatusForbidden {
				t.Errorf("%s, %s : adresse publique acceptée (%d)", c.name, route, fromPublic)
			}
			if badHost != http.StatusForbidden {
				t.Errorf("%s, %s : Host étranger accepté (%d)", c.name, route, badHost)
			}
		}
	}
}

// Administration : refusée à une tablette même avec la clé, au PC sans la clé
// ou avec un Host qui n'est pas le sien (nom de domaine pointé vers 127.0.0.1).
func TestEveryAdminRouteOnlyFromPC(t *testing.T) {
	s, cut := newServer(t)
	h := s.SetupHandler()
	n := 0
	for _, route := range routes(t, "server.go", "SetupHandler") {
		method, target, _ := strings.Cut(route, " ")
		if !strings.HasPrefix(target, "/admin") {
			continue
		}
		n++
		if w := req(h, method, target, tablet, setupHost, "cle", "{}"); w.Code != http.StatusForbidden {
			t.Errorf("%s depuis une tablette : %d", route, w.Code)
		}
		if w := req(h, method, target, pc, "evil.example.com", "cle", "{}"); w.Code != http.StatusForbidden {
			t.Errorf("%s avec un Host étranger : %d", route, w.Code)
		}
		if !strings.HasPrefix(target, "/admin/api/") {
			continue // la page et son script ne contiennent pas la clé
		}
		for _, key := range []string{"", "fausse"} {
			if w := req(h, method, target, pc, localHost, key, "{}"); w.Code != http.StatusUnauthorized {
				t.Errorf("%s, clé %q : %d", route, key, w.Code)
			}
		}
	}
	if n < 9 {
		t.Errorf("%d adresses d'administration trouvées, au moins 9 attendues", n)
	}
	if len(*cut) != 0 {
		t.Errorf("une demande refusée a coupé des appareils : %v", *cut)
	}
}

// Une demande mal formée est refusée avec un message, sans rien changer.
func TestAdminRefusesBadInput(t *testing.T) {
	s, _ := newServer(t)
	s.d.SetPassphrase = func(string) error { t.Error("phrase enregistrée"); return nil }
	s.d.SetChannel = func(string) error { t.Error("canal enregistré"); return nil }
	h := s.SetupHandler()
	for _, c := range []struct {
		target, body string
		code         int
	}{
		{"/admin/api/passphrase", "pas du JSON", http.StatusBadRequest},
		{"/admin/api/passphrase", `{"passphrase":"` + strings.Repeat("a", 129) + `"}`, http.StatusBadRequest},
		{"/admin/api/passphrase", `{"passphrase":"` + strings.Repeat("a", 2000) + `"}`, http.StatusBadRequest},
		{"/admin/api/channel", `{"channel":"live"}`, http.StatusBadRequest},
		{"/admin/api/channel", "", http.StatusBadRequest},
		{"/admin/api/devices/inconnu/revoke", "{}", http.StatusNotFound},
		{"/admin/api/devices/inconnu/role", `{"role":"read"}`, http.StatusBadRequest},
	} {
		w := req(h, "POST", c.target, pc, localHost, "cle", c.body)
		if w.Code != c.code || !strings.Contains(w.Body.String(), `"error":"`) || !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
			t.Errorf("%s %.40s : %d %s", c.target, c.body, w.Code, w.Body)
		}
	}
}

func TestAdminSettings(t *testing.T) {
	s, _ := newServer(t)
	var got []string
	s.d.SetPassphrase = func(p string) error { got = append(got, "phrase "+p); return nil }
	s.d.SetChannel = func(c string) error { got = append(got, "canal "+c); return nil }
	h := s.SetupHandler()
	for _, c := range [][2]string{{"passphrase", `{"passphrase":"  ma phrase "}`}, {"channel", `{"channel":"PTU"}`}} {
		if w := req(h, "POST", "/admin/api/"+c[0], pc, localHost, "cle", c[1]); w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"ok":true}` {
			t.Errorf("%s : %d %s", c[0], w.Code, w.Body)
		}
	}
	if strings.Join(got, ", ") != "phrase ma phrase, canal PTU" {
		t.Errorf("réglages reçus : %q", got)
	}
}

func TestPairRefused(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	if w := req(h, "POST", "/api/pair", tablet, httpsHost, "", "pas du JSON"); w.Code != http.StatusBadRequest {
		t.Errorf("demande illisible : %d", w.Code)
	}
	if w := req(h, "POST", "/api/pair", tablet, httpsHost, "", `{"code":"000000","name":"`+strings.Repeat("x", 5000)+`"}`); w.Code != http.StatusBadRequest {
		t.Errorf("demande trop longue : %d", w.Code)
	}
	if w := req(h, "POST", "/api/pair", tablet, httpsHost, "", `{"code":"000000","name":"iPad"}`); w.Code != http.StatusUnauthorized || strings.Contains(w.Body.String(), "token") {
		t.Errorf("sans appairage en cours : %d %s", w.Code, w.Body)
	}
}

// Page Vaisseau : sans recherche de vaisseaux, les adresses répondent 404 au
// lieu de s'arrêter en erreur.
func TestShipRoutesWithoutFinder(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	for _, what := range []string{"image", "info", "modele", "stats", "combat"} {
		if w := req(h, "GET", "/api/vaisseau/"+what+"?c=AEGS_Gladius", tablet, httpsHost, "", ""); w.Code != 404 {
			t.Errorf("%s : %d", what, w.Code)
		}
	}
}

// La documentation est rendue une fois, puis servie comme les fichiers de la
// page : 304 si le navigateur l'a déjà, compressée s'il l'accepte.
func TestDocsPreparedOnce(t *testing.T) {
	s, _ := newServer(t)
	s.d.SkipRequestCheck = true
	h := s.HTTPSHandler()
	for _, target := range []string{"/docs/", "/docs/guide.md", "/docs/guide.md?format=md"} {
		plain := ask(h, target)
		if plain.Code != 200 || plain.Header().Get("ETag") == "" {
			t.Fatalf("%s : %d, ETag %q", target, plain.Code, plain.Header().Get("ETag"))
		}
		gz := ask(h, target, "Accept-Encoding", "gzip")
		if gz.Header().Get("Content-Encoding") != "gzip" || string(gunzip(t, gz.Body.Bytes())) != plain.Body.String() {
			t.Errorf("%s : version compressée différente", target)
		}
		if w := ask(h, target, "If-None-Match", plain.Header().Get("ETag")); w.Code != http.StatusNotModified || w.Body.Len() != 0 {
			t.Errorf("%s déjà connue : %d, %d octets", target, w.Code, w.Body.Len())
		}
	}
	capture := ask(h, "/docs/captures/deck-xl-tablette.png", "Accept-Encoding", "gzip")
	if capture.Code != 200 || capture.Header().Get("Content-Encoding") != "" || capture.Header().Get("ETag") == "" {
		t.Errorf("capture : %d, encodage %q, ETag %q", capture.Code, capture.Header().Get("Content-Encoding"), capture.Header().Get("ETag"))
	}
	if docAsset("clé de test", func() *asset { return nil }) != nil {
		t.Error("page illisible : rien à servir")
	}
	if a := docAsset("clé de test", func() *asset { return newAsset("a.txt", []byte("a")) }); a == nil || string(a.body) != "a" {
		t.Error("un échec ne doit pas être gardé")
	}
	docAssets.Delete("clé de test")
}

// Les deux serveurs partagent les pages gardées : le lien « Retour » n'existe
// que sur celui des tablettes, quel que soit le premier à les demander.
func TestDocsBackLinkPerServer(t *testing.T) {
	s, _ := newServer(t)
	s.d.SkipRequestCheck = true
	page, setup := s.HTTPSHandler(), s.SetupHandler()
	link := `href="/"`
	for range 2 {
		if w := ask(page, "/docs/guide.md"); !strings.Contains(w.Body.String(), link) {
			t.Error("page des tablettes : lien « Retour » absent")
		}
		if w := ask(setup, "/docs/guide.md"); strings.Contains(w.Body.String(), link) {
			t.Error("page d'installation : pas de page à laquelle revenir")
		}
	}
}
