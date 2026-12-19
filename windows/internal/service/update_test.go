package service

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

type fakeRelease struct {
	srv       *httptest.Server
	latest    []byte
	setup     []byte
	setupHits int
}

func signManifest(t *testing.T, priv ed25519.PrivateKey, m Manifest) []byte {
	payload, _ := json.Marshal(m)
	b, _ := json.Marshal(map[string]any{"format": 1, "payload": base64.StdEncoding.EncodeToString(payload), "sig": base64.StdEncoding.EncodeToString(ed25519.Sign(priv, payload))})
	return b
}

func newRelease(t *testing.T, priv ed25519.PrivateKey, version string, setup []byte, tamper bool) *fakeRelease {
	f := &fakeRelease{setup: setup}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/releases/latest/download/latest.json": // GitHub-style redirect to the asset of the latest release
			http.Redirect(w, r, "/download/v"+version+"/latest.json", http.StatusFound)
		case "/download/v" + version + "/latest.json":
			w.Write(f.latest)
		case "/download/v" + version + "/PoE2-Crafting-Lab-Setup.exe":
			f.setupHits++
			if tamper {
				w.Write(append([]byte("X"), f.setup[1:]...))
				return
			}
			w.Write(f.setup)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(f.srv.Close)
	sum := sha256.Sum256(setup)
	f.latest = signManifest(t, priv, Manifest{App: AppID, Version: version, Published: "2026-12-19T13:00:00Z",
		Setup: Asset{Name: "PoE2-Crafting-Lab-Setup.exe", URL: f.srv.URL + "/download/v" + version + "/PoE2-Crafting-Lab-Setup.exe", Size: int64(len(setup)), SHA256: hex.EncodeToString(sum[:])},
		Notes: map[string]string{"uk": "нове", "en": "new"}})
	return f
}

func newUpdService(t *testing.T, pub ed25519.PublicKey, rel *fakeRelease, installed bool, ran *[]string) *Service {
	cfg := Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.4.0", UpdateURL: rel.srv.URL + "/releases/latest/download/latest.json",
		UpdateKey: pub, UpdateAllowHTTP: true, Installed: installed}
	cfg.RunInstaller = func(path string, args ...string) error {
		b, _ := os.ReadFile(path)
		*ran = append(*ran, string(b)+"|"+strings.Join(args, " "))
		return nil
	}
	return New(cfg)
}

func apiCall(t *testing.T, s *Service, method, path, body string) map[string]any {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("X-PCL-Token", s.Token())
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if out == nil {
		out = map[string]any{"_code": float64(rec.Code)}
	}
	out["_code"] = float64(rec.Code)
	return out
}

func TestUpdateCheckAndInstallVerified(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	rel := newRelease(t, priv, "5.5.0", []byte("MZ-new-setup"), false)
	var ran []string
	s := newUpdService(t, pub, rel, true, &ran)
	out := apiCall(t, s, "GET", "/api/update/check", "")
	info := out["info"].(map[string]any)
	if out["ok"] != true || info["newer"] != true || info["latest"] != "5.5.0" || info["canAuto"] != true {
		t.Fatalf("check: %v", out)
	}
	out = apiCall(t, s, "POST", "/api/update/install", "")
	if out["ok"] != true || len(ran) != 1 || ran[0] != "MZ-new-setup|/silent /update" {
		t.Fatalf("install: %v ran %v", out, ran)
	}
}

func TestUpdateRejectsWrongKeyAndTamperedFile(t *testing.T) {
	pub, _, _ := ed25519.GenerateKey(rand.Reader)
	_, other, _ := ed25519.GenerateKey(rand.Reader)
	rel := newRelease(t, other, "5.5.0", []byte("MZ-evil"), false)
	var ran []string
	s := newUpdService(t, pub, rel, true, &ran)
	out := apiCall(t, s, "GET", "/api/update/check", "")
	if out["ok"] != false || !strings.Contains(out["error"].(string), "signature") {
		t.Fatalf("wrong key accepted: %v", out)
	}
	if out = apiCall(t, s, "POST", "/api/update/install", ""); out["ok"] != false || len(ran) != 0 || rel.setupHits != 0 {
		t.Fatalf("install with a bad signature: %v", out)
	}
	pub2, priv2, _ := ed25519.GenerateKey(rand.Reader)
	rel2 := newRelease(t, priv2, "5.5.0", []byte("MZ-good"), true)
	s2 := newUpdService(t, pub2, rel2, true, &ran)
	out = apiCall(t, s2, "POST", "/api/update/install", "")
	if out["ok"] != false || !strings.Contains(out["error"].(string), "SHA-256") || len(ran) != 0 {
		t.Fatalf("tampered setup installed: %v", out)
	}
}

func TestUpdateSameVersionAndPortable(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	var ran []string
	same := newUpdService(t, pub, newRelease(t, priv, "5.4.0", []byte("MZ"), false), true, &ran)
	if out := apiCall(t, same, "GET", "/api/update/check", ""); out["info"].(map[string]any)["newer"] != false {
		t.Fatalf("same version reported as newer: %v", out)
	}
	if out := apiCall(t, same, "POST", "/api/update/install", ""); out["ok"] != false {
		t.Fatal("installed the same version")
	}
	port := newUpdService(t, pub, newRelease(t, priv, "5.6.0", []byte("MZ"), false), false, &ran)
	out := apiCall(t, port, "GET", "/api/update/check", "")
	if info := out["info"].(map[string]any); info["newer"] != true || info["canAuto"] != false || !strings.Contains(info["page"].(string), "releases") {
		t.Fatalf("portable: %v", out)
	}
	if out := apiCall(t, port, "POST", "/api/update/install", ""); out["ok"] != false || len(ran) != 0 {
		t.Fatal("portable copy must not run the installer")
	}
}

func TestUpdateNoReleaseYet(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	var ran []string
	s := newUpdService(t, nil, &fakeRelease{srv: srv}, true, &ran)
	out := apiCall(t, s, "GET", "/api/update/check", "")
	if out["ok"] != false || !strings.Contains(out["error"].(string), "no published release") {
		t.Fatalf("%v", out)
	}
}

func TestUpdateRedirectToForeignHostRefused(t *testing.T) {
	evil := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("{}")) }))
	defer evil.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, strings.Replace(evil.URL, "127.0.0.1", "localhost", 1)+"/latest.json", http.StatusFound)
	}))
	defer srv.Close()
	var ran []string
	s := newUpdService(t, nil, &fakeRelease{srv: srv}, true, &ran)
	out := apiCall(t, s, "GET", "/api/update/check", "")
	if out["ok"] != false || !strings.Contains(out["error"].(string), "unexpected host") {
		t.Fatalf("%v", out)
	}
}

func TestCompareVersions(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{{"5.4.0", "5.3.1", 1}, {"v5.4.0", "5.4.0.0", 0}, {"5.10.0", "5.9.9", 1}, {"5.4.0", "6.0.0", -1}} {
		if got, ok := CompareVersions(c.a, c.b); !ok || got != c.want {
			t.Fatalf("%s vs %s = %d", c.a, c.b, got)
		}
	}
	if _, ok := CompareVersions("dev", "5.4.0"); ok {
		t.Fatal("dev parsed")
	}
	if UpdatePublicKey() == nil {
		t.Fatal("built-in release key missing")
	}
}

func TestOpenExternal(t *testing.T) {
	var opened []string
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.4.0", OpenURL: func(u string) error { opened = append(opened, u); return nil }})
	if out := apiCall(t, s, "POST", "/api/open", `{"url":"https://www.pathofexile.com/trade2/search/poe2/Standard/abc"}`); out["_code"] != float64(204) {
		t.Fatalf("open: %v", out)
	}
	for _, bad := range []string{`{"url":"file:///C:/Windows/system32/calc.exe"}`, `{"url":"javascript:alert(1)"}`, `{"url":"https://a b"}`, `{"url":"cmd.exe"}`, `{"url":"https://user:pw@x.com/"}`} {
		if out := apiCall(t, s, "POST", "/api/open", bad); out["_code"] != float64(400) {
			t.Fatalf("%s → %v", bad, out)
		}
	}
	if len(opened) != 1 {
		t.Fatalf("opened %v", opened)
	}
	none := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.4.0"})
	if out := apiCall(t, none, "POST", "/api/open", `{"url":"https://x.com/"}`); out["_code"] != float64(501) {
		t.Fatalf("no opener: %v", out)
	}
}

func TestSettingsUpdateURL(t *testing.T) {
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.4.0"})
	if out := apiCall(t, s, "POST", "/api/settings", `{"updateURL":"http://evil/latest.json"}`); out["_code"] != float64(400) {
		t.Fatalf("http channel accepted: %v", out)
	}
	if out := apiCall(t, s, "POST", "/api/settings", `{"updateURL":"https://example.org/pcl/latest.json"}`); out["_code"] != float64(200) || s.updateURL() != "https://example.org/pcl/latest.json" {
		t.Fatalf("custom channel: %v", out)
	}
	_ = time.Now
}

func TestOverlayAndLastClip(t *testing.T) {
	now := time.Date(2026, 12, 19, 18, 0, 0, 0, time.UTC)
	shown := 0
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.6.0", Now: func() time.Time { return now },
		ShowOverlay: func() error { shown++; return nil }})
	if out := apiCall(t, s, "GET", "/api/clip/last", ""); out["event"] != nil {
		t.Fatalf("no item yet: %v", out)
	}
	s.PushClip("Item Class: Rings\nRarity: Rare\nX\nY\n--------\n+10 to maximum Life", nil)
	s.PushClip("not an item", nil) // a later non-item does not replace the last item
	out := apiCall(t, s, "GET", "/api/clip/last", "")
	ev, _ := out["event"].(map[string]any)
	if ev == nil || ev["status"] != "item" || !strings.Contains(ev["text"].(string), "Item Class: Rings") {
		t.Fatalf("last item: %v", out)
	}
	if again := apiCall(t, s, "GET", "/api/clip/last", ""); again["event"] == nil {
		t.Fatal("reading the last item must not consume it")
	}
	now = now.Add(11 * time.Minute)
	if old := apiCall(t, s, "GET", "/api/clip/last", ""); old["event"] != nil {
		t.Fatal("items older than 10 minutes are not offered")
	}
	if out := apiCall(t, s, "POST", "/api/overlay", ""); out["_code"] != float64(204) || shown != 1 {
		t.Fatalf("overlay: %v shown %d", out, shown)
	}
	none := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.6.0"})
	if out := apiCall(t, none, "POST", "/api/overlay", ""); out["_code"] != float64(501) {
		t.Fatalf("no window helper: %v", out)
	}
	if out := apiCall(t, s, "POST", "/api/settings", `{"overlay":true}`); out["_code"] != float64(200) || !s.Settings().Overlay {
		t.Fatalf("overlay setting: %v", out)
	}
}
