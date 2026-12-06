package domain

import (
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

// TrackingMode is how a project's content is placed in the real world.
// Only "marker" exists today; "image" and "location" are planned (see PLAN.md §9).
type TrackingMode string

const TrackingMarker TrackingMode = "marker"

// Project is a shareable AR experience owned by one user.
type Project struct {
	ID           string
	OwnerID      string
	Title        string
	Slug         string // public share identifier, stable for the project's lifetime
	TrackingMode TrackingMode
	Published    bool
	// ThumbnailAt is when the preview image was last set; nil if there is none.
	ThumbnailAt *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

// ProjectSummary is a project plus counts, for list views.
type ProjectSummary struct {
	Project
	AssetCount  int
	AnchorCount int
}

// ProjectDetail is a project with everything needed to edit or view it.
type ProjectDetail struct {
	Project
	Assets  []Asset
	Anchors []Anchor
}

// Asset is an uploaded file (currently a .glb 3D model) belonging to a project.
type Asset struct {
	ID          string
	ProjectID   string
	Filename    string // original name, for display only; never used as a path
	StorageKey  string // server-generated key in blob storage
	ContentType string
	SizeBytes   int64
	CreatedAt   time.Time
}

// Vec3 is a 3D vector. Rotation vectors are Euler angles in degrees (A-Frame convention).
type Vec3 struct{ X, Y, Z float64 }

// Anchor places an asset on a marker with a transform relative to the marker.
type Anchor struct {
	ID        string
	ProjectID string
	AssetID   string
	Marker    string // MarkerPreset.ID
	Position  Vec3
	Rotation  Vec3
	Scale     Vec3
	SortOrder int
	CreatedAt time.Time
	UpdatedAt time.Time
}

const (
	TitleMaxLen          = 100
	MaxThumbnailBytes    = 2 << 20
	MaxAnchorsPerProject = 20
	MaxAssetsPerProject  = 50
	// Bounds keep transforms sane; markers are ~1 unit wide in A-Frame.
	MaxAbsPosition = 100.0
	MaxAbsRotation = 360.0
	MinScale       = 0.001
	MaxScale       = 1000.0
)

// NormalizeTitle trims a project title.
func NormalizeTitle(title string) string { return strings.TrimSpace(title) }

// ValidateTitle checks a normalized project title.
func ValidateTitle(title string) error {
	var v Validator
	checkTitle(&v, title)
	return v.Err()
}

func checkTitle(v *Validator, title string) {
	v.Check(title != "", "title", "Title is required")
	v.Check(utf8.RuneCountInString(title) <= TitleMaxLen, "title", fmt.Sprintf("Title must be at most %d characters", TitleMaxLen))
}

// ValidateProjectDocument checks a full editor save: title plus the anchor list.
// assetIDs is the set of assets that belong to the project.
func ValidateProjectDocument(title string, anchors []Anchor, assetIDs map[string]bool) error {
	var v Validator
	checkTitle(&v, title)
	v.Check(len(anchors) <= MaxAnchorsPerProject, "anchors", fmt.Sprintf("A project can have at most %d anchors", MaxAnchorsPerProject))

	seenMarkers := map[string]bool{}
	for i, a := range anchors {
		f := func(name string) string { return fmt.Sprintf("anchors[%d].%s", i, name) }
		v.Check(assetIDs[a.AssetID], f("assetId"), "Unknown asset")
		_, knownMarker := MarkerByID(a.Marker)
		v.Check(knownMarker, f("marker"), "Unknown marker")
		v.Check(!seenMarkers[a.Marker], f("marker"), "Each marker can only be used once per project")
		seenMarkers[a.Marker] = true
		v.Check(vecWithin(a.Position, -MaxAbsPosition, MaxAbsPosition), f("position"), "Position is out of range")
		v.Check(vecWithin(a.Rotation, -MaxAbsRotation, MaxAbsRotation), f("rotation"), "Rotation is out of range")
		v.Check(vecWithin(a.Scale, MinScale, MaxScale), f("scale"), "Scale is out of range")
	}
	return v.Err()
}

func vecWithin(v Vec3, lo, hi float64) bool {
	for _, c := range []float64{v.X, v.Y, v.Z} {
		if math.IsNaN(c) || math.IsInf(c, 0) || c < lo || c > hi {
			return false
		}
	}
	return true
}
