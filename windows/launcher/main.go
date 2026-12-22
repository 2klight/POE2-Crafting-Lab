//go:build windows

// PoE2 Crafting Lab launcher: the whole app (one offline HTML file with data, icons and translations) is embedded
// in this exe. On start it writes the page to %LOCALAPPDATA%\PoE2 Crafting Lab\app and opens it as an app window
// of Microsoft Edge (or Google Chrome) with its own profile in %LOCALAPPDATA%\PoE2 Crafting Lab\profile,
// where the app keeps item history and settings. No server, no network, no command line.
package main

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pcl-win/internal/service"
	"pcl-win/internal/win"
)

//go:embed app.html
var page []byte

var version = "dev"
var build = "dev"

func tr(uk, en string) string {
	if win.Ukrainian() {
		return uk
	}
	return en
}

func fail(err error, what string) {
	win.MessageBox(win.AppName, tr("Не вдалося запустити PoE2 Crafting Lab: ", "PoE2 Crafting Lab could not start: ")+what+"\n\n"+err.Error(), win.MB_OK|win.MB_ICONERROR)
	os.Exit(1)
}

// writePage refreshes the page only when this exe carries a different build (keeps the file stable otherwise).
func writePage(dir string) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	sum := sha256.Sum256(page)
	stamp := version + " " + build + " " + hex.EncodeToString(sum[:8])
	index := filepath.Join(dir, "index.html")
	stampFile := filepath.Join(dir, "build.txt")
	if old, err := os.ReadFile(stampFile); err == nil && bytes.Equal(bytes.TrimSpace(old), []byte(stamp)) {
		if st, err := os.Stat(index); err == nil && st.Size() == int64(len(page)) {
			return index, nil
		}
	}
	tmp := index + ".new"
	if err := os.WriteFile(tmp, page, 0o644); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, index); err != nil {
		os.Remove(index)
		if err := os.Rename(tmp, index); err != nil {
			return "", err
		}
	}
	_ = os.WriteFile(stampFile, []byte(stamp+"\n"), 0o644)
	return index, nil
}

func openWindow(target string) {
	browser, _ := win.FindBrowser()
	if browser == "" {
		win.MessageBox(win.AppName, tr("Microsoft Edge або Google Chrome не знайдено. Застосунок відкриється у браузері за замовчуванням.",
			"Microsoft Edge or Google Chrome was not found. The app opens in your default browser."), win.MB_OK|win.MB_ICONWARN)
		if err := win.OpenWithShell(target); err != nil {
			fail(err, target)
		}
		return
	}
	profile := filepath.Join(win.DataRoot(), "profile")
	args := []string{"--app=" + target, "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--disable-sync",
		"--disable-background-networking", "--disable-component-update", "--window-size=1440,960"}
	if err := win.Start(browser, args...); err != nil {
		fail(err, browser)
	}
}

func main() {
	root := win.DataRoot()
	if err := os.MkdirAll(root, 0o755); err != nil {
		fail(err, tr("немає доступу до папки даних ", "cannot write the data folder ")+root)
	}
	// A running instance (another window of the app) already serves the page: just open a window.
	if u := service.Probe(); u != "" {
		if !hasArg("/nowindow") {
			openWindow(u)
		}
		return
	}
	l, err := service.Listen()
	if err != nil {
		// No local port: open the offline page without prices and data updates.
		index, werr := writePage(filepath.Join(root, "app"))
		if werr != nil {
			fail(werr, root)
		}
		openWindow((&url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(index)}).String())
		return
	}
	cfg := service.ReadLocalConfig(root)
	ua := ""
	if cfg.Contact != "" {
		ua = "PoE2CraftingLab/" + version + " (+desktop app; contact: " + cfg.Contact + ")"
	}
	self, _ := os.Executable()
	installed := self != "" && strings.EqualFold(filepath.Clean(filepath.Dir(self)), filepath.Clean(win.InstallDir()))
	appURL := "http://" + l.Addr().String() + "/"
	s := service.New(service.Config{DataRoot: root, Page: page, Version: version, Build: build, NinjaBase: cfg.NinjaBase, UserAgent: ua,
		Installed: installed,
		// the downloaded, verified Setup.exe runs detached; it stops this service (run.json → /api/quit) before replacing files
		RunInstaller: func(path string, args ...string) error { return win.Start(path, args...) },
		// links from the page open in the system's default browser, not in the app window's Edge/Chrome profile
		OpenURL: win.OpenWithShell, ReadClipboard: win.ReadClipboardText, ShowOverlay: func() error { showOverlay(appURL); return nil },
		HideOverlay: func() error {
			if x, y, ok := win.HideOverlay(); ok {
				saveOverlayPos(x, y)
			}
			return nil
		}})
	// Global hotkey: the player points at an item in the game and presses it. The app presses the game's own copy key
	// once and sends the copied text to the open page. With no window open, a new one opens and picks the item up.
	capture := &service.Capture{Desk: win.Desk{}}
	hk := win.StartHotkeys(func() {
		text, err, ok := capture.Run(s.Settings().CopiesItem())
		if !ok {
			return // the previous press is still at work
		}
		pages := s.PushClip(text, err)
		if s.Settings().Overlay { // compact window on top of the game; the main window stays where it is
			showOverlay(appURL)
			return
		}
		if s.Settings().BringToFront || pages == 0 {
			if !win.FocusWindowByTitle("PoE2 Crafting Lab") && pages == 0 {
				openWindow(appURL)
			}
		}
	})
	s.SetHotkeyBackend(hk)
	// After a self-update Setup starts the new version with /nowindow: the window that asked for the update reloads itself.
	if !hasArg("/nowindow") {
		openWindow(appURL)
	}
	// The page pings every minute while any window is open; the service stops 10 minutes after the last one closed.
	if err := service.Serve(l, s, 10*time.Minute); err != nil {
		fail(err, l.Addr().String())
	}
}

// Mini overlay (5.8.0): a small window with the next step, on top of the game, without taking the keyboard.
const overlayW, overlayH = 400, 240

type overlayPos struct {
	X int `json:"x"`
	Y int `json:"y"`
}

func overlayPosFile() string { return filepath.Join(win.DataRoot(), "overlay-pos.json") }

// saveOverlayPos remembers where the player left the overlay (written when it is hidden with its ✕).
func saveOverlayPos(x, y int) {
	if b, err := json.Marshal(overlayPos{x, y}); err == nil {
		_ = os.WriteFile(overlayPosFile(), b, 0o644)
	}
}

func loadOverlayPos() (int, int) {
	var p overlayPos
	if b, err := os.ReadFile(overlayPosFile()); err == nil && json.Unmarshal(b, &p) == nil {
		return p.X, p.Y
	}
	return -1, -1
}

// showOverlay shows the overlay again where it was (also after its ✕), or opens it at the remembered place (top-right
// corner the first time); the new page loads the newest item itself.
func showOverlay(appURL string) {
	if win.ShowOverlay(false, 0, 0, 0, 0) {
		return
	}
	openWindow(appURL + "?view=compact")
	go func() {
		x, y := loadOverlayPos()
		for i := 0; i < 40; i++ {
			time.Sleep(250 * time.Millisecond)
			if win.ShowOverlay(true, x, y, overlayW, overlayH) {
				return
			}
		}
	}()
}

func hasArg(flag string) bool {
	for _, a := range os.Args[1:] {
		if strings.EqualFold(a, flag) {
			return true
		}
	}
	return false
}
