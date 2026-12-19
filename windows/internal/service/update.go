package service

// Self-update through GitHub Releases (5.4.0) and opening links in the system's default browser.
//
// Update channel: https://github.com/<owner>/<repo>/releases/latest/download/latest.json — GitHub redirects this address
// to the latest.json asset of the newest (non-pre-release) release. latest.json is SIGNED:
//
//	{"format":1,"payload":"<base64 of the manifest JSON>","sig":"<base64 Ed25519 signature of the payload bytes>"}
//
// The manifest names the app, the version and the Setup.exe asset (URL, size, SHA-256). The service accepts an update
// only when the signature verifies with the public key built into this program (UpdatePublicKey) — the private key never
// ships with the app — and installs only a file whose size and SHA-256 match the signed manifest. Downloads follow
// redirects only to github.com / *.githubusercontent.com (or the host of a custom channel) over HTTPS.

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// DefaultUpdateURL is the release channel of the published app.
const DefaultUpdateURL = "https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/latest.json"

// DefaultReleasesPage is shown for manual downloads (portable copy, failures).
const DefaultReleasesPage = "https://github.com/2klight/POE2-Crafting-Lab/releases/latest"

// Manifest is the signed payload of latest.json.
type Manifest struct {
	App       string            `json:"app"`
	Version   string            `json:"version"`
	Published string            `json:"published"`
	Setup     Asset             `json:"setup"`
	Portable  *Asset            `json:"portable,omitempty"`
	Notes     map[string]string `json:"notes,omitempty"`
}

// Asset is one downloadable file of a release.
type Asset struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type signedFile struct {
	Format  int    `json:"format"`
	Payload string `json:"payload"`
	Sig     string `json:"sig"`
}

type updateState struct {
	mu       sync.Mutex
	checked  time.Time
	manifest *Manifest
	err      error
	busy     bool
}

// UpdateInfo is what /api/update/check returns.
type UpdateInfo struct {
	Current   string            `json:"current"`
	Latest    string            `json:"latest,omitempty"`
	Newer     bool              `json:"newer"`
	Published string            `json:"published,omitempty"`
	Size      int64             `json:"size,omitempty"`
	Notes     map[string]string `json:"notes,omitempty"`
	Installed bool              `json:"installed"`
	CanAuto   bool              `json:"canAuto"`
	Page      string            `json:"page"`
	Channel   string            `json:"channel"`
	CheckedAt string            `json:"checkedAt,omitempty"`
}

var (
	semverRe   = regexp.MustCompile(`^v?(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$`)
	sha256Re   = regexp.MustCompile(`^[a-f0-9]{64}$`)
	assetName  = regexp.MustCompile(`^[A-Za-z0-9._-]{1,100}\.exe$`)
	ghHostRe   = regexp.MustCompile(`(^|\.)githubusercontent\.com$`)
	maxSetupSz = int64(300 << 20)
)

// CompareVersions returns -1, 0 or 1 for a < b, a == b, a > b ("5.4.0", "v5.4.0", "5.4.0.0"); unparsable → 0 and false.
func CompareVersions(a, b string) (int, bool) {
	pa, pb := semverRe.FindStringSubmatch(strings.TrimSpace(a)), semverRe.FindStringSubmatch(strings.TrimSpace(b))
	if pa == nil || pb == nil {
		return 0, false
	}
	for i := 1; i <= 4; i++ {
		x, _ := strconv.Atoi(pa[i])
		y, _ := strconv.Atoi(pb[i])
		if x != y {
			if x < y {
				return -1, true
			}
			return 1, true
		}
	}
	return 0, true
}

// VerifyManifest checks the signature of latest.json and the manifest's fields.
func VerifyManifest(raw []byte, pub ed25519.PublicKey) (*Manifest, error) {
	return verifyManifest(raw, pub, false)
}

func verifyManifest(raw []byte, pub ed25519.PublicKey, allowHTTP bool) (*Manifest, error) {
	var sf signedFile
	if err := json.Unmarshal(raw, &sf); err != nil || sf.Format != 1 || sf.Payload == "" || sf.Sig == "" {
		return nil, errors.New("latest.json: unknown format")
	}
	payload, err := base64.StdEncoding.DecodeString(sf.Payload)
	if err != nil {
		return nil, errors.New("latest.json: bad payload encoding")
	}
	sig, err := base64.StdEncoding.DecodeString(sf.Sig)
	if err != nil || len(sig) != ed25519.SignatureSize {
		return nil, errors.New("latest.json: bad signature encoding")
	}
	if len(pub) != ed25519.PublicKeySize || !ed25519.Verify(pub, payload, sig) {
		return nil, errors.New("latest.json: signature does not match this program's release key")
	}
	var m Manifest
	if err := json.Unmarshal(payload, &m); err != nil {
		return nil, errors.New("latest.json: bad manifest")
	}
	if m.App != AppID {
		return nil, errors.New("latest.json: manifest of another app")
	}
	if _, ok := CompareVersions(m.Version, "0.0.0"); !ok {
		return nil, errors.New("latest.json: bad version")
	}
	for _, a := range []*Asset{&m.Setup, m.Portable} {
		if a == nil {
			continue
		}
		u, err := url.Parse(a.URL)
		if err != nil || (u.Scheme != "https" && !(allowHTTP && u.Scheme == "http")) || !assetName.MatchString(a.Name) || !sha256Re.MatchString(a.SHA256) || a.Size <= 0 || a.Size > maxSetupSz {
			return nil, errors.New("latest.json: bad asset " + a.Name)
		}
	}
	return &m, nil
}

func (s *Service) updateURL() string {
	if u := strings.TrimSpace(s.Settings().UpdateURL); u != "" {
		return u
	}
	return s.cfg.UpdateURL
}

// allowedHost: github.com and its download hosts, or the host of a custom channel.
func (s *Service) allowedHost(h string) bool {
	h = strings.ToLower(h)
	if h == "github.com" || ghHostRe.MatchString(h) {
		return true
	}
	if cu, err := url.Parse(s.updateURL()); err == nil && strings.EqualFold(cu.Hostname(), h) {
		return true
	}
	return false
}

func (s *Service) updateClient() *http.Client {
	cl := *s.cfg.Client
	cl.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) > 5 {
			return errors.New("too many redirects")
		}
		if req.URL.Scheme != "https" && !s.cfg.UpdateAllowHTTP {
			return errors.New("redirect to a non-HTTPS address refused")
		}
		if !s.allowedHost(req.URL.Hostname()) {
			return errors.New("redirect to an unexpected host refused: " + req.URL.Hostname())
		}
		return nil
	}
	return &cl
}

func (s *Service) getUpdate(u string) (*http.Response, error) {
	pu, err := url.Parse(u)
	if err != nil || (pu.Scheme != "https" && !s.cfg.UpdateAllowHTTP) {
		return nil, errors.New("update address must be https")
	}
	if !s.allowedHost(pu.Hostname()) {
		return nil, errors.New("unexpected host " + pu.Hostname())
	}
	req, _ := http.NewRequest(http.MethodGet, u, nil)
	req.Header.Set("User-Agent", s.cfg.UserAgent)
	resp, err := s.updateClient().Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		if resp.StatusCode == http.StatusNotFound {
			return nil, errors.New("no published release yet (HTTP 404)")
		}
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return resp, nil
}

// CheckUpdate fetches and verifies latest.json (cached for 30 minutes unless force).
func (s *Service) CheckUpdate(force bool) (UpdateInfo, error) {
	info := UpdateInfo{Current: s.cfg.Version, Installed: s.cfg.Installed, CanAuto: s.cfg.Installed && s.cfg.RunInstaller != nil, Page: s.cfg.ReleasesPage, Channel: s.updateURL()}
	st := &s.upd
	st.mu.Lock()
	defer st.mu.Unlock()
	if force || st.checked.IsZero() || s.cfg.Now().Sub(st.checked) > 30*time.Minute {
		st.checked = s.cfg.Now()
		st.manifest, st.err = nil, nil
		resp, err := s.getUpdate(s.updateURL())
		if err == nil {
			b, rerr := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
			resp.Body.Close()
			if rerr != nil {
				err = rerr
			} else {
				st.manifest, err = verifyManifest(b, ed25519.PublicKey(s.cfg.UpdateKey), s.cfg.UpdateAllowHTTP)
			}
		}
		st.err = err
	}
	info.CheckedAt = st.checked.UTC().Format(time.RFC3339)
	if st.err != nil {
		return info, st.err
	}
	m := st.manifest
	info.Latest, info.Published, info.Size, info.Notes = m.Version, m.Published, m.Setup.Size, m.Notes
	if c, ok := CompareVersions(m.Version, s.cfg.Version); ok && c > 0 {
		info.Newer = true
	}
	return info, nil
}

// InstallUpdate downloads the signed Setup.exe, verifies size + SHA-256 and starts it with /silent /update.
func (s *Service) InstallUpdate() (UpdateInfo, error) {
	info, err := s.CheckUpdate(true)
	if err != nil {
		return info, err
	}
	if !info.Newer {
		return info, errors.New("already up to date")
	}
	if !info.CanAuto {
		return info, errors.New("automatic update works for the installed app only")
	}
	st := &s.upd
	st.mu.Lock()
	if st.busy {
		st.mu.Unlock()
		return info, errors.New("an update is already being installed")
	}
	st.busy = true
	m := st.manifest
	st.mu.Unlock()
	defer func() { st.mu.Lock(); st.busy = false; st.mu.Unlock() }()

	resp, err := s.getUpdate(m.Setup.URL)
	if err != nil {
		return info, fmt.Errorf("download: %w", err)
	}
	defer resp.Body.Close()
	dir := filepath.Join(s.cfg.DataRoot, "updates")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return info, err
	}
	if list, _ := os.ReadDir(dir); list != nil { // keep the folder small: only this download
		for _, e := range list {
			_ = os.Remove(filepath.Join(dir, e.Name()))
		}
	}
	tmp := filepath.Join(dir, m.Setup.Name+".part")
	f, err := os.Create(tmp)
	if err != nil {
		return info, err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(resp.Body, m.Setup.Size+1))
	f.Close()
	if err != nil {
		os.Remove(tmp)
		return info, fmt.Errorf("download: %w", err)
	}
	if n != m.Setup.Size || hex.EncodeToString(h.Sum(nil)) != m.Setup.SHA256 {
		os.Remove(tmp)
		return info, errors.New("downloaded file does not match the signed release (size / SHA-256) — not installed")
	}
	exe := filepath.Join(dir, fmt.Sprintf("PoE2-Crafting-Lab-Setup-%s.exe", m.Version))
	if err := os.Rename(tmp, exe); err != nil {
		return info, err
	}
	if err := s.cfg.RunInstaller(exe, "/silent", "/update"); err != nil {
		return info, fmt.Errorf("start installer: %w", err)
	}
	return info, nil
}

// ------------------------------------------------------------------ open links in the default browser

var urlCtl = regexp.MustCompile(`[\x00-\x1f\x7f"<>\s]`)

// OpenExternal opens an http(s) address with the system's default browser (Windows: ShellExecute).
func (s *Service) OpenExternal(raw string) error {
	if s.cfg.OpenURL == nil {
		return errors.New("not available")
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || len(raw) > 8192 || urlCtl.MatchString(raw) || u.User != nil {
		return errors.New("bad url")
	}
	return s.cfg.OpenURL(u.String())
}

func (s *Service) handleOpen(w http.ResponseWriter, r *http.Request) {
	var req struct {
		URL string `json:"url"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&req) != nil {
		writeJSON(w, 400, map[string]string{"error": "bad request"})
		return
	}
	if err := s.OpenExternal(req.URL); err != nil {
		code := 400
		if err.Error() == "not available" {
			code = 501
		}
		writeJSON(w, code, map[string]string{"error": err.Error()})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Service) handleUpdate(w http.ResponseWriter, r *http.Request, install bool) {
	var info UpdateInfo
	var err error
	if install {
		info, err = s.InstallUpdate()
	} else {
		info, err = s.CheckUpdate(r.URL.Query().Get("force") == "1")
	}
	if err != nil {
		writeJSON(w, 200, map[string]any{"ok": false, "error": err.Error(), "info": info})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "info": info, "installing": install})
}
