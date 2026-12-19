//go:build windows

// Package win holds the few Win32 calls the launcher and the installer need: message boxes, known folders,
// the per-user Uninstall registry key, .lnk shortcuts (IShellLinkW over COM) and process start-up.
// Only documented, public Win32 APIs are used. No third-party modules, no network.
package win

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	advapi32 = syscall.NewLazyDLL("advapi32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")

	procMessageBoxW          = user32.NewProc("MessageBoxW")
	procGetUserDefaultUILang = kernel32.NewProc("GetUserDefaultUILanguage")
	procRegCreateKeyExW      = advapi32.NewProc("RegCreateKeyExW")
	procRegOpenKeyExW        = advapi32.NewProc("RegOpenKeyExW")
	procRegSetValueExW       = advapi32.NewProc("RegSetValueExW")
	procRegQueryValueExW     = advapi32.NewProc("RegQueryValueExW")
	procRegDeleteTreeW       = advapi32.NewProc("RegDeleteTreeW")
	procRegCloseKey          = advapi32.NewProc("RegCloseKey")
	procSHGetKnownFolderPath = shell32.NewProc("SHGetKnownFolderPath")
	procShellExecuteW        = shell32.NewProc("ShellExecuteW")
	procSHChangeNotify       = shell32.NewProc("SHChangeNotify")
	procCoInitializeEx       = ole32.NewProc("CoInitializeEx")
	procCoUninitialize       = ole32.NewProc("CoUninitialize")
	procCoCreateInstance     = ole32.NewProc("CoCreateInstance")
	procCoTaskMemFree        = ole32.NewProc("CoTaskMemFree")
)

// Message box flags.
const (
	MB_OK          = 0x0
	MB_YESNO       = 0x4
	MB_YESNOCANCEL = 0x3
	MB_ICONERROR   = 0x10
	MB_ICONQUEST   = 0x20
	MB_ICONWARN    = 0x30
	MB_ICONINFO    = 0x40
	MB_DEFBUTTON2  = 0x100
	MB_SETFOREGRND = 0x10000
	IDYES          = 6
	IDNO           = 7
	IDCANCEL       = 2
)

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

// MessageBox shows a native dialog and returns the pressed button id.
func MessageBox(title, text string, flags uint32) int {
	r, _, _ := procMessageBoxW.Call(0, uintptr(unsafe.Pointer(u16(text))), uintptr(unsafe.Pointer(u16(title))), uintptr(flags|MB_SETFOREGRND))
	return int(r)
}

// Ukrainian reports whether the Windows display language is Ukrainian (primary language 0x22).
func Ukrainian() bool {
	r, _, _ := procGetUserDefaultUILang.Call()
	return r&0x3ff == 0x22
}

// ------------------------------------------------------------------ known folders

type guid struct {
	Data1 uint32
	Data2 uint16
	Data3 uint16
	Data4 [8]byte
}

var (
	folderDesktop  = guid{0xB4BFCC3A, 0xDB2C, 0x424C, [8]byte{0xB0, 0x29, 0x7F, 0xE9, 0x9A, 0x87, 0xC6, 0x41}}
	folderPrograms = guid{0xA77F5D77, 0x2E2B, 0x44C3, [8]byte{0xA6, 0xA2, 0xAB, 0xA6, 0x01, 0x05, 0x4A, 0x51}}
	folderLocalApp = guid{0xF1B32785, 0x6FBA, 0x4FCF, [8]byte{0x9D, 0x55, 0x7B, 0x8E, 0x7F, 0x15, 0x70, 0x91}}
)

func knownFolder(id *guid) (string, error) {
	var p *uint16
	r, _, _ := procSHGetKnownFolderPath.Call(uintptr(unsafe.Pointer(id)), 0, 0, uintptr(unsafe.Pointer(&p)))
	if r != 0 || p == nil {
		return "", errors.New("SHGetKnownFolderPath failed")
	}
	defer procCoTaskMemFree.Call(uintptr(unsafe.Pointer(p)))
	return utf16PtrToString(p), nil
}

func utf16PtrToString(p *uint16) string {
	if p == nil {
		return ""
	}
	var buf []uint16
	for ptr := unsafe.Pointer(p); ; ptr = unsafe.Add(ptr, 2) {
		c := *(*uint16)(ptr)
		if c == 0 {
			break
		}
		buf = append(buf, c)
	}
	return syscall.UTF16ToString(buf)
}

// LocalAppData is %LOCALAPPDATA% (per-user, not roaming).
func LocalAppData() string {
	if p, err := knownFolder(&folderLocalApp); err == nil && p != "" {
		return p
	}
	return os.Getenv("LOCALAPPDATA")
}

// DesktopDir is the user's Desktop, also when it is redirected (for example to OneDrive).
func DesktopDir() string {
	if p, err := knownFolder(&folderDesktop); err == nil && p != "" {
		return p
	}
	return filepath.Join(os.Getenv("USERPROFILE"), "Desktop")
}

// StartMenuPrograms is the per-user Start Menu "Programs" folder.
func StartMenuPrograms() string {
	if p, err := knownFolder(&folderPrograms); err == nil && p != "" {
		return p
	}
	return filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs")
}

// ------------------------------------------------------------------ registry (HKCU only)

const (
	hkeyCurrentUser  = 0x80000001
	hkeyLocalMachine = 0x80000002
	keyAllAccess     = 0xF003F
	keyRead          = 0x20019
	regSZ            = 1
	regDWORD         = 4
)

// RegKey is an open registry key.
type RegKey uintptr

// CreateUserKey creates (or opens) HKCU\path for writing.
func CreateUserKey(path string) (RegKey, error) {
	var k uintptr
	r, _, _ := procRegCreateKeyExW.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(u16(path))), 0, 0, 0, keyAllAccess, 0, uintptr(unsafe.Pointer(&k)), 0)
	if r != 0 {
		return 0, syscall.Errno(r)
	}
	return RegKey(k), nil
}

func openKey(root uintptr, path string) (RegKey, error) {
	var k uintptr
	r, _, _ := procRegOpenKeyExW.Call(root, uintptr(unsafe.Pointer(u16(path))), 0, keyRead, uintptr(unsafe.Pointer(&k)))
	if r != 0 {
		return 0, syscall.Errno(r)
	}
	return RegKey(k), nil
}

// Close releases the key.
func (k RegKey) Close() { procRegCloseKey.Call(uintptr(k)) }

// SetString writes a REG_SZ value.
func (k RegKey) SetString(name, value string) error {
	data, _ := syscall.UTF16FromString(value)
	r, _, _ := procRegSetValueExW.Call(uintptr(k), uintptr(unsafe.Pointer(u16(name))), 0, regSZ, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)*2))
	if r != 0 {
		return syscall.Errno(r)
	}
	return nil
}

// SetDWord writes a REG_DWORD value.
func (k RegKey) SetDWord(name string, value uint32) error {
	r, _, _ := procRegSetValueExW.Call(uintptr(k), uintptr(unsafe.Pointer(u16(name))), 0, regDWORD, uintptr(unsafe.Pointer(&value)), 4)
	if r != 0 {
		return syscall.Errno(r)
	}
	return nil
}

// GetString reads a REG_SZ value ("" when missing).
func (k RegKey) GetString(name string) string {
	var typ, size uint32
	if r, _, _ := procRegQueryValueExW.Call(uintptr(k), uintptr(unsafe.Pointer(u16(name))), 0, uintptr(unsafe.Pointer(&typ)), 0, uintptr(unsafe.Pointer(&size))); r != 0 || size == 0 {
		return ""
	}
	buf := make([]uint16, size/2+1)
	if r, _, _ := procRegQueryValueExW.Call(uintptr(k), uintptr(unsafe.Pointer(u16(name))), 0, uintptr(unsafe.Pointer(&typ)), uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size))); r != 0 {
		return ""
	}
	return syscall.UTF16ToString(buf)
}

// UserString reads HKCU\path\name.
func UserString(path, name string) string {
	k, err := openKey(hkeyCurrentUser, path)
	if err != nil {
		return ""
	}
	defer k.Close()
	return k.GetString(name)
}

// MachineOrUserDefault reads the default value of an App Paths style key from HKCU, then HKLM.
func MachineOrUserDefault(path string) string {
	for _, root := range []uintptr{hkeyCurrentUser, hkeyLocalMachine} {
		if k, err := openKey(root, path); err == nil {
			v := k.GetString("")
			k.Close()
			if v != "" {
				return v
			}
		}
	}
	return ""
}

// DeleteUserTree removes HKCU\path with all subkeys.
func DeleteUserTree(path string) error {
	r, _, _ := procRegDeleteTreeW.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(u16(path))))
	if r != 0 && r != 2 { // 2 = ERROR_FILE_NOT_FOUND: already gone
		return syscall.Errno(r)
	}
	return nil
}

// ------------------------------------------------------------------ shortcuts (IShellLinkW + IPersistFile)

var (
	clsidShellLink  = guid{0x00021401, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidIShellLinkW  = guid{0x000214F9, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidIPersistFile = guid{0x0000010B, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
)

type comObj struct{ vtbl *[32]uintptr }

func (o *comObj) call(idx int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[idx], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

// CreateShortcut writes a .lnk file pointing at target, with its icon taken from iconPath (index 0).
func CreateShortcut(lnkPath, target, workDir, description, iconPath string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if r, _, _ := procCoInitializeEx.Call(0, 2); r != 0 && r != 1 { // S_OK or S_FALSE
		return errors.New("CoInitializeEx failed")
	}
	defer procCoUninitialize.Call()
	var link *comObj
	if r, _, _ := procCoCreateInstance.Call(uintptr(unsafe.Pointer(&clsidShellLink)), 0, 1 /*CLSCTX_INPROC_SERVER*/, uintptr(unsafe.Pointer(&iidIShellLinkW)), uintptr(unsafe.Pointer(&link))); r != 0 || link == nil {
		return errors.New("CoCreateInstance(ShellLink) failed")
	}
	defer link.call(2)                                                    // Release
	if r := link.call(20, uintptr(unsafe.Pointer(u16(target)))); r != 0 { // SetPath
		return errors.New("IShellLink.SetPath failed")
	}
	link.call(9, uintptr(unsafe.Pointer(u16(workDir))))      // SetWorkingDirectory
	link.call(7, uintptr(unsafe.Pointer(u16(description))))  // SetDescription
	link.call(17, uintptr(unsafe.Pointer(u16(iconPath))), 0) // SetIconLocation
	var pf *comObj
	if r := link.call(0, uintptr(unsafe.Pointer(&iidIPersistFile)), uintptr(unsafe.Pointer(&pf))); r != 0 || pf == nil { // QueryInterface
		return errors.New("QueryInterface(IPersistFile) failed")
	}
	defer pf.call(2)
	if r := pf.call(6, uintptr(unsafe.Pointer(u16(lnkPath))), 1); r != 0 { // Save
		return errors.New("IPersistFile.Save failed")
	}
	return nil
}

// NotifyAssocChanged asks Explorer to refresh icons (after install / uninstall).
func NotifyAssocChanged() { procSHChangeNotify.Call(0x08000000, 0, 0, 0) }

// ------------------------------------------------------------------ processes

// Start launches a program without a console window and does not wait for it.
func Start(exe string, args ...string) error {
	cmd := exec.Command(exe, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000 /*CREATE_NO_WINDOW*/}
	return cmd.Start()
}

// StartRaw launches a program with a literal command line (needed for cmd.exe quoting).
func StartRaw(exe, cmdLine string) error {
	cmd := exec.Command(exe)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CmdLine: cmdLine, CreationFlags: 0x08000000}
	return cmd.Start()
}

// OpenWithShell opens a file with its default handler (used only when no Chromium browser is found).
func OpenWithShell(path string) error {
	r, _, _ := procShellExecuteW.Call(0, uintptr(unsafe.Pointer(u16("open"))), uintptr(unsafe.Pointer(u16(path))), 0, 0, 1)
	if r <= 32 {
		return errors.New("ShellExecute failed")
	}
	return nil
}

// FindBrowser returns Microsoft Edge (preinstalled on Windows 10/11), else Google Chrome, else "".
func FindBrowser() (path, name string) {
	pf86, pf, la := os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), LocalAppData()
	try := func(name string, cands ...string) (string, string) {
		for _, c := range cands {
			if c == "" || strings.HasPrefix(c, `\`) {
				continue
			}
			if st, err := os.Stat(c); err == nil && !st.IsDir() {
				return c, name
			}
		}
		return "", ""
	}
	if p, n := try("Microsoft Edge", MachineOrUserDefault(`SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe`),
		filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`), filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(la, `Microsoft\Edge\Application\msedge.exe`)); p != "" {
		return p, n
	}
	return try("Google Chrome", MachineOrUserDefault(`SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe`),
		filepath.Join(pf, `Google\Chrome\Application\chrome.exe`), filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(la, `Google\Chrome\Application\chrome.exe`))
}
