package httpapi

import (
	"net/http"
)

const sessionCookie = "reflect_session"

func (a *API) setSessionCookie(w http.ResponseWriter, token string, remember bool) {
	cookie := &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/",
		HttpOnly: true,
		Secure:   a.secureCookies, SameSite: http.SameSiteLaxMode,
	}
	if remember {
		cookie.MaxAge = int(a.auth.SessionTTL(true).Seconds())
	}
	http.SetCookie(w, cookie)
}

func (a *API) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true,
		Secure: a.secureCookies, SameSite: http.SameSiteLaxMode,
	})
}

func (a *API) requestMagicLink(w http.ResponseWriter, r *http.Request) {
	var req magicLinkRequest
	if err := decodeJSON(w, r, &req); err != nil {
		a.writeError(w, r, err)
		return
	}
	if !a.verifyTurnstile(r, req.TurnstileResponse, "login") {
		writeAPIError(w, http.StatusForbidden, apiError{Code: "forbidden", Message: "Complete the security check and try again."})
		return
	}
	if err := a.auth.RequestMagicLink(r.Context(), req.Email, req.Remember); err != nil {
		a.writeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (a *API) consumeMagicLink(w http.ResponseWriter, r *http.Request) {
	var req consumeMagicLinkRequest
	if err := decodeJSON(w, r, &req); err != nil {
		a.writeError(w, r, err)
		return
	}
	user, token, err := a.auth.ConsumeMagicLink(r.Context(), req.Token, req.Remember)
	if err != nil {
		a.writeError(w, r, err)
		return
	}
	a.setSessionCookie(w, token, req.Remember)
	writeJSON(w, http.StatusOK, toUserDTO(user))
}

func (a *API) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookie); err == nil {
		if err := a.auth.Logout(r.Context(), c.Value); err != nil {
			a.writeError(w, r, err)
			return
		}
	}
	a.clearSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) me(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, toUserDTO(currentUser(r)))
}
