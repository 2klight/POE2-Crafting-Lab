package service

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"time"
)

// Game-data snapshots: the page downloads RePoE through this service, compiles and validates the snapshot itself
// (the same importer code as the offline importer), then stages it here. Activation only switches a pointer;
// the previous active snapshot stays for rollback. The built-in snapshot of the exe is always available.

type dbStateFile struct {
	Active      string    `json:"active,omitempty"`
	Previous    string    `json:"previous,omitempty"`
	ActivatedAt time.Time `json:"activatedAt,omitempty"`
}

type snapInfo struct {
	ID         string          `json:"id"`
	ImportedAt string          `json:"importedAt,omitempty"`
	Dataset    json.RawMessage `json:"dataset,omitempty"`
	Size       int64           `json:"size"`
	SHA256     string          `json:"sha256"`
}

var snapIDRe = regexp.MustCompile(`^[A-Za-z0-9._-]{1,100}$`)

func (s *Service) dbDir(parts ...string) string {
	return filepath.Join(append([]string{s.cfg.DataRoot, "db"}, parts...)...)
}

func (s *Service) readState() dbStateFile {
	var st dbStateFile
	if b, err := os.ReadFile(s.dbDir("state.json")); err == nil {
		_ = json.Unmarshal(b, &st)
	}
	return st
}

func (s *Service) writeState(st dbStateFile) error {
	b, _ := json.MarshalIndent(st, "", "  ")
	return writeFileAtomic(s.dbDir("state.json"), b)
}

func (s *Service) info(dir, id string) *snapInfo {
	if id == "" {
		return nil
	}
	p := filepath.Join(dir, id+".json")
	b, err := os.ReadFile(p)
	if err != nil {
		return nil
	}
	var head struct {
		ImportedAt string          `json:"importedAt"`
		Dataset    json.RawMessage `json:"dataset"`
	}
	_ = json.Unmarshal(b, &head)
	sum := sha256.Sum256(b)
	return &snapInfo{ID: id, ImportedAt: head.ImportedAt, Dataset: head.Dataset, Size: int64(len(b)), SHA256: hex.EncodeToString(sum[:])}
}

func (s *Service) dbState(w http.ResponseWriter) {
	s.dbMu.Lock()
	defer s.dbMu.Unlock()
	st := s.readState()
	var staged []*snapInfo
	if list, err := os.ReadDir(s.dbDir("staging")); err == nil {
		for _, e := range list {
			if id := trimJSON(e.Name()); id != "" {
				if inf := s.info(s.dbDir("staging"), id); inf != nil {
					staged = append(staged, inf)
				}
			}
		}
	}
	writeJSON(w, 200, map[string]any{"active": s.info(s.dbDir("snapshots"), st.Active), "previous": s.info(s.dbDir("snapshots"), st.Previous),
		"staged": staged, "activatedAt": st.ActivatedAt})
}

func trimJSON(name string) string {
	if filepath.Ext(name) != ".json" || len(name) < 6 || filepath.Ext(name[:len(name)-5]) == ".report" {
		return ""
	}
	id := name[:len(name)-5]
	if !snapIDRe.MatchString(id) {
		return ""
	}
	return id
}

// checkSnapshot repeats the structural gates on the service side, so a broken or partial snapshot can never be staged.
func checkSnapshot(b []byte) (id string, problems []string) {
	var sn struct {
		Format     string                     `json:"format"`
		SnapshotID string                     `json:"snapshotId"`
		Game       string                     `json:"game"`
		Families   []json.RawMessage          `json:"families"`
		Pools      map[string]json.RawMessage `json:"pools"`
		Bases      []json.RawMessage          `json:"bases"`
		Currencies []json.RawMessage          `json:"currencies"`
		Validation *struct {
			OK bool `json:"ok"`
		} `json:"validation"`
	}
	if err := json.Unmarshal(b, &sn); err != nil {
		return "", []string{"invalid JSON: " + err.Error()}
	}
	if sn.Format != "poe2-crafting-lab/snapshot" {
		problems = append(problems, "format")
	}
	if !snapIDRe.MatchString(sn.SnapshotID) {
		problems = append(problems, "snapshotId")
	}
	if sn.Game != "poe2" {
		problems = append(problems, "game")
	}
	if len(sn.Families) < 100 {
		problems = append(problems, "families < 100")
	}
	if len(sn.Pools) < 10 {
		problems = append(problems, "pools < 10")
	}
	if len(sn.Bases) < 50 {
		problems = append(problems, "bases < 50")
	}
	if len(sn.Currencies) < 10 {
		problems = append(problems, "currencies < 10")
	}
	if sn.Validation == nil || !sn.Validation.OK {
		problems = append(problems, "validation not passed")
	}
	return sn.SnapshotID, problems
}

func (s *Service) dbStage(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(io.LimitReader(r.Body, s.cfg.MaxStage+1))
	if err != nil || int64(len(b)) > s.cfg.MaxStage {
		writeJSON(w, 413, map[string]any{"ok": false, "problems": []string{"snapshot too large or unreadable"}})
		return
	}
	id, problems := checkSnapshot(b)
	if len(problems) > 0 {
		writeJSON(w, 422, map[string]any{"ok": false, "problems": problems})
		return
	}
	s.dbMu.Lock()
	defer s.dbMu.Unlock()
	if err := writeFileAtomic(s.dbDir("staging", id+".json"), b); err != nil {
		writeJSON(w, 500, map[string]any{"ok": false, "problems": []string{err.Error()}})
		return
	}
	sum := sha256.Sum256(b)
	writeJSON(w, 200, map[string]any{"ok": true, "id": id, "sha256": hex.EncodeToString(sum[:])})
}

func (s *Service) dbActivate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID string `json:"id"`
	}
	if json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req) != nil || !snapIDRe.MatchString(req.ID) {
		writeJSON(w, 400, map[string]any{"ok": false, "problems": []string{"bad id"}})
		return
	}
	s.dbMu.Lock()
	defer s.dbMu.Unlock()
	src := s.dbDir("staging", req.ID+".json")
	b, err := os.ReadFile(src)
	if err != nil {
		writeJSON(w, 404, map[string]any{"ok": false, "problems": []string{"not staged"}})
		return
	}
	if _, problems := checkSnapshot(b); len(problems) > 0 { // re-check: staging files are never trusted blindly
		writeJSON(w, 422, map[string]any{"ok": false, "problems": problems})
		return
	}
	if err := writeFileAtomic(s.dbDir("snapshots", req.ID+".json"), b); err != nil {
		writeJSON(w, 500, map[string]any{"ok": false, "problems": []string{err.Error()}})
		return
	}
	os.Remove(src)
	st := s.readState()
	if st.Active != req.ID {
		st.Previous, st.Active = st.Active, req.ID
	}
	st.ActivatedAt = s.cfg.Now().UTC()
	if err := s.writeState(st); err != nil {
		writeJSON(w, 500, map[string]any{"ok": false, "problems": []string{err.Error()}})
		return
	}
	s.prune(st)
	writeJSON(w, 200, map[string]any{"ok": true, "active": st.Active, "previous": st.Previous})
}

func (s *Service) dbRollback(w http.ResponseWriter) {
	s.dbMu.Lock()
	defer s.dbMu.Unlock()
	st := s.readState()
	if st.Active == "" {
		writeJSON(w, 409, map[string]any{"ok": false, "problems": []string{"built-in data is already active"}})
		return
	}
	st.Active, st.Previous = st.Previous, st.Active // previous "" = back to the built-in data
	st.ActivatedAt = s.cfg.Now().UTC()
	if err := s.writeState(st); err != nil {
		writeJSON(w, 500, map[string]any{"ok": false, "problems": []string{err.Error()}})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "active": st.Active, "previous": st.Previous})
}

func (s *Service) dbBuiltin(w http.ResponseWriter) {
	s.dbMu.Lock()
	defer s.dbMu.Unlock()
	st := s.readState()
	if st.Active != "" {
		st.Previous, st.Active = st.Active, ""
	}
	st.ActivatedAt = s.cfg.Now().UTC()
	_ = s.writeState(st)
	writeJSON(w, 200, map[string]any{"ok": true, "active": "", "previous": st.Previous})
}

// prune keeps the active and previous snapshots and the two newest others.
func (s *Service) prune(st dbStateFile) {
	list, err := os.ReadDir(s.dbDir("snapshots"))
	if err != nil {
		return
	}
	type f struct {
		id string
		t  time.Time
	}
	var others []f
	for _, e := range list {
		id := trimJSON(e.Name())
		if id == "" || id == st.Active || id == st.Previous {
			continue
		}
		if fi, err := e.Info(); err == nil {
			others = append(others, f{id, fi.ModTime()})
		}
	}
	sort.Slice(others, func(i, j int) bool { return others[i].t.After(others[j].t) })
	for i, o := range others {
		if i >= 2 {
			os.Remove(s.dbDir("snapshots", o.id+".json"))
		}
	}
}

// activeScript defines PCL.DataSnapshotOverride before the app core runs (empty when the built-in data is active).
func (s *Service) activeScript(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	s.dbMu.Lock()
	st := s.readState()
	var b []byte
	if st.Active != "" {
		b, _ = os.ReadFile(s.dbDir("snapshots", st.Active+".json"))
		if b != nil {
			if _, problems := checkSnapshot(b); len(problems) > 0 {
				b = nil
			}
		}
	}
	s.dbMu.Unlock()
	if b == nil {
		_, _ = w.Write([]byte("/* PoE2 Crafting Lab: built-in game data is active */\n"))
		return
	}
	_, _ = w.Write([]byte("(function(g){g.PCL=g.PCL||{};g.PCL.DataSnapshotOverride="))
	_, _ = w.Write(b)
	_, _ = w.Write([]byte(";})(typeof globalThis!=='undefined'?globalThis:this);\n"))
}
