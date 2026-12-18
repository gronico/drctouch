package ships

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
)

// fakeRSI imite le site de RSI : liste des vaisseaux, page du Gladius et API.
type fakeRSI struct {
	srv                   *httptest.Server
	index, pages, graphql atomic.Int32
	ctm                   string
}

func newFakeRSI(t *testing.T) *fakeRSI {
	r := &fakeRSI{ctm: `\/media\/oibvdxxco2narr\/source\/AEGIS-Gladius2.ctm`}
	r.srv = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		switch {
		case q.URL.Path == "/ship-matrix/index":
			r.index.Add(1)
			io.WriteString(w, `{"success":1,"data":[
				{"name":"Gladius","url":"/pledge/ships/gladius/Gladius","manufacturer":{"code":"AEGS"}},
				{"name":"Gladius Valiant","url":"/pledge/ships/gladius/Gladius-Valiant","manufacturer":{"code":"AEGS"}},
				{"name":"Aurora Mk I MR","url":"/pledge/ships/rsi-aurora/Aurora-Mk-I-MR","manufacturer":{"code":"RSI"}},
				{"name":"Hors liste","url":"/autre/chose","manufacturer":{"code":"AEGS"}}]}`)
		case q.URL.Path == "/pledge/ships/gladius/Gladius":
			r.pages.Add(1)
			io.WriteString(w, `<div data-x="{&quot;shipSlug&quot;:&quot;xriwbkclswwcc&quot;,&quot;a&quot;:1}"></div>`)
		case q.URL.Path == "/pledge/ships/rsi-aurora/Aurora-Mk-I-MR":
			io.WriteString(w, `<html>sans identifiant</html>`)
		case q.URL.Path == "/graphql" && q.Method == http.MethodPost:
			r.graphql.Add(1)
			var body []struct {
				OperationName string
				Variables     struct {
					Query struct{ Ships struct{ Slugs []string } }
				}
				Extensions struct{ PersistedQuery struct{ Sha256Hash string } }
			}
			if err := json.NewDecoder(q.Body).Decode(&body); err != nil || len(body) != 1 || body[0].OperationName != "GetShip" ||
				body[0].Extensions.PersistedQuery.Sha256Hash != getShipHash || body[0].Variables.Query.Ships.Slugs[0] != "xriwbkclswwcc" {
				http.Error(w, "requête inattendue", 400)
				return
			}
			io.WriteString(w, `[{"data":{"store":{"listing":{"resources":[{"media":{"ctm":"`+r.ctm+`","__typename":"TyItemMedia"}}]}}}}]`)
		default:
			http.NotFound(w, q)
		}
	}))
	t.Cleanup(r.srv.Close)
	return r
}

func (r *fakeRSI) finder(t *testing.T) *Finder {
	return &Finder{Dir: t.TempDir(), RSI: r.srv.URL, Client: r.srv.Client()}
}

func TestModelFromRSI(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	m, err := f.Model(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if err != nil {
		t.Fatal(err)
	}
	want := Model{Name: "Gladius", CTM: RSISite + "/media/oibvdxxco2narr/source/AEGIS-Gladius2.ctm", Page: RSISite + "/pledge/ships/gladius/Gladius"}
	if m != want {
		t.Fatalf("modèle = %+v", m)
	}
	// Gardé : ni la liste, ni la page, ni l'API ne sont redemandées, même après redémarrage.
	f2 := &Finder{Dir: f.Dir, Offline: true}
	if m2, err := f2.Model(context.Background(), "AEGS_Gladius", ""); err != nil || m2 != want {
		t.Fatalf("cache : %+v %v", m2, err)
	}
	// Un autre vaisseau réutilise la liste gardée sur disque.
	f.Model(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	if r.index.Load() != 1 || r.graphql.Load() != 1 {
		t.Fatalf("liste %d fois, API %d fois", r.index.Load(), r.graphql.Load())
	}
}

func TestModelMediaHost(t *testing.T) {
	r := newFakeRSI(t)
	r.ctm = `https:\/\/media.robertsspaceindustries.com\/4x6e0cz58vkxc\/source.ctm`
	m, err := r.finder(t).Model(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if err != nil || m.CTM != "https://media.robertsspaceindustries.com/4x6e0cz58vkxc/source.ctm" {
		t.Fatalf("%+v %v", m, err)
	}
}

func TestModelRejectsForeignURL(t *testing.T) {
	for _, bad := range []string{`https:\/\/exemple.com\/x.ctm`, `\/media\/..\/..\/x.ctm`, `javascript:alert(1)`, ``} {
		r := newFakeRSI(t)
		r.ctm = bad
		if m, err := r.finder(t).Model(context.Background(), "AEGS_Gladius", "Aegis Gladius"); err == nil {
			t.Errorf("%q accepté : %+v", bad, m)
		}
	}
}

func TestModelMissingSlugOrShip(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	if _, err := f.Model(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR"); err == nil {
		t.Fatal("page sans identifiant acceptée")
	}
	if _, err := f.Model(context.Background(), "XNAA_Inconnu", "Vaisseau inconnu"); err != ErrNoModel {
		t.Fatalf("vaisseau inconnu : %v", err)
	}
	// Échec retenu : pas de nouvelle requête tout de suite.
	n := r.pages.Load() + r.graphql.Load()
	f.Model(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	if r.pages.Load()+r.graphql.Load() != n {
		t.Fatal("nouvel essai immédiat")
	}
}

func TestModelConcurrent(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := f.Model(context.Background(), "AEGS_Gladius", "Aegis Gladius"); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if r.graphql.Load() != 1 {
		t.Fatalf("API appelée %d fois pour 10 tablettes", r.graphql.Load())
	}
}

func TestMatchRSIShip(t *testing.T) {
	list := []RSIShip{
		{"Aurora Mk I MR", "/a", "RSI"}, {"Aurora Mk I LN", "/b", "RSI"}, {"Aurora Mk II", "/c", "RSI"},
		{"Gladius", "/g", "AEGS"}, {"Gladius Valiant", "/gv", "AEGS"}, {"Ares Ion", "/i", "CRUS"},
		{"Carrack", "/k", "ANVL"}, {"Carrack Expedition", "/ke", "ANVL"}, {"300i", "/3", "ORIG"}, {"Ion", "/x", "XXXX"},
	}
	for _, c := range []struct{ class, name, want string }{
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR", "/a"},
		{"AEGS_Gladius", "Aegis Gladius", "/g"},
		{"CRUS_Starfighter_Ion", "Crusader Ares Star Fighter Ion", "/i"},
		{"ANVL_Carrack", "Anvil Carrack", "/k"},
		{"ORIG_300i", "", "/3"},
		{"RSI_Aurora_MR", "RSI_Aurora_MR_1001", "/a"}, // nom = classe : « Mk I » manque
		{"RSI_Aurora_LN", "", "/b"},
		{"MISC_Freelancer", "MISC Freelancer", ""},
	} {
		s, ok := MatchRSIShip(list, c.class, c.name)
		if (c.want == "" && ok) || (c.want != "" && s.URL != c.want) {
			t.Errorf("%s : %+v %v", c.class, s, ok)
		}
	}
}
