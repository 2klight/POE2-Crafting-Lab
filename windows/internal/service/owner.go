package service

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// DefaultOwnerHash is the SHA-256 of the owner key. The key itself (256 random bits) is only on the owner's computer, in
// %LOCALAPPDATA%\PoE2 Crafting Lab\owner.key — it is not in the source, the EXE or a release, and cannot be found from the hash.
const DefaultOwnerHash = "c57a08c693242d336b4ae6304e7d38a457db8e35838532d249a91f635069945d"

// isOwner tells the page to offer the owner's tools (the trade check of all item types at once: several hundred trade
// requests). Read on every page load, so the app only has to be reopened after the file is added or removed.
func (s *Service) isOwner() bool {
	f, err := os.Open(filepath.Join(s.cfg.DataRoot, "owner.key"))
	if err != nil {
		return false
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, 1024))
	if err != nil {
		return false
	}
	sum := sha256.Sum256([]byte(strings.TrimSpace(string(b))))
	return subtle.ConstantTimeCompare([]byte(hex.EncodeToString(sum[:])), []byte(s.cfg.OwnerHash)) == 1
}
