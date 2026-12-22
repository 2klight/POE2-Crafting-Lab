// pcl-server runs the same local service as the Windows launcher, on any OS: it is used by the browser tests
// (with a mock upstream) and can be hosted as a shared caching server for poe.ninja / RePoE.
//
//	pcl-server -page dist/poe2-crafting-lab.html -data ./pcl-data [-ninja URL] [-repoe URL] [-addr 127.0.0.1:47621]
package main

import (
	"encoding/base64"
	"flag"
	"fmt"
	"log"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pcl-win/internal/service"
)

func main() {
	page := flag.String("page", "dist/poe2-crafting-lab.html", "app page")
	data := flag.String("data", "pcl-data", "data folder (cache, db)")
	ninja := flag.String("ninja", "", "poe.ninja base URL (default https://poe.ninja)")
	repoe := flag.String("repoe", "", "RePoE base URL")
	trade := flag.String("trade", "", "trade site base URL (default https://www.pathofexile.com)")
	upd := flag.String("update", "", "update channel (latest.json URL) — tests")
	updKey := flag.String("update-key", "", "base64 Ed25519 public key of the update channel — tests")
	ver := flag.String("version", "server", "version reported by the service — tests")
	installed := flag.Bool("installed", false, "behave like the installed app (automatic update allowed) — tests")
	addr := flag.String("addr", "127.0.0.1:47621", "listen address")
	ownerHash := flag.String("owner-hash", "", "SHA-256 of the owner key — tests")
	token := flag.String("token", "", "fixed token (tests)")
	gap := flag.Duration("gap", time.Second, "minimum spacing per upstream host")
	ttl := flag.Duration("ttl", 10*time.Minute, "minimum interval per price URL")
	hooks := flag.Bool("test-hooks", false, "browser tests: fake global hotkey (Ctrl+Alt+K is \"taken\") and POST /api/test/hotkey")
	flag.Parse()
	b, err := os.ReadFile(*page)
	if err != nil {
		log.Fatal(err)
	}
	cfg := service.ReadLocalConfig(*data)
	ua := ""
	if cfg.Contact != "" {
		ua = "PoE2CraftingLab/server (+" + cfg.Contact + ")"
	}
	if *ninja == "" {
		*ninja = cfg.NinjaBase
	}
	var readClip func() (string, error)
	if *hooks { // browser tests: the "clipboard" is a file
		readClip = func() (string, error) { b, _ := os.ReadFile(filepath.Join(*data, "clip.txt")); return string(b), nil }
	}
	s := service.New(service.Config{ReadClipboard: readClip, DataRoot: *data, Page: b, Version: *ver, Build: "dev", NinjaBase: *ninja, RepoeBase: *repoe, TradeBase: *trade, TradeGap: *gap, UserAgent: ua, Token: *token, OwnerHash: *ownerHash, HostGap: *gap, PriceTTL: *ttl, TestHooks: *hooks,
		UpdateURL: *upd, UpdateKey: decodeKey(*updKey), UpdateAllowHTTP: *hooks, Installed: *installed,
		// test hooks: record instead of starting programs / browsers
		RunInstaller: func(path string, args ...string) error {
			return appendLine(*data, "installer.txt", path+" "+strings.Join(args, " "))
		},
		OpenURL: func(u string) error { return appendLine(*data, "opened.txt", u) }})
	if *hooks {
		s.SetHotkeyBackend(fakeHotkey{})
	}
	l, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("listening on http://" + l.Addr().String() + "/")
	log.Fatal(service.Serve(l, s, 1000*time.Hour))
}

// fakeHotkey stands in for RegisterHotKey in browser tests: Ctrl+Alt+K behaves as owned by another program.
type fakeHotkey struct{}

func (fakeHotkey) Register(mods, vk uint32) error {
	if mods == service.ModCtrl|service.ModAlt && vk == 'K' {
		return service.ErrHotkeyInUse
	}
	return nil
}
func (fakeHotkey) Unregister() {}

func decodeKey(b64 string) []byte {
	if b64 == "" {
		return nil
	}
	b, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		log.Fatal("update-key: ", err)
	}
	return b
}

func appendLine(dir, name, line string) error {
	f, err := os.OpenFile(filepath.Join(dir, name), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.WriteString(line + "\n")
	return err
}
