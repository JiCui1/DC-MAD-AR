// Package projects implements projects, their uploaded assets and anchors,
// and publishing.
//
// Authorization rule: every operation on a project goes through loadOwned,
// which returns domain.ErrNotFound (not "forbidden") for projects the caller
// does not own, so IDs of other users' projects are not revealed.
package projects

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"path"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/JiCui1/reflect/internal/blob"
	"github.com/JiCui1/reflect/internal/domain"
	"github.com/JiCui1/reflect/internal/store"
)

// Limits caps what one account can store. Zero fields take the defaults.
type Limits struct {
	MaxUploadBytes      int64 // per model file
	MaxProjects         int   // per account
	MaxAssetsPerProject int
	MaxStorageBytes     int64 // all model files of an account together
}

// DefaultLimits suit a free tier: phones load models well under 25 MB, and
// 250 MB per account keeps storage cost negligible.
var DefaultLimits = Limits{
	MaxUploadBytes:      25 << 20,
	MaxProjects:         3,
	MaxAssetsPerProject: 10,
	MaxStorageBytes:     250 << 20,
}

func (l Limits) withDefaults() Limits {
	if l.MaxUploadBytes <= 0 {
		l.MaxUploadBytes = DefaultLimits.MaxUploadBytes
	}
	if l.MaxProjects <= 0 {
		l.MaxProjects = DefaultLimits.MaxProjects
	}
	if l.MaxAssetsPerProject <= 0 {
		l.MaxAssetsPerProject = DefaultLimits.MaxAssetsPerProject
	}
	if l.MaxStorageBytes <= 0 {
		l.MaxStorageBytes = DefaultLimits.MaxStorageBytes
	}
	return l
}

const filenameMaxLen = 200

// Service implements project workflows.
type Service struct {
	store  store.Store
	blobs  blob.Store
	log    *slog.Logger
	limits Limits
	now    func() time.Time
}

// New creates a Service.
func New(st store.Store, blobs blob.Store, log *slog.Logger, limits Limits) *Service {
	return &Service{store: st, blobs: blobs, log: log, limits: limits.withDefaults(), now: time.Now}
}

// MaxUploadBytes is the per-file upload limit.
func (s *Service) MaxUploadBytes() int64 { return s.limits.MaxUploadBytes }

// Usage is what an account has used against its limits.
type Usage struct {
	Projects     int
	StorageBytes int64
	Limits       Limits
}

// Usage reports the user's project count and storage against the limits.
func (s *Service) Usage(ctx context.Context, user *domain.User) (*Usage, error) {
	projects, err := s.store.CountProjectsByOwner(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	bytes, err := s.store.SumAssetBytesByOwner(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	return &Usage{Projects: projects, StorageBytes: bytes, Limits: s.limits}, nil
}

// List returns the user's projects, most recently updated first.
func (s *Service) List(ctx context.Context, user *domain.User) ([]domain.ProjectSummary, error) {
	return s.store.ListProjectsByOwner(ctx, user.ID)
}

// Create makes an empty project. An empty title becomes "Untitled project".
func (s *Service) Create(ctx context.Context, user *domain.User, title string) (*domain.ProjectDetail, error) {
	title = domain.NormalizeTitle(title)
	if title == "" {
		title = "Untitled project"
	}
	if err := domain.ValidateTitle(title); err != nil {
		return nil, err
	}
	now := s.now().UTC()
	p := domain.Project{
		ID: domain.NewID(), OwnerID: user.ID, Title: title, Slug: domain.NewSlug(),
		TrackingMode: domain.TrackingMarker, CreatedAt: now, UpdatedAt: now,
	}
	err := s.store.InTx(ctx, func(tx store.Store) error {
		n, err := tx.CountProjectsByOwner(ctx, user.ID)
		if err != nil {
			return err
		}
		if n >= s.limits.MaxProjects {
			return limitError("project", fmt.Sprintf("You can have up to %d projects. Delete one to create another.", s.limits.MaxProjects))
		}
		return tx.CreateProject(ctx, &p)
	})
	if err != nil {
		return nil, err
	}
	return &domain.ProjectDetail{Project: p, Assets: []domain.Asset{}, Anchors: []domain.Anchor{}}, nil
}

// Get returns a project the user owns, with assets and anchors.
func (s *Service) Get(ctx context.Context, user *domain.User, projectID string) (*domain.ProjectDetail, error) {
	p, err := s.loadOwned(ctx, s.store, user, projectID)
	if err != nil {
		return nil, err
	}
	return s.detail(ctx, s.store, p)
}

// GetPublished returns a published project by its public slug, for the viewer.
func (s *Service) GetPublished(ctx context.Context, slug string) (*domain.ProjectDetail, error) {
	p, err := s.store.GetProjectBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	if !p.Published {
		return nil, domain.ErrNotFound
	}
	return s.detail(ctx, s.store, p)
}

// AnchorInput is one anchor in an editor save. ID is optional: an ID that
// matches an existing anchor of the project is kept, anything else gets a new ID.
type AnchorInput struct {
	ID       string
	AssetID  string
	Marker   string
	Position domain.Vec3
	Rotation domain.Vec3
	Scale    domain.Vec3
}

// SaveInput is the full editor document.
type SaveInput struct {
	Title     string
	Published bool
	Anchors   []AnchorInput
}

// Save replaces the project's title, published flag and anchor list atomically.
// Publishing requires a verified email address.
func (s *Service) Save(ctx context.Context, user *domain.User, projectID string, in SaveInput) (*domain.ProjectDetail, error) {
	var out *domain.ProjectDetail
	err := s.store.InTx(ctx, func(tx store.Store) error {
		p, err := s.loadOwned(ctx, tx, user, projectID)
		if err != nil {
			return err
		}
		if in.Published && !p.Published && !user.Verified() {
			return domain.ErrEmailNotVerified
		}

		assets, err := tx.ListAssetsByProject(ctx, p.ID)
		if err != nil {
			return err
		}
		existing, err := tx.ListAnchorsByProject(ctx, p.ID)
		if err != nil {
			return err
		}

		now := s.now().UTC()
		anchors := buildAnchors(p.ID, in.Anchors, existing, now)
		title := domain.NormalizeTitle(in.Title)
		if err := domain.ValidateProjectDocument(title, anchors, assetIDSet(assets)); err != nil {
			return err
		}

		p.Title, p.Published, p.UpdatedAt = title, in.Published, now
		if err := tx.UpdateProject(ctx, p); err != nil {
			return err
		}
		if err := tx.ReplaceAnchors(ctx, p.ID, anchors); err != nil {
			return err
		}
		out, err = s.detail(ctx, tx, p)
		return err
	})
	return out, err
}

// Delete removes a project, its rows and its files.
func (s *Service) Delete(ctx context.Context, user *domain.User, projectID string) error {
	var keys []string
	err := s.store.InTx(ctx, func(tx store.Store) error {
		p, err := s.loadOwned(ctx, tx, user, projectID)
		if err != nil {
			return err
		}
		assets, err := tx.ListAssetsByProject(ctx, p.ID)
		if err != nil {
			return err
		}
		for _, a := range assets {
			keys = append(keys, a.StorageKey)
		}
		return tx.DeleteProject(ctx, p.ID) // cascades to assets and anchors
	})
	if err != nil {
		return err
	}
	// Files go after the commit: a failed delete leaves an orphan file (logged),
	// never a row pointing at a missing file.
	keys = append(keys, thumbnailKey(projectID))
	for _, k := range keys {
		s.deleteBlob(ctx, k)
	}
	return nil
}

var pngMagic = []byte("\x89PNG\r\n\x1a\n")

func thumbnailKey(projectID string) string {
	return fmt.Sprintf("projects/%s/thumbnail.png", projectID)
}

// SetThumbnail stores the project's preview image (a PNG rendered by the editor).
func (s *Service) SetThumbnail(ctx context.Context, user *domain.User, projectID string, r io.Reader) (*time.Time, error) {
	p, err := s.loadOwned(ctx, s.store, user, projectID)
	if err != nil {
		return nil, err
	}
	br := bufio.NewReader(r)
	magic, err := br.Peek(len(pngMagic))
	if err != nil || !bytes.Equal(magic, pngMagic) {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "Thumbnail must be a PNG image"}}
	}
	key := thumbnailKey(p.ID)
	if _, err := s.blobs.Put(ctx, key, &limitReader{r: br, remaining: domain.MaxThumbnailBytes}); err != nil {
		if errors.Is(err, domain.ErrTooLarge) {
			return nil, domain.ErrTooLarge
		}
		return nil, fmt.Errorf("store thumbnail: %w", err)
	}
	now := s.now().UTC()
	if err := s.store.SetProjectThumbnail(ctx, p.ID, &now); err != nil {
		return nil, err
	}
	return &now, nil
}

// DeleteThumbnail removes the project's preview image, if any.
func (s *Service) DeleteThumbnail(ctx context.Context, user *domain.User, projectID string) error {
	p, err := s.loadOwned(ctx, s.store, user, projectID)
	if err != nil {
		return err
	}
	if err := s.store.SetProjectThumbnail(ctx, p.ID, nil); err != nil {
		return err
	}
	s.deleteBlob(ctx, thumbnailKey(p.ID))
	return nil
}

// OpenThumbnail opens the preview image of a project the user owns.
func (s *Service) OpenThumbnail(ctx context.Context, user *domain.User, projectID string) (*blob.Object, error) {
	p, err := s.loadOwned(ctx, s.store, user, projectID)
	if err != nil {
		return nil, err
	}
	if p.ThumbnailAt == nil {
		return nil, domain.ErrNotFound
	}
	obj, err := s.blobs.Open(ctx, thumbnailKey(p.ID))
	if errors.Is(err, blob.ErrNotFound) {
		return nil, domain.ErrNotFound
	}
	return obj, err
}

// UploadAsset stores a .glb model in the project. r is read up to the size limit.
func (s *Service) UploadAsset(ctx context.Context, user *domain.User, projectID, filename string, r io.Reader) (*domain.Asset, error) {
	p, err := s.loadOwned(ctx, s.store, user, projectID)
	if err != nil {
		return nil, err
	}
	filename = cleanFilename(filename)
	if !strings.EqualFold(path.Ext(filename), ".glb") {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "Only .glb (binary glTF) models are supported"}}
	}
	// Cheap checks before reading the body; they are repeated in the
	// transaction below so concurrent uploads cannot overshoot.
	if err := s.checkAssetCount(ctx, s.store, p.ID); err != nil {
		return nil, err
	}
	used, err := s.store.SumAssetBytesByOwner(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	remaining := s.limits.MaxStorageBytes - used
	if remaining <= 0 {
		return nil, s.storageFullError(used)
	}

	// Sniff the glTF binary magic before storing anything.
	br := bufio.NewReader(r)
	magic, err := br.Peek(4)
	if err != nil || !bytes.Equal(magic, []byte("glTF")) {
		return nil, &domain.ValidationError{Fields: map[string]string{"file": "File is not a valid .glb model"}}
	}

	asset := &domain.Asset{
		ID: domain.NewID(), ProjectID: p.ID, Filename: filename,
		ContentType: "model/gltf-binary", CreatedAt: s.now().UTC(),
	}
	asset.StorageKey = fmt.Sprintf("projects/%s/%s.glb", p.ID, asset.ID)

	// Read at most what still fits: the file limit, or the storage left.
	readLimit := min(s.limits.MaxUploadBytes, remaining)
	size, err := s.blobs.Put(ctx, asset.StorageKey, &limitReader{r: br, remaining: readLimit})
	if err != nil {
		s.deleteBlob(ctx, asset.StorageKey)
		if errors.Is(err, domain.ErrTooLarge) {
			if readLimit < s.limits.MaxUploadBytes {
				return nil, s.storageFullError(used)
			}
			return nil, domain.ErrTooLarge
		}
		return nil, fmt.Errorf("store upload: %w", err)
	}
	asset.SizeBytes = size

	err = s.store.InTx(ctx, func(tx store.Store) error {
		if err := s.checkAssetCount(ctx, tx, p.ID); err != nil {
			return err
		}
		used, err := tx.SumAssetBytesByOwner(ctx, user.ID)
		if err != nil {
			return err
		}
		if used+size > s.limits.MaxStorageBytes {
			return s.storageFullError(used)
		}
		return tx.CreateAsset(ctx, asset)
	})
	if err != nil {
		s.deleteBlob(ctx, asset.StorageKey)
		return nil, err
	}
	s.touch(ctx, p)
	return asset, nil
}

// DeleteAsset removes an asset and any anchors that use it.
func (s *Service) DeleteAsset(ctx context.Context, user *domain.User, projectID, assetID string) error {
	var key string
	err := s.store.InTx(ctx, func(tx store.Store) error {
		p, err := s.loadOwned(ctx, tx, user, projectID)
		if err != nil {
			return err
		}
		a, err := tx.GetAsset(ctx, assetID)
		if err != nil {
			return err
		}
		if a.ProjectID != p.ID {
			return domain.ErrNotFound
		}
		key = a.StorageKey
		if err := tx.DeleteAsset(ctx, a.ID); err != nil { // cascades to anchors
			return err
		}
		p.UpdatedAt = s.now().UTC()
		return tx.UpdateProject(ctx, p)
	})
	if err != nil {
		return err
	}
	s.deleteBlob(ctx, key)
	return nil
}

// OpenAssetContent opens an asset's file. The owner can always read it;
// anyone (user may be nil) can read it once the project is published.
func (s *Service) OpenAssetContent(ctx context.Context, user *domain.User, assetID string) (*domain.Asset, *blob.Object, error) {
	a, err := s.store.GetAsset(ctx, assetID)
	if err != nil {
		return nil, nil, err
	}
	p, err := s.store.GetProject(ctx, a.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	isOwner := user != nil && user.ID == p.OwnerID
	if !isOwner && !p.Published {
		return nil, nil, domain.ErrNotFound
	}
	obj, err := s.blobs.Open(ctx, a.StorageKey)
	if errors.Is(err, blob.ErrNotFound) {
		return nil, nil, domain.ErrNotFound
	} else if err != nil {
		return nil, nil, err
	}
	return a, obj, nil
}

func (s *Service) checkAssetCount(ctx context.Context, st store.Store, projectID string) error {
	n, err := st.CountAssetsByProject(ctx, projectID)
	if err != nil {
		return err
	}
	if n >= s.limits.MaxAssetsPerProject {
		return limitError("file", fmt.Sprintf("A project can have up to %d models.", s.limits.MaxAssetsPerProject))
	}
	return nil
}

func (s *Service) storageFullError(used int64) error {
	return limitError("file", fmt.Sprintf("Not enough storage left: %s of %s used. Delete models you no longer need.",
		formatMB(used), formatMB(s.limits.MaxStorageBytes)))
}

func limitError(field, msg string) error {
	return &domain.ValidationError{Fields: map[string]string{field: msg}}
}

func formatMB(b int64) string {
	mb := float64(b) / (1 << 20)
	if mb == float64(int64(mb)) {
		return fmt.Sprintf("%d MB", int64(mb))
	}
	return fmt.Sprintf("%.1f MB", mb)
}

func (s *Service) loadOwned(ctx context.Context, st store.Store, user *domain.User, projectID string) (*domain.Project, error) {
	p, err := st.GetProject(ctx, projectID)
	if err != nil {
		return nil, err
	}
	if p.OwnerID != user.ID {
		return nil, domain.ErrNotFound
	}
	return p, nil
}

func (s *Service) detail(ctx context.Context, st store.Store, p *domain.Project) (*domain.ProjectDetail, error) {
	assets, err := st.ListAssetsByProject(ctx, p.ID)
	if err != nil {
		return nil, err
	}
	anchors, err := st.ListAnchorsByProject(ctx, p.ID)
	if err != nil {
		return nil, err
	}
	return &domain.ProjectDetail{Project: *p, Assets: assets, Anchors: anchors}, nil
}

// touch bumps updated_at so the dashboard ordering reflects recent activity.
func (s *Service) touch(ctx context.Context, p *domain.Project) {
	p.UpdatedAt = s.now().UTC()
	if err := s.store.UpdateProject(ctx, p); err != nil {
		s.log.WarnContext(ctx, "touch project failed", "project", p.ID, "err", err)
	}
}

func (s *Service) deleteBlob(ctx context.Context, key string) {
	if err := s.blobs.Delete(ctx, key); err != nil {
		s.log.ErrorContext(ctx, "delete blob failed", "key", key, "err", err)
	}
}

func buildAnchors(projectID string, in []AnchorInput, existing []domain.Anchor, now time.Time) []domain.Anchor {
	prev := make(map[string]domain.Anchor, len(existing))
	for _, a := range existing {
		prev[a.ID] = a
	}
	out := make([]domain.Anchor, 0, len(in))
	for i, a := range in {
		anchor := domain.Anchor{
			ID: domain.NewID(), ProjectID: projectID, AssetID: a.AssetID, Marker: a.Marker,
			Position: a.Position, Rotation: a.Rotation, Scale: a.Scale,
			SortOrder: i, CreatedAt: now, UpdatedAt: now,
		}
		if old, ok := prev[a.ID]; ok {
			anchor.ID, anchor.CreatedAt = old.ID, old.CreatedAt
			delete(prev, a.ID) // an ID may only be reused once
		}
		out = append(out, anchor)
	}
	return out
}

func assetIDSet(assets []domain.Asset) map[string]bool {
	set := make(map[string]bool, len(assets))
	for _, a := range assets {
		set[a.ID] = true
	}
	return set
}

// cleanFilename keeps only the base name, strips control characters and caps length.
// The result is display metadata only.
func cleanFilename(name string) string {
	name = path.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	for utf8.RuneCountInString(name) > filenameMaxLen {
		_, size := utf8.DecodeRuneInString(name)
		name = name[size:]
	}
	if name == "" || name == "." || name == "/" {
		return "model.glb"
	}
	return name
}

// limitReader fails with domain.ErrTooLarge once more than remaining bytes are read.
type limitReader struct {
	r         io.Reader
	remaining int64
}

func (l *limitReader) Read(p []byte) (int, error) {
	if l.remaining < 0 {
		return 0, domain.ErrTooLarge
	}
	if int64(len(p)) > l.remaining+1 {
		p = p[:l.remaining+1]
	}
	n, err := l.r.Read(p)
	l.remaining -= int64(n)
	if l.remaining < 0 {
		return n, domain.ErrTooLarge
	}
	return n, err
}
