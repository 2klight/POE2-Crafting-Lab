package service

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fakeDesk struct {
	game        bool
	seq         uint32
	clip, under string // clipboard text, item under the cursor
	delay       time.Duration
	sendErr     error
	sent, reads int
}

func (f *fakeDesk) GameActive() bool     { return f.game }
func (f *fakeDesk) ClipboardSeq() uint32 { return f.seq }
func (f *fakeDesk) ReadClipboardText() (string, error) {
	f.reads++
	return f.clip, nil
}
func (f *fakeDesk) SendCopy() error {
	f.sent++
	time.Sleep(f.delay)
	if f.sendErr == nil && f.under != "" {
		f.clip = f.under
		f.seq++
	}
	return f.sendErr
}

const clipA, clipB = "Item Class: Rings\nRarity: Rare\nA", "Item Class: Boots\nRarity: Rare\nB"

func TestCaptureOnePressOneCopyOneRead(t *testing.T) {
	d := &fakeDesk{game: true, seq: 5, clip: "notes", under: clipA}
	c := &Capture{Desk: d, Wait: 40 * time.Millisecond, Step: time.Millisecond}
	text, err, ok := c.Run(true)
	if text != clipA || err != nil || !ok || d.sent != 1 || d.reads != 1 {
		t.Fatalf("copy: %q %v %v sent %d reads %d", text, err, ok, d.sent, d.reads)
	}
	// no item under the cursor: the item shown before must not come back as a new result
	d.under = ""
	if text, err, _ = c.Run(true); text != "" || !errors.Is(err, ErrNotCopied) || d.sent != 2 || d.reads != 1 {
		t.Fatalf("nothing copied: %q %v sent %d reads %d", text, err, d.sent, d.reads)
	}
	// the same item again is a new copy
	d.under = clipA
	if text, err, _ = c.Run(true); text != clipA || err != nil {
		t.Fatalf("same item: %q %v", text, err)
	}
	// the old habit still works: Ctrl+C by hand, cursor moved away, then the hotkey
	d.under, d.clip = "", clipB
	d.seq++
	if text, err, _ = c.Run(true); text != clipB || err != nil {
		t.Fatalf("copied by hand: %q %v", text, err)
	}
	// but some other text in the clipboard is not a result
	d.clip = "https://example.com"
	d.seq++
	if text, err, _ = c.Run(true); text != "" || !errors.Is(err, ErrNotCopied) {
		t.Fatalf("foreign text: %q %v", text, err)
	}
	// input blocked (the game runs as administrator)
	d.sendErr, d.under = errors.New("input_blocked"), clipA
	if _, err, _ = c.Run(true); !errors.Is(err, ErrNotCopied) {
		t.Fatalf("blocked input: %v", err)
	}
}

func TestCaptureSendsNothingOutsideTheGame(t *testing.T) {
	d := &fakeDesk{game: false, clip: clipA, under: clipB}
	c := &Capture{Desk: d, Wait: 20 * time.Millisecond, Step: time.Millisecond}
	if text, _, _ := c.Run(true); text != clipA || d.sent != 0 {
		t.Fatalf("outside the game: %q, sent %d", text, d.sent)
	}
	d.game = true
	if text, _, _ := c.Run(false); text != clipA || d.sent != 0 { // switched off in Settings
		t.Fatalf("switched off: %q, sent %d", text, d.sent)
	}
}

func TestCaptureDropsAPressDuringAnother(t *testing.T) {
	d := &fakeDesk{game: true, under: clipA, delay: 60 * time.Millisecond}
	c := &Capture{Desk: d, Wait: 100 * time.Millisecond, Step: time.Millisecond}
	done := make(chan bool)
	go func() { _, _, ok := c.Run(true); done <- ok }()
	time.Sleep(15 * time.Millisecond)
	if _, _, ok := c.Run(true); ok {
		t.Fatal("a second press started a second copy")
	}
	if !<-done || d.sent != 1 {
		t.Fatalf("sent %d", d.sent)
	}
}

func TestHotkeyMigrationAndAutoCopy(t *testing.T) {
	load := func(js string) Settings {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, "settings.json"), []byte(js), 0o644); err != nil {
			t.Fatal(err)
		}
		return New(Config{DataRoot: dir}).loadSettings()
	}
	if s := load(`{"hotkey":"Ctrl+Shift+V","theme":"blue"}`); s.Hotkey != DefaultHotkey || !s.CopiesItem() || s.Theme != "blue" {
		t.Fatalf("old default: %+v", s)
	}
	if s := load(`{"hotkey":"Alt+F9"}`); s.Hotkey != "Alt+F9" || !s.CopiesItem() {
		t.Fatalf("own key must stay: %+v", s)
	}
	if s := load(`{"hotkey":"Ctrl+Shift+V","autoCopy":false}`); s.Hotkey != "Ctrl+Shift+V" || s.CopiesItem() {
		t.Fatalf("chosen in 7.2.0: %+v", s)
	}
}

type takenBackend struct{ taken, got uint32 }

func (b *takenBackend) Register(_, vk uint32) error {
	if vk == b.taken {
		return ErrHotkeyInUse
	}
	b.got = vk
	return nil
}
func (b *takenBackend) Unregister() {}

func TestDefaultHotkeyTakenFallsBack(t *testing.T) {
	s, b := New(Config{DataRoot: t.TempDir()}), &takenBackend{taken: 'G'}
	if st := s.SetHotkeyBackend(b); st.Status != "active" || st.Combo != "Ctrl+Shift+V" || b.got != 'V' || s.Settings().Hotkey != "Ctrl+Shift+V" {
		t.Fatalf("fallback: %+v %+v", st, b)
	}
}

func TestClipRead(t *testing.T) {
	clip := clipA
	s := New(Config{DataRoot: t.TempDir(), Token: "t", ReadClipboard: func() (string, error) { return clip, nil }})
	call := func(token string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/clip/read", nil)
		r.Header.Set("X-PCL-Token", token)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w
	}
	if w := call("t"); w.Code != 200 || !strings.Contains(w.Body.String(), "Item Class: Rings") {
		t.Fatalf("item: %d %s", w.Code, w.Body)
	}
	clip = "my secret text"
	if w := call("t"); w.Code != 200 || strings.Contains(w.Body.String(), "secret") || !strings.Contains(w.Body.String(), "not_item") {
		t.Fatalf("other text must not leave the service: %s", w.Body)
	}
	if w := call("wrong"); w.Code == 200 {
		t.Fatal("read without the token")
	}
}
