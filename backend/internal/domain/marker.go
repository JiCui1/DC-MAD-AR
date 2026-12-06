package domain

// MarkerPreset is a printable AR.js pattern marker that ships with Reflect AR.
// The pattern files live in frontend/public/markers/; this catalog is the single
// source of truth and is served to the frontend via GET /api/markers.
type MarkerPreset struct {
	ID         string
	Name       string
	PatternURL string // AR.js .patt file
}

var markerPresets = []MarkerPreset{
	{ID: "hiro", Name: "Hiro", PatternURL: "/markers/hiro.patt"},
	{ID: "a", Name: "Marker A", PatternURL: "/markers/a.patt"},
	{ID: "b", Name: "Marker B", PatternURL: "/markers/b.patt"},
	{ID: "c", Name: "Marker C", PatternURL: "/markers/c.patt"},
	{ID: "d", Name: "Marker D", PatternURL: "/markers/d.patt"},
	{ID: "e", Name: "Marker E", PatternURL: "/markers/e.patt"},
}

// Markers returns the marker catalog in display order.
func Markers() []MarkerPreset {
	out := make([]MarkerPreset, len(markerPresets))
	copy(out, markerPresets)
	return out
}

// MarkerByID looks up a preset.
func MarkerByID(id string) (MarkerPreset, bool) {
	for _, m := range markerPresets {
		if m.ID == id {
			return m, true
		}
	}
	return MarkerPreset{}, false
}
