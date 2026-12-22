package logbuf

import (
	"fmt"
	"log/slog"
	"reflect"
	"strings"
	"sync"
	"testing"
)

// Lignes coupées en plusieurs écritures, retours chariot retirés.
func TestWriteLines(t *testing.T) {
	b := New(10)
	b.Write([]byte("un\r\ndeu"))
	if got := b.Snapshot(); !reflect.DeepEqual(got, []string{"un"}) {
		t.Fatalf("après une ligne et demie : %q", got)
	}
	b.Write([]byte("x\ntrois\n"))
	if got := b.Snapshot(); !reflect.DeepEqual(got, []string{"un", "deux", "trois"}) {
		t.Fatalf("lignes : %q", got)
	}
}

// Le tampon garde les n dernières lignes ; Since dit quand il en manque.
func TestSinceAndOverwrite(t *testing.T) {
	b := New(3)
	for i := 1; i <= 2; i++ {
		fmt.Fprintf(b, "l%d\n", i)
	}
	lines, next, reset := b.Since(0)
	if !reflect.DeepEqual(lines, []string{"l1", "l2"}) || next != 2 || reset {
		t.Fatalf("Since(0) = %q %d %v", lines, next, reset)
	}
	fmt.Fprintf(b, "l3\n")
	if lines, next, reset = b.Since(next); !reflect.DeepEqual(lines, []string{"l3"}) || next != 3 || reset {
		t.Fatalf("suite = %q %d %v", lines, next, reset)
	}
	if lines, _, reset = b.Since(next); len(lines) != 0 || reset {
		t.Fatalf("rien de neuf = %q %v", lines, reset)
	}
	for i := 4; i <= 7; i++ {
		fmt.Fprintf(b, "l%d\n", i)
	}
	// Le lecteur en était à 3 ; l4 est écrasée : tout est renvoyé, avec reset.
	if lines, next, reset = b.Since(3); !reflect.DeepEqual(lines, []string{"l5", "l6", "l7"}) || next != 7 || !reset {
		t.Fatalf("après écrasement = %q %d %v", lines, next, reset)
	}
	if got := b.Snapshot(); !reflect.DeepEqual(got, []string{"l5", "l6", "l7"}) {
		t.Fatalf("Snapshot = %q", got)
	}
	// Numéro venu d'ailleurs (plus grand que tout) : remis à la fin.
	if lines, next, reset = b.Since(99); len(lines) != 0 || next != 7 || !reset {
		t.Fatalf("Since(99) = %q %d %v", lines, next, reset)
	}
}

// Les abonnés sont prévenus à chaque ligne complète, plus après désabonnement.
func TestSubscribe(t *testing.T) {
	b := New(0)
	if len(b.lines) != DefaultLines {
		t.Fatalf("capacité par défaut %d", len(b.lines))
	}
	n := 0
	cancel := b.Subscribe(func() { n++ })
	b.Write([]byte("sans fin"))
	if n != 0 {
		t.Fatal("prévenu sans ligne complète")
	}
	b.Write([]byte(" de ligne\nune autre\n"))
	if n != 1 {
		t.Fatalf("prévenu %d fois pour une écriture", n)
	}
	cancel()
	b.Write([]byte("encore\n"))
	if n != 1 {
		t.Fatal("prévenu après désabonnement")
	}
}

// Utilisé comme sortie de slog, depuis plusieurs goroutines à la fois.
func TestSlogConcurrent(t *testing.T) {
	b := New(1000)
	l := slog.New(slog.NewTextHandler(b, nil))
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 50; i++ {
				l.Info("DRCTouch démarre", "g", g, "i", i)
			}
		}()
	}
	wg.Wait()
	got := b.Snapshot()
	if len(got) != 400 {
		t.Fatalf("%d lignes, attendu 400", len(got))
	}
	for _, s := range got {
		if !strings.Contains(s, `msg="DRCTouch démarre"`) || !strings.HasPrefix(s, "time=") {
			t.Fatalf("ligne mal découpée : %q", s)
		}
	}
}
