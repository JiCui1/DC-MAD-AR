package httpapi

import (
	"fmt"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
)

// This file is the API contract. Domain types carry no JSON tags; these DTOs
// define exactly what goes over the wire. Keep frontend/src/api/types.ts in
// sync with every change here.

type userDTO struct {
	ID            string    `json:"id"`
	Email         string    `json:"email"`
	EmailVerified bool      `json:"emailVerified"`
	CreatedAt     time.Time `json:"createdAt"`
}

// usageDTO is the account's usage against its limits (GET /api/usage).
type usageDTO struct {
	Projects            int   `json:"projects"`
	MaxProjects         int   `json:"maxProjects"`
	StorageBytes        int64 `json:"storageBytes"`
	MaxStorageBytes     int64 `json:"maxStorageBytes"`
	MaxUploadBytes      int64 `json:"maxUploadBytes"`
	MaxModelsPerProject int   `json:"maxModelsPerProject"`
}

type vec3DTO struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type markerDTO struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	PatternURL string `json:"patternUrl"`
}

type projectDTO struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Slug         string    `json:"slug"`
	TrackingMode string    `json:"trackingMode"`
	Published    bool      `json:"published"`
	ShareURL     string    `json:"shareUrl"`
	ThumbnailURL *string   `json:"thumbnailUrl"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

type projectSummaryDTO struct {
	projectDTO
	AssetCount  int `json:"assetCount"`
	AnchorCount int `json:"anchorCount"`
}

type assetDTO struct {
	ID          string    `json:"id"`
	Filename    string    `json:"filename"`
	ContentType string    `json:"contentType"`
	SizeBytes   int64     `json:"sizeBytes"`
	URL         string    `json:"url"`
	CreatedAt   time.Time `json:"createdAt"`
}

type anchorDTO struct {
	ID       string  `json:"id"`
	AssetID  string  `json:"assetId"`
	Marker   string  `json:"marker"`
	Position vec3DTO `json:"position"`
	Rotation vec3DTO `json:"rotation"`
	Scale    vec3DTO `json:"scale"`
}

type projectDetailDTO struct {
	projectDTO
	Assets  []assetDTO  `json:"assets"`
	Anchors []anchorDTO `json:"anchors"`
}

// publicProjectDTO is what the AR viewer gets: no owner or internal IDs beyond
// what is needed to render.
type publicProjectDTO struct {
	Title        string            `json:"title"`
	Slug         string            `json:"slug"`
	TrackingMode string            `json:"trackingMode"`
	Anchors      []publicAnchorDTO `json:"anchors"`
}

type publicAnchorDTO struct {
	ID         string  `json:"id"`
	Marker     string  `json:"marker"`
	PatternURL string  `json:"patternUrl"`
	AssetURL   string  `json:"assetUrl"`
	Position   vec3DTO `json:"position"`
	Rotation   vec3DTO `json:"rotation"`
	Scale      vec3DTO `json:"scale"`
}

// Requests.

type magicLinkRequest struct {
	Email             string `json:"email"`
	Remember          bool   `json:"remember"`
	TurnstileResponse string `json:"cf-turnstile-response"`
}

type tokenRequest struct {
	Token string `json:"token"`
}

type consumeMagicLinkRequest struct {
	Token    string `json:"token"`
	Remember bool   `json:"remember"`
}

type createProjectRequest struct {
	Title string `json:"title"`
}

type saveProjectRequest struct {
	Title     string          `json:"title"`
	Published bool            `json:"published"`
	Anchors   []anchorRequest `json:"anchors"`
}

type anchorRequest struct {
	ID       string  `json:"id"`
	AssetID  string  `json:"assetId"`
	Marker   string  `json:"marker"`
	Position vec3DTO `json:"position"`
	Rotation vec3DTO `json:"rotation"`
	Scale    vec3DTO `json:"scale"`
}

// Converters.

func toUserDTO(u *domain.User) userDTO {
	return userDTO{ID: u.ID, Email: u.Email, EmailVerified: u.Verified(), CreatedAt: u.CreatedAt}
}

func toVec3DTO(v domain.Vec3) vec3DTO   { return vec3DTO{X: v.X, Y: v.Y, Z: v.Z} }
func fromVec3DTO(v vec3DTO) domain.Vec3 { return domain.Vec3{X: v.X, Y: v.Y, Z: v.Z} }

func assetURL(id string) string { return "/api/assets/" + id + "/content" }

func (a *API) toProjectDTO(p *domain.Project) projectDTO {
	return projectDTO{
		ID: p.ID, Title: p.Title, Slug: p.Slug, TrackingMode: string(p.TrackingMode),
		Published: p.Published, ShareURL: a.baseURL + "/v/" + p.Slug,
		ThumbnailURL: thumbnailURL(p.ID, p.ThumbnailAt),
		CreatedAt:    p.CreatedAt, UpdatedAt: p.UpdatedAt,
	}
}

// thumbnailURL is versioned by the update time so browsers can cache it.
func thumbnailURL(projectID string, at *time.Time) *string {
	if at == nil {
		return nil
	}
	u := fmt.Sprintf("/api/projects/%s/thumbnail?v=%d", projectID, at.UnixMilli())
	return &u
}

type thumbnailDTO struct {
	ThumbnailURL *string `json:"thumbnailUrl"`
}

func (a *API) toProjectDetailDTO(d *domain.ProjectDetail) projectDetailDTO {
	out := projectDetailDTO{
		projectDTO: a.toProjectDTO(&d.Project),
		Assets:     make([]assetDTO, 0, len(d.Assets)),
		Anchors:    make([]anchorDTO, 0, len(d.Anchors)),
	}
	for _, as := range d.Assets {
		out.Assets = append(out.Assets, assetDTO{
			ID: as.ID, Filename: as.Filename, ContentType: as.ContentType,
			SizeBytes: as.SizeBytes, URL: assetURL(as.ID), CreatedAt: as.CreatedAt,
		})
	}
	for _, an := range d.Anchors {
		out.Anchors = append(out.Anchors, anchorDTO{
			ID: an.ID, AssetID: an.AssetID, Marker: an.Marker,
			Position: toVec3DTO(an.Position), Rotation: toVec3DTO(an.Rotation), Scale: toVec3DTO(an.Scale),
		})
	}
	return out
}

func toPublicProjectDTO(d *domain.ProjectDetail) publicProjectDTO {
	out := publicProjectDTO{
		Title: d.Title, Slug: d.Slug, TrackingMode: string(d.TrackingMode),
		Anchors: make([]publicAnchorDTO, 0, len(d.Anchors)),
	}
	for _, an := range d.Anchors {
		m, _ := domain.MarkerByID(an.Marker)
		out.Anchors = append(out.Anchors, publicAnchorDTO{
			ID: an.ID, Marker: an.Marker, PatternURL: m.PatternURL, AssetURL: assetURL(an.AssetID),
			Position: toVec3DTO(an.Position), Rotation: toVec3DTO(an.Rotation), Scale: toVec3DTO(an.Scale),
		})
	}
	return out
}
