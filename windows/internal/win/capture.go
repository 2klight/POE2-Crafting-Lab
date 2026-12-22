//go:build windows

package win

// service.Desktop for Windows: is the game in front, has the clipboard changed, press the game's copy key once.
// SendInput goes to the active window like a key press; the game process itself is never opened.

import (
	"errors"
	"syscall"
	"time"
	"unsafe"
)

var (
	procGetForegroundWindow = user32.NewProc("GetForegroundWindow")
	procGetClassNameW       = user32.NewProc("GetClassNameW")
	procGetClipboardSeq     = user32.NewProc("GetClipboardSequenceNumber")
	procSendInput           = user32.NewProc("SendInput")
	procGetAsyncKeyState    = user32.NewProc("GetAsyncKeyState")
	procMapVirtualKeyW      = user32.NewProc("MapVirtualKeyW")
)

const (
	inputKeyboard = 1
	keyUp         = 0x0002
	vkShift       = 0x10
	vkControl     = 0x11
	vkMenu        = 0x12 // Alt
	vkC           = 0x43
	vkLWin        = 0x5B
	vkRWin        = 0x5C
)

// keyInput is INPUT with a KEYBDINPUT inside, padded to the size of the union (40 bytes on 64-bit Windows).
type keyInput struct {
	Type  uint32
	_     uint32
	Vk    uint16
	Scan  uint16
	Flags uint32
	Time  uint32
	_     uint32
	Extra uintptr
	_     [8]byte
}

// Desk implements service.Desktop.
type Desk struct{}

// GameTitle is the exact title of the game's window; a browser tab about the game has more text in its title.
const GameTitle = "Path of Exile 2"

// GameActive tells whether the game's window is the active one.
func (Desk) GameActive() bool {
	h, _, _ := procGetForegroundWindow.Call()
	if h == 0 {
		return false
	}
	var b [128]uint16
	procGetWindowTextW.Call(h, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)))
	if syscall.UTF16ToString(b[:]) == GameTitle {
		return true
	}
	var c [128]uint16 // clients with a localised title
	procGetClassNameW.Call(h, uintptr(unsafe.Pointer(&c[0])), uintptr(len(c)))
	return syscall.UTF16ToString(c[:]) == "POEWindowClass"
}

// ClipboardSeq changes whenever the clipboard gets new content.
func (Desk) ClipboardSeq() uint32 { r, _, _ := procGetClipboardSeq.Call(); return uint32(r) }

// ReadClipboardText reads the text once.
func (Desk) ReadClipboardText() (string, error) { return ReadClipboardText() }

func held(vk uintptr) bool { r, _, _ := procGetAsyncKeyState.Call(vk); return r&0x8000 != 0 }

func key(vk uintptr, up bool) keyInput {
	scan, _, _ := procMapVirtualKeyW.Call(vk, 0)
	k := keyInput{Type: inputKeyboard, Vk: uint16(vk), Scan: uint16(scan)}
	if up {
		k.Flags = keyUp
	}
	return k
}

func sendKeys(k []keyInput) error {
	n, _, _ := procSendInput.Call(uintptr(len(k)), uintptr(unsafe.Pointer(&k[0])), unsafe.Sizeof(k[0]))
	if int(n) != len(k) {
		return errors.New("input_blocked") // the game runs as administrator and the app does not
	}
	return nil
}

// SendCopy presses Ctrl+Alt+C once. The player may still hold the hotkey's own modifiers: Ctrl and Alt are pressed only
// when they are not down yet and released only when pressed here; a held Shift or Win is released first, otherwise the
// game would see another combination.
func (Desk) SendCopy() error {
	var down, up []keyInput
	for _, vk := range []uintptr{vkShift, vkLWin, vkRWin} {
		if held(vk) {
			down = append(down, key(vk, true))
		}
	}
	for _, vk := range []uintptr{vkControl, vkMenu} {
		if !held(vk) {
			down = append(down, key(vk, false))
			up = append([]keyInput{key(vk, true)}, up...)
		}
	}
	down = append(down, key(vkC, false))
	up = append([]keyInput{key(vkC, true)}, up...)
	err := sendKeys(down)
	time.Sleep(30 * time.Millisecond) // longer than one frame
	if e := sendKeys(up); err == nil {
		err = e
	}
	return err
}
