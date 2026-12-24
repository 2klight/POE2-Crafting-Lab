package service

// Global hotkey + clipboard import, OS-independent part: key-combination parsing and validation, persistent
// settings (settings.json next to config.json, so they survive app updates), and the clipboard events that the
// page receives over Server-Sent Events. The Windows launcher plugs in the real hotkey (RegisterHotKey) and the
// clipboard reader; other builds report the hotkey as unsupported. The game process is never touched: the only
// data source is the item text the game itself puts into the clipboard (capture.go).

import (
	"encoding/json"
	"errors"
	"fmt"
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

// DefaultHotkey is used on first start and by "Reset to Default".
// Alt+G: one hand, away from the movement and skill keys; a held Alt already shows the tiers in the game.
const DefaultHotkey = "Alt+G"

// oldDefaultHotkey was the default before 7.2.0; whoever never chose a key of their own moves to the new default.
const oldDefaultHotkey = "Ctrl+Shift+V"

// Themes the page offers (CSS palettes); the service only validates the id.
var Themes = []string{"workshop", "amber", "blue", "custom"}

// ColorKeys are the picked colours of the "custom" theme (7.0.0); the page derives every shade from them.
var ColorKeys = []string{"accent", "bg", "text", "good", "bad", "info"}

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)

// validColors: exactly the known keys, each "#rrggbb"; nil = none picked yet.
func validColors(c map[string]string) bool {
	if c == nil {
		return true
	}
	if len(c) != len(ColorKeys) {
		return false
	}
	for _, k := range ColorKeys {
		if !hexColor.MatchString(c[k]) {
			return false
		}
	}
	return true
}

// ErrHotkeyInUse means another program (or Windows) already owns the combination.
var ErrHotkeyInUse = errors.New("hotkey already registered")

// HotkeyBackend registers one global hotkey (the Windows launcher implements it with RegisterHotKey).
type HotkeyBackend interface {
	Register(mods, vk uint32) error
	Unregister()
}

// Win32 modifier flags for RegisterHotKey.
const (
	ModAlt   = 0x1
	ModCtrl  = 0x2
	ModShift = 0x4
	ModWin   = 0x8
)

// Combo is a key combination such as Alt+G.
type Combo struct {
	Ctrl, Alt, Shift, Win bool
	Key                   string
}

var keyVK = func() map[string]uint32 {
	m := map[string]uint32{"Space": 0x20, "PageUp": 0x21, "PageDown": 0x22, "End": 0x23, "Home": 0x24, "Insert": 0x2D, "Delete": 0x2E,
		"Pause": 0x13, "ScrollLock": 0x91, "Backquote": 0xC0, "Minus": 0xBD, "Equal": 0xBB, "BracketLeft": 0xDB, "BracketRight": 0xDD,
		"Backslash": 0xDC, "Semicolon": 0xBA, "Quote": 0xDE, "Comma": 0xBC, "Period": 0xBE, "Slash": 0xBF}
	for c := 'A'; c <= 'Z'; c++ {
		m[string(c)] = uint32(c)
	}
	for c := '0'; c <= '9'; c++ {
		m[string(c)] = uint32(c)
	}
	for i := 1; i <= 24; i++ {
		m["F"+strconv.Itoa(i)] = uint32(0x70 + i - 1)
	}
	for i := 0; i <= 9; i++ {
		m["Numpad"+strconv.Itoa(i)] = uint32(0x60 + i)
	}
	return m
}()

// reserved combinations: system shortcuts, clipboard keys and the game's own item-copy keys.
var reserved = map[string]string{
	"Ctrl+C": "copy", "Ctrl+V": "paste", "Ctrl+X": "cut", "Ctrl+A": "select all", "Ctrl+Z": "undo", "Ctrl+Y": "redo",
	"Ctrl+Alt+C": "Path of Exile advanced item copy", "Alt+F4": "close window", "Ctrl+Alt+Delete": "Windows security", "Ctrl+Shift+Esc": "Task Manager",
	"Win+L": "lock", "Win+D": "desktop", "Win+R": "run", "Win+E": "explorer", "Win+V": "clipboard history", "Win+Shift+S": "screenshot",
	"Ctrl+Alt+Del": "Windows security", "Alt+Space": "window menu", "Alt+Enter": "full screen",
}

// ParseCombo reads "Ctrl+Shift+V" (case-insensitive modifiers, canonical key names).
func ParseCombo(s string) (Combo, error) {
	var c Combo
	parts := strings.Split(strings.TrimSpace(s), "+")
	for i, p := range parts {
		p = strings.TrimSpace(p)
		switch strings.ToLower(p) {
		case "ctrl", "control":
			c.Ctrl = true
			continue
		case "alt":
			c.Alt = true
			continue
		case "shift":
			c.Shift = true
			continue
		case "win", "meta", "super":
			c.Win = true
			continue
		}
		if i != len(parts)-1 || c.Key != "" {
			return c, fmt.Errorf("unknown_key")
		}
		k := p
		if len(k) == 1 {
			k = strings.ToUpper(k)
		} else if len(k) > 1 && (k[0] == 'f' || k[0] == 'F') {
			if _, err := strconv.Atoi(k[1:]); err == nil {
				k = "F" + k[1:]
			}
		}
		if _, ok := keyVK[k]; !ok {
			return c, fmt.Errorf("unknown_key")
		}
		c.Key = k
	}
	if c.Key == "" {
		return c, fmt.Errorf("no_key")
	}
	return c, nil
}

// String gives the canonical form (Ctrl+Alt+Shift+Win+Key).
func (c Combo) String() string {
	var p []string
	if c.Ctrl {
		p = append(p, "Ctrl")
	}
	if c.Alt {
		p = append(p, "Alt")
	}
	if c.Shift {
		p = append(p, "Shift")
	}
	if c.Win {
		p = append(p, "Win")
	}
	return strings.Join(append(p, c.Key), "+")
}

// Validate returns "" or an error code: need_modifier (letters, digits and keys like Space need Ctrl / Alt / Win;
// F-keys and Pause/ScrollLock may stand alone) or reserved.
func (c Combo) Validate() string {
	if _, ok := reserved[c.String()]; ok {
		return "reserved"
	}
	alone := strings.HasPrefix(c.Key, "F") && len(c.Key) > 1 || c.Key == "Pause" || c.Key == "ScrollLock"
	if !alone && !c.Ctrl && !c.Alt && !c.Win {
		return "need_modifier"
	}
	return ""
}

// Win32 gives RegisterHotKey's modifiers and virtual-key code.
func (c Combo) Win32() (mods, vk uint32) {
	if c.Ctrl {
		mods |= ModCtrl
	}
	if c.Alt {
		mods |= ModAlt
	}
	if c.Shift {
		mods |= ModShift
	}
	if c.Win {
		mods |= ModWin
	}
	return mods, keyVK[c.Key]
}

// ------------------------------------------------------------------ settings.json

// Settings persisted in %LOCALAPPDATA%\PoE2 Crafting Lab\settings.json (outside the program folder).
type Settings struct {
	Hotkey       string            `json:"hotkey"`
	Theme        string            `json:"theme"`
	BringToFront bool              `json:"bringToFront"`
	UpdateURL    string            `json:"updateURL,omitempty"` // empty = DefaultUpdateURL (release channel of the published app)
	Overlay      bool              `json:"overlay"`             // the hotkey shows the compact window on top of the game (5.6.0)
	TradeAuto    bool              `json:"tradeAuto"`           // trade searches start without a click (off by default since 7.0.3)
	Colors       map[string]string `json:"colors,omitempty"`    // the "custom" theme
	UI           string            `json:"ui"`                  // interface: new (default since 7.2.0) | old
	Snow         string            `json:"snow"`                // winter look (7.4.0): auto (December and January) | on | off
	AutoCopy     *bool             `json:"autoCopy"`            // the hotkey copies the item in the game itself (7.2.0); nil in a file = written by an older version
}

// validUpdateURL: empty (default channel) or an https address of a latest.json.
func validUpdateURL(u string) bool {
	if u == "" {
		return true
	}
	p, err := url.Parse(u)
	return err == nil && p.Scheme == "https" && p.Host != "" && len(u) <= 512 && strings.HasSuffix(p.Path, ".json")
}

// CopiesItem: the hotkey presses the game's copy key by itself.
func (s Settings) CopiesItem() bool { return s.AutoCopy == nil || *s.AutoCopy }

// DefaultSettings are the first-start values.
func DefaultSettings() Settings {
	on := true
	return Settings{Hotkey: DefaultHotkey, Theme: "workshop", BringToFront: true, UI: "new", Snow: "auto", AutoCopy: &on}
}

func validTheme(t string) bool {
	for _, x := range Themes {
		if x == t {
			return true
		}
	}
	return false
}

func (s *Service) settingsPath() string { return filepath.Join(s.cfg.DataRoot, "settings.json") }

func (s *Service) loadSettings() Settings {
	st := DefaultSettings()
	if s.cfg.DataRoot == "" {
		return st
	}
	b, err := os.ReadFile(s.settingsPath())
	if err != nil {
		return st
	}
	var f Settings
	if json.Unmarshal(b, &f) != nil {
		return st
	}
	if c, err := ParseCombo(f.Hotkey); err == nil && c.Validate() == "" {
		st.Hotkey = c.String()
	}
	if f.AutoCopy != nil {
		st.AutoCopy = f.AutoCopy
	} else if st.Hotkey == oldDefaultHotkey {
		st.Hotkey = DefaultHotkey
	}
	if validTheme(f.Theme) {
		st.Theme = f.Theme
	}
	if validColors(f.Colors) {
		st.Colors = f.Colors
	}
	st.BringToFront = f.BringToFront
	st.Overlay = f.Overlay
	st.TradeAuto = f.TradeAuto
	if f.UI == "old" {
		st.UI = "old"
	}
	if f.Snow == "on" || f.Snow == "off" {
		st.Snow = f.Snow
	}
	if validUpdateURL(f.UpdateURL) {
		st.UpdateURL = f.UpdateURL
	}
	return st
}

func (s *Service) saveSettings(st Settings) error {
	if s.cfg.DataRoot == "" {
		return nil
	}
	b, _ := json.MarshalIndent(st, "", "  ")
	return writeFileAtomic(s.settingsPath(), b)
}

// HotkeyStatus as shown in Settings: active | conflict | not_registered | unsupported.
type HotkeyStatus struct {
	Combo  string `json:"combo"`
	Status string `json:"status"`
	Error  string `json:"error,omitempty"`
	Global bool   `json:"global"`
}

type hotkeyState struct {
	mu       sync.Mutex
	backend  HotkeyBackend
	settings Settings
	status   HotkeyStatus
	loaded   bool
}

// Settings returns the current settings (loaded from disk on first use).
func (s *Service) Settings() Settings {
	s.hk.mu.Lock()
	defer s.hk.mu.Unlock()
	s.ensureSettings()
	return s.hk.settings
}

func (s *Service) ensureSettings() {
	if !s.hk.loaded {
		s.hk.settings = s.loadSettings()
		s.hk.status = HotkeyStatus{Combo: s.hk.settings.Hotkey, Status: "unsupported"}
		s.hk.loaded = true
	}
}

// SetHotkeyBackend plugs in the OS hotkey and registers the saved combination.
func (s *Service) SetHotkeyBackend(b HotkeyBackend) HotkeyStatus {
	s.hk.mu.Lock()
	defer s.hk.mu.Unlock()
	s.ensureSettings()
	s.hk.backend = b
	s.hk.status = s.registerLocked(s.hk.settings.Hotkey)
	if s.hk.status.Status == "conflict" && s.hk.settings.Hotkey == DefaultHotkey {
		// another program owns the default: the previous default is better than no key at all
		if st := s.registerLocked(oldDefaultHotkey); st.Status == "active" {
			s.hk.settings.Hotkey, s.hk.status = oldDefaultHotkey, st
		}
	}
	return s.hk.status
}

func (s *Service) registerLocked(combo string) HotkeyStatus {
	st := HotkeyStatus{Combo: combo, Global: s.hk.backend != nil}
	if s.hk.backend == nil {
		st.Status = "unsupported"
		return st
	}
	c, err := ParseCombo(combo)
	if err != nil {
		st.Status, st.Error = "not_registered", err.Error()
		return st
	}
	mods, vk := c.Win32()
	if err := s.hk.backend.Register(mods, vk); err != nil {
		if errors.Is(err, ErrHotkeyInUse) {
			st.Status, st.Error = "conflict", "in_use"
		} else {
			st.Status, st.Error = "not_registered", err.Error()
		}
		return st
	}
	st.Status = "active"
	return st
}

// ------------------------------------------------------------------ clipboard events

// ClipEvent is what the page receives after a hotkey press.
type ClipEvent struct {
	Seq    int64  `json:"seq"`
	Status string `json:"status"` // item | not_item | empty | not_copied | error
	Text   string `json:"text,omitempty"`
	At     string `json:"at"`
	Error  string `json:"error,omitempty"`
}

type clipHub struct {
	mu      sync.Mutex
	seq     int64
	subs    map[chan []byte]struct{}
	pending *ClipEvent
	last    *ClipEvent // newest item event, for a window that opens after the hotkey (the compact window)
	closing chan struct{}
	closed  bool
}

func (h *clipHub) init() {
	if h.subs == nil {
		h.subs = map[chan []byte]struct{}{}
		h.closing = make(chan struct{})
	}
}

// ClassifyClip decides what the copied text is (an item copied with the game's Ctrl+C starts with "Item Class:").
func ClassifyClip(text string) string {
	t := strings.TrimSpace(text)
	if t == "" {
		return "empty"
	}
	if strings.Contains(t, "Item Class:") || strings.Contains(t, "Rarity:") && strings.Contains(t, "--------") {
		return "item"
	}
	return "not_item"
}

// PushClip sends the clipboard text read after a hotkey press to every open page. It returns how many pages got it;
// with none, the event waits (GET /api/clip/pending) for the window the launcher opens.
func (s *Service) PushClip(text string, readErr error) int {
	h := &s.clip
	h.mu.Lock()
	defer h.mu.Unlock()
	h.init()
	h.seq++
	ev := ClipEvent{Seq: h.seq, At: s.cfg.Now().UTC().Format(time.RFC3339)}
	if errors.Is(readErr, ErrNotCopied) {
		ev.Status = "not_copied"
	} else if readErr != nil {
		ev.Status, ev.Error = "error", readErr.Error()
	} else {
		ev.Status = ClassifyClip(text)
		if ev.Status == "item" {
			if len(text) > 20000 {
				text = text[:20000]
			}
			ev.Text = text
		}
	}
	if ev.Status == "item" {
		e := ev
		h.last = &e
	}
	b, _ := json.Marshal(ev)
	n := 0
	for ch := range h.subs {
		select {
		case ch <- b:
			n++
		default:
		}
	}
	if n == 0 {
		h.pending = &ev
	} else {
		h.pending = nil
	}
	return n
}

// Pages returns the number of pages listening for clipboard events.
func (s *Service) Pages() int {
	s.clip.mu.Lock()
	defer s.clip.mu.Unlock()
	return len(s.clip.subs)
}

func (s *Service) closeEvents() {
	s.clip.mu.Lock()
	defer s.clip.mu.Unlock()
	s.clip.init()
	if !s.clip.closed {
		s.clip.closed = true
		close(s.clip.closing)
	}
}

func (s *Service) events(w http.ResponseWriter, r *http.Request) {
	fl, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	ch := make(chan []byte, 8)
	s.clip.mu.Lock()
	s.clip.init()
	s.clip.subs[ch] = struct{}{}
	closing := s.clip.closing
	s.clip.mu.Unlock()
	defer func() { s.clip.mu.Lock(); delete(s.clip.subs, ch); s.clip.mu.Unlock() }()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	fmt.Fprint(w, "retry: 3000\n\n")
	fl.Flush()
	t := time.NewTicker(25 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-closing:
			return
		case b := <-ch:
			fmt.Fprintf(w, "event: clip\ndata: %s\n\n", b)
			fl.Flush()
		case <-t.C:
			fmt.Fprint(w, ": keep-alive\n\n")
			fl.Flush()
		}
	}
}

// ------------------------------------------------------------------ HTTP: /api/settings, /api/clip/pending, test hook

func (s *Service) settingsAPI(w http.ResponseWriter, r *http.Request) {
	s.hk.mu.Lock()
	defer s.hk.mu.Unlock()
	s.ensureSettings()
	reply := func(code int, extra map[string]any) {
		out := map[string]any{"settings": s.hk.settings, "hotkey": s.hk.status, "defaults": DefaultSettings(), "themes": Themes}
		for k, v := range extra {
			out[k] = v
		}
		writeJSON(w, code, out)
	}
	if r.Method == http.MethodGet {
		reply(200, nil)
		return
	}
	if r.URL.Path == "/api/settings/reset" {
		def := DefaultSettings()
		s.hk.settings = def
		s.hk.status = s.registerLocked(def.Hotkey)
		if err := s.saveSettings(def); err != nil {
			reply(500, map[string]any{"error": "save"})
			return
		}
		reply(200, nil)
		return
	}
	var in struct {
		Hotkey       *string           `json:"hotkey"`
		Theme        *string           `json:"theme"`
		BringToFront *bool             `json:"bringToFront"`
		UpdateURL    *string           `json:"updateURL"`
		Overlay      *bool             `json:"overlay"`
		TradeAuto    *bool             `json:"tradeAuto"`
		Colors       map[string]string `json:"colors"`
		UI           *string           `json:"ui"`
		Snow         *string           `json:"snow"`
		AutoCopy     *bool             `json:"autoCopy"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in); err != nil {
		reply(400, map[string]any{"error": "bad_request"})
		return
	}
	next := s.hk.settings
	if in.Theme != nil {
		if !validTheme(*in.Theme) {
			reply(400, map[string]any{"error": "bad_theme"})
			return
		}
		next.Theme = *in.Theme
	}
	if in.Colors != nil {
		if !validColors(in.Colors) {
			reply(400, map[string]any{"error": "bad_colors"})
			return
		}
		next.Colors = in.Colors
	}
	if in.BringToFront != nil {
		next.BringToFront = *in.BringToFront
	}
	if in.Overlay != nil {
		next.Overlay = *in.Overlay
	}
	if in.TradeAuto != nil {
		next.TradeAuto = *in.TradeAuto
	}
	if in.AutoCopy != nil {
		next.AutoCopy = in.AutoCopy
	}
	if in.UI != nil {
		if *in.UI != "new" && *in.UI != "old" {
			reply(400, map[string]any{"error": "bad_ui"})
			return
		}
		next.UI = *in.UI
	}
	if in.Snow != nil {
		if *in.Snow != "auto" && *in.Snow != "on" && *in.Snow != "off" {
			reply(400, map[string]any{"error": "bad_snow"})
			return
		}
		next.Snow = *in.Snow
	}
	if in.UpdateURL != nil {
		u := strings.TrimSpace(*in.UpdateURL)
		if !validUpdateURL(u) {
			reply(400, map[string]any{"error": "bad_update_url"})
			return
		}
		next.UpdateURL = u
		s.upd.mu.Lock()
		s.upd.checked = time.Time{} // re-check on the next request
		s.upd.mu.Unlock()
	}
	status := s.hk.status
	if in.Hotkey != nil {
		c, err := ParseCombo(*in.Hotkey)
		if err != nil {
			reply(400, map[string]any{"error": err.Error()})
			return
		}
		if code := c.Validate(); code != "" {
			reply(400, map[string]any{"error": code, "reason": reserved[c.String()]})
			return
		}
		next.Hotkey = c.String()
		if next.Hotkey != s.hk.settings.Hotkey || status.Status != "active" {
			status = s.registerLocked(next.Hotkey)
			if status.Status == "conflict" {
				// keep the previous working combination
				if s.hk.backend != nil {
					s.hk.status = s.registerLocked(s.hk.settings.Hotkey)
				}
				reply(409, map[string]any{"error": "conflict", "tried": next.Hotkey})
				return
			}
		}
	}
	if err := s.saveSettings(next); err != nil {
		reply(500, map[string]any{"error": "save"})
		return
	}
	s.hk.settings, s.hk.status = next, status
	reply(200, nil)
}

func (s *Service) clipPending(w http.ResponseWriter) {
	s.clip.mu.Lock()
	ev := s.clip.pending
	s.clip.pending = nil
	s.clip.mu.Unlock()
	writeJSON(w, 200, map[string]any{"event": ev})
}

// clipLast returns the newest item event of the last 10 minutes (GET /api/clip/last) without consuming it.
func (s *Service) clipLast(w http.ResponseWriter) {
	s.clip.mu.Lock()
	ev := s.clip.last
	s.clip.mu.Unlock()
	if ev == nil {
		writeJSON(w, 200, map[string]any{"event": nil})
		return
	}
	if t, err := time.Parse(time.RFC3339, ev.At); err == nil && s.cfg.Now().Sub(t) > 10*time.Minute {
		writeJSON(w, 200, map[string]any{"event": nil})
		return
	}
	writeJSON(w, 200, map[string]any{"event": ev})
}
