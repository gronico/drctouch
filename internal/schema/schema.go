// Package schema charge le schéma protobuf de la télémétrie Star Citizen au
// démarrage, sans code généré : un patch du jeu qui change le schéma se règle
// en déposant de nouveaux fichiers .proto, sans recompiler DRCTouch.
package schema

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/bufbuild/protocompile"
	"google.golang.org/protobuf/reflect/protoreflect"
)

// Noms complets du service et des messages utilisés par DRCTouch.
const (
	Package          = "sc.game.telemetry.v1"
	ServiceName      = Package + ".GameTelemetryService"
	MethodStream     = "/" + ServiceName + "/TelemetryStream"
	MethodTrigger    = "/" + ServiceName + "/TriggerGameAction"
	MethodListAction = "/" + ServiceName + "/ListTriggerableActions"

	apiFile = "sc/game/telemetry/v1/api.proto"
)

//go:embed proto
var embedded embed.FS

// Schema regroupe les descripteurs des messages échangés avec le jeu.
type Schema struct {
	StreamRequest  protoreflect.MessageDescriptor
	StreamResponse protoreflect.MessageDescriptor
	TriggerRequest protoreflect.MessageDescriptor
	TriggerReply   protoreflect.MessageDescriptor
	ListRequest    protoreflect.MessageDescriptor
	ListReply      protoreflect.MessageDescriptor
	// Source indique d'où vient le schéma : "intégré" ou le dossier utilisé.
	Source string
}

// Load charge le schéma depuis overrideDir s'il contient api.proto, sinon
// utilise le schéma intégré à l'exécutable.
func Load(ctx context.Context, overrideDir string) (*Schema, error) {
	if overrideDir != "" {
		if _, err := os.Stat(filepath.Join(overrideDir, filepath.FromSlash(apiFile))); err == nil {
			s, err := compile(ctx, os.DirFS(overrideDir))
			if err != nil {
				return nil, fmt.Errorf("schéma de %s invalide : %w", overrideDir, err)
			}
			s.Source = overrideDir
			return s, nil
		}
	}
	sub, err := fs.Sub(embedded, "proto")
	if err != nil {
		return nil, err
	}
	s, err := compile(ctx, sub)
	if err != nil {
		return nil, err
	}
	s.Source = "intégré"
	return s, nil
}

// MustEmbedded charge le schéma intégré ; réservé aux tests et outils.
func MustEmbedded() *Schema {
	s, err := Load(context.Background(), "")
	if err != nil {
		panic(err)
	}
	return s
}

func compile(ctx context.Context, fsys fs.FS) (*Schema, error) {
	comp := protocompile.Compiler{
		// Les commentaires du schéma sont gardés : la page Diagnostic les affiche
		// sous chaque valeur de télémétrie.
		SourceInfoMode: protocompile.SourceInfoStandard,
		Resolver: protocompile.WithStandardImports(&protocompile.SourceResolver{
			Accessor: func(path string) (io.ReadCloser, error) {
				b, err := fs.ReadFile(fsys, path)
				if err != nil {
					return nil, err
				}
				return io.NopCloser(bytes.NewReader(b)), nil
			},
		}),
	}
	files, err := comp.Compile(ctx, apiFile)
	if err != nil {
		return nil, err
	}
	fd := files.FindFileByPath(apiFile)
	if fd == nil {
		return nil, errors.New("api.proto introuvable après compilation")
	}
	svc := fd.Services().ByName("GameTelemetryService")
	if svc == nil {
		return nil, errors.New("service GameTelemetryService absent du schéma")
	}
	get := func(method string, in bool) (protoreflect.MessageDescriptor, error) {
		m := svc.Methods().ByName(protoreflect.Name(method))
		if m == nil {
			return nil, fmt.Errorf("méthode %s absente du schéma", method)
		}
		if in {
			return m.Input(), nil
		}
		return m.Output(), nil
	}
	s := &Schema{}
	steps := []struct {
		dst    *protoreflect.MessageDescriptor
		method string
		in     bool
	}{
		{&s.StreamRequest, "TelemetryStream", true},
		{&s.StreamResponse, "TelemetryStream", false},
		{&s.TriggerRequest, "TriggerGameAction", true},
		{&s.TriggerReply, "TriggerGameAction", false},
		{&s.ListRequest, "ListTriggerableActions", true},
		{&s.ListReply, "ListTriggerableActions", false},
	}
	for _, st := range steps {
		d, err := get(st.method, st.in)
		if err != nil {
			return nil, err
		}
		*st.dst = d
	}
	return s, nil
}

func protoName(s string) protoreflect.Name { return protoreflect.Name(s) }
