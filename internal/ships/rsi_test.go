package ships

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"drctouch/internal/testnet"
)

// fakeRSI imite le site de RSI : liste des vaisseaux, page du Gladius et API.
type fakeRSI struct {
	srv                   *httptest.Server
	index, pages, graphql atomic.Int32
	ctm                   string
	wiki                  http.HandlerFunc // API du wiki (/api.php) ; 404 si nil
}

func newFakeRSI(t *testing.T) *fakeRSI {
	r := &fakeRSI{ctm: `\/media\/oibvdxxco2narr\/source\/AEGIS-Gladius2.ctm`}
	r.srv = httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		switch {
		case q.URL.Path == "/api.php":
			if r.wiki == nil {
				http.NotFound(w, q)
				return
			}
			r.wiki(w, q)
		case q.URL.Path == "/ship-matrix/index":
			r.index.Add(1)
			io.WriteString(w, `{"success":1,"data":[
				{"name":"Gladius","url":"/pledge/ships/gladius/Gladius","manufacturer":{"code":"AEGS","name":"Aegis Dynamics"},
				 "focus":"Light Fighter","type":"Combat","size":"Small","production_status":"flight-ready","length":21,"beam":"17.5","height":5.5,
				 "mass":48552.06,"cargocapacity":0,"min_crew":1,"max_crew":1,"scm_speed":226,"afterburner_speed":1193,"xaxis_acceleration":null,
				 "compiled":{"RSIWeapon":{"weapons":[{"size":"3","mounts":1,"quantity":1},{"size":"3","mounts":2,"quantity":1}],"turrets":[],
				 "missiles":[{"size":"3","mounts":2,"quantity":1},{"size":"2","mounts":1,"quantity":2}]}}},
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
	// Socket locale plutôt que TCP : l'analyse web d'un antivirus (AVG)
	// s'interposait sur le faux site (certificat remplacé en HTTPS).
	ln, err := testnet.Server(r.srv)
	if err != nil {
		t.Fatal(err)
	}
	r.srv.Start()
	testnet.UseClient(r.srv, ln)
	t.Cleanup(r.srv.Close)
	return r
}

func (r *fakeRSI) finder(t *testing.T) *Finder {
	return &Finder{Dir: t.TempDir(), RSI: r.srv.URL, API: r.srv.URL + "/api.php", Client: r.srv.Client()}
}

func TestModelFromRSI(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	m, err := f.Model(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if err != nil {
		t.Fatal(err)
	}
	want := Model{Name: "Gladius", CTM: RSISite + "/media/oibvdxxco2narr/source/AEGIS-Gladius2.ctm", Page: RSISite + "/pledge/ships/gladius/Gladius", V: modelCacheVersion}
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
		{Name: "Aurora Mk I MR", URL: "/a", Code: "RSI"}, {Name: "Aurora Mk I LN", URL: "/b", Code: "RSI"}, {Name: "Aurora Mk II", URL: "/c", Code: "RSI"},
		{Name: "Gladius", URL: "/g", Code: "AEGS"}, {Name: "Gladius Valiant", URL: "/gv", Code: "AEGS"}, {Name: "Ares Ion", URL: "/i", Code: "CRUS"},
		{Name: "Carrack", URL: "/k", Code: "ANVL"}, {Name: "Carrack Expedition", URL: "/ke", Code: "ANVL"}, {Name: "300i", URL: "/3", Code: "ORIG"}, {Name: "Ion", URL: "/x", Code: "XXXX"},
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

func TestStatsFromRSI(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	st, err := f.Stats(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if err != nil {
		t.Fatal(err)
	}
	if st.Name != "Gladius" || st.Manufacturer != "Aegis Dynamics" || st.Focus != "Light Fighter" || st.Size != "Small" ||
		st.Length != 21 || st.Beam != 17.5 || st.MaxCrew != 1 || st.SCMSpeed != 226 || st.MaxSpeed != 1193 || st.Cargo != 0 ||
		st.Page != RSISite+"/pledge/ships/gladius/Gladius" {
		t.Fatalf("caractéristiques = %+v", st)
	}
	if fmt.Sprint(st.Weapons) != "[{3 3}]" || fmt.Sprint(st.Missiles) != "[{3 2} {2 2}]" || len(st.Turrets) != 0 {
		t.Fatalf("armes %v, missiles %v, tourelles %v", st.Weapons, st.Missiles, st.Turrets)
	}
	// La liste est gardée : pas de nouvelle requête, même hors ligne ensuite pour le modèle.
	f.Stats(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if r.index.Load() != 1 {
		t.Fatalf("liste demandée %d fois", r.index.Load())
	}
	if _, err := f.Stats(context.Background(), "XNAA_Inconnu", "Inconnu"); err != ErrNoModel {
		t.Fatalf("vaisseau inconnu : %v", err)
	}
	if _, err := (&Finder{Dir: t.TempDir(), Offline: true}).Stats(context.Background(), "AEGS_Gladius", ""); err == nil {
		t.Fatal("hors ligne sans liste : doit échouer")
	}
	if _, err := f.Stats(context.Background(), "../x", ""); err != ErrBadClass {
		t.Fatalf("classe invalide : %v", err)
	}
}

func TestFlexNum(t *testing.T) {
	for in, want := range map[string]float64{`21`: 21, `"17.5"`: 17.5, `null`: 0, `""`: 0, `"n/a"`: 0} {
		var n flexNum
		if err := json.Unmarshal([]byte(in), &n); err != nil || float64(n) != want {
			t.Errorf("%s : %v %v", in, n, err)
		}
	}
}

// RSI donne parfois les emplacements d'armes en texte ("2") ou null : la
// liste doit quand même se lire (sinon plus aucun modèle 3D n'est trouvé),
// et une entrée illisible ne fait perdre que ses caractéristiques.
func TestParseShipMatrixTolerant(t *testing.T) {
	list, err := parseShipMatrix([]byte(`{"data":[
		{"name":"Clipper","url":"/pledge/ships/clipper/Clipper","manufacturer":{"code":"DRAK","name":"Drake Interplanetary"},"length":26.5,
		 "compiled":{"RSIWeapon":{"weapons":[{"size":"3","mounts":"2","quantity":"1"},{"size":"1","mounts":1,"quantity":null}],"missiles":[]}}},
		{"name":"Bizarre","url":"/pledge/ships/b/Bizarre","manufacturer":{"code":"XXXX"},"length":{"objet":1},"compiled":[]},
		{"name":"Hors liste","url":"/autre","manufacturer":{"code":"XXXX"}},
		"pas un objet"]}`))
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[0].Name != "Clipper" || list[1].Name != "Bizarre" || list[1].Code != "XXXX" {
		t.Fatalf("liste = %+v", list)
	}
	if fmt.Sprint(list[0].Stats.Weapons) != "[{3 2} {1 1}]" || list[0].Stats.Length != 26.5 {
		t.Fatalf("Clipper = %+v", list[0].Stats)
	}
	if _, err := parseShipMatrix([]byte(`{"data":[]}`)); err == nil {
		t.Fatal("liste vide acceptée")
	}
	if _, err := parseShipMatrix([]byte(`<html>`)); err == nil {
		t.Fatal("page HTML acceptée")
	}
}
