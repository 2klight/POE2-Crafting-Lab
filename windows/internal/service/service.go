// Package service is the small local backend of the desktop app. It serves the app page on 127.0.0.1 and acts as a
// caching proxy for the two public data sources the app uses:
//
//   - poe.ninja PoE2 economy endpoints documented at https://poe.ninja/docs/api
//     (/poe2/api/economy/leagues and /poe2/api/economy/exchange/current/overview) — prices;
//   - the RePoE PoE2 static export on GitHub Pages (https://repoe-fork.github.io/poe2/) — game data updates;
//   - the official PoE 2 trade site (price check of a finished item, user action only) — see trade.go.
//
// It sends a descriptive User-Agent, uses conditional requests (ETag / Last-Modified), never asks upstream for the
// same URL more often than a minimum interval, spaces requests to each host, and serves the last good copy marked
// stale when upstream is unreachable. It also keeps the activated game-data snapshots (staging → active → previous
// for rollback). Nothing here is Windows-specific, so it is tested on any OS (service_test.go).
package service

import (
	"bytes"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// AppID identifies this service on /api/health (a second launcher reuses a running instance).
const AppID = "poe2-crafting-lab"

// NinjaTypes are the exchange overview types the docs list for PoE 2.
var NinjaTypes = map[string]bool{"Currency": true, "Fragments": true, "Abyss": true, "UncutGems": true, "LineageSupportGems": true, "Essences": true,
	"SoulCores": true, "Idols": true, "Runes": true, "Ritual": true, "Expedition": true, "Delirium": true, "Breach": true, "Verisium": true, "Forgemarks": true}

// RepoeFiles are the only RePoE files the app may request.
var RepoeFiles = map[string]bool{"index.json": true, "base_items.json": true, "mods.json": true, "mods_by_base.json": true, "item_classes.json": true,
	"augments.json": true, "tags.json": true, "tag_details.json": true, "stats_by_file.json": true, "cost_types.json": true}

// Config of one service instance.
type Config struct {
	DataRoot     string // %LOCALAPPDATA%\PoE2 Crafting Lab (cache\, db\ live here)
	Page         []byte // the app page (index.html)
	Version      string
	Build        string
	NinjaBase    string        // default https://poe.ninja
	RepoeBase    string        // default https://repoe-fork.github.io/poe2/
	TradeBase    string        // default https://www.pathofexile.com (official PoE 2 trade site; price check)
	TradeGap     time.Duration // minimum spacing of trade requests (default 2 s)
	TradeDataTTL time.Duration // trade stat / league lists (default 24 h)
	// Updates (update.go) and links
	UpdateURL       string                                  // signed latest.json (default DefaultUpdateURL)
	UpdateKey       []byte                                  // Ed25519 public key (default UpdatePublicKey())
	UpdateAllowHTTP bool                                    // tests only
	ReleasesPage    string                                  // manual download page (default DefaultReleasesPage)
	Installed       bool                                    // running from the per-user install folder (Setup can update it)
	RunInstaller    func(path string, args ...string) error // Windows: start the downloaded Setup.exe
	OpenURL         func(u string) error                    // Windows: ShellExecute → the default browser
	ShowOverlay     func() error                            // Windows: open / raise the compact window on top of the game
	HideOverlay     func() error                            // Windows: hide the compact window (its ✕) until the next item
	ReadClipboard   func() (string, error)                  // Windows: the clipboard text, for the page's "Paste" button (no browser permission question)
	UserAgent       string                                  // default "PoE2CraftingLab/<version> (+desktop app; local cache)"; contact from config.json
	Client          *http.Client
	Now             func() time.Time
	PriceTTL        time.Duration // minimum interval between upstream requests for one price URL (default 10 min)
	LeagueTTL       time.Duration // for the league list (default 6 h)
	RepoeTTL        time.Duration // for RePoE files (default 1 h)
	HostGap         time.Duration // minimum spacing of requests to one upstream host (default 1 s)
	OwnerHash       string        // SHA-256 of the owner key (default DefaultOwnerHash; owner.go)
	Token           string        // per-run secret that the page sends in X-PCL-Token (generated when empty)
	MaxStage        int64         // maximum size of a staged snapshot (default 64 MB)
	OnActivity      func()        // called on every request from the page (idle shutdown)
	TestHooks       bool          // pcl-server only: POST /api/test/hotkey simulates a hotkey press (browser tests)
}

// Service is the HTTP handler.
type Service struct {
	cfg      Config
	mu       sync.Mutex
	hostLock map[string]*hostGate
	inflight map[string]*sync.Mutex
	dbMu     sync.Mutex
	addr     string
	quit     func()
	hk       hotkeyState
	clip     clipHub
	trade    tradeState
	upd      updateState
}

type hostGate struct {
	mu   sync.Mutex
	last time.Time
}

// LocalConfig is the optional user-editable %LOCALAPPDATA%\PoE2 Crafting Lab\config.json.
type LocalConfig struct {
	Contact   string `json:"contact"`   // put into the User-Agent, as poe.ninja asks
	NinjaBase string `json:"ninjaBase"` // e.g. a shared caching server that mirrors the documented paths
}

// ReadLocalConfig reads config.json (missing file = defaults).
func ReadLocalConfig(root string) LocalConfig {
	var c LocalConfig
	if b, err := os.ReadFile(filepath.Join(root, "config.json")); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	return c
}

// New prepares a service with defaults filled in.
func New(cfg Config) *Service {
	if cfg.NinjaBase == "" {
		cfg.NinjaBase = "https://poe.ninja"
	}
	if cfg.RepoeBase == "" {
		cfg.RepoeBase = "https://repoe-fork.github.io/poe2/"
	}
	if !strings.HasSuffix(cfg.RepoeBase, "/") {
		cfg.RepoeBase += "/"
	}
	cfg.NinjaBase = strings.TrimRight(cfg.NinjaBase, "/")
	if cfg.UpdateURL == "" {
		cfg.UpdateURL = DefaultUpdateURL
	}
	if cfg.UpdateKey == nil {
		cfg.UpdateKey = []byte(UpdatePublicKey())
	}
	if cfg.OwnerHash == "" {
		cfg.OwnerHash = DefaultOwnerHash
	}
	if cfg.ReleasesPage == "" {
		cfg.ReleasesPage = DefaultReleasesPage
	}
	if cfg.TradeBase == "" {
		cfg.TradeBase = "https://www.pathofexile.com"
	}
	if cfg.TradeGap == 0 {
		cfg.TradeGap = 2 * time.Second
	}
	if cfg.TradeDataTTL == 0 {
		cfg.TradeDataTTL = 24 * time.Hour
	}
	if cfg.UserAgent == "" {
		cfg.UserAgent = "PoE2CraftingLab/" + cfg.Version + " (+desktop app; local cache; one request per URL per 10 min)"
	}
	if cfg.Client == nil {
		cfg.Client = &http.Client{Timeout: 60 * time.Second}
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	if cfg.PriceTTL == 0 {
		cfg.PriceTTL = 10 * time.Minute
	}
	if cfg.LeagueTTL == 0 {
		cfg.LeagueTTL = 6 * time.Hour
	}
	if cfg.RepoeTTL == 0 {
		cfg.RepoeTTL = time.Hour
	}
	if cfg.HostGap == 0 {
		cfg.HostGap = time.Second
	}
	if cfg.MaxStage == 0 {
		cfg.MaxStage = 64 << 20
	}
	if cfg.Token == "" {
		b := make([]byte, 16)
		_, _ = rand.Read(b)
		cfg.Token = hex.EncodeToString(b)
	}
	return &Service{cfg: cfg, hostLock: map[string]*hostGate{}, inflight: map[string]*sync.Mutex{}}
}

// Token returns the per-run secret (tests).
func (s *Service) Token() string { return s.cfg.Token }

// SetAddr records host:port so the Host header can be checked (DNS-rebinding protection).
func (s *Service) SetAddr(addr string) { s.addr = addr }

// ------------------------------------------------------------------ HTTP

func (s *Service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !s.hostOK(r.Host) {
		http.Error(w, "forbidden host", http.StatusForbidden)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if s.cfg.OnActivity != nil {
		s.cfg.OnActivity()
	}
	switch {
	case r.URL.Path == "/" || r.URL.Path == "/index.html":
		s.page(w)
		return
	case r.URL.Path == "/data-active.js":
		s.activeScript(w)
		return
	case r.URL.Path == "/api/health":
		writeJSON(w, 200, map[string]string{"app": AppID, "version": s.cfg.Version, "build": s.cfg.Build})
		return
	case r.URL.Path == "/api/events" && r.Method == http.MethodGet:
		// EventSource cannot send headers: the per-run token comes in the query here.
		if r.URL.Query().Get("token") != s.cfg.Token {
			http.Error(w, "missing token", http.StatusForbidden)
			return
		}
		s.events(w, r)
		return
	}
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		http.NotFound(w, r)
		return
	}
	// Every other API call must come from the page this process served (other sites cannot read the token).
	if r.Header.Get("X-PCL-Token") != s.cfg.Token {
		http.Error(w, "missing token", http.StatusForbidden)
		return
	}
	switch {
	case r.URL.Path == "/api/ping":
		w.WriteHeader(http.StatusNoContent)
	case r.URL.Path == "/api/quit" && r.Method == http.MethodPost: // used by the uninstaller / updater (token from run.json)
		w.WriteHeader(http.StatusNoContent)
		if s.quit != nil {
			go s.quit()
		}
	case r.URL.Path == "/api/ninja/leagues" && r.Method == http.MethodGet:
		s.proxy(w, s.cfg.NinjaBase+"/poe2/api/economy/leagues", s.cfg.LeagueTTL, "poe.ninja")
	case r.URL.Path == "/api/ninja/overview" && r.Method == http.MethodGet:
		league, typ := r.URL.Query().Get("league"), r.URL.Query().Get("type")
		if !NinjaTypes[typ] || league == "" || len(league) > 80 || strings.ContainsAny(league, "\r\n") {
			http.Error(w, "bad league or type", http.StatusBadRequest)
			return
		}
		q := url.Values{"league": {league}, "type": {typ}}
		s.proxy(w, s.cfg.NinjaBase+"/poe2/api/economy/exchange/current/overview?"+q.Encode(), s.cfg.PriceTTL, "poe.ninja")
	case r.URL.Path == "/api/open" && r.Method == http.MethodPost:
		s.handleOpen(w, r)
	case r.URL.Path == "/api/update/check" && r.Method == http.MethodGet:
		s.handleUpdate(w, r, false)
	case r.URL.Path == "/api/update/install" && r.Method == http.MethodPost:
		s.handleUpdate(w, r, true)
	case r.URL.Path == "/api/trade/stats" && r.Method == http.MethodGet:
		s.proxy(w, s.tradeBase()+"/api/trade2/data/stats", s.cfg.TradeDataTTL, "pathofexile.com trade")
	case r.URL.Path == "/api/trade/static" && r.Method == http.MethodGet:
		s.proxy(w, s.tradeBase()+"/api/trade2/data/static", s.cfg.TradeDataTTL, "pathofexile.com trade")
	case r.URL.Path == "/api/trade/leagues" && r.Method == http.MethodGet:
		s.proxy(w, s.tradeBase()+"/api/trade2/data/leagues", s.cfg.LeagueTTL, "pathofexile.com trade")
	case r.URL.Path == "/api/trade/price" && r.Method == http.MethodPost:
		s.handleTradePrice(w, r)
	case strings.HasPrefix(r.URL.Path, "/api/repoe/") && r.Method == http.MethodGet:
		name := strings.TrimPrefix(r.URL.Path, "/api/repoe/")
		if !RepoeFiles[name] {
			http.Error(w, "file not allowed", http.StatusBadRequest)
			return
		}
		ttl := s.cfg.RepoeTTL
		if r.URL.Query().Get("revalidate") == "1" {
			ttl = time.Minute // an explicit "check for updates" still never asks more than once a minute
		}
		s.proxy(w, s.cfg.RepoeBase+name, ttl, "RePoE")
	case strings.HasPrefix(r.URL.Path, "/api/repoe-meta/") && r.Method == http.MethodGet:
		// "Is there new game data?" without sending the file to the page: revalidate (ETag) and report its checksum.
		name := strings.TrimPrefix(r.URL.Path, "/api/repoe-meta/")
		if !RepoeFiles[name] {
			http.Error(w, "file not allowed", http.StatusBadRequest)
			return
		}
		ttl := s.cfg.RepoeTTL
		if r.URL.Query().Get("revalidate") == "1" {
			ttl = time.Minute
		}
		_, m, state, err := s.Fetch(s.cfg.RepoeBase+name, ttl)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error(), "source": "RePoE"})
			return
		}
		writeJSON(w, 200, map[string]any{"file": name, "sha256": m.SHA256, "size": m.Size, "etag": m.ETag, "lastModified": m.LastModified,
			"fetchedAt": m.FetchedAt.UTC().Format(time.RFC3339), "cache": state, "stale": state == "stale"})
	case r.URL.Path == "/api/db/state" && r.Method == http.MethodGet:
		s.dbState(w)
	case r.URL.Path == "/api/db/stage" && r.Method == http.MethodPost:
		s.dbStage(w, r)
	case r.URL.Path == "/api/db/activate" && r.Method == http.MethodPost:
		s.dbActivate(w, r)
	case r.URL.Path == "/api/db/rollback" && r.Method == http.MethodPost:
		s.dbRollback(w)
	case r.URL.Path == "/api/db/builtin" && r.Method == http.MethodPost:
		s.dbBuiltin(w)
	case r.URL.Path == "/api/settings" && (r.Method == http.MethodGet || r.Method == http.MethodPost),
		r.URL.Path == "/api/settings/reset" && r.Method == http.MethodPost:
		s.settingsAPI(w, r)
	case r.URL.Path == "/api/clip/read" && r.Method == http.MethodPost: // one read per click on "Paste"
		if s.cfg.ReadClipboard == nil {
			writeJSON(w, 501, map[string]string{"error": "not available"})
		} else if text, err := s.cfg.ReadClipboard(); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
		} else if st := ClassifyClip(text); st != "item" { // anything that is not an item stays out of the page
			writeJSON(w, 200, map[string]string{"status": st})
		} else {
			if len(text) > 20000 {
				text = text[:20000]
			}
			writeJSON(w, 200, map[string]string{"status": st, "text": text})
		}
	case r.URL.Path == "/api/clip/last" && r.Method == http.MethodGet:
		s.clipLast(w)
	case r.URL.Path == "/api/overlay" && r.Method == http.MethodPost:
		if s.cfg.ShowOverlay == nil {
			writeJSON(w, 501, map[string]string{"error": "not available"})
		} else if err := s.cfg.ShowOverlay(); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
		} else {
			w.WriteHeader(http.StatusNoContent)
		}
	case r.URL.Path == "/api/overlay/hide" && r.Method == http.MethodPost:
		if s.cfg.HideOverlay == nil {
			writeJSON(w, 501, map[string]string{"error": "not available"})
		} else if err := s.cfg.HideOverlay(); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
		} else {
			w.WriteHeader(http.StatusNoContent)
		}
	case r.URL.Path == "/api/clip/pending" && r.Method == http.MethodGet:
		s.clipPending(w)
	case r.URL.Path == "/api/test/hotkey" && r.Method == http.MethodPost && s.cfg.TestHooks:
		b, _ := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
		var err error
		if r.URL.Query().Get("fail") == "not_copied" {
			err = ErrNotCopied
		}
		writeJSON(w, 200, map[string]int{"pages": s.PushClip(string(b), err)})
	default:
		http.NotFound(w, r)
	}
}

func (s *Service) hostOK(host string) bool {
	if s.addr == "" {
		return true
	}
	_, port, err := net.SplitHostPort(s.addr)
	if err != nil {
		return false
	}
	return host == "127.0.0.1:"+port || host == "localhost:"+port
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// The page gets the per-run token and the service flag in a meta tag (read by the app's price/data modules).
func (s *Service) page(w http.ResponseWriter) {
	// The token for API calls, and the activated game-data snapshot (if any) loaded before the app core runs.
	owner := ""
	if s.isOwner() {
		owner = ` data-owner="1"`
	}
	meta := []byte(`<meta name="pcl-service" content="` + s.cfg.Token + `" data-version="` + s.cfg.Version + `"` + owner + `><script src="/data-active.js"></script>`)
	out := bytes.Replace(s.cfg.Page, []byte("<head>"), append([]byte("<head>"), meta...), 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(out)
}

// ------------------------------------------------------------------ caching proxy

type cacheMeta struct {
	URL          string    `json:"url"`
	ETag         string    `json:"etag,omitempty"`
	LastModified string    `json:"lastModified,omitempty"`
	FetchedAt    time.Time `json:"fetchedAt"` // when upstream last confirmed this body (200 or 304)
	CheckedAt    time.Time `json:"checkedAt"` // when upstream was last asked (also on failure)
	SHA256       string    `json:"sha256"`
	Size         int       `json:"size"`
	Status       int       `json:"status"`
	MaxAge       int       `json:"maxAge,omitempty"`
}

func (s *Service) cachePaths(u string) (meta, body string) {
	h := sha1.Sum([]byte(u))
	base := filepath.Join(s.cfg.DataRoot, "cache", hex.EncodeToString(h[:]))
	return base + ".json", base + ".body"
}

func (s *Service) readCache(u string) (*cacheMeta, []byte) {
	mp, bp := s.cachePaths(u)
	mb, err := os.ReadFile(mp)
	if err != nil {
		return nil, nil
	}
	var m cacheMeta
	if json.Unmarshal(mb, &m) != nil || m.URL != u {
		return nil, nil
	}
	body, err := os.ReadFile(bp)
	if err != nil {
		return nil, nil
	}
	sum := sha256.Sum256(body)
	if hex.EncodeToString(sum[:]) != m.SHA256 { // corrupted cache file
		return nil, nil
	}
	return &m, body
}

func writeFileAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	os.Remove(path)
	return os.Rename(tmp, path)
}

func (s *Service) writeCache(m *cacheMeta, body []byte) {
	mp, bp := s.cachePaths(m.URL)
	if body != nil {
		_ = writeFileAtomic(bp, body)
	}
	mb, _ := json.Marshal(m)
	_ = writeFileAtomic(mp, mb)
}

func (s *Service) urlLock(u string) *sync.Mutex {
	s.mu.Lock()
	defer s.mu.Unlock()
	l := s.inflight[u]
	if l == nil {
		l = &sync.Mutex{}
		s.inflight[u] = l
	}
	return l
}

// waitHost spaces requests to one host by HostGap.
func (s *Service) waitHost(host string) {
	s.mu.Lock()
	g := s.hostLock[host]
	if g == nil {
		g = &hostGate{}
		s.hostLock[host] = g
	}
	s.mu.Unlock()
	g.mu.Lock()
	defer g.mu.Unlock()
	if d := s.cfg.HostGap - s.cfg.Now().Sub(g.last); d > 0 && !g.last.IsZero() {
		time.Sleep(d)
	}
	g.last = s.cfg.Now()
}

var maxAgeRe = regexp.MustCompile(`max-age=(\d+)`)

// Fetch returns the body for u from cache or upstream. state is fresh | revalidated | cached | stale.
func (s *Service) Fetch(u string, ttl time.Duration) (body []byte, m *cacheMeta, state string, err error) {
	l := s.urlLock(u)
	l.Lock()
	defer l.Unlock()
	m, body = s.readCache(u)
	now := s.cfg.Now()
	if m != nil {
		minGap := ttl
		if ma := time.Duration(m.MaxAge) * time.Second; ma > minGap {
			minGap = ma
		}
		if now.Sub(m.CheckedAt) < minGap {
			return body, m, "cached", nil
		}
	}
	pu, _ := url.Parse(u)
	s.waitHost(pu.Host)
	req, _ := http.NewRequest(http.MethodGet, u, nil)
	req.Header.Set("User-Agent", s.cfg.UserAgent)
	req.Header.Set("Accept", "application/json")
	if m != nil {
		if m.ETag != "" {
			req.Header.Set("If-None-Match", m.ETag)
		}
		if m.LastModified != "" {
			req.Header.Set("If-Modified-Since", m.LastModified)
		}
	}
	resp, rerr := s.cfg.Client.Do(req)
	if rerr == nil {
		defer resp.Body.Close()
	}
	switch {
	case rerr == nil && resp.StatusCode == http.StatusNotModified && m != nil:
		m.CheckedAt, m.FetchedAt = now, now
		s.writeCache(m, nil)
		return body, m, "revalidated", nil
	case rerr == nil && resp.StatusCode == http.StatusOK:
		nb, rerr2 := io.ReadAll(io.LimitReader(resp.Body, 256<<20))
		if rerr2 == nil && json.Valid(nb) {
			sum := sha256.Sum256(nb)
			nm := &cacheMeta{URL: u, ETag: resp.Header.Get("ETag"), LastModified: resp.Header.Get("Last-Modified"), FetchedAt: now, CheckedAt: now,
				SHA256: hex.EncodeToString(sum[:]), Size: len(nb), Status: 200}
			if mm := maxAgeRe.FindStringSubmatch(resp.Header.Get("Cache-Control")); mm != nil {
				fmt.Sscan(mm[1], &nm.MaxAge)
			}
			s.writeCache(nm, nb)
			return nb, nm, "fresh", nil
		}
		if rerr2 != nil {
			err = rerr2
		} else {
			err = errors.New("upstream returned invalid JSON")
		}
	case rerr == nil:
		err = fmt.Errorf("upstream HTTP %d", resp.StatusCode)
	default:
		err = rerr
	}
	if m != nil { // upstream failed: last good copy, marked stale; do not retry before the interval
		m.CheckedAt = now
		s.writeCache(m, nil)
		return body, m, "stale", nil
	}
	return nil, nil, "", err
}

func (s *Service) proxy(w http.ResponseWriter, u string, ttl time.Duration, source string) {
	body, m, state, err := s.Fetch(u, ttl)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error(), "source": source})
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	h.Set("X-PCL-Source", source)
	h.Set("X-PCL-Fetched-At", m.FetchedAt.UTC().Format(time.RFC3339))
	h.Set("X-PCL-Cache", state)
	h.Set("X-PCL-SHA256", m.SHA256)
	if m.ETag != "" {
		h.Set("X-PCL-ETag", m.ETag)
	}
	if m.LastModified != "" {
		h.Set("X-PCL-Last-Modified", m.LastModified)
	}
	if state == "stale" {
		h.Set("X-PCL-Stale", "1")
	}
	h.Set("Access-Control-Expose-Headers", "X-PCL-Source, X-PCL-Fetched-At, X-PCL-Cache, X-PCL-SHA256, X-PCL-ETag, X-PCL-Last-Modified, X-PCL-Stale")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}
