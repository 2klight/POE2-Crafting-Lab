package service

// One key instead of three steps (7.2.0): the player points at an item in the game and presses the app's hotkey.
// The app presses the game's own "copy item" key once, waits until the clipboard changes and reads it once.
//
// The rules of the game's developer for such tools (pathofexile.com/developer/docs) set the shape of this file:
// every run is started by a key press of the player, does one fixed thing, sends one game action (the item copy) and
// reads the clipboard once. No timers, no loops, no retries, nothing is sent when the game is not the active window.

import (
	"errors"
	"sync"
	"time"
)

// Desktop is what the capture needs from the operating system (internal/win on Windows, a fake in the tests).
type Desktop interface {
	GameActive() bool     // the game's window is in front
	ClipboardSeq() uint32 // changes with every new clipboard content; reads nothing
	SendCopy() error      // presses Ctrl+Alt+C once
	ReadClipboardText() (string, error)
}

// ErrNotCopied: the game was asked to copy, but the clipboard did not change (no item under the cursor).
var ErrNotCopied = errors.New("not_copied")

// Capture turns one hotkey press into one item text.
type Capture struct {
	Desk Desktop
	Wait time.Duration // how long the game may take to fill the clipboard (default 700 ms)
	Step time.Duration // how often the sequence number is looked at (default 15 ms)

	mu   sync.Mutex
	seen uint32 // the clipboard content that was already delivered
}

// Run is called once per press. ok is false when an earlier press is still being handled: the second one is dropped.
// With copy off (Settings) or outside the game it only reads what the player copied.
func (c *Capture) Run(copy bool) (text string, err error, ok bool) {
	if !c.mu.TryLock() {
		return "", nil, false
	}
	defer c.mu.Unlock()
	if !copy || !c.Desk.GameActive() {
		text, err = c.Desk.ReadClipboardText()
		c.seen = c.Desk.ClipboardSeq()
		return text, err, true
	}
	wait, step := c.Wait, c.Step
	if wait == 0 {
		wait = 700 * time.Millisecond
	}
	if step == 0 {
		step = 15 * time.Millisecond
	}
	before := c.Desk.ClipboardSeq()
	sent := c.Desk.SendCopy()
	changed := false
	for end := time.Now().Add(wait); sent == nil && !changed && time.Now().Before(end); {
		time.Sleep(step)
		changed = c.Desk.ClipboardSeq() != before
	}
	if !changed && before == c.seen {
		return "", ErrNotCopied, true // the old item is still there: showing it again would look like a result
	}
	// changed, or the player copied the item himself before the press (the way it worked before 7.2.0)
	text, err = c.Desk.ReadClipboardText()
	c.seen = c.Desk.ClipboardSeq()
	if !changed && err == nil && ClassifyClip(text) != "item" {
		return "", ErrNotCopied, true
	}
	return text, err, true
}
