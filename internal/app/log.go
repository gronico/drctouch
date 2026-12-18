package app

import (
	"log"
	"log/slog"
	"strings"
)

// slogStd redirige les messages du serveur HTTP (poignées de main TLS
// refusées, etc.) vers le journal, au niveau Debug : une tablette sans
// certificat installé en produit beaucoup.
func slogStd(l *slog.Logger) *log.Logger {
	return log.New(writerFunc(func(p []byte) (int, error) {
		l.Debug("http", "message", strings.TrimSpace(string(p)))
		return len(p), nil
	}), "", 0)
}

type writerFunc func([]byte) (int, error)

func (f writerFunc) Write(p []byte) (int, error) { return f(p) }
