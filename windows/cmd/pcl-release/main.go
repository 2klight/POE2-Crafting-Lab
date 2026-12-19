// pcl-release signs a release for the in-app updater.
//
//	pcl-release keygen -out release.key                 new Ed25519 key; prints the public key for update_key.go
//	pcl-release sign -key release.key -version 5.4.0 -setup out/PoE2-Crafting-Lab-Setup.exe \
//	    [-portable out/PoE2-Crafting-Lab-Portable.exe] -repo 2klight/POE2-Crafting-Lab -notes notes.json -out out/latest.json
//	pcl-release verify -in out/latest.json              checks latest.json with the built-in public key
//
// The private key file must stay with the publisher: it is never copied into the app, the installer or the source archive.
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pcl-win/internal/service"
)

func die(f string, a ...any) { fmt.Fprintf(os.Stderr, f+"\n", a...); os.Exit(1) }

func readKey(p string) ed25519.PrivateKey {
	b, err := os.ReadFile(p)
	if err != nil {
		die("key: %v", err)
	}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		seed, err := base64.StdEncoding.DecodeString(line)
		if err != nil || len(seed) != ed25519.SeedSize {
			die("key: not a PoE2 Crafting Lab release key")
		}
		return ed25519.NewKeyFromSeed(seed)
	}
	die("key: empty file")
	return nil
}

func asset(path, repo, version string) service.Asset {
	f, err := os.Open(path)
	if err != nil {
		die("%v", err)
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		die("%v", err)
	}
	name := filepath.Base(path)
	return service.Asset{Name: name, Size: n, SHA256: hex.EncodeToString(h.Sum(nil)),
		URL: "https://github.com/" + repo + "/releases/download/v" + version + "/" + name}
}

func main() {
	if len(os.Args) < 2 {
		die("usage: pcl-release keygen|sign|verify ...")
	}
	switch os.Args[1] {
	case "keygen":
		fs := flag.NewFlagSet("keygen", flag.ExitOnError)
		out := fs.String("out", "release.key", "private key file")
		fs.Parse(os.Args[2:])
		if _, err := os.Stat(*out); err == nil {
			die("%s exists — refusing to overwrite a release key", *out)
		}
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			die("%v", err)
		}
		txt := "# PoE2 Crafting Lab release signing key (PRIVATE). Keep it safe; never publish it.\n" +
			"# Without it no update can be signed for apps already installed by your friends.\n" +
			"# public: " + base64.StdEncoding.EncodeToString(pub) + "\n" + base64.StdEncoding.EncodeToString(priv.Seed()) + "\n"
		if err := os.WriteFile(*out, []byte(txt), 0o600); err != nil {
			die("%v", err)
		}
		fmt.Println(base64.StdEncoding.EncodeToString(pub))
	case "sign":
		fs := flag.NewFlagSet("sign", flag.ExitOnError)
		key := fs.String("key", "", "private key file")
		version := fs.String("version", "", "version, e.g. 5.4.0")
		setup := fs.String("setup", "", "Setup.exe")
		portable := fs.String("portable", "", "Portable.exe (optional)")
		repo := fs.String("repo", "2klight/POE2-Crafting-Lab", "GitHub owner/repo")
		notes := fs.String("notes", "", "JSON file {\"uk\":\"…\",\"en\":\"…\"} (optional)")
		out := fs.String("out", "latest.json", "output")
		fs.Parse(os.Args[2:])
		if *key == "" || *version == "" || *setup == "" {
			die("sign needs -key, -version and -setup")
		}
		priv := readKey(*key)
		m := service.Manifest{App: service.AppID, Version: *version, Published: time.Now().UTC().Format(time.RFC3339), Setup: asset(*setup, *repo, *version)}
		if *portable != "" {
			p := asset(*portable, *repo, *version)
			m.Portable = &p
		}
		if *notes != "" {
			b, err := os.ReadFile(*notes)
			if err != nil || json.Unmarshal(b, &m.Notes) != nil {
				die("notes: need a JSON object")
			}
		}
		payload, _ := json.Marshal(m)
		file, _ := json.MarshalIndent(map[string]any{"format": 1, "payload": base64.StdEncoding.EncodeToString(payload),
			"sig": base64.StdEncoding.EncodeToString(ed25519.Sign(priv, payload))}, "", "  ")
		if _, err := service.VerifyManifest(file, priv.Public().(ed25519.PublicKey)); err != nil {
			die("self-check: %v", err)
		}
		if err := os.WriteFile(*out, append(file, '\n'), 0o644); err != nil {
			die("%v", err)
		}
		fmt.Println("signed", *out, "for", m.Version)
	case "verify":
		fs := flag.NewFlagSet("verify", flag.ExitOnError)
		in := fs.String("in", "latest.json", "latest.json")
		fs.Parse(os.Args[2:])
		b, err := os.ReadFile(*in)
		if err != nil {
			die("%v", err)
		}
		m, err := service.VerifyManifest(b, service.UpdatePublicKey())
		if err != nil {
			die("%v", err)
		}
		fmt.Printf("OK %s %s (%d bytes, sha256 %s)\n", m.Version, m.Setup.Name, m.Setup.Size, m.Setup.SHA256)
	default:
		die("unknown command %q", os.Args[1])
	}
}
