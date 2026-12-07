package httpapi

import (
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
)

const turnstileSiteverifyURL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

type turnstileResult struct {
	Success  bool   `json:"success"`
	Action   string `json:"action"`
	Hostname string `json:"hostname"`
}

// verifyTurnstile fails closed if Siteverify is unavailable or the token does
// not match the expected action and exact frontend hostname.
func (a *API) verifyTurnstile(r *http.Request, token, action string) bool {
	if token == "" || len(token) > 2048 || a.turnstileSecret == "" || len(a.turnstileHostnames) == 0 {
		return false
	}
	if a.turnstileTestMode && !isLoopbackRemoteAddr(r.RemoteAddr) {
		return false
	}

	form := url.Values{
		"secret":   {a.turnstileSecret},
		"response": {token},
	}
	if ip := net.ParseIP(a.clientIP(r)); ip != nil {
		form.Set("remoteip", ip.String())
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, turnstileSiteverifyURL, strings.NewReader(form.Encode()))
	if err != nil {
		a.log.ErrorContext(r.Context(), "create Turnstile Siteverify request failed", "err", err)
		return false
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := a.turnstileHTTPClient.Do(req)
	if err != nil {
		a.log.ErrorContext(r.Context(), "Turnstile Siteverify request failed", "err", err)
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		a.log.ErrorContext(r.Context(), "Turnstile Siteverify returned non-200 status", "status", resp.StatusCode)
		return false
	}

	var result turnstileResult
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&result); err != nil {
		a.log.ErrorContext(r.Context(), "decode Turnstile Siteverify response failed", "err", err)
		return false
	}
	if !result.Success {
		return false
	}
	if a.turnstileTestMode {
		// Cloudflare's documented dummy test secret always returns hostname
		// "example.com" and omits action. Config restricts this mode to a
		// loopback-only local server with the exact public test secret.
		return result.Action == "" && strings.EqualFold(result.Hostname, "example.com")
	}
	if result.Action != action {
		return false
	}
	_, hostnameOK := a.turnstileHostnames[strings.ToLower(result.Hostname)]
	return hostnameOK
}

func isLoopbackRemoteAddr(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		return false
	}
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
