//go:build windows

// PoE2 Crafting Lab Setup: per-user install (no administrator rights) into %LOCALAPPDATA%\Programs\PoE2 Crafting Lab,
// Start Menu and Desktop shortcuts, an entry in "Apps & features", and an uninstaller that asks whether to keep the
// user's data. The same exe is copied as Uninstall.exe.
//
//	Setup.exe              install or update (dialogs)
//	Setup.exe /silent      install or update without dialogs (for automated checks)
//	Setup.exe /silent /update   self-update started by the app: afterwards the new version starts without a window
//	Uninstall.exe /uninstall [/keepdata|/deletedata] [/silent]
package main

import (
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pcl-win/internal/service"
	"pcl-win/internal/win"
)

//go:embed payload/launcher.exe
var launcherExe []byte

//go:embed payload/README-uk.txt
var readmeUK []byte

//go:embed payload/README-en.txt
var readmeEN []byte

var version = "dev"
var build = "dev"

var silent bool

func tr(uk, en string) string {
	if win.Ukrainian() {
		return uk
	}
	return en
}

func title() string { return win.AppName + " " + version + " — Setup" }

func ask(text string, flags uint32) int {
	if silent {
		return win.IDYES
	}
	return win.MessageBox(title(), text, flags)
}

func info(text string, flags uint32) {
	if !silent {
		win.MessageBox(title(), text, flags)
	}
}

func has(args []string, flag string) bool {
	for _, a := range args {
		if strings.EqualFold(a, flag) {
			return true
		}
	}
	return false
}

func main() {
	args := os.Args[1:]
	silent = has(args, "/silent")
	switch {
	case has(args, "/uninstall-run"):
		uninstallRun(args)
	case has(args, "/uninstall"):
		uninstallStart(args)
	default:
		// Double-clicking Uninstall.exe in the program folder means "uninstall", not "reinstall".
		if self, err := os.Executable(); err == nil && strings.EqualFold(filepath.Base(self), win.UninstName) {
			uninstallStart(args)
			return
		}
		install()
	}
}

// ------------------------------------------------------------------ install / update

func install() {
	dir := win.InstallDir()
	prev := win.UserString(win.UninstallKey, "DisplayVersion")
	var q string
	if prev != "" {
		q = tr(fmt.Sprintf("Оновити PoE2 Crafting Lab з версії %s до %s?\n\nВаші дані (історія предметів, налаштування, обрані гайди) збережуться.", prev, version),
			fmt.Sprintf("Update PoE2 Crafting Lab from %s to %s?\n\nYour data (item history, settings, favourite guides) is kept.", prev, version))
	} else {
		q = tr(fmt.Sprintf("Встановити PoE2 Crafting Lab %s?\n\nПапка програми: %s\nДані користувача: %s\n\nПрава адміністратора не потрібні. Інтернет не потрібен.", version, dir, win.DataRoot()),
			fmt.Sprintf("Install PoE2 Crafting Lab %s?\n\nProgram folder: %s\nUser data: %s\n\nNo administrator rights needed. No internet needed.", version, dir, win.DataRoot()))
	}
	if ask(q, win.MB_YESNO|win.MB_ICONQUEST) != win.IDYES {
		return
	}
	if err := doInstall(dir); err != nil {
		if silent {
			fmt.Fprintln(os.Stderr, "install failed:", err)
		}
		info(tr("Встановлення не вдалося:\n", "Installation failed:\n")+err.Error(), win.MB_OK|win.MB_ICONERROR)
		os.Exit(1)
	}
	if has(os.Args[1:], "/update") { // self-update from the app: start the new version; the open window reloads itself
		_ = win.Start(filepath.Join(dir, win.ExeName), "/nowindow")
		return
	}
	if ask(tr("PoE2 Crafting Lab встановлено.\n\nЯрлики: меню «Пуск» і робочий стіл.\nЗапустити зараз?", "PoE2 Crafting Lab is installed.\n\nShortcuts: Start menu and Desktop.\nStart it now?"), win.MB_YESNO|win.MB_ICONINFO) == win.IDYES && !silent {
		_ = win.Start(filepath.Join(dir, win.ExeName))
	}
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".new"
	if err := os.WriteFile(tmp, data, 0o755); err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		// A running exe cannot be deleted but can be renamed; the old copy is removed by the next install.
		_ = os.Rename(path, fmt.Sprintf("%s.old-%d", path, time.Now().UnixNano()))
	}
	return os.Rename(tmp, path)
}

func cleanOld(dir string) {
	if list, err := os.ReadDir(dir); err == nil {
		for _, e := range list {
			if strings.Contains(e.Name(), ".exe.old-") {
				_ = os.Remove(filepath.Join(dir, e.Name()))
			}
		}
	}
}

func doInstall(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	service.StopRunning(win.DataRoot()) // a running app instance is asked to stop before its exe is replaced
	cleanOld(dir)
	exe := filepath.Join(dir, win.ExeName)
	if err := writeAtomic(exe, launcherExe); err != nil {
		return fmt.Errorf("%s: %w", exe, err)
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	unin := filepath.Join(dir, win.UninstName)
	if !strings.EqualFold(filepath.Clean(self), filepath.Clean(unin)) {
		data, err := os.ReadFile(self)
		if err != nil {
			return err
		}
		if err := writeAtomic(unin, data); err != nil {
			return fmt.Errorf("%s: %w", unin, err)
		}
	}
	_ = os.WriteFile(filepath.Join(dir, "README-uk.txt"), readmeUK, 0o644)
	_ = os.WriteFile(filepath.Join(dir, "README-en.txt"), readmeEN, 0o644)
	if err := os.MkdirAll(win.DataRoot(), 0o755); err != nil {
		return err
	}

	desc := tr("Помічник крафту Path of Exile 2 (офлайн)", "Path of Exile 2 crafting assistant (offline)")
	var lnkErr []string
	for _, lnk := range []string{filepath.Join(win.StartMenuPrograms(), win.AppName+".lnk"), filepath.Join(win.DesktopDir(), win.AppName+".lnk")} {
		if err := win.CreateShortcut(lnk, exe, dir, desc, exe); err != nil {
			lnkErr = append(lnkErr, lnk+": "+err.Error())
		}
	}

	k, err := win.CreateUserKey(win.UninstallKey)
	if err != nil {
		return fmt.Errorf("registry: %w", err)
	}
	defer k.Close()
	size := uint32((len(launcherExe) + len(readmeUK) + len(readmeEN)) / 1024)
	if st, err := os.Stat(unin); err == nil {
		size += uint32(st.Size() / 1024)
	}
	for name, val := range map[string]string{
		"DisplayName": win.AppName, "DisplayVersion": version, "Publisher": win.Publisher, "DisplayIcon": exe + ",0",
		"InstallLocation": dir, "UninstallString": `"` + unin + `" /uninstall`, "QuietUninstallString": `"` + unin + `" /uninstall /silent /keepdata`,
		"InstallDate": time.Now().Format("20060102"), "Comments": "build " + build,
	} {
		if err := k.SetString(name, val); err != nil {
			return fmt.Errorf("registry %s: %w", name, err)
		}
	}
	_ = k.SetDWord("NoModify", 1)
	_ = k.SetDWord("NoRepair", 1)
	_ = k.SetDWord("EstimatedSize", size)
	win.NotifyAssocChanged()
	if len(lnkErr) > 0 {
		info(tr("Програму встановлено, але ярлик не створено:\n", "Installed, but a shortcut could not be created:\n")+strings.Join(lnkErr, "\n")+
			tr("\n\nЗапуск: ", "\n\nStart it from: ")+exe, win.MB_OK|win.MB_ICONWARN)
	}
	return nil
}

// ------------------------------------------------------------------ uninstall

// uninstallStart runs from the install folder: it copies itself to %TEMP% so the folder can be removed, then exits.
func uninstallStart(args []string) {
	dir := win.InstallDir()
	if loc := win.UserString(win.UninstallKey, "InstallLocation"); loc != "" {
		dir = loc
	}
	if ask(tr("Видалити PoE2 Crafting Lab?", "Uninstall PoE2 Crafting Lab?"), win.MB_YESNO|win.MB_ICONQUEST|win.MB_DEFBUTTON2) != win.IDYES {
		return
	}
	keep := "/keepdata"
	if has(args, "/deletedata") {
		keep = "/deletedata"
	} else if !has(args, "/keepdata") && !silent {
		r := win.MessageBox(title(), tr("Видалити також ваші дані?\n\nІсторія предметів, налаштування, мова, обрані гайди:\n"+win.DataRoot()+"\n\nТак — видалити дані.\nНі — зберегти дані (для перевстановлення).",
			"Also delete your data?\n\nItem history, settings, language, favourite guides:\n"+win.DataRoot()+"\n\nYes — delete the data.\nNo — keep the data (for a reinstall)."), win.MB_YESNOCANCEL|win.MB_ICONQUEST|win.MB_DEFBUTTON2)
		if r == win.IDCANCEL {
			return
		}
		if r == win.IDYES {
			keep = "/deletedata"
		}
	}
	self, _ := os.Executable()
	tmp := filepath.Join(os.TempDir(), fmt.Sprintf("pcl-uninstall-%d.exe", os.Getpid()))
	data, err := os.ReadFile(self)
	if err == nil {
		err = os.WriteFile(tmp, data, 0o755)
	}
	extra := []string{"/uninstall-run", dir, keep}
	if silent {
		extra = append(extra, "/silent")
	}
	if err == nil {
		err = win.Start(tmp, extra...)
	}
	if err != nil { // fall back to removing in place; Uninstall.exe itself stays until the next reboot/cleanup
		uninstallRun(append([]string{"/uninstall-run"}, extra[1:]...))
	}
}

func removeRetry(path string) error {
	var err error
	for i := 0; i < 20; i++ {
		if err = os.RemoveAll(path); err == nil {
			return nil
		}
		time.Sleep(250 * time.Millisecond)
	}
	return err
}

func uninstallRun(args []string) {
	dir := ""
	for i, a := range args {
		if strings.EqualFold(a, "/uninstall-run") && i+1 < len(args) {
			dir = args[i+1]
		}
	}
	// Safety: only ever remove the folder this program installs into.
	if dir == "" || !strings.EqualFold(filepath.Base(filepath.Clean(dir)), win.AppName) {
		dir = win.InstallDir()
	}
	time.Sleep(500 * time.Millisecond) // let the first stage exit
	service.StopRunning(win.DataRoot())
	var problems []string
	for _, lnk := range []string{filepath.Join(win.StartMenuPrograms(), win.AppName+".lnk"), filepath.Join(win.DesktopDir(), win.AppName+".lnk")} {
		if err := os.Remove(lnk); err != nil && !os.IsNotExist(err) {
			problems = append(problems, lnk)
		}
	}
	if err := removeRetry(dir); err != nil {
		problems = append(problems, dir)
	}
	if err := win.DeleteUserTree(win.UninstallKey); err != nil {
		problems = append(problems, "HKCU\\"+win.UninstallKey)
	}
	if has(args, "/deletedata") {
		if err := removeRetry(win.DataRoot()); err != nil {
			problems = append(problems, win.DataRoot()+tr(" (закрийте вікно PoE2 Crafting Lab і видаліть папку вручну)", " (close the PoE2 Crafting Lab window and delete the folder manually)"))
		}
	} else {
		// Keep the user's data; only the copy of the page (rewritten by the next start) goes.
		_ = os.RemoveAll(filepath.Join(win.DataRoot(), "app"))
	}
	win.NotifyAssocChanged()
	if len(problems) > 0 {
		info(tr("Видалено не все:\n", "Some items could not be removed:\n")+strings.Join(problems, "\n"), win.MB_OK|win.MB_ICONWARN)
	} else if has(args, "/deletedata") {
		info(tr("PoE2 Crafting Lab і ваші дані видалено.", "PoE2 Crafting Lab and your data were removed."), win.MB_OK|win.MB_ICONINFO)
	} else {
		info(tr("PoE2 Crafting Lab видалено. Ваші дані збережено в:\n", "PoE2 Crafting Lab was removed. Your data is kept in:\n")+win.DataRoot(), win.MB_OK|win.MB_ICONINFO)
	}
	// The temporary copy of the uninstaller removes itself once this process has exited.
	if self, err := os.Executable(); err == nil && strings.HasPrefix(strings.ToLower(filepath.Base(self)), "pcl-uninstall-") {
		cmd := filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
		_ = win.StartRaw(cmd, `cmd.exe /d /c ping -n 3 127.0.0.1 >nul & del /f /q "`+self+`"`)
	}
}
