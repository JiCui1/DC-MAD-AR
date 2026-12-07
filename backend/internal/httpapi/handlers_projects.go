package httpapi

import (
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/JiCui1/reflect/internal/domain"
	"github.com/JiCui1/reflect/internal/projects"
)

func (a *API) listMarkers(w http.ResponseWriter, r *http.Request) {
	markers := domain.Markers()
	out := make([]markerDTO, 0, len(markers))
	for _, m := range markers {
		out = append(out, markerDTO{ID: m.ID, Name: m.Name, PatternURL: m.PatternURL})
	}
	writeJSON(w, http.StatusOK, out)
}

func (a *API) usage(w http.ResponseWriter, r *http.Request) {
	u, err := a.projects.Usage(r.Context(), currentUser(r))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, usageDTO{
		Projects: u.Projects, MaxProjects: u.Limits.MaxProjects,
		StorageBytes: u.StorageBytes, MaxStorageBytes: u.Limits.MaxStorageBytes,
		MaxUploadBytes: u.Limits.MaxUploadBytes, MaxModelsPerProject: u.Limits.MaxAssetsPerProject,
	})
}

func (a *API) listProjects(w http.ResponseWriter, r *http.Request) {
	list, err := a.projects.List(r.Context(), currentUser(r))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	out := make([]projectSummaryDTO, 0, len(list))
	for i := range list {
		out = append(out, projectSummaryDTO{
			projectDTO: a.toProjectDTO(&list[i].Project),
			AssetCount: list[i].AssetCount, AnchorCount: list[i].AnchorCount,
		})
	}
	writeJSON(w, http.StatusOK, out)
}

func (a *API) createProject(w http.ResponseWriter, r *http.Request) {
	var req createProjectRequest
	if err := decodeJSON(w, r, &req); err != nil {
		a.writeError(w, r, err)
		return
	}
	d, err := a.projects.Create(r.Context(), currentUser(r), req.Title)
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, a.toProjectDetailDTO(d))
}

func (a *API) getProject(w http.ResponseWriter, r *http.Request) {
	d, err := a.projects.Get(r.Context(), currentUser(r), r.PathValue("id"))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, a.toProjectDetailDTO(d))
}

func (a *API) saveProject(w http.ResponseWriter, r *http.Request) {
	var req saveProjectRequest
	if err := decodeJSON(w, r, &req); err != nil {
		a.writeError(w, r, err)
		return
	}
	in := projects.SaveInput{Title: req.Title, Published: req.Published, Anchors: make([]projects.AnchorInput, 0, len(req.Anchors))}
	for _, an := range req.Anchors {
		in.Anchors = append(in.Anchors, projects.AnchorInput{
			ID: an.ID, AssetID: an.AssetID, Marker: an.Marker,
			Position: fromVec3DTO(an.Position), Rotation: fromVec3DTO(an.Rotation), Scale: fromVec3DTO(an.Scale),
		})
	}
	d, err := a.projects.Save(r.Context(), currentUser(r), r.PathValue("id"), in)
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, a.toProjectDetailDTO(d))
}

func (a *API) deleteProject(w http.ResponseWriter, r *http.Request) {
	if err := a.projects.Delete(r.Context(), currentUser(r), r.PathValue("id")); err != nil {
		a.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// uploadAsset streams a multipart upload (field "file") straight to storage
// without buffering the whole file in memory or on disk.
func (a *API) uploadAsset(w http.ResponseWriter, r *http.Request) {
	const multipartOverhead = 1 << 20
	r.Body = http.MaxBytesReader(w, r.Body, a.projects.MaxUploadBytes()+multipartOverhead)

	mr, err := r.MultipartReader()
	if err != nil {
		a.writeError(w, r, badRequest("expected a multipart/form-data upload"))
		return
	}
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			a.writeError(w, r, &domain.ValidationError{Fields: map[string]string{"file": "Choose a file to upload"}})
			return
		}
		if err != nil {
			a.writeError(w, r, badRequestOrTooLarge(err))
			return
		}
		if part.FormName() != "file" {
			_ = part.Close()
			continue
		}
		asset, err := a.projects.UploadAsset(r.Context(), currentUser(r), r.PathValue("id"), part.FileName(), part)
		_ = part.Close()
		if err != nil {
			a.writeError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, assetDTO{
			ID: asset.ID, Filename: asset.Filename, ContentType: asset.ContentType,
			SizeBytes: asset.SizeBytes, URL: assetURL(asset.ID), CreatedAt: asset.CreatedAt,
		})
		return
	}
}

func badRequestOrTooLarge(err error) error {
	if isMaxBytesError(err) {
		return err
	}
	return badRequest("malformed multipart body")
}

func (a *API) deleteAsset(w http.ResponseWriter, r *http.Request) {
	if err := a.projects.DeleteAsset(r.Context(), currentUser(r), r.PathValue("id"), r.PathValue("assetId")); err != nil {
		a.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) assetContent(w http.ResponseWriter, r *http.Request) {
	asset, obj, err := a.projects.OpenAssetContent(r.Context(), currentUser(r), r.PathValue("id"))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	defer obj.Close()
	w.Header().Set("Content-Type", asset.ContentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("inline", map[string]string{"filename": asset.Filename}))
	// Asset IDs are immutable (a re-upload gets a new ID), so caching is safe.
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeContent(w, r, "", obj.ModTime, obj)
}

func (a *API) publicProject(w http.ResponseWriter, r *http.Request) {
	d, err := a.projects.GetPublished(r.Context(), r.PathValue("slug"))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	writeJSON(w, http.StatusOK, toPublicProjectDTO(d))
}

// putThumbnail takes the raw PNG as the request body.
func (a *API) putThumbnail(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxThumbnailBytes+1)
	at, err := a.projects.SetThumbnail(r.Context(), currentUser(r), r.PathValue("id"), r.Body)
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, thumbnailDTO{ThumbnailURL: thumbnailURL(r.PathValue("id"), at)})
}

func (a *API) deleteThumbnail(w http.ResponseWriter, r *http.Request) {
	if err := a.projects.DeleteThumbnail(r.Context(), currentUser(r), r.PathValue("id")); err != nil {
		a.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) getThumbnail(w http.ResponseWriter, r *http.Request) {
	obj, err := a.projects.OpenThumbnail(r.Context(), currentUser(r), r.PathValue("id"))
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	defer obj.Close()
	w.Header().Set("Content-Type", "image/png")
	// URLs carry ?v=<updated time>, so a cached copy is never stale.
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeContent(w, r, "", obj.ModTime, obj)
}
