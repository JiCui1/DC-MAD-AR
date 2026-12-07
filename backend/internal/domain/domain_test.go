package domain

import (
	"errors"
	"math"
	"strings"
	"testing"
)

func TestValidateEmail(t *testing.T) {
	cases := []struct {
		email     string
		badFields []string
	}{
		{"a@b.co", nil},
		{"", []string{"email"}},
		{"nope", []string{"email"}},
		{"Name <a@b.co>", []string{"email"}},
		{strings.Repeat("x", EmailMaxLen+1), []string{"email"}},
	}
	for _, c := range cases {
		err := ValidateEmail(c.email)
		var ve *ValidationError
		if len(c.badFields) == 0 {
			if err != nil {
				t.Errorf("%q: unexpected %v", c.email, err)
			}
			continue
		}
		if !errors.As(err, &ve) {
			t.Fatalf("%q: expected ValidationError, got %v", c.email, err)
		}
		for _, f := range c.badFields {
			if ve.Fields[f] == "" {
				t.Errorf("%q: expected error on %s, got %v", c.email, f, ve.Fields)
			}
		}
	}
}

func TestValidateProjectDocument(t *testing.T) {
	assets := map[string]bool{"a1": true}
	ok := Anchor{AssetID: "a1", Marker: "hiro", Scale: Vec3{1, 1, 1}}
	if err := ValidateProjectDocument("T", []Anchor{ok}, assets); err != nil {
		t.Fatalf("valid doc rejected: %v", err)
	}

	nan := ok
	nan.Position.X = math.NaN()
	tooMany := make([]Anchor, MaxAnchorsPerProject+1)

	for name, anchors := range map[string][]Anchor{
		"nan position": {nan},
		"zero scale":   {{AssetID: "a1", Marker: "hiro"}},
		"bad rotation": {{AssetID: "a1", Marker: "hiro", Scale: Vec3{1, 1, 1}, Rotation: Vec3{X: 720}}},
		"too many":     tooMany,
	} {
		if err := ValidateProjectDocument("T", anchors, assets); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
	if err := ValidateProjectDocument(strings.Repeat("x", TitleMaxLen+1), nil, assets); err == nil {
		t.Error("long title accepted")
	}
}

func TestIDs(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 1000; i++ {
		id := NewID()
		if len(id) != 20 || seen[id] || strings.ToLower(id) != id {
			t.Fatalf("bad or duplicate id %q", id)
		}
		seen[id] = true
	}
	if len(NewSlug()) != 10 {
		t.Fatal("slug length")
	}
}
