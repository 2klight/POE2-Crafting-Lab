package service

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

type fakeHK struct {
	taken map[string]bool
	cur   string
	calls int
}

func (f *fakeHK) Register(mods, vk uint32) error {
	f.calls++
	k := string(rune(vk)) + ":" + string(rune('0'+mods))
	if f.taken[k] {
		return ErrHotkeyInUse
	}
	f.cur = k
	return nil
}
func (f *fakeHK) Unregister() { f.cur = "" }

func TestComboParseValidate(t *testing.T) {
	for in, want := range map[string]string{"ctrl+shift+v": "Ctrl+Shift+V", "Shift + Ctrl + v": "Ctrl+Shift+V", "alt+f9": "Alt+F9", "F8": "F8", "Ctrl+Alt+Numpad5": "Ctrl+Alt+Numpad5", "win+alt+k": "Alt+Win+K"} {
		c, err := ParseCombo(in)
		if err != nil || c.String() != want {
			t.Fatalf("%q → %v %v, want %s", in, c, err, want)
		}
	}
	for in, code := range map[string]string{"Ctrl+C": "reserved", "Ctrl+V": "reserved", "Ctrl+Alt+C": "reserved", "Alt+F4": "reserved", "Shift+V": "need_modifier", "V": "need_modifier", "Space": "need_modifier", "F8": "", "Ctrl+Shift+V": ""} {
		c, err := ParseCombo(in)
		if err != nil || c.Validate() != code {
			t.Fatalf("%s: validate %q, want %q (%v)", in, c.Validate(), code, err)
		}
	}
	for _, bad := range []string{"", "Ctrl+Shift", "Ctrl+Foo", "Ctrl+A+B"} {
		if _, err := ParseCombo(bad); err == nil {
			t.Fatalf("%q should fail", bad)
		}
	}
	c, _ := ParseCombo("Ctrl+Shift+V")
	if m, vk := c.Win32(); m != ModCtrl|ModShift || vk != 'V' {
		t.Fatalf("win32 %x %x", m, vk)
	}
	c, _ = ParseCombo("F12")
	if _, vk := c.Win32(); vk != 0x7B {
		t.Fatalf("F12 vk %x", vk)
	}
}

func TestSettingsHotkeyConflictKeepsPreviousAndPersists(t *testing.T) {
	s, _, _ := setup(t)
	// without a backend (browser / non-Windows): unsupported, settings still saved
	var st struct {
		Settings Settings     `json:"settings"`
		Hotkey   HotkeyStatus `json:"hotkey"`
		Error    string       `json:"error"`
	}
	json.Unmarshal(get(t, s, "/api/settings", tok).Body.Bytes(), &st)
	if st.Settings.Hotkey != DefaultHotkey || st.Settings.Theme != "workshop" || !st.Settings.BringToFront || st.Hotkey.Status != "unsupported" {
		t.Fatalf("defaults: %+v", st)
	}
	f := &fakeHK{taken: map[string]bool{"K:" + string(rune('0'+ModCtrl|ModAlt)): true}}
	if hs := s.SetHotkeyBackend(f); hs.Status != "active" || hs.Combo != DefaultHotkey {
		t.Fatalf("register default: %+v", hs)
	}
	w := post(s, "/api/settings", `{"hotkey":"Ctrl+Alt+K"}`)
	json.Unmarshal(w.Body.Bytes(), &st)
	if w.Code != 409 || st.Error != "conflict" || st.Settings.Hotkey != DefaultHotkey || st.Hotkey.Status != "active" {
		t.Fatalf("conflict must keep the old hotkey: %d %s", w.Code, w.Body)
	}
	if w := post(s, "/api/settings", `{"hotkey":"Ctrl+C"}`); w.Code != 400 || !strings.Contains(w.Body.String(), "reserved") {
		t.Fatalf("reserved: %d %s", w.Code, w.Body)
	}
	w = post(s, "/api/settings", `{"hotkey":"alt+f9","theme":"blue","bringToFront":false}`)
	json.Unmarshal(w.Body.Bytes(), &st)
	if w.Code != 200 || st.Settings.Hotkey != "Alt+F9" || st.Hotkey.Status != "active" || st.Settings.Theme != "blue" || st.Settings.BringToFront {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	// 7.2.0: the interface is "new" unless the user chose the classic one; a request without the field keeps the choice
	if s.Settings().UI != "new" {
		t.Fatalf("default interface: %q", s.Settings().UI)
	}
	if w := post(s, "/api/settings", `{"ui":"old"}`); w.Code != 200 || s.Settings().UI != "old" {
		t.Fatalf("classic interface not saved: %d %q", w.Code, s.Settings().UI)
	}
	if w := post(s, "/api/settings", `{"ui":"glass"}`); w.Code != 400 {
		t.Fatalf("unknown interface accepted")
	}
	// 7.4.0: the winter look follows the season until the user decides
	if s.Settings().Snow != "auto" {
		t.Fatalf("default snow: %q", s.Settings().Snow)
	}
	if w := post(s, "/api/settings", `{"snow":"off"}`); w.Code != 200 || s.Settings().Snow != "off" {
		t.Fatalf("snow not saved: %d %q", w.Code, s.Settings().Snow)
	}
	if w := post(s, "/api/settings", `{"snow":"blizzard"}`); w.Code != 400 {
		t.Fatalf("unknown snow value accepted")
	}
	if w := post(s, "/api/settings", `{"theme":"pink"}`); w.Code != 400 {
		t.Fatalf("bad theme accepted")
	}
	// persisted: a new service on the same data folder (= app restart / update) reads it back
	s2 := New(Config{DataRoot: s.cfg.DataRoot, Token: "tok"})
	if got := s2.Settings(); got.Hotkey != "Alt+F9" || got.Theme != "blue" || got.UI != "old" || got.Snow != "off" || got.BringToFront {
		t.Fatalf("not persisted: %+v", got)
	}
	w = post(s, "/api/settings/reset", ``)
	json.Unmarshal(w.Body.Bytes(), &st)
	if !reflect.DeepEqual(st.Settings, DefaultSettings()) || st.Hotkey.Status != "active" || st.Hotkey.Combo != DefaultHotkey {
		t.Fatalf("reset: %s", w.Body)
	}
}

func TestClipEventsStreamAndPending(t *testing.T) {
	s, _, _ := setup(t)
	if ClassifyClip("") != "empty" || ClassifyClip("hello") != "not_item" || ClassifyClip("Item Class: Boots\nRarity: Rare") != "item" {
		t.Fatal("classify")
	}
	// no page open: the event waits for the window the launcher opens
	if n := s.PushClip("Item Class: Boots\nRarity: Rare\nX", nil); n != 0 {
		t.Fatal("no subscribers expected")
	}
	var p struct{ Event *ClipEvent }
	json.Unmarshal(get(t, s, "/api/clip/pending", tok).Body.Bytes(), &p)
	if p.Event == nil || p.Event.Status != "item" || !strings.HasPrefix(p.Event.Text, "Item Class") {
		t.Fatalf("pending: %+v", p.Event)
	}
	json.Unmarshal(get(t, s, "/api/clip/pending", tok).Body.Bytes(), &p)
	if p.Event != nil {
		t.Fatal("pending must be consumed once")
	}
	// event stream over a real listener (token in the query)
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	s.SetAddr(l.Addr().String())
	srv := &http.Server{Handler: s}
	srv.RegisterOnShutdown(s.closeEvents)
	go srv.Serve(l)
	defer srv.Close()
	if r, _ := http.Get("http://" + l.Addr().String() + "/api/events?token=bad"); r.StatusCode != 403 {
		t.Fatalf("events without the token: %d", r.StatusCode)
	}
	resp, err := http.Get("http://" + l.Addr().String() + "/api/events?token=tok")
	if err != nil || resp.Header.Get("Content-Type") != "text/event-stream" {
		t.Fatal(err, resp.Header)
	}
	rd := bufio.NewReader(resp.Body)
	for i := 0; i < 50 && s.Pages() == 0; i++ {
		time.Sleep(10 * time.Millisecond)
	}
	if n := s.PushClip("", nil); n != 1 {
		t.Fatalf("delivered to %d pages", n)
	}
	s.PushClip("", errors.New("clipboard busy"))
	var got []ClipEvent
	for len(got) < 2 {
		line, err := rd.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		if strings.HasPrefix(line, "data: ") {
			var ev ClipEvent
			json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev)
			got = append(got, ev)
		}
	}
	if got[0].Status != "empty" || got[1].Status != "error" || got[1].Seq <= got[0].Seq {
		t.Fatalf("events: %+v", got)
	}
	// shutdown ends the open stream (idle shutdown must not hang on it)
	done := make(chan struct{})
	go func() { srv.Shutdown(context.Background()); close(done) }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("shutdown waited for the event stream")
	}
}

func TestCustomColors(t *testing.T) {
	ok := map[string]string{"accent": "#c850dc", "bg": "#0c1411", "text": "#e0e4e2", "good": "#89b99a", "bad": "#da7b69", "info": "#92b8d4"}
	if !validColors(ok) || !validColors(nil) {
		t.Fatal("a full palette and no palette are both valid")
	}
	for name, c := range map[string]map[string]string{"missing": {"accent": "#c850dc"}, "css": {"accent": "red;}", "bg": "#0c1411", "text": "#e0e4e2", "good": "#89b99a", "bad": "#da7b69", "info": "#92b8d4"}} {
		if validColors(c) {
			t.Fatalf("%s: must be refused", name)
		}
	}
	dir := t.TempDir()
	s := New(Config{DataRoot: dir})
	st := DefaultSettings()
	st.Theme, st.Colors = "custom", ok
	if err := s.saveSettings(st); err != nil {
		t.Fatal(err)
	}
	if got := New(Config{DataRoot: dir}).loadSettings(); got.Theme != "custom" || got.Colors["accent"] != "#c850dc" {
		t.Fatalf("not kept across a restart: %+v", got)
	}
}
