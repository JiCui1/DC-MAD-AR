package blob

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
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
	l, err := NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	testStore(t, l)
}

func TestR2RoundTrip(t *testing.T) {
	srv := httptest.NewServer(newFakeS3("media"))
	defer srv.Close()
	r, err := NewR2(context.Background(), R2Config{Endpoint: srv.URL, Bucket: "media", AccessKeyID: "id", SecretAccessKey: "secret"})
	if err != nil {
		t.Fatal(err)
	}
	testStore(t, r)
}

func TestR2RejectsBadCredentialsAtStartup(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
	}))
	defer srv.Close()
	if _, err := NewR2(context.Background(), R2Config{Endpoint: srv.URL, Bucket: "media", AccessKeyID: "id", SecretAccessKey: "bad"}); err == nil {
		t.Fatal("expected NewR2 to fail when the bucket check is refused")
	}
}

func TestCopyAllLocalToR2(t *testing.T) {
	ctx := context.Background()
	src, err := NewLocal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"projects/a/1.glb", "projects/a/thumbnail.png", "projects/b/2.glb"} {
		if _, err := src.Put(ctx, k, strings.NewReader(k)); err != nil {
			t.Fatal(err)
		}
	}
	fake := newFakeS3("media")
	srv := httptest.NewServer(fake)
	defer srv.Close()
	dst, err := NewR2(ctx, R2Config{Endpoint: srv.URL, Bucket: "media", AccessKeyID: "id", SecretAccessKey: "secret"})
	if err != nil {
		t.Fatal(err)
	}
	n, err := CopyAll(ctx, src, dst)
	if err != nil || n != 3 {
		t.Fatalf("copied %d: %v", n, err)
	}
	for k, v := range fake.objects {
		if string(v) != k {
			t.Fatalf("%s = %q", k, v)
		}
	}
	if len(fake.objects) != 3 {
		t.Fatalf("objects = %d", len(fake.objects))
	}
}

// testStore is the contract every Store implementation must meet.
func testStore(t *testing.T, s Store) {
	t.Helper()
	ctx := context.Background()
	n, err := s.Put(ctx, "p/x.glb", strings.NewReader("hello world"))
	if err != nil || n != 11 {
		t.Fatalf("put: %d %v", n, err)
	}
	obj, err := s.Open(ctx, "p/x.glb")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(obj)
	_ = obj.Close()
	if string(b) != "hello world" || obj.Size != 11 {
		t.Fatalf("got %q size %d", b, obj.Size)
	}

	// http.ServeContent seeks to answer Range requests.
	obj, err = s.Open(ctx, "p/x.glb")
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/x.glb", nil)
	req.Header.Set("Range", "bytes=6-10")
	rec := httptest.NewRecorder()
	http.ServeContent(rec, req, "", obj.ModTime, obj)
	_ = obj.Close()
	if rec.Code != http.StatusPartialContent || rec.Body.String() != "world" {
		t.Fatalf("range: %d %q", rec.Code, rec.Body.String())
	}

	// A failing reader must not leave a partial object behind.
	if _, err := s.Put(ctx, "p/bad.glb", io.MultiReader(strings.NewReader("par"), errReader{})); err == nil {
		t.Fatal("expected the reader error")
	}
	if _, err := s.Open(ctx, "p/bad.glb"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("partial upload stored: %v", err)
	}

	if err := s.Delete(ctx, "p/x.glb"); err != nil {
		t.Fatal(err)
	}
	if err := s.Delete(ctx, "p/x.glb"); err != nil {
		t.Fatal("deleting a missing key should be a no-op")
	}
	if _, err := s.Open(ctx, "p/x.glb"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
	if _, err := s.Put(ctx, "../escape", strings.NewReader("x")); err == nil {
		t.Fatal("invalid key accepted")
	}
}

type errReader struct{}

func (errReader) Read([]byte) (int, error) { return 0, errors.New("boom") }

// fakeS3 implements the path-style PUT/GET/HEAD/DELETE subset the R2 store uses.
type fakeS3 struct {
	bucket  string
	mu      sync.Mutex
	objects map[string][]byte
}

func newFakeS3(bucket string) *fakeS3 { return &fakeS3{bucket: bucket, objects: map[string][]byte{}} }

func (f *fakeS3) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 ") {
		http.Error(w, "unsigned request", http.StatusForbidden)
		return
	}
	key, ok := strings.CutPrefix(r.URL.Path, "/"+f.bucket+"/")
	if !ok {
		http.Error(w, "wrong bucket", http.StatusNotFound)
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	switch r.Method {
	case http.MethodPut:
		b, err := io.ReadAll(r.Body)
		if err != nil || int64(len(b)) != r.ContentLength {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		f.objects[key] = b
	case http.MethodDelete:
		delete(f.objects, key)
		w.WriteHeader(http.StatusNoContent)
	case http.MethodGet, http.MethodHead:
		b, ok := f.objects[key]
		if !ok {
			w.Header().Set("Content-Type", "application/xml")
			w.WriteHeader(http.StatusNotFound)
			fmt.Fprint(w, `<Error><Code>NoSuchKey</Code></Error>`)
			return
		}
		w.Header().Set("Last-Modified", time.Unix(1700000000, 0).UTC().Format(http.TimeFormat))
		status := http.StatusOK
		if rng := r.Header.Get("Range"); rng != "" {
			var start int
			if _, err := fmt.Sscanf(rng, "bytes=%d-", &start); err != nil || start > len(b) {
				http.Error(w, "bad range", http.StatusRequestedRangeNotSatisfiable)
				return
			}
			w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(b)-1, len(b)))
			b, status = b[start:], http.StatusPartialContent
		}
		w.Header().Set("Content-Length", strconv.Itoa(len(b)))
		w.WriteHeader(status)
		if r.Method == http.MethodGet {
			_, _ = w.Write(b)
		}
	default:
		http.Error(w, "unsupported", http.StatusMethodNotAllowed)
	}
}
