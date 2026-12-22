package service

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOwnerKey(t *testing.T) {
	sum := sha256.Sum256([]byte("test-owner"))
	dir := t.TempDir()
	s := New(Config{DataRoot: dir, Page: []byte("<html><head></head></html>"), OwnerHash: hex.EncodeToString(sum[:])})
	owner := func(s *Service) bool {
		w := httptest.NewRecorder()
		s.page(w)
		return strings.Contains(w.Body.String(), `data-owner="1"`)
	}
	if owner(s) {
		t.Fatal("no key file: owner tools must be hidden")
	}
	for body, want := range map[string]bool{"": false, "wrong": false, hex.EncodeToString(sum[:]): false, "test-owner": true, "test-owner\r\n": true} {
		if err := os.WriteFile(filepath.Join(dir, "owner.key"), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		if owner(s) != want {
			t.Fatalf("%q: want %v", body, want)
		}
	}
	if owner(New(Config{DataRoot: dir, Page: []byte("<html><head></head></html>")})) {
		t.Fatal("a test key must not open the release build")
	}
}
