//go:build windows

package win

// Global hotkey (RegisterHotKey on a dedicated message thread), clipboard text (CF_UNICODETEXT) and bringing the
// app window to the front. Documented user32/kernel32 calls only; no hooks, no access to the game process (the one
// key press sent to the game is in capture.go). Registering a hotkey needs no administrator rights.

import (
	"errors"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"pcl-win/internal/service"
)

var (
	procRegisterHotKey         = user32.NewProc("RegisterHotKey")
	procUnregisterHotKey       = user32.NewProc("UnregisterHotKey")
	procGetMessageW            = user32.NewProc("GetMessageW")
	procPeekMessageW           = user32.NewProc("PeekMessageW")
	procPostThreadMessageW     = user32.NewProc("PostThreadMessageW")
	procOpenClipboard          = user32.NewProc("OpenClipboard")
	procCloseClipboard         = user32.NewProc("CloseClipboard")
	procGetClipboardData       = user32.NewProc("GetClipboardData")
	procIsClipboardFormatAvail = user32.NewProc("IsClipboardFormatAvailable")
	procEnumWindows            = user32.NewProc("EnumWindows")
	procGetWindowTextW         = user32.NewProc("GetWindowTextW")
	procIsWindowVisible        = user32.NewProc("IsWindowVisible")
	procIsIconic               = user32.NewProc("IsIconic")
	procShowWindow             = user32.NewProc("ShowWindow")
	procSetForegroundWindow    = user32.NewProc("SetForegroundWindow")
	procGetCurrentThreadId     = kernel32.NewProc("GetCurrentThreadId")
	procGlobalLock             = kernel32.NewProc("GlobalLock")
	procGlobalUnlock           = kernel32.NewProc("GlobalUnlock")
	procGlobalSize             = kernel32.NewProc("GlobalSize")
)

const (
	wmHotkey      = 0x0312
	wmUser        = 0x0400
	wmAppRequest  = 0x8000 + 1
	modNoRepeat   = 0x4000
	hotkeyID      = 0x5043 // "PC"
	cfUnicodeText = 13
	swRestore     = 9
	swHide        = 0
	errHotkeyUsed = 1409 // ERROR_HOTKEY_ALREADY_REGISTERED
)

type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	PtX     int32
	PtY     int32
	Private uint32
}

type hkRequest struct {
	mods, vk uint32
	unreg    bool
	done     chan error
}

// HotkeyManager owns one global hotkey. It implements service.HotkeyBackend.
type HotkeyManager struct {
	tid     uint32
	req     chan hkRequest
	onPress func()
}

// StartHotkeys starts the message thread; onPress runs (on its own goroutine) for every press.
func StartHotkeys(onPress func()) *HotkeyManager {
	m := &HotkeyManager{req: make(chan hkRequest, 4), onPress: onPress}
	ready := make(chan struct{})
	go m.loop(ready)
	<-ready
	return m
}

func (m *HotkeyManager) loop(ready chan struct{}) {
	runtime.LockOSThread() // RegisterHotKey(NULL, …) posts WM_HOTKEY to this thread's queue
	tid, _, _ := procGetCurrentThreadId.Call()
	m.tid = uint32(tid)
	var ms msg
	procPeekMessageW.Call(uintptr(unsafe.Pointer(&ms)), 0, wmUser, wmUser, 0) // create the queue before anyone posts
	close(ready)
	registered := false
	for {
		r, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&ms)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		switch ms.Message {
		case wmHotkey:
			if ms.WParam == hotkeyID && m.onPress != nil {
				go m.onPress()
			}
		case wmAppRequest:
			for {
				var q hkRequest
				select {
				case q = <-m.req:
				default:
					q.done = nil
				}
				if q.done == nil {
					break
				}
				if registered {
					procUnregisterHotKey.Call(0, hotkeyID)
					registered = false
				}
				if q.unreg {
					q.done <- nil
					continue
				}
				ok, _, e := procRegisterHotKey.Call(0, hotkeyID, uintptr(q.mods|modNoRepeat), uintptr(q.vk))
				if ok == 0 {
					if errno, isErrno := e.(syscall.Errno); isErrno && errno == errHotkeyUsed {
						q.done <- service.ErrHotkeyInUse
					} else {
						q.done <- e
					}
					continue
				}
				registered = true
				q.done <- nil
			}
		}
	}
}

func (m *HotkeyManager) send(q hkRequest) error {
	q.done = make(chan error, 1)
	m.req <- q
	procPostThreadMessageW.Call(uintptr(m.tid), wmAppRequest, 0, 0)
	select {
	case err := <-q.done:
		return err
	case <-time.After(3 * time.Second):
		return errors.New("hotkey thread did not answer")
	}
}

// Register replaces the current hotkey with mods+vk (service.ErrHotkeyInUse when another program owns it).
func (m *HotkeyManager) Register(mods, vk uint32) error { return m.send(hkRequest{mods: mods, vk: vk}) }

// Unregister removes the hotkey.
func (m *HotkeyManager) Unregister() { _ = m.send(hkRequest{unreg: true}) }

// ReadClipboardText returns the clipboard's Unicode text ("" when it holds no text). The game may hold the
// clipboard for a moment right after Ctrl+C, so opening is retried briefly.
func ReadClipboardText() (string, error) {
	runtime.LockOSThread() // OpenClipboard … CloseClipboard must stay on one thread
	defer runtime.UnlockOSThread()
	opened := false
	for i := 0; i < 12; i++ {
		if r, _, _ := procOpenClipboard.Call(0); r != 0 {
			opened = true
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if !opened {
		return "", errors.New("clipboard busy")
	}
	defer procCloseClipboard.Call()
	if r, _, _ := procIsClipboardFormatAvail.Call(cfUnicodeText); r == 0 {
		return "", nil
	}
	h, _, _ := procGetClipboardData.Call(cfUnicodeText)
	if h == 0 {
		return "", nil
	}
	p, _, _ := procGlobalLock.Call(h)
	if p == 0 {
		return "", errors.New("clipboard lock failed")
	}
	defer procGlobalUnlock.Call(h)
	size, _, _ := procGlobalSize.Call(h)
	n := int(size / 2)
	if n > 1<<20 {
		n = 1 << 20
	}
	ptr := *(*unsafe.Pointer)(unsafe.Pointer(&p)) // memory owned by the clipboard (locked above), not by Go
	buf := unsafe.Slice((*uint16)(ptr), n)
	for i, c := range buf {
		if c == 0 {
			buf = buf[:i]
			break
		}
	}
	return syscall.UTF16ToString(buf), nil
}

var (
	findMu      sync.Mutex
	findPrefix  string
	findResult  uintptr
	findHidden  bool // also match hidden windows (the overlay after its ✕)
	enumWindows = syscall.NewCallback(func(h, _ uintptr) uintptr {
		if v, _, _ := procIsWindowVisible.Call(h); v == 0 && !findHidden {
			return 1
		}
		var b [256]uint16
		procGetWindowTextW.Call(h, uintptr(unsafe.Pointer(&b[0])), 256)
		if strings.HasPrefix(syscall.UTF16ToString(b[:]), findPrefix) {
			findResult = h
			return 0
		}
		return 1
	})
)

// FocusWindowByTitle restores and activates the first visible window whose title starts with prefix.
// Windows may refuse to change the foreground window; the item is loaded into the page either way.
func FocusWindowByTitle(prefix string) bool {
	findMu.Lock()
	defer findMu.Unlock()
	findPrefix, findResult, findHidden = prefix, 0, false
	procEnumWindows.Call(enumWindows, 0)
	h := findResult
	if h == 0 {
		return false
	}
	if ic, _, _ := procIsIconic.Call(h); ic != 0 {
		procShowWindow.Call(h, swRestore)
	}
	procSetForegroundWindow.Call(h)
	if fg, _, _ := procGetForegroundWindow.Call(); fg != h {
		// Windows kept the game active: show the window above it anyway, without the keyboard
		const flags = swpNoMove | swpNoSize | swpNoActivate | swpShowWindow
		procSetWindowPos.Call(h, hwndTopmost, 0, 0, 0, 0, flags)
		procSetWindowPos.Call(h, hwndNoTopmost, 0, 0, 0, 0, flags)
	}
	return true
}

var (
	procSetWindowPos     = user32.NewProc("SetWindowPos")
	procGetWindowRect    = user32.NewProc("GetWindowRect")
	procGetSystemMetrics = user32.NewProc("GetSystemMetrics")
)

const (
	hwndTopmost   = ^uintptr(0)     // (HWND)-1
	hwndNoTopmost = ^uintptr(0) - 1 // (HWND)-2
	swpNoSize     = 0x0001
	swpNoMove     = 0x0002
	swpNoActivate = 0x0010
	swpShowWindow = 0x0040
	smCxScreen    = 0
)

// OverlayTitle starts the compact window's document.title (and never matches the main window's prefix).
const OverlayTitle = "PCL Overlay"

// findOverlay returns the compact window, visible or hidden (0 when it is not open).
func findOverlay() uintptr {
	findMu.Lock()
	defer findMu.Unlock()
	findPrefix, findResult, findHidden = OverlayTitle, 0, true
	procEnumWindows.Call(enumWindows, 0)
	findHidden = false
	return findResult
}

// ShowOverlay puts the compact window above other windows WITHOUT taking the keyboard from the game (a hidden one is
// shown again where it was). With place set, it also sizes it and moves it to x, y — or, with x < 0, to the top-right
// corner of the primary screen (first appearance). Returns false when the window is not open (yet).
func ShowOverlay(place bool, x, y, w, h int) bool {
	hwnd := findOverlay()
	if hwnd == 0 {
		return false
	}
	if ic, _, _ := procIsIconic.Call(hwnd); ic != 0 {
		procShowWindow.Call(hwnd, swRestore)
	}
	flags := uintptr(swpNoActivate | swpShowWindow)
	if place {
		cx, _, _ := procGetSystemMetrics.Call(smCxScreen)
		if x < 0 || x > int(cx)-40 {
			x, y = int(cx)-w-24, 72
		}
		if x < 0 {
			x = 0
		}
		if y < 0 {
			y = 0
		}
	} else {
		flags |= swpNoMove | swpNoSize
	}
	procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(x), uintptr(y), uintptr(w), uintptr(h), flags)
	return true
}

type rect struct{ Left, Top, Right, Bottom int32 }

// HideOverlay hides the compact window (its ✕) and returns where it was, so the next item shows it in the same place.
func HideOverlay() (x, y int, ok bool) {
	hwnd := findOverlay()
	if hwnd == 0 {
		return 0, 0, false
	}
	var r rect
	if v, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r))); v != 0 {
		x, y, ok = int(r.Left), int(r.Top), true
	}
	procShowWindow.Call(hwnd, swHide)
	return x, y, ok
}
