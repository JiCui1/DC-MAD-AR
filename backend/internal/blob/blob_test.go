package blob

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"
)

func TestValidateKey(t *testing.T) {
	for _, k := range []string{"projects/abc/def.glb", "a", "a/b/c"} {
		if err := ValidateKey(k); err != nil {
			t.Errorf("%q rejected: %v", k, err)
		}
	}
	for _, k := range []string{"", "../x", "/abs", "a/../b", "a//b", "A/b", "a/b.glb/c", "a b", `a\b`} {
		if ValidateKey(k) == nil {
			t.Errorf("%q accepted", k)
		}
	}
}

func TestLocalRoundTrip(t *testing.T) {
	ctx := context.Background()
	l, err := NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	n, err := l.Put(ctx, "p/x.glb", strings.NewReader("hello"))
	if err != nil || n != 5 {
		t.Fatalf("put: %d %v", n, err)
	}
	obj, err := l.Open(ctx, "p/x.glb")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(obj)
	_ = obj.Close()
	if string(b) != "hello" || obj.Size != 5 {
		t.Fatalf("got %q size %d", b, obj.Size)
	}
	if err := l.Delete(ctx, "p/x.glb"); err != nil {
		t.Fatal(err)
	}
	if err := l.Delete(ctx, "p/x.glb"); err != nil {
		t.Fatal("deleting a missing key should be a no-op")
	}
	if _, err := l.Open(ctx, "p/x.glb"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}
