package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"

	"github.com/JiCui1/reflect/internal/domain"
)

const maxJSONBody = 1 << 20

// apiError is the single error envelope returned by every endpoint:
//
//	{"error": {"code": "validation", "message": "...", "fields": {"email": "..."}}}
type apiError struct {
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Fields  map[string]string `json:"fields,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

func writeAPIError(w http.ResponseWriter, status int, e apiError) {
	writeJSON(w, status, map[string]apiError{"error": e})
}

// writeError maps an error from a service to an HTTP response. This is the only
// place domain errors become status codes.
func (a *API) writeError(w http.ResponseWriter, r *http.Request, err error) {
	var ve *domain.ValidationError
	switch {
	case errors.As(err, &ve):
		writeAPIError(w, http.StatusUnprocessableEntity, apiError{Code: "validation", Message: "Please fix the highlighted fields.", Fields: ve.Fields})
	case errors.Is(err, domain.ErrNotFound):
		writeAPIError(w, http.StatusNotFound, apiError{Code: "not_found", Message: "Not found."})
	case errors.Is(err, domain.ErrUnauthenticated):
		writeAPIError(w, http.StatusUnauthorized, apiError{Code: "unauthenticated", Message: "Please log in."})
	case errors.Is(err, domain.ErrInvalidCredentials):
		writeAPIError(w, http.StatusUnauthorized, apiError{Code: "invalid_credentials", Message: "Incorrect email or password."})
	case errors.Is(err, domain.ErrInvalidToken):
		writeAPIError(w, http.StatusBadRequest, apiError{Code: "invalid_token", Message: "This link is invalid or has expired."})
	case errors.Is(err, domain.ErrEmailNotVerified):
		writeAPIError(w, http.StatusForbidden, apiError{Code: "email_not_verified", Message: "Verify your email address before publishing."})
	case errors.Is(err, domain.ErrConflict):
		writeAPIError(w, http.StatusConflict, apiError{Code: "conflict", Message: "That conflicts with existing data."})
	case errors.Is(err, domain.ErrTooLarge) || isMaxBytesError(err):
		writeAPIError(w, http.StatusRequestEntityTooLarge, apiError{Code: "too_large", Message: "The upload is too large."})
	case errors.Is(err, errBadRequest):
		writeAPIError(w, http.StatusBadRequest, apiError{Code: "bad_request", Message: err.Error()})
	default:
		a.log.ErrorContext(r.Context(), "internal error", "method", r.Method, "path", r.URL.Path, "err", err)
		writeAPIError(w, http.StatusInternalServerError, apiError{Code: "internal", Message: "Something went wrong."})
	}
}

var errBadRequest = errors.New("bad request")

func badRequest(format string, args ...any) error {
	return fmt.Errorf("%w: %s", errBadRequest, fmt.Sprintf(format, args...))
}

func isMaxBytesError(err error) bool {
	var mbe *http.MaxBytesError
	return errors.As(err, &mbe)
}

// decodeJSON reads a JSON body into dst, rejecting unknown fields and trailing data.
func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxJSONBody)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		if isMaxBytesError(err) {
			return err
		}
		return badRequest("invalid JSON body: %v", err)
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return badRequest("request body must contain a single JSON object")
	}
	return nil
}

// discardLogger is used when no logger is configured.
var discardLogger = slog.New(slog.DiscardHandler)
