// Package blob stores uploaded files. Keys are always server-generated
// (e.g. "projects/<projectID>/<assetID>.glb"); user input never becomes a path.
package blob

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// ErrNotFound is returned when a key does not exist.
var ErrNotFound = errors.New("blob not found")

// Object is an opened blob.
type Object struct {
	io.ReadSeekCloser
	Size    int64
	ModTime time.Time
}

// Store is implemented by storage backends: Local (disk) and R2 (Cloudflare R2 / S3).
type Store interface {
	// Put writes r under key, replacing any existing object, and returns bytes written.
	Put(ctx context.Context, key string, r io.Reader) (int64, error)
	Open(ctx context.Context, key string) (*Object, error)
	// Delete removes key. Deleting a missing key is not an error.
	Delete(ctx context.Context, key string) error
}

var validKey = regexp.MustCompile(`^[a-z0-9]+(/[a-z0-9]+)*(\.[a-z0-9]+)?$`)

// ValidateKey rejects anything that is not a plain, lower-case relative key.
func ValidateKey(key string) error {
	if !validKey.MatchString(key) {
		return fmt.Errorf("invalid blob key %q", key)
	}
	return nil
}

// Local stores blobs as files under a root directory.
type Local struct {
	root string
}

// NewLocal creates the root directory if needed.
func NewLocal(root string) (*Local, error) {
	if err := os.MkdirAll(root, 0o755); err != nil {
		return nil, fmt.Errorf("create blob root: %w", err)
	}
	return &Local{root: root}, nil
}

func (l *Local) path(key string) (string, error) {
	if err := ValidateKey(key); err != nil {
		return "", err
	}
	return filepath.Join(l.root, filepath.FromSlash(key)), nil
}

func (l *Local) Put(_ context.Context, key string, r io.Reader) (int64, error) {
	p, err := l.path(key)
	if err != nil {
		return 0, err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return 0, err
	}
	// Write to a temp file and rename so readers never see a partial file.
	tmp, err := os.CreateTemp(filepath.Dir(p), ".upload-*")
	if err != nil {
		return 0, err
	}
	n, err := io.Copy(tmp, r)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmp.Name(), p)
	}
	if err != nil {
		_ = os.Remove(tmp.Name())
		return 0, err
	}
	return n, nil
}

func (l *Local) Open(_ context.Context, key string) (*Object, error) {
	p, err := l.path(key)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(p)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, err
	}
	st, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, err
	}
	return &Object{ReadSeekCloser: f, Size: st.Size(), ModTime: st.ModTime()}, nil
}

func (l *Local) Delete(_ context.Context, key string) error {
	p, err := l.path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// Keys lists every stored key, skipping files that are not valid keys
// (such as leftover temporary files).
func (l *Local) Keys() ([]string, error) {
	var keys []string
	err := filepath.WalkDir(l.root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(l.root, p)
		if err != nil {
			return err
		}
		if key := filepath.ToSlash(rel); ValidateKey(key) == nil {
			keys = append(keys, key)
		}
		return nil
	})
	return keys, err
}

// CopyAll copies every blob from src to dst, overwriting what dst has under
// the same key, and returns how many were copied. Safe to run again.
func CopyAll(ctx context.Context, src *Local, dst Store) (int, error) {
	keys, err := src.Keys()
	if err != nil {
		return 0, err
	}
	for i, key := range keys {
		obj, err := src.Open(ctx, key)
		if err != nil {
			return i, err
		}
		_, err = dst.Put(ctx, key, obj)
		_ = obj.Close()
		if err != nil {
			return i, fmt.Errorf("copy %s: %w", key, err)
		}
	}
	return len(keys), nil
}
