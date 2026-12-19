package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"time"
)

// Ports are tried in order. The app keeps its data (localStorage) per origin, so the first free one of a fixed
// list is used instead of a random port.
var Ports = []int{47621, 47622, 47623, 47624}

// Probe returns the base URL of an already running instance of this app, if any.
func Probe() string {
	c := &http.Client{Timeout: 700 * time.Millisecond}
	for _, p := range Ports {
		u := "http://127.0.0.1:" + strconv.Itoa(p)
		resp, err := c.Get(u + "/api/health")
		if err != nil {
			continue
		}
		var h map[string]string
		_ = json.NewDecoder(resp.Body).Decode(&h)
		resp.Body.Close()
		if h["app"] == AppID {
			return u + "/"
		}
	}
	return ""
}

// Listen binds the first free port of Ports on 127.0.0.1 (loopback only: no firewall prompt, not reachable from the network).
func Listen() (net.Listener, error) {
	for _, p := range Ports {
		if l, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(p)); err == nil {
			return l, nil
		}
	}
	return nil, errors.New("no free local port among 47621-47624")
}

// Serve runs until no request arrived for idle (the page pings every minute while it is open).
func Serve(l net.Listener, s *Service, idle time.Duration) error {
	var last atomic.Int64
	last.Store(time.Now().UnixNano())
	s.cfg.OnActivity = func() { last.Store(time.Now().UnixNano()) }
	s.SetAddr(l.Addr().String())
	srv := &http.Server{Handler: s, ReadHeaderTimeout: 10 * time.Second}
	srv.RegisterOnShutdown(s.closeEvents) // end the open event streams so Shutdown does not wait for them
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.quit = func() { time.Sleep(200 * time.Millisecond); _ = srv.Shutdown(context.Background()) }
	// run.json lets the installer / uninstaller ask this instance to stop before it replaces or removes files.
	if s.cfg.DataRoot != "" {
		b, _ := json.Marshal(map[string]any{"url": "http://" + l.Addr().String() + "/", "token": s.cfg.Token, "version": s.cfg.Version})
		_ = writeFileAtomic(filepath.Join(s.cfg.DataRoot, "run.json"), b)
		defer os.Remove(filepath.Join(s.cfg.DataRoot, "run.json"))
	}
	go func() {
		t := time.NewTicker(15 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if time.Since(time.Unix(0, last.Load())) > idle {
					_ = srv.Shutdown(context.Background())
					return
				}
			}
		}
	}()
	err := srv.Serve(l)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

// StopRunning asks a running instance (found through run.json) to stop; used before files are replaced or removed.
func StopRunning(dataRoot string) bool {
	b, err := os.ReadFile(filepath.Join(dataRoot, "run.json"))
	if err != nil {
		return false
	}
	var r struct{ URL, Token string }
	if json.Unmarshal(b, &r) != nil || r.URL == "" {
		return false
	}
	req, _ := http.NewRequest(http.MethodPost, r.URL+"api/quit", bytes.NewReader(nil))
	req.Header.Set("X-PCL-Token", r.Token)
	resp, err := (&http.Client{Timeout: 2 * time.Second}).Do(req)
	if err != nil {
		return false
	}
	resp.Body.Close()
	time.Sleep(700 * time.Millisecond)
	return resp.StatusCode == http.StatusNoContent
}
