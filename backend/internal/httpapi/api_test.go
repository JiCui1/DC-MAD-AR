package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/JiCui1/reflect/internal/auth"
	"github.com/JiCui1/reflect/internal/blob"
	"github.com/JiCui1/reflect/internal/httpapi"
	"github.com/JiCui1/reflect/internal/mail"
	"github.com/JiCui1/reflect/internal/projects"
	"github.com/JiCui1/reflect/internal/store/sqlstore"
)

// ---- test harness -----------------------------------------------------------

type env struct {
	t       *testing.T
	srv     *httptest.Server
	mail    *mail.Recorder
	blobDir string
	store   *sqlstore.Store
}

type turnstileRoundTripper struct{}

func (turnstileRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if req.URL.String() != "https://challenges.cloudflare.com/turnstile/v0/siteverify" {
		return nil, fmt.Errorf("unexpected Siteverify URL %q", req.URL)
	}
	if err := req.ParseForm(); err != nil {
		return nil, err
	}
	if req.Form.Get("secret") != "test-secret" {
		return nil, fmt.Errorf("unexpected Siteverify secret")
	}

	token := req.Form.Get("response")
	result := map[string]any{"success": true, "action": "login", "hostname": "app.test"}
	switch token {
	case "wrong-action":
		result["action"] = "signup"
	case "wrong-host":
		result["hostname"] = "attacker.test"
	case "invalid-captcha":
		result["success"] = false
	}
	body, err := json.Marshal(result)
	if err != nil {
		return nil, err
	}
	return &http.Response{
		StatusCode: http.StatusOK,
		Header:     make(http.Header),
		Body:       io.NopCloser(bytes.NewReader(body)),
		Request:    req,
	}, nil
}

type turnstileTestKeyRoundTripper struct{}

func (turnstileTestKeyRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if err := req.ParseForm(); err != nil {
		return nil, err
	}
	if req.Form.Get("secret") != "1x0000000000000000000000000000000AA" ||
		req.Form.Get("response") != "XXXX.DUMMY.TOKEN.XXXX" {
		return nil, fmt.Errorf("unexpected Cloudflare test credentials")
	}
	body := []byte(`{"success":true,"hostname":"example.com","error-codes":[]}`)
	return &http.Response{
		StatusCode: http.StatusOK,
		Header:     make(http.Header),
		Body:       io.NopCloser(bytes.NewReader(body)),
		Request:    req,
	}, nil
}

func newEnv(t *testing.T) *env {
	return newEnvWithTurnstile(t, httpapi.Config{
		BaseURL: "http://app.test", DisableRateLimit: true,
		TurnstileSecret: "test-secret", TurnstileHostnames: []string{"app.test"},
		TurnstileHTTPClient: &http.Client{Transport: turnstileRoundTripper{}},
	})
}

func newTestTurnstileEnv(t *testing.T) *env {
	return newEnvWithTurnstile(t, httpapi.Config{
		BaseURL: "http://localhost:5173", DisableRateLimit: true,
		TurnstileSecret:     "1x0000000000000000000000000000000AA",
		TurnstileHostnames:  []string{"localhost", "127.0.0.1"},
		TurnstileTestMode:   true,
		TurnstileHTTPClient: &http.Client{Transport: turnstileTestKeyRoundTripper{}},
	})
}

func newEnvWithTurnstile(t *testing.T, turnstileConfig httpapi.Config) *env {
	t.Helper()
	dir := t.TempDir()
	st, err := sqlstore.OpenSQLite(context.Background(), filepath.Join(dir, "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	blobDir := filepath.Join(dir, "blobs")
	blobs, err := blob.NewLocal(blobDir)
	if err != nil {
		t.Fatal(err)
	}
	log := slog.New(slog.DiscardHandler)
	rec := &mail.Recorder{}
	authSvc := auth.New(st, rec, log, auth.Config{BaseURL: "http://app.test"})
	// Tiny limits so tests can reach them: 1 KiB per file, 3 KiB per account.
	projectSvc := projects.New(st, blobs, log, projects.Limits{
		MaxUploadBytes: 1024, MaxProjects: 3, MaxAssetsPerProject: 4, MaxStorageBytes: 3 * 1024,
	})
	api := httpapi.New(authSvc, projectSvc, log, turnstileConfig)
	srv := httptest.NewServer(api.Handler())
	t.Cleanup(srv.Close)
	return &env{t: t, srv: srv, mail: rec, blobDir: blobDir, store: st}
}

type client struct {
	e    *env
	http *http.Client
}

func (e *env) client() *client {
	jar, _ := cookiejar.New(nil)
	return &client{e: e, http: &http.Client{Jar: jar}}
}

type resp struct {
	status int
	body   []byte
	header http.Header
}

func (r resp) json(t *testing.T, v any) {
	t.Helper()
	if err := json.Unmarshal(r.body, v); err != nil {
		t.Fatalf("decode %s: %v", r.body, err)
	}
}

func (r resp) errorCode(t *testing.T) string {
	t.Helper()
	var e struct {
		Error struct {
			Code   string            `json:"code"`
			Fields map[string]string `json:"fields"`
		} `json:"error"`
	}
	r.json(t, &e)
	return e.Error.Code
}

func (c *client) do(method, path string, body any, mutate ...func(*http.Request)) resp {
	c.e.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, c.e.srv.URL+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, m := range mutate {
		m(req)
	}
	return c.send(req)
}

func (c *client) send(req *http.Request) resp {
	c.e.t.Helper()
	res, err := c.http.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return resp{status: res.StatusCode, body: b, header: res.Header}
}

func (c *client) upload(projectID, filename string, content []byte) resp {
	c.e.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, _ := mw.CreateFormFile("file", filename)
	_, _ = fw.Write(content)
	_ = mw.Close()
	req, _ := http.NewRequest(http.MethodPost, c.e.srv.URL+"/api/projects/"+projectID+"/assets", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return c.send(req)
}

func expect(t *testing.T, r resp, status int) {
	t.Helper()
	if r.status != status {
		t.Fatalf("status = %d, want %d; body: %s", r.status, status, r.body)
	}
}

var tokenRe = regexp.MustCompile(`token=([^&\s]+)`)

func (e *env) lastToken() string {
	e.t.Helper()
	m, ok := e.mail.Last()
	if !ok {
		e.t.Fatal("no email sent")
	}
	match := tokenRe.FindStringSubmatch(m.Body)
	if match == nil {
		e.t.Fatalf("no token in email: %s", m.Body)
	}
	tok, _ := url.QueryUnescape(match[1])
	return tok
}

func (e *env) signup(email string) *client {
	e.t.Helper()
	c := e.client()
	expect(e.t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": email, "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	expect(e.t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": e.lastToken(), "remember": false}), 200)
	return c
}

func (e *env) verifiedUser(email string) *client {
	return e.signup(email)
}

// A minimal byte sequence that passes the .glb magic check.
var glb = append([]byte("glTF\x02\x00\x00\x00"), bytes.Repeat([]byte{0}, 32)...)

type project struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Slug      string `json:"slug"`
	Published bool   `json:"published"`
	ShareURL  string `json:"shareUrl"`
	Assets    []struct {
		ID  string `json:"id"`
		URL string `json:"url"`
	} `json:"assets"`
	Anchors []map[string]any `json:"anchors"`
}

func (c *client) createProject(title string) project {
	c.e.t.Helper()
	r := c.do("POST", "/api/projects", map[string]string{"title": title})
	expect(c.e.t, r, 201)
	var p project
	r.json(c.e.t, &p)
	return p
}

func anchor(assetID, marker string) map[string]any {
	return map[string]any{
		"assetId": assetID, "marker": marker,
		"position": map[string]float64{"x": 0, "y": 0.5, "z": 0},
		"rotation": map[string]float64{"x": 0, "y": 90, "z": 0},
		"scale":    map[string]float64{"x": 1, "y": 1, "z": 1},
	}
}

// ---- auth -------------------------------------------------------------------

func TestMagicLinkLoginLogout(t *testing.T) {
	e := newEnv(t)
	c := e.signup("Ada@Example.com ")

	r := c.do("GET", "/api/auth/me", nil)
	expect(t, r, 200)
	var me struct {
		Email         string `json:"email"`
		EmailVerified bool   `json:"emailVerified"`
	}
	r.json(t, &me)
	if me.Email != "ada@example.com" || !me.EmailVerified {
		t.Fatalf("me = %+v", me)
	}

	expect(t, c.do("POST", "/api/auth/logout", nil), 204)
	expect(t, c.do("GET", "/api/auth/me", nil), 401)

	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "ADA@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	expect(t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": e.lastToken(), "remember": false}), 200)
	expect(t, c.do("GET", "/api/auth/me", nil), 200)
}

func TestMagicLinkValidationAndEnumerationResistance(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	r := c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "not-an-email", "remember": false, "cf-turnstile-response": "valid-token",
	})
	expect(t, r, 422)
	var body struct {
		Error struct{ Fields map[string]string } `json:"error"`
	}
	r.json(t, &body)
	if body.Error.Fields["email"] == "" {
		t.Fatalf("fields = %v", body.Error.Fields)
	}

	before := len(e.mail.Messages())
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "unknown@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	if len(e.mail.Messages()) != before+1 {
		t.Fatal("magic link should be sent for a new address")
	}
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "x@example.com", "remember": false, "admin": true, "cf-turnstile-response": "valid-token",
	}), 400)
}

func TestTurnstileRejectsInvalidActionHostnameAndToken(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	for _, token := range []string{"", "wrong-action", "wrong-host", "invalid-captcha"} {
		r := c.do("POST", "/api/auth/magic-link", map[string]any{
			"email": "blocked@example.com", "remember": false, "cf-turnstile-response": token,
		})
		expect(t, r, 403)
	}
	if len(e.mail.Messages()) != 0 {
		t.Fatal("rejected Turnstile tokens must not send email")
	}
}

func TestCloudflareOfficialTestCredentialsWorkInLocalTestMode(t *testing.T) {
	e := newTestTurnstileEnv(t)
	c := e.client()
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "test-key@example.com", "remember": false,
		"cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX",
	}), 202)
	expect(t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{
		"token": e.lastToken(), "remember": false,
	}), 200)
}

func TestPasswordHashesAreNotStored(t *testing.T) {
	e := newEnv(t)
	rows, err := e.store.DB().Query(`PRAGMA table_info(users)`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, columnType string
		var notNull, primaryKey int
		var defaultValue any
		if err := rows.Scan(&cid, &name, &columnType, &notNull, &defaultValue, &primaryKey); err != nil {
			t.Fatal(err)
		}
		if name == "password_hash" {
			t.Fatal("password_hash column should have been removed by migration")
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}

func TestMagicLinkIsSingleUse(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "v@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	token := e.lastToken()
	expect(t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": token, "remember": false}), 200)
	r := c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": token, "remember": false})
	expect(t, r, 400)
	if r.errorCode(t) != "invalid_token" {
		t.Fatal("expected invalid_token")
	}
}

func TestMagicLinkExpires(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "expired@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	token := e.lastToken()
	_, err := e.store.DB().Exec(`UPDATE user_tokens SET expires_at = ?`, time.Now().Add(-time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	r := c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": token, "remember": false})
	expect(t, r, 400)
	if r.errorCode(t) != "invalid_token" {
		t.Fatal("expected expired link to be rejected")
	}
}

func TestNewMagicLinkInvalidatesOlderLink(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "r@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	old := e.lastToken()
	expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
		"email": "r@example.com", "remember": false, "cf-turnstile-response": "valid-token",
	}), 202)
	fresh := e.lastToken()
	expect(t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": old, "remember": false}), 400)
	expect(t, c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": fresh, "remember": false}), 200)
}

func TestRememberMeControlsPersistentCookie(t *testing.T) {
	e := newEnv(t)
	for _, tc := range []struct {
		remember bool
		wantAge  string
	}{{false, ""}, {true, "Max-Age=2592000"}} {
		c := e.client()
		expect(t, c.do("POST", "/api/auth/magic-link", map[string]any{
			"email": "cookie@example.com", "remember": tc.remember, "cf-turnstile-response": "valid-token",
		}), 202)
		r := c.do("POST", "/api/auth/magic-link/consume", map[string]any{"token": e.lastToken(), "remember": tc.remember})
		expect(t, r, 200)
		cookie := strings.Join(r.header.Values("Set-Cookie"), ";")
		if tc.wantAge == "" && strings.Contains(cookie, "Max-Age=") {
			t.Fatalf("session cookie should be browser-session cookie, got %s", cookie)
		}
		if tc.wantAge != "" && !strings.Contains(cookie, tc.wantAge) {
			t.Fatalf("remembered cookie missing %s: %s", tc.wantAge, cookie)
		}
	}
}

// ---- projects ---------------------------------------------------------------

func TestProjectsRequireAuth(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	expect(t, c.do("GET", "/api/projects", nil), 401)
	expect(t, c.do("POST", "/api/projects", map[string]string{"title": "x"}), 401)
}

func TestProjectLifecycle(t *testing.T) {
	e := newEnv(t)
	c := e.signup("owner@example.com")

	p := c.createProject("  My Gallery ")
	if p.Title != "My Gallery" || p.Slug == "" || p.Published || !strings.HasSuffix(p.ShareURL, "/v/"+p.Slug) {
		t.Fatalf("project = %+v", p)
	}
	if c.createProject("").Title != "Untitled project" {
		t.Fatal("empty title should default")
	}

	// Upload validation.
	expect(t, c.upload(p.ID, "model.obj", glb), 422)
	expect(t, c.upload(p.ID, "fake.glb", []byte("not a model at all")), 422)
	expect(t, c.upload(p.ID, "huge.glb", append(glb, make([]byte, 2048)...)), 413)

	up := c.upload(p.ID, "../../etc/Chair.glb", glb)
	expect(t, up, 201)
	var asset struct {
		ID       string `json:"id"`
		Filename string `json:"filename"`
		URL      string `json:"url"`
	}
	up.json(t, &asset)
	if asset.Filename != "Chair.glb" {
		t.Fatalf("filename = %q", asset.Filename)
	}
	content := c.do("GET", asset.URL, nil)
	expect(t, content, 200)
	if !bytes.Equal(content.body, glb) || content.header.Get("Content-Type") != "model/gltf-binary" {
		t.Fatal("asset content mismatch")
	}

	// Save the editor document.
	save := map[string]any{"title": "Renamed", "published": false, "anchors": []any{anchor(asset.ID, "hiro"), anchor(asset.ID, "a")}}
	r := c.do("PUT", "/api/projects/"+p.ID, save)
	expect(t, r, 200)
	var saved project
	r.json(t, &saved)
	if saved.Title != "Renamed" || len(saved.Anchors) != 2 || saved.Anchors[0]["marker"] != "hiro" {
		t.Fatalf("saved = %+v", saved)
	}

	// Existing anchor IDs are preserved across saves.
	firstID := saved.Anchors[0]["id"].(string)
	keep := anchor(asset.ID, "hiro")
	keep["id"] = firstID
	r = c.do("PUT", "/api/projects/"+p.ID, map[string]any{"title": "Renamed", "anchors": []any{keep}})
	expect(t, r, 200)
	r.json(t, &saved)
	if len(saved.Anchors) != 1 || saved.Anchors[0]["id"] != firstID {
		t.Fatalf("anchor id not preserved: %+v", saved.Anchors)
	}

	// Invalid documents.
	for name, doc := range map[string]map[string]any{
		"unknown marker":   {"title": "t", "anchors": []any{anchor(asset.ID, "zzz")}},
		"duplicate marker": {"title": "t", "anchors": []any{anchor(asset.ID, "b"), anchor(asset.ID, "b")}},
		"unknown asset":    {"title": "t", "anchors": []any{anchor("nope", "b")}},
		"empty title":      {"title": "  ", "anchors": []any{}},
	} {
		if got := c.do("PUT", "/api/projects/"+p.ID, doc); got.status != 422 {
			t.Errorf("%s: status %d, body %s", name, got.status, got.body)
		}
	}
	bad := anchor(asset.ID, "c")
	bad["scale"] = map[string]float64{"x": 0, "y": 1, "z": 1}
	expect(t, c.do("PUT", "/api/projects/"+p.ID, map[string]any{"title": "t", "anchors": []any{bad}}), 422)

	// List shows counts.
	r = c.do("GET", "/api/projects", nil)
	expect(t, r, 200)
	var list []struct {
		ID          string `json:"id"`
		AssetCount  int    `json:"assetCount"`
		AnchorCount int    `json:"anchorCount"`
	}
	r.json(t, &list)
	if len(list) != 2 || list[0].ID != p.ID || list[0].AssetCount != 1 || list[0].AnchorCount != 1 {
		t.Fatalf("list = %+v", list)
	}

	// Deleting an asset removes its anchors.
	expect(t, c.do("DELETE", "/api/projects/"+p.ID+"/assets/"+asset.ID, nil), 204)
	r = c.do("GET", "/api/projects/"+p.ID, nil)
	r.json(t, &saved)
	if len(saved.Assets) != 0 || len(saved.Anchors) != 0 {
		t.Fatalf("after asset delete: %+v", saved)
	}
}

func TestPublishingAndPublicViewer(t *testing.T) {
	e := newEnv(t)
	c := e.signup("pub@example.com")
	p := c.createProject("Show")
	up := c.upload(p.ID, "m.glb", glb)
	expect(t, up, 201)
	var asset struct{ ID, URL string }
	up.json(t, &asset)
	doc := map[string]any{"title": "Show", "published": true, "anchors": []any{anchor(asset.ID, "hiro")}}

	anon := e.client()
	expect(t, anon.do("GET", "/api/public/projects/"+p.Slug, nil), 404)
	expect(t, anon.do("GET", asset.URL, nil), 404)

	// Email magic-link login verifies ownership of the address.
	expect(t, c.do("PUT", "/api/projects/"+p.ID, doc), 200)

	r := anon.do("GET", "/api/public/projects/"+p.Slug, nil)
	expect(t, r, 200)
	var pub struct {
		Title   string `json:"title"`
		Anchors []struct {
			PatternURL string `json:"patternUrl"`
			AssetURL   string `json:"assetUrl"`
		} `json:"anchors"`
	}
	r.json(t, &pub)
	if pub.Title != "Show" || len(pub.Anchors) != 1 || pub.Anchors[0].PatternURL != "/markers/hiro.patt" {
		t.Fatalf("public = %s", r.body)
	}
	if strings.Contains(string(r.body), "pub@example.com") {
		t.Fatal("public payload leaks owner email")
	}
	expect(t, anon.do("GET", pub.Anchors[0].AssetURL, nil), 200)

	// Unpublishing hides it again.
	doc["published"] = false
	expect(t, c.do("PUT", "/api/projects/"+p.ID, doc), 200)
	expect(t, anon.do("GET", "/api/public/projects/"+p.Slug, nil), 404)
}

func TestOwnershipIsolation(t *testing.T) {
	e := newEnv(t)
	alice := e.signup("alice@example.com")
	bob := e.signup("bob@example.com")

	p := alice.createProject("Alice's")
	up := alice.upload(p.ID, "a.glb", glb)
	var asset struct{ ID, URL string }
	up.json(t, &asset)

	expect(t, bob.do("GET", "/api/projects/"+p.ID, nil), 404)
	expect(t, bob.do("PUT", "/api/projects/"+p.ID, map[string]any{"title": "pwned", "anchors": []any{}}), 404)
	expect(t, bob.do("DELETE", "/api/projects/"+p.ID, nil), 404)
	expect(t, bob.upload(p.ID, "b.glb", glb), 404)
	expect(t, bob.do("DELETE", "/api/projects/"+p.ID+"/assets/"+asset.ID, nil), 404)
	expect(t, bob.do("GET", asset.URL, nil), 404)

	// Bob cannot attach Alice's asset to his own project.
	bp := bob.createProject("Bob's")
	expect(t, bob.do("PUT", "/api/projects/"+bp.ID, map[string]any{"title": "b", "anchors": []any{anchor(asset.ID, "hiro")}}), 422)

	r := bob.do("GET", "/api/projects", nil)
	var list []any
	r.json(t, &list)
	if len(list) != 1 {
		t.Fatalf("bob sees %d projects", len(list))
	}
	expect(t, alice.do("GET", "/api/projects/"+p.ID, nil), 200)
}

func TestDeleteProjectRemovesFiles(t *testing.T) {
	e := newEnv(t)
	c := e.signup("del@example.com")
	p := c.createProject("Temp")
	expect(t, c.upload(p.ID, "x.glb", glb), 201)

	dir := filepath.Join(e.blobDir, "projects", p.ID)
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Fatalf("expected 1 stored file, got %d", len(entries))
	}
	expect(t, c.do("DELETE", "/api/projects/"+p.ID, nil), 204)
	if entries, _ := os.ReadDir(dir); len(entries) != 0 {
		t.Fatalf("files left behind: %v", entries)
	}
	expect(t, c.do("GET", "/api/projects/"+p.ID, nil), 404)
}

func (c *client) putThumbnail(projectID string, body []byte) resp {
	c.e.t.Helper()
	req, _ := http.NewRequest(http.MethodPut, c.e.srv.URL+"/api/projects/"+projectID+"/thumbnail", bytes.NewReader(body))
	req.Header.Set("Content-Type", "image/png")
	return c.send(req)
}

func TestProjectThumbnail(t *testing.T) {
	e := newEnv(t)
	c := e.signup("thumb@example.com")
	p := c.createProject("Gallery")
	png := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{1}, 64)...)

	thumbURL := func() *string {
		r := c.do("GET", "/api/projects", nil)
		expect(t, r, 200)
		var list []struct {
			ThumbnailURL *string `json:"thumbnailUrl"`
		}
		r.json(t, &list)
		return list[0].ThumbnailURL
	}
	if u := thumbURL(); u != nil {
		t.Fatalf("new project has thumbnail %q", *u)
	}
	expect(t, c.do("GET", "/api/projects/"+p.ID+"/thumbnail", nil), 404)

	// Only PNGs, within the size limit.
	expect(t, c.putThumbnail(p.ID, []byte("GIF89a not a png")), 422)
	expect(t, c.putThumbnail(p.ID, append(png, make([]byte, 2<<20)...)), 413)

	r := c.putThumbnail(p.ID, png)
	expect(t, r, 200)
	var out struct {
		ThumbnailURL string `json:"thumbnailUrl"`
	}
	r.json(t, &out)
	if u := thumbURL(); u == nil || *u != out.ThumbnailURL {
		t.Fatalf("list thumbnailUrl = %v, want %q", u, out.ThumbnailURL)
	}
	got := c.do("GET", out.ThumbnailURL, nil)
	expect(t, got, 200)
	if got.header.Get("Content-Type") != "image/png" || !bytes.Equal(got.body, png) {
		t.Fatalf("thumbnail content mismatch: %s", got.header.Get("Content-Type"))
	}

	// Private to the owner.
	other := e.signup("other-thumb@example.com")
	expect(t, other.do("GET", out.ThumbnailURL, nil), 404)
	expect(t, other.putThumbnail(p.ID, png), 404)

	expect(t, c.do("DELETE", "/api/projects/"+p.ID+"/thumbnail", nil), 204)
	if u := thumbURL(); u != nil {
		t.Fatalf("thumbnail still set after delete: %q", *u)
	}
	expect(t, c.do("GET", "/api/projects/"+p.ID+"/thumbnail", nil), 404)

	// Deleting the project removes the image file too.
	expect(t, c.putThumbnail(p.ID, png), 200)
	expect(t, c.do("DELETE", "/api/projects/"+p.ID, nil), 204)
	if entries, _ := os.ReadDir(filepath.Join(e.blobDir, "projects", p.ID)); len(entries) != 0 {
		t.Fatalf("files left behind: %v", entries)
	}
}

// ---- cross-cutting ----------------------------------------------------------

func TestCrossOriginWritesBlocked(t *testing.T) {
	e := newEnv(t)
	c := e.signup("csrf@example.com")
	evil := func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }
	expect(t, c.do("POST", "/api/projects", map[string]string{"title": "x"}, evil), 403)
	crossSite := func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }
	expect(t, c.do("POST", "/api/projects", map[string]string{"title": "x"}, crossSite), 403)
	trusted := func(r *http.Request) { r.Header.Set("Origin", "http://app.test") }
	expect(t, c.do("POST", "/api/projects", map[string]string{"title": "x"}, trusted), 201)
	// Reads are unaffected.
	expect(t, c.do("GET", "/api/projects", nil, evil), 200)
}

func TestMiscEndpoints(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	expect(t, c.do("GET", "/api/healthz", nil), 200)

	r := c.do("GET", "/api/markers", nil)
	expect(t, r, 200)
	var markers []struct{ ID, PatternURL string }
	r.json(t, &markers)
	if len(markers) == 0 || markers[0].ID != "hiro" {
		t.Fatalf("markers = %+v", markers)
	}

	r = c.do("GET", "/api/nope", nil)
	expect(t, r, 404)
	if r.errorCode(t) != "not_found" {
		t.Fatal("unknown routes should return the JSON error envelope")
	}
	// Wrong methods also get the JSON envelope (the /api/ catch-all wins over 405).
	expect(t, c.do("DELETE", "/api/markers", nil), 404)
}

func TestInvalidSessionCookieIsCleared(t *testing.T) {
	e := newEnv(t)
	c := e.client()
	u, _ := url.Parse(e.srv.URL)
	c.http.Jar.SetCookies(u, []*http.Cookie{{Name: "reflect_session", Value: "garbage"}})
	r := c.do("GET", "/api/auth/me", nil)
	expect(t, r, 401)
	if !strings.Contains(r.header.Get("Set-Cookie"), "Max-Age=0") {
		t.Fatalf("expected cookie to be cleared, got %q", r.header.Get("Set-Cookie"))
	}
}

// glbOfSize is a valid-looking .glb padded to n bytes.
func glbOfSize(n int) []byte {
	return append([]byte("glTF\x02\x00\x00\x00"), bytes.Repeat([]byte{0}, n-8)...)
}

func (c *client) usage() map[string]int64 {
	c.e.t.Helper()
	r := c.do("GET", "/api/usage", nil)
	expect(c.e.t, r, 200)
	var u map[string]int64
	r.json(c.e.t, &u)
	return u
}

func TestProjectLimitPerAccount(t *testing.T) {
	e := newEnv(t)
	c := e.signup("limit@example.com")
	var ids []string
	for i := range 3 {
		ids = append(ids, c.createProject(fmt.Sprintf("P%d", i)).ID)
	}
	r := c.do("POST", "/api/projects", map[string]string{"title": "one too many"})
	expect(t, r, 422)
	if r.errorCode(t) != "validation" {
		t.Fatalf("code = %s", r.errorCode(t))
	}
	// Another account is unaffected, and deleting frees a slot.
	e.signup("other@example.com").createProject("Theirs")
	expect(t, c.do("DELETE", "/api/projects/"+ids[0], nil), 204)
	c.createProject("Fits again")
	if u := c.usage(); u["projects"] != 3 || u["maxProjects"] != 3 {
		t.Fatalf("usage = %v", u)
	}
}

func TestModelLimitPerProject(t *testing.T) {
	e := newEnv(t)
	c := e.signup("models@example.com")
	p := c.createProject("Full")
	for range 4 {
		expect(t, c.upload(p.ID, "m.glb", glb), 201)
	}
	expect(t, c.upload(p.ID, "m.glb", glb), 422)
}

func TestStorageQuotaPerAccount(t *testing.T) {
	e := newEnv(t)
	c := e.signup("quota@example.com")
	p1 := c.createProject("A")
	p2 := c.createProject("B")
	// The 3 KiB quota is shared by all of the account's projects.
	expect(t, c.upload(p1.ID, "a.glb", glbOfSize(1000)), 201)
	expect(t, c.upload(p1.ID, "b.glb", glbOfSize(1000)), 201)
	expect(t, c.upload(p2.ID, "c.glb", glbOfSize(1000)), 201)
	// 72 bytes left: a file within the per-file limit is refused as over quota, not "too large".
	r := c.upload(p2.ID, "d.glb", glbOfSize(500))
	expect(t, r, 422)
	if r.errorCode(t) != "validation" {
		t.Fatalf("code = %s", r.errorCode(t))
	}
	if u := c.usage(); u["storageBytes"] != 3000 || u["maxStorageBytes"] != 3*1024 || u["maxUploadBytes"] != 1024 {
		t.Fatalf("usage = %v", u)
	}
	// The refused upload left no file behind.
	if entries, _ := os.ReadDir(filepath.Join(e.blobDir, "projects", p2.ID)); len(entries) != 1 {
		t.Fatalf("expected 1 stored file in p2, got %d", len(entries))
	}
	// A small file still fits in what is left, and deleting a project frees space.
	expect(t, c.upload(p2.ID, "tiny.glb", glbOfSize(50)), 201)
	expect(t, c.do("DELETE", "/api/projects/"+p1.ID, nil), 204)
	expect(t, c.upload(p2.ID, "d.glb", glbOfSize(500)), 201)
	if u := c.usage(); u["storageBytes"] != 1550 {
		t.Fatalf("storage after delete = %d", u["storageBytes"])
	}
}
