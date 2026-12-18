package state

import "testing"

func TestStorePublish(t *testing.T) {
	s := NewStore()
	if s.Current().Seq != 0 {
		t.Fatal("état initial attendu à 0")
	}
	s.Publish(Values{"a": 1.0}, 5)
	snap := s.Current()
	if snap.Seq != 1 || snap.Values["a"] != 1.0 || snap.TimeMs != 5 {
		t.Fatalf("instantané = %#v", snap)
	}
}

func TestStoreEmitNeverBlocks(t *testing.T) {
	s := NewStore()
	slow, closeSlow := s.Subscribe(1)
	defer closeSlow()
	fast, closeFast := s.Subscribe(10)
	defer closeFast()
	for i := 0; i < 5; i++ {
		s.Emit(Event{Type: "X"})
	}
	if len(slow) != 1 {
		t.Errorf("file lente : %d événements, attendu 1", len(slow))
	}
	if len(fast) != 5 {
		t.Errorf("file rapide : %d événements, attendu 5", len(fast))
	}
}

func TestStoreUnsubscribe(t *testing.T) {
	s := NewStore()
	ch, cancel := s.Subscribe(1)
	cancel()
	cancel() // deux fois sans panique
	if _, ok := <-ch; ok {
		t.Error("la file doit être fermée")
	}
	s.Emit(Event{Type: "X"})
}
