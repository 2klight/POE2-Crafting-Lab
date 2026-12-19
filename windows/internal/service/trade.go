package service

// Price check through the official PoE 2 trade site (5.3.0, enabled at the user's explicit request).
//
// The page asks for a price only after a clear user action (a paste / the hotkey / the button) and only for a finished
// item. The service then makes ONE search (POST /api/trade2/search/poe2/{league}) and ONE fetch of the cheapest listings
// (GET /api/trade2/fetch/{ids}?query={id}) — the same endpoints the trade site itself and community price-check tools use.
// GGG does not document these endpoints, so they may change; failures are reported to the page as they are.
//
// Rules kept here:
//   - no login, no POESESSID, no cookies (the client has no cookie jar), nothing secret in the binary;
//   - the rate-limit headers GGG returns (X-Rate-Limit-Rules / -<rule> / -<rule>-State, Retry-After) are obeyed: while a
//     window is exhausted or a penalty is active the service refuses locally instead of calling upstream;
//   - requests to the trade host are spaced by TradeGap; identical searches are answered from memory for PriceTTL;
//   - the league name and the query are validated; ids returned by the search are validated before the fetch.

import (
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type tradeState struct {
	mu      sync.Mutex
	callMu  sync.Mutex
	last    time.Time
	blocked map[string]time.Time // "search" | "fetch" → no upstream call before this time
	cache   map[string]tradeCached
}

type tradeCached struct {
	at   time.Time
	body []byte
}

// TradeListing is one listing of the price response.
type TradeListing struct {
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
	Type     string  `json:"type,omitempty"`
	Indexed  string  `json:"indexed,omitempty"`
}

// TradePrice is what /api/trade/price returns to the page.
type TradePrice struct {
	League    string         `json:"league"`
	SearchID  string         `json:"searchId"`
	Total     int            `json:"total"`
	URL       string         `json:"url"`
	Listings  []TradeListing `json:"listings"`
	FetchedAt string         `json:"fetchedAt"`
	Cached    bool           `json:"cached,omitempty"`
}

type rateLimitedError struct{ wait time.Duration }

func (e rateLimitedError) Error() string {
	return fmt.Sprintf("trade rate limit: wait %d s", int(e.wait.Seconds()+0.999))
}

type upstreamError struct {
	status int
	msg    string
}

func (e upstreamError) Error() string { return fmt.Sprintf("trade HTTP %d: %s", e.status, e.msg) }

var (
	leagueRe   = regexp.MustCompile(`^[A-Za-z0-9 '()_\-.]{1,80}$`)
	searchIDRe = regexp.MustCompile(`^[A-Za-z0-9_\-=.~]+$`) // short "K7XZq0MT5" or 1.0 gzip+base64url "H4sI…"
	itemIDRe   = regexp.MustCompile(`^[A-Za-z0-9]{8,128}$`)
)

func (s *Service) tradeBase() string { return strings.TrimRight(s.cfg.TradeBase, "/") }

// observeLimits reads GGG's rate-limit headers and blocks the endpoint kind while a window is full or a penalty runs.
func (t *tradeState) observeLimits(kind string, h http.Header, now time.Time) {
	until := time.Time{}
	bump := func(d time.Duration) {
		if u := now.Add(d); u.After(until) {
			until = u
		}
	}
	if ra := h.Get("Retry-After"); ra != "" {
		if n, err := strconv.Atoi(strings.TrimSpace(ra)); err == nil && n > 0 {
			bump(time.Duration(n) * time.Second)
		}
	}
	for _, rule := range strings.Split(h.Get("X-Rate-Limit-Rules"), ",") {
		rule = strings.TrimSpace(rule)
		if rule == "" {
			continue
		}
		limits := parseTriples(h.Get("X-Rate-Limit-" + rule))
		states := parseTriples(h.Get("X-Rate-Limit-" + rule + "-State"))
		for i, st := range states {
			if st[2] > 0 { // active penalty (seconds)
				bump(time.Duration(st[2]) * time.Second)
			}
			if i < len(limits) && limits[i][0] > 0 && st[0] >= limits[i][0] { // window used up: wait the whole period
				bump(time.Duration(limits[i][1]) * time.Second)
			}
		}
	}
	if !until.IsZero() {
		t.mu.Lock()
		if t.blocked == nil {
			t.blocked = map[string]time.Time{}
		}
		if until.After(t.blocked[kind]) {
			t.blocked[kind] = until
		}
		t.mu.Unlock()
	}
}

// parseTriples parses "5:10:60,15:60:300" into [[5 10 60] [15 60 300]].
func parseTriples(v string) [][3]int {
	var out [][3]int
	for _, part := range strings.Split(v, ",") {
		f := strings.Split(strings.TrimSpace(part), ":")
		if len(f) != 3 {
			continue
		}
		var t [3]int
		ok := true
		for i := range f {
			n, err := strconv.Atoi(f[i])
			if err != nil {
				ok = false
				break
			}
			t[i] = n
		}
		if ok {
			out = append(out, t)
		}
	}
	return out
}

// tradeCall makes one upstream call to the trade host (kind = "search" | "fetch").
func (s *Service) tradeCall(kind, method, u, referer string, body []byte) ([]byte, error) {
	t := &s.trade
	t.callMu.Lock() // one trade request at a time, spaced by TradeGap
	defer t.callMu.Unlock()
	now := s.cfg.Now()
	t.mu.Lock()
	until := t.blocked[kind]
	t.mu.Unlock()
	if now.Before(until) {
		return nil, rateLimitedError{wait: until.Sub(now)}
	}
	if d := s.cfg.TradeGap - now.Sub(t.last); d > 0 && !t.last.IsZero() {
		time.Sleep(d)
	}
	t.last = s.cfg.Now()
	var rd io.Reader
	if body != nil {
		rd = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, u, rd)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", s.cfg.UserAgent)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if referer != "" {
		req.Header.Set("Referer", referer)
	}
	cl := *s.cfg.Client // never follow a redirect: Go would turn the POST into a GET
	cl.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := cl.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	t.observeLimits(kind, resp.Header, s.cfg.Now())
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusTooManyRequests {
		t.mu.Lock()
		w := t.blocked[kind].Sub(s.cfg.Now())
		if w <= 0 { // 429 without usable headers: back off for a minute
			w = time.Minute
			if t.blocked == nil {
				t.blocked = map[string]time.Time{}
			}
			t.blocked[kind] = s.cfg.Now().Add(w)
		}
		t.mu.Unlock()
		return nil, rateLimitedError{wait: w}
	}
	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		s.tradeDebug(kind, resp.StatusCode, b)
		return nil, upstreamError{status: resp.StatusCode, msg: "redirect to " + resp.Header.Get("Location")}
	}
	if resp.StatusCode != http.StatusOK {
		s.tradeDebug(kind, resp.StatusCode, b)
		var e struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(b, &e)
		msg := e.Error.Message
		if msg == "" {
			msg = http.StatusText(resp.StatusCode)
		}
		return nil, upstreamError{status: resp.StatusCode, msg: msg}
	}
	if !json.Valid(b) {
		s.tradeDebug(kind, resp.StatusCode, b)
		return nil, upstreamError{status: 200, msg: "not JSON (" + resp.Header.Get("Content-Type") + "): " + snippet(b)}
	}
	return b, nil
}

// snippet returns the start of an unexpected upstream body for the error shown on the card (no secrets are sent or
// received: the requests carry no cookies or credentials).
func snippet(b []byte) string {
	t := strings.Join(strings.Fields(string(b)), " ")
	if len(t) > 220 {
		t = t[:220] + "…"
	}
	return t
}

// tradeDebug keeps the last unexpected trade answer in <DataRoot>/trade-last-error.json for a bug report.
func (s *Service) tradeDebug(kind string, status int, b []byte) {
	if len(b) > 64<<10 {
		b = b[:64<<10]
	}
	rec, _ := json.Marshal(map[string]any{"kind": kind, "status": status, "at": s.cfg.Now().UTC().Format(time.RFC3339), "body": string(b)})
	_ = writeFileAtomic(filepath.Join(s.cfg.DataRoot, "trade-last-error.json"), rec)
}

// parseSearch accepts the search answer leniently: id as string (or number), result ids as strings, total as any number;
// an {"error":{...}} body or a body without an id is reported with its own text.
func parseSearch(b []byte) (id string, ids []string, total int, err error) {
	var raw map[string]json.RawMessage
	if json.Unmarshal(b, &raw) != nil {
		return "", nil, 0, upstreamError{status: 200, msg: "unexpected search response: " + snippet(b)}
	}
	if e, ok := raw["error"]; ok {
		var ee struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(e, &ee)
		if ee.Message == "" {
			ee.Message = snippet(e)
		}
		return "", nil, 0, upstreamError{status: 200, msg: ee.Message}
	}
	if v, ok := raw["id"]; ok {
		if json.Unmarshal(v, &id) != nil {
			var n json.Number
			if json.Unmarshal(v, &n) == nil {
				id = n.String()
			}
		}
	}
	if len(id) > 8192 || !searchIDRe.MatchString(id) {
		return "", nil, 0, upstreamError{status: 200, msg: "unexpected search response: " + snippet(b)}
	}
	var list []json.RawMessage
	_ = json.Unmarshal(raw["result"], &list)
	for _, r := range list {
		var x string
		if json.Unmarshal(r, &x) == nil {
			ids = append(ids, x)
		}
	}
	var f float64
	if json.Unmarshal(raw["total"], &f) == nil {
		total = int(f)
	} else {
		total = len(ids)
	}
	return id, ids, total, nil
}

type priceRequest struct {
	League string          `json:"league"`
	Query  json.RawMessage `json:"query"`
	Fetch  int             `json:"fetch"`
}

// PriceCheck runs one search + one fetch (or answers from the in-memory cache).
func (s *Service) PriceCheck(pr priceRequest) (*TradePrice, error) {
	if !leagueRe.MatchString(pr.League) {
		return nil, upstreamError{status: 400, msg: "bad league"}
	}
	var q map[string]json.RawMessage
	if len(pr.Query) == 0 || len(pr.Query) > 64<<10 || json.Unmarshal(pr.Query, &q) != nil || q["query"] == nil {
		return nil, upstreamError{status: 400, msg: "bad query"}
	}
	n := pr.Fetch
	if n <= 0 || n > 10 {
		n = 10
	}
	key := func() string {
		h := sha1.Sum(append([]byte(pr.League+"\x00"+strconv.Itoa(n)+"\x00"), pr.Query...))
		return hex.EncodeToString(h[:])
	}()
	t := &s.trade
	t.mu.Lock()
	if c, ok := t.cache[key]; ok && s.cfg.Now().Sub(c.at) < s.cfg.PriceTTL {
		t.mu.Unlock()
		var out TradePrice
		if json.Unmarshal(c.body, &out) == nil {
			out.Cached = true
			return &out, nil
		}
	} else {
		t.mu.Unlock()
	}
	base := s.tradeBase()
	page := base + "/trade2/search/poe2/" + url.PathEscape(pr.League)
	sb, err := s.tradeCall("search", http.MethodPost, base+"/api/trade2/search/poe2/"+url.PathEscape(pr.League), page, pr.Query)
	if err != nil {
		return nil, err
	}
	sid, found, total, err := parseSearch(sb)
	if err != nil {
		s.tradeDebug("search", 200, sb)
		return nil, err
	}
	out := &TradePrice{League: pr.League, SearchID: sid, Total: total, Listings: []TradeListing{},
		URL: page + "/" + sid, FetchedAt: s.cfg.Now().UTC().Format(time.RFC3339)}
	var ids []string
	for _, id := range found {
		if len(ids) == n {
			break
		}
		if itemIDRe.MatchString(id) {
			ids = append(ids, id)
		}
	}
	if len(ids) > 0 {
		fb, err := s.tradeCall("fetch", http.MethodGet, base+"/api/trade2/fetch/"+strings.Join(ids, ",")+"?query="+url.QueryEscape(sid), out.URL, nil)
		if err != nil {
			return nil, err
		}
		var fr struct {
			Result []struct {
				Listing struct {
					Indexed string `json:"indexed"`
					Price   *struct {
						Type     string  `json:"type"`
						Amount   float64 `json:"amount"`
						Currency string  `json:"currency"`
					} `json:"price"`
				} `json:"listing"`
			} `json:"result"`
		}
		if json.Unmarshal(fb, &fr) != nil {
			s.tradeDebug("fetch", 200, fb)
			return nil, upstreamError{status: 200, msg: "unexpected fetch response: " + snippet(fb)}
		}
		for _, r := range fr.Result {
			p := r.Listing.Price
			if p == nil || p.Amount <= 0 || p.Currency == "" {
				continue // listing without a price: not evidence of a price
			}
			out.Listings = append(out.Listings, TradeListing{Amount: p.Amount, Currency: p.Currency, Type: p.Type, Indexed: r.Listing.Indexed})
		}
	}
	if b, err := json.Marshal(out); err == nil {
		t.mu.Lock()
		if t.cache == nil {
			t.cache = map[string]tradeCached{}
		}
		for k, c := range t.cache { // keep the cache small
			if s.cfg.Now().Sub(c.at) >= s.cfg.PriceTTL {
				delete(t.cache, k)
			}
		}
		t.cache[key] = tradeCached{at: s.cfg.Now(), body: b}
		t.mu.Unlock()
	}
	return out, nil
}

func (s *Service) handleTradePrice(w http.ResponseWriter, r *http.Request) {
	var pr priceRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 80<<10)).Decode(&pr); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad request"})
		return
	}
	res, err := s.PriceCheck(pr)
	var rl rateLimitedError
	var ue upstreamError
	switch {
	case err == nil:
		writeJSON(w, 200, res)
	case errors.As(err, &rl):
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "rate_limited", "retryAfter": int(rl.wait.Seconds() + 0.999)})
	case errors.As(err, &ue) && ue.status == 400 && (ue.msg == "bad league" || ue.msg == "bad query"):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": ue.msg})
	case errors.As(err, &ue):
		writeJSON(w, http.StatusBadGateway, map[string]any{"error": "upstream", "status": ue.status, "message": ue.msg})
	default:
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "upstream", "message": err.Error()})
	}
}
