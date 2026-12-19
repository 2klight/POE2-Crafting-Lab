package service

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// mock upstream that behaves like the documented endpoints (ETag, 304) and can be switched off.
type upstream struct {
	srv  *httptest.Server
	hits atomic.Int32
	down atomic.Bool
	mu   sync.Mutex
	uas  []string
	inm  []string
	body string
	etag string
}

func newUpstream(t *testing.T) *upstream {
	u := &upstream{body: `[{"id":"Test League","name":"Test League"},{"id":"Standard","name":"Standard"}]`, etag: `"v1"`}
	u.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.hits.Add(1)
		u.mu.Lock()
		u.uas = append(u.uas, r.Header.Get("User-Agent"))
		u.inm = append(u.inm, r.Header.Get("If-None-Match"))
		body, etag := u.body, u.etag
		u.mu.Unlock()
		if u.down.Load() {
			http.Error(w, "down", 503)
			return
		}
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(304)
			return
		}
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "public, max-age=300")
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(u.srv.Close)
	return u
}

type clock struct{ t time.Time }

func (c *clock) now() time.Time { return c.t }

func setup(t *testing.T) (*Service, *upstream, *clock) {
	up := newUpstream(t)
	c := &clock{t: time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)}
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head><body>app</body></html>"), Version: "4.7.0", NinjaBase: up.srv.URL, RepoeBase: up.srv.URL,
		Now: c.now, HostGap: time.Millisecond, Token: "tok"})
	return s, up, c
}

func get(t *testing.T, s *Service, path string, hdr map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("GET", path, nil)
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

var tok = map[string]string{"X-PCL-Token": "tok"}

func TestPriceProxyCachesAndRevalidates(t *testing.T) {
	s, up, c := setup(t)
	w := get(t, s, "/api/ninja/leagues", tok)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Test League") || w.Header().Get("X-PCL-Cache") != "fresh" {
		t.Fatalf("first fetch: %d %s %s", w.Code, w.Header().Get("X-PCL-Cache"), w.Body.String())
	}
	if ua := up.uas[0]; !strings.Contains(ua, "PoE2CraftingLab/4.7.0") {
		t.Fatalf("user agent not descriptive: %q", ua)
	}
	// within the interval: served from cache, upstream not asked
	c.t = c.t.Add(time.Hour)
	w = get(t, s, "/api/ninja/leagues", tok)
	if up.hits.Load() != 1 || w.Header().Get("X-PCL-Cache") != "cached" {
		t.Fatalf("expected cache hit without upstream request, hits=%d state=%s", up.hits.Load(), w.Header().Get("X-PCL-Cache"))
	}
	// after the league interval (6 h): conditional request, 304 → revalidated, same body
	c.t = c.t.Add(6 * time.Hour)
	w = get(t, s, "/api/ninja/leagues", tok)
	if up.hits.Load() != 2 || up.inm[1] != `"v1"` || w.Header().Get("X-PCL-Cache") != "revalidated" || !strings.Contains(w.Body.String(), "Test League") {
		t.Fatalf("expected If-None-Match revalidation, hits=%d inm=%q state=%s", up.hits.Load(), up.inm, w.Header().Get("X-PCL-Cache"))
	}
}

func TestOverviewIntervalAndMaxAge(t *testing.T) {
	s, up, c := setup(t)
	up.body = `{"core":{"primary":"divine","secondary":"chaos","rates":{"chaos":20}},"lines":[],"items":[]}`
	p := "/api/ninja/overview?league=Test+League&type=Currency"
	if w := get(t, s, p, tok); w.Code != 200 {
		t.Fatal(w.Code)
	}
	c.t = c.t.Add(9 * time.Minute)
	get(t, s, p, tok)
	if up.hits.Load() != 1 {
		t.Fatalf("asked upstream again within 10 min: %d", up.hits.Load())
	}
	c.t = c.t.Add(2 * time.Minute)
	get(t, s, p, tok)
	if up.hits.Load() != 2 {
		t.Fatalf("expected a conditional request after 10 min: %d", up.hits.Load())
	}
	if w := get(t, s, "/api/ninja/overview?league=Test+League&type=Nope", tok); w.Code != 400 {
		t.Fatalf("unknown type must be rejected: %d", w.Code)
	}
}

func TestStaleWhenUpstreamDownAndUnavailableWithoutCache(t *testing.T) {
	s, up, c := setup(t)
	up.down.Store(true)
	if w := get(t, s, "/api/ninja/leagues", tok); w.Code != 502 {
		t.Fatalf("no cache + upstream down must be 502, got %d", w.Code)
	}
	up.down.Store(false)
	c.t = c.t.Add(time.Minute)
	get(t, s, "/api/ninja/overview?league=L&type=Currency", tok)
	up.down.Store(true)
	c.t = c.t.Add(30 * time.Minute)
	w := get(t, s, "/api/ninja/overview?league=L&type=Currency", tok)
	if w.Code != 200 || w.Header().Get("X-PCL-Stale") != "1" || w.Header().Get("X-PCL-Fetched-At") != "2026-12-18T12:01:00Z" {
		t.Fatalf("expected stale copy with its original time: %d stale=%q at=%q", w.Code, w.Header().Get("X-PCL-Stale"), w.Header().Get("X-PCL-Fetched-At"))
	}
}

func TestSecurityTokenAndHost(t *testing.T) {
	s, _, _ := setup(t)
	if w := get(t, s, "/api/ninja/leagues", nil); w.Code != 403 {
		t.Fatalf("missing token must be refused: %d", w.Code)
	}
	if w := get(t, s, "/api/repoe/secret.json", tok); w.Code != 400 {
		t.Fatalf("non-whitelisted RePoE file must be refused: %d", w.Code)
	}
	if w := get(t, s, "/", nil); !strings.Contains(w.Body.String(), `<meta name="pcl-service" content="tok"`) {
		t.Fatalf("page must carry the token: %s", w.Body.String())
	}
	s.SetAddr("127.0.0.1:47621")
	r := httptest.NewRequest("GET", "/api/health", nil)
	r.Host = "evil.example:47621"
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatalf("foreign Host header must be refused (DNS rebinding): %d", w.Code)
	}
	r.Host = "127.0.0.1:47621"
	w = httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("own host: %d", w.Code)
	}
}

func snapshotJSON(id string, families int, ok bool) string {
	fam := make([]string, families)
	for i := range fam {
		fam[i] = `{"id":"f` + string(rune('a'+i%26)) + `"}`
	}
	pools := []string{}
	for i := 0; i < 12; i++ {
		pools = append(pools, `"p`+string(rune('a'+i))+`":{}`)
	}
	bases := make([]string, 60)
	for i := range bases {
		bases[i] = `{}`
	}
	cur := make([]string, 12)
	for i := range cur {
		cur[i] = `{}`
	}
	v := "false"
	if ok {
		v = "true"
	}
	return `{"format":"poe2-crafting-lab/snapshot","snapshotId":"` + id + `","game":"poe2","importedAt":"2026-12-18","families":[` + strings.Join(fam, ",") +
		`],"pools":{` + strings.Join(pools, ",") + `},"bases":[` + strings.Join(bases, ",") + `],"currencies":[` + strings.Join(cur, ",") + `],"validation":{"ok":` + v + `}}`
}

func post(s *Service, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", path, strings.NewReader(body))
	r.Header.Set("X-PCL-Token", "tok")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func TestDatabaseStageActivateRollback(t *testing.T) {
	s, _, _ := setup(t)
	// broken / partial snapshots never reach staging
	if w := post(s, "/api/db/stage", `{"format":"poe2-crafting-lab/snapshot"`); w.Code != 422 {
		t.Fatalf("invalid JSON: %d", w.Code)
	}
	if w := post(s, "/api/db/stage", snapshotJSON("part-1", 20, true)); w.Code != 422 {
		t.Fatalf("partial snapshot (few families) must be refused: %d", w.Code)
	}
	if w := post(s, "/api/db/stage", snapshotJSON("noval-1", 150, false)); w.Code != 422 {
		t.Fatalf("snapshot without passed validation must be refused: %d", w.Code)
	}
	if w := post(s, "/api/db/activate", `{"id":"missing-1"}`); w.Code != 404 {
		t.Fatalf("activating an unstaged id: %d", w.Code)
	}
	js := get(t, s, "/data-active.js", nil).Body.String()
	if strings.Contains(js, "DataSnapshotOverride") {
		t.Fatal("built-in data must stay active")
	}
	for _, id := range []string{"repoe-a", "repoe-b"} {
		if w := post(s, "/api/db/stage", snapshotJSON(id, 150, true)); w.Code != 200 {
			t.Fatalf("stage %s: %d %s", id, w.Code, w.Body.String())
		}
		if w := post(s, "/api/db/activate", `{"id":"`+id+`"}`); w.Code != 200 {
			t.Fatalf("activate %s: %d %s", id, w.Code, w.Body.String())
		}
	}
	var st map[string]any
	_ = json.Unmarshal(get(t, s, "/api/db/state", tok).Body.Bytes(), &st)
	if st["active"].(map[string]any)["id"] != "repoe-b" || st["previous"].(map[string]any)["id"] != "repoe-a" {
		t.Fatalf("state: %v", st)
	}
	if js := get(t, s, "/data-active.js", nil).Body.String(); !strings.Contains(js, `"snapshotId":"repoe-b"`) {
		t.Fatalf("active script: %.80s", js)
	}
	if w := post(s, "/api/db/rollback", ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if js := get(t, s, "/data-active.js", nil).Body.String(); !strings.Contains(js, `"snapshotId":"repoe-a"`) {
		t.Fatalf("rollback did not restore the previous snapshot: %.80s", js)
	}
	post(s, "/api/db/builtin", "")
	if js := get(t, s, "/data-active.js", nil).Body.String(); strings.Contains(js, "DataSnapshotOverride") {
		t.Fatal("builtin did not switch back")
	}
}

func TestRepoeMeta(t *testing.T) {
	s, up, _ := setup(t)
	up.body = `{"a":1}`
	w := get(t, s, "/api/repoe-meta/mods.json?revalidate=1", tok)
	var m map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	if w.Code != 200 || m["sha256"] != "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862" || m["size"].(float64) != 7 {
		t.Fatalf("meta: %d %v", w.Code, m)
	}
	if w := get(t, s, "/api/repoe-meta/../x.json", tok); w.Code != 400 {
		t.Fatalf("path escape: %d", w.Code)
	}
}
