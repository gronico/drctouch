package gamemem

import (
	"testing"
	"time"
)

// Une mesure toutes les 5 secondes au plus, même pour une mémoire inconnue.
func TestBytesMeasuredEveryFiveSeconds(t *testing.T) {
	now, reads, value := time.Unix(100, 0), 0, uint64(0)
	r := &Reader{read: func() uint64 { reads++; return value }, now: func() time.Time { return now }}
	want := func(step string, bytes uint64, n int) {
		t.Helper()
		if got := r.Bytes(); got != bytes || reads != n {
			t.Fatalf("%s : %d octets en %d lectures, attendu %d en %d", step, got, reads, bytes, n)
		}
	}
	want("jeu absent", 0, 1)
	value = 42
	want("tout de suite après", 0, 1)
	now = now.Add(Every - time.Millisecond)
	want("juste avant 5 s", 0, 1)
	now = now.Add(time.Millisecond)
	want("5 s après", 42, 2)
	value = 0
	now = now.Add(Every)
	want("jeu fermé", 0, 3)
}

func TestFixed(t *testing.T) {
	if got := Fixed(7).Bytes(); got != 7 {
		t.Fatalf("%d, attendu 7", got)
	}
}
