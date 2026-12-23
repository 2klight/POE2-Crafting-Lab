package service

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// fakeTrade mimics the official trade endpoints the price check uses.
type fakeTrade struct {
	srv      *httptest.Server
	searches atomic.Int32
	fetches  atomic.Int32
	state    atomic.Value // string: X-Rate-Limit-Ip-State for the next response
	tooMany  atomic.Bool
	cookies  atomic.Int32
	lastPath atomic.Value
}

const itemA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const itemB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

func newFakeTrade(t *testing.T) *fakeTrade {
	f := &fakeTrade{}
	f.state.Store("1:10:0,1:60:0")
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Cookie") != "" {
			f.cookies.Add(1)
		}
		f.lastPath.Store(r.URL.Path)
		w.Header().Set("X-Rate-Limit-Rules", "Ip")
		w.Header().Set("X-Rate-Limit-Ip", "5:10:60,15:60:300")
		w.Header().Set("X-Rate-Limit-Ip-State", f.state.Load().(string))
		if f.tooMany.Load() {
			w.Header().Set("Retry-After", "30")
			w.WriteHeader(429)
			return
		}
		switch {
		case r.URL.Path == "/api/trade2/data/stats":
			io.WriteString(w, `{"result":[{"id":"explicit","label":"Explicit","entries":[{"id":"explicit.stat_1","text":"+# to maximum Life","type":"explicit"}]}]}`)
		case strings.HasPrefix(r.URL.Path, "/api/trade2/search/poe2/") && r.Method == http.MethodPost:
			f.searches.Add(1)
			b, _ := io.ReadAll(r.Body)
			if !json.Valid(b) || r.Header.Get("Content-Type") != "application/json" {
				w.WriteHeader(400)
				io.WriteString(w, `{"error":{"code":2,"message":"Invalid query"}}`)
				return
			}
			io.WriteString(w, `{"id":"Q1abc","complexity":3,"result":["`+itemA+`","`+itemB+`","not-a-hash"],"total":42}`)
		case strings.HasPrefix(r.URL.Path, "/api/trade2/fetch/"):
			f.fetches.Add(1)
			if r.URL.Query().Get("query") != "Q1abc" {
				w.WriteHeader(400)
				return
			}
			io.WriteString(w, `{"result":[{"id":"`+itemA+`","listing":{"indexed":"2026-12-19T10:00:00Z","price":{"type":"~price","amount":3,"currency":"divine"}}},`+
				`{"id":"`+itemB+`","listing":{"indexed":"2026-12-19T11:00:00Z","price":null}}]}`)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func newTradeService(t *testing.T, f *fakeTrade, now *time.Time) *Service {
	return New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.3.0", TradeBase: f.srv.URL,
		TradeGap: time.Millisecond, Now: func() time.Time { return *now }})
}

func postPrice(t *testing.T, s *Service, body string) (int, map[string]any) {
	req := httptest.NewRequest(http.MethodPost, "/api/trade/price", strings.NewReader(body))
	req.Header.Set("X-PCL-Token", s.Token())
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

const goodQuery = `{"league":"Test League","query":{"query":{"status":{"option":"online"},"type":"Rusted Cuirass"},"sort":{"price":"asc"}}}`

func TestTradePriceSearchFetchAndCache(t *testing.T) {
	f := newFakeTrade(t)
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	s := newTradeService(t, f, &now)
	code, out := postPrice(t, s, goodQuery)
	if code != 200 {
		t.Fatalf("code %d %v", code, out)
	}
	if out["total"].(float64) != 42 || out["searchId"] != "Q1abc" {
		t.Fatalf("bad result %v", out)
	}
	ls := out["listings"].([]any)
	if len(ls) != 1 || ls[0].(map[string]any)["currency"] != "divine" { // unpriced listing dropped, invalid id never fetched
		t.Fatalf("listings %v", ls)
	}
	if !strings.Contains(out["url"].(string), "/trade2/search/poe2/Test%20League/Q1abc") {
		t.Fatalf("url %v", out["url"])
	}
	// same query again within PriceTTL: no upstream call
	code, out = postPrice(t, s, goodQuery)
	if code != 200 || out["cached"] != true || f.searches.Load() != 1 || f.fetches.Load() != 1 {
		t.Fatalf("cache: code %d searches %d fetches %d %v", code, f.searches.Load(), f.fetches.Load(), out)
	}
	if f.cookies.Load() != 0 {
		t.Fatal("cookies must never be sent")
	}
}

func TestTradePriceRateLimitBlocksLocally(t *testing.T) {
	f := newFakeTrade(t)
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	s := newTradeService(t, f, &now)
	f.state.Store("5:10:0,5:60:0") // first window used up by this response
	if code, _ := postPrice(t, s, goodQuery); code != 200 {
		t.Fatalf("first call %d", code)
	}
	q2 := strings.Replace(goodQuery, "Rusted Cuirass", "Iron Cuirass", 1)
	code, out := postPrice(t, s, q2)
	if code != 429 || out["error"] != "rate_limited" || f.searches.Load() != 1 {
		t.Fatalf("expected local refusal, got %d %v searches %d", code, out, f.searches.Load())
	}
	now = now.Add(11 * time.Second)
	f.state.Store("1:10:0,1:60:0")
	if code, out := postPrice(t, s, q2); code != 200 {
		t.Fatalf("after window %d %v", code, out)
	}
}

func TestTradePrice429BacksOff(t *testing.T) {
	f := newFakeTrade(t)
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	s := newTradeService(t, f, &now)
	f.tooMany.Store(true)
	code, out := postPrice(t, s, goodQuery)
	if code != 429 || out["retryAfter"].(float64) < 29 {
		t.Fatalf("429: %d %v", code, out)
	}
	f.tooMany.Store(false)
	before := f.searches.Load()
	if code, _ := postPrice(t, s, goodQuery); code != 429 || f.searches.Load() != before {
		t.Fatal("must not call upstream during Retry-After")
	}
}

func TestTradePriceValidatesInput(t *testing.T) {
	f := newFakeTrade(t)
	now := time.Now()
	s := newTradeService(t, f, &now)
	for _, b := range []string{`{"league":"../../x","query":{"query":{}}}`, `{"league":"Standard","query":{"nope":1}}`, `not json`} {
		if code, _ := postPrice(t, s, b); code != 400 {
			t.Fatalf("%s → %d", b, code)
		}
	}
	if f.searches.Load() != 0 {
		t.Fatal("invalid input reached upstream")
	}
	// the route needs the per-run token like every other API call
	req := httptest.NewRequest(http.MethodPost, "/api/trade/price", strings.NewReader(goodQuery))
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Fatalf("no token → %d", rec.Code)
	}
}

func TestTradeStatsProxy(t *testing.T) {
	f := newFakeTrade(t)
	now := time.Now()
	s := newTradeService(t, f, &now)
	req := httptest.NewRequest(http.MethodGet, "/api/trade/stats", nil)
	req.Header.Set("X-PCL-Token", s.Token())
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "explicit.stat_1") {
		t.Fatalf("stats %d %s", rec.Code, rec.Body.String())
	}
}

func TestParseSearchLenientAndDiagnostic(t *testing.T) {
	id, ids, total, err := parseSearch([]byte(`{"id":"Ab-12_x","result":["` + itemA + `",5],"total":1.0e4,"inexact":true}`))
	if err != nil || id != "Ab-12_x" || len(ids) != 1 || total != 10000 {
		t.Fatalf("lenient: %q %v %d %v", id, ids, total, err)
	}
	_, _, _, err = parseSearch([]byte(`{"error":{"code":2,"message":"Unknown status option"}}`))
	if err == nil || !strings.Contains(err.Error(), "Unknown status option") {
		t.Fatalf("error body: %v", err)
	}
	_, _, _, err = parseSearch([]byte(`{"weird":true}`))
	if err == nil || !strings.Contains(err.Error(), `{"weird":true}`) {
		t.Fatalf("snippet: %v", err)
	}
}

func TestTradeSearchRedirectIsNotFollowed(t *testing.T) {
	var gets atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			gets.Add(1)
		}
		if r.Header.Get("Referer") == "" {
			t.Errorf("no Referer on %s", r.URL.Path)
		}
		http.Redirect(w, r, "/elsewhere", http.StatusFound)
	}))
	defer srv.Close()
	now := time.Now()
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "5.3.1", TradeBase: srv.URL, TradeGap: time.Millisecond, Now: func() time.Time { return now }})
	code, out := postPrice(t, s, goodQuery)
	if code != 502 || !strings.Contains(out["message"].(string), "redirect to /elsewhere") || gets.Load() != 0 {
		t.Fatalf("redirect: %d %v gets %d", code, out, gets.Load())
	}
}

func TestTradeSearchErrorBodyReachesThePage(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, `{"error":{"code":2,"message":"Invalid query"}}`)
	}))
	defer srv.Close()
	now := time.Now()
	dir := t.TempDir()
	s := New(Config{DataRoot: dir, Page: []byte("<html><head></head></html>"), Version: "5.3.1", TradeBase: srv.URL, TradeGap: time.Millisecond, Now: func() time.Time { return now }})
	code, out := postPrice(t, s, goodQuery)
	if code != 502 || out["message"] != "Invalid query" {
		t.Fatalf("%d %v", code, out)
	}
	if _, err := os.Stat(filepath.Join(dir, "trade-last-error.json")); err != nil {
		t.Fatal("debug file not written")
	}
}

// 5.5.1: the 1.0 trade site answers with a long gzip+base64url search id ("H4sI…", user report, Conquerors of Wraeclast).
func TestParseSearchLongBase64ID(t *testing.T) {
	long := "H4sIAAAAAAAAA41Q0Q6CMAz8FdNnQkSEAI9-gq-GkAkiNpkDt04IZP_uJjHBxAf71F7vrpfOYFiwNVDNMlxMg4IKDLZWi7NEcBHwNKLHjuJxoQ43B5QM0VvIRaf5sxeq83BPklEvC-o8jM9RUkscB0GTJWW5z4vMMzsy4YLn9ElajOAupMUQ40o-Q1I4F_30SNNdVhTpdpf_4ZLFpXO1q"
	id, ids, total, err := parseSearch([]byte(`{"id":"` + long + `","complexity":7,"result":["` + itemA + `"],"total":3}`))
	if err != nil || id != long || len(ids) != 1 || total != 3 {
		t.Fatalf("long id: %v %q", err, id)
	}
	if _, _, _, err := parseSearch([]byte(`{"id":"bad id with spaces","result":[],"total":0}`)); err == nil {
		t.Fatal("id with spaces accepted")
	}
}

// 7.3.0: 20 cheapest listings in two fetches; the page gets the mods and a hash of the seller, never his name.
func TestTradePriceListingDetails(t *testing.T) {
	var fetches atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			ids := make([]string, 25)
			for i := range ids {
				ids[i] = `"` + strings.Repeat(string(rune('a'+i)), 64) + `"`
			}
			io.WriteString(w, `{"id":"Q1abc","result":[`+strings.Join(ids, ",")+`],"total":25}`)
			return
		}
		n := fetches.Add(1)
		if got := len(strings.Split(strings.TrimPrefix(r.URL.Path, "/api/trade2/fetch/"), ",")); got != 10 {
			t.Errorf("fetch %d asks for %d listings", n, got)
		}
		if n == 1 {
			io.WriteString(w, `{"result":[{"id":"one","listing":{"account":{"name":"Seller#1234"},"price":{"type":"~price","amount":3,"currency":"divine"}},`+
				`"item":{"baseType":"Gold Ring","ilvl":80,"corrupted":true,"explicitMods":["+50 to maximum Life",{"description":"+1 to Strength\n+2 to Dexterity","hash":"h"},7],"fracturedMods":["+40% to Fire Resistance"],"implicitMods":["10% increased Rarity"],"extended":{"es":120.5,"mods":{"x":1}}}},`+
				`{"id":"two","listing":{"account":{"name":"Seller#1234"},"price":{"type":"~price","amount":4,"currency":"divine"}},"item":{"explicitMods":"odd shape"}}]}`)
			return
		}
		w.WriteHeader(500)
	}))
	defer srv.Close()
	s := New(Config{DataRoot: t.TempDir(), Page: []byte("<html><head></head></html>"), Version: "7.3.0", TradeBase: srv.URL, TradeGap: time.Millisecond})
	req := httptest.NewRequest(http.MethodPost, "/api/trade/price", strings.NewReader(strings.TrimSuffix(goodQuery, "}")+`,"fetch":20}`))
	req.Header.Set("X-PCL-Token", s.Token())
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, req)
	if rec.Code != 200 || fetches.Load() != 2 { // the failed second page does not lose the first
		t.Fatalf("code %d fetches %d %s", rec.Code, fetches.Load(), rec.Body)
	}
	if strings.Contains(rec.Body.String(), "Seller#") {
		t.Fatal("the seller's name must not leave the service")
	}
	var out TradePrice
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Listings) != 2 {
		t.Fatalf("%v %+v", err, out)
	}
	a, b := out.Listings[0], out.Listings[1]
	if strings.Join(a.Mods, "|") != "+50 to maximum Life|+1 to Strength|+2 to Dexterity|+40% to Fire Resistance" || len(a.Base) != 1 || a.Props["es"] != 120.5 || !a.Corrupted || a.BaseType != "Gold Ring" {
		t.Fatalf("details %+v", a)
	}
	if a.Seller == "" || a.Seller != b.Seller || b.Amount != 4 || b.Mods != nil {
		t.Fatalf("second %+v", b)
	}
}
