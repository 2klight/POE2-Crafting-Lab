//go:build windows

package win

import "path/filepath"

const (
	AppName      = "PoE2 Crafting Lab"
	ExeName      = "PoE2 Crafting Lab.exe"
	UninstName   = "Uninstall.exe"
	UninstallKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\PoE2CraftingLab`
	Publisher    = "PoE2 Crafting Lab (unofficial fan tool)"
)

// DataRoot holds everything the user creates: the browser profile with item history, settings and favourites.
// It is outside the install folder, so an update or reinstall never touches it.
func DataRoot() string { return filepath.Join(LocalAppData(), AppName) }

// InstallDir is the per-user program folder (no administrator rights needed).
func InstallDir() string { return filepath.Join(LocalAppData(), "Programs", AppName) }
