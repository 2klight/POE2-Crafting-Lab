PoE2 Crafting Lab — Windows 10/11 guide
=======================================

What it is: a Path of Exile 2 crafting assistant. Unofficial fan tool, not affiliated with Grinding Gear Games.
Crafting works offline. Internet is only used for currency rates (poe.ninja), game-data updates (RePoE)
and the price check of a finished item on the official trade site (pathofexile.com).
No Node.js, separate server or command line needed. The program contains no API keys, passwords or tokens.

FILES
  PoE2-Crafting-Lab-Setup.exe     — install / update (recommended)
  PoE2-Crafting-Lab-Portable.exe  — run without installing (just double-click)

WINDOWS SMARTSCREEN WARNING
  The files are NOT signed with a code-signing certificate. On first start Windows may show
  "Windows protected your PC". Click "More info" → "Run anyway".
  Your browser may also warn that the file is rarely downloaded — choose "Keep".

INSTALL
  1. Double-click PoE2-Crafting-Lab-Setup.exe.
  2. Confirm with "Yes". No administrator rights needed.
     Program: %LOCALAPPDATA%\Programs\PoE2 Crafting Lab
     Your data: %LOCALAPPDATA%\PoE2 Crafting Lab
  3. "PoE2 Crafting Lab" shortcuts appear in the Start menu and on the Desktop.

FIRST START
  The app opens in its own window through Microsoft Edge (built into Windows 10/11; if Edge is missing,
  Google Chrome). It uses a separate profile, so your normal tabs and browser history are not mixed in.
  In the game, hover an item, press Ctrl+Alt+C (or Ctrl+C) and paste the text into the "Item" box.

HOW IT WORKS
  The app starts a small local service on your computer only (address 127.0.0.1, port 47621–47624; it is not
  reachable from the network, so the firewall does not ask). The service:
  • gets rates from the documented public poe.ninja API, caches them and asks at most every 10 minutes
    (poe.ninja refreshes PoE 2 data about hourly);
  • downloads RePoE game data for "Game database update" (About → Game database update);
  • every 6 hours checks GitHub (github.com/2klight/POE2-Crafting-Lab/releases) for a new version. If there is one,
    an "Update to …" button appears in the header. The installer is downloaded, the release signature (key built
    into the app) and SHA-256 are verified, it installs silently and the window reloads. Your data is kept.
    The portable copy is updated by hand (the button opens the release page);
  • opens links (trade, guides, sources) in the computer's default browser;
  • for a FINISHED item (all slots used, no mandatory step left) runs a price check on the official PoE 2 trade
    site: one search + one fetch of the cheapest listings. Resistances, attributes, life and mana are searched as
    sums (Weighted Sum), the way a buyer does; "What was searched on trade" on the card shows the query. No account login, no POESESSID, no cookies; GGG's rate
    limits (X-Rate-Limit headers, Retry-After) are obeyed — while limited the app does not contact the trade site.
    GGG does not document this API, so it may change; the card then shows "Price unavailable".
    The estimate is the median of the cheapest asking prices, not a guaranteed sale.
  Offline, the last saved rate is shown marked STALE; with no saved rate, "Price unavailable" is shown.
  The service stops by itself 10 minutes after the window is closed.
  Optional file %LOCALAPPDATA%\PoE2 Crafting Lab\config.json: {"contact": "your e-mail or site"} — added to the
  User-Agent, as poe.ninja asks.

SCAN HOTKEY (copy an item in the game → press the hotkey)
  1. In Path of Exile 2 hover an item and press Ctrl+C (the game's own copy).
  2. Press the scan hotkey (default Ctrl+Shift+V). It works while the game is in front and while the app is
     minimised. The app reads the copied text from the Windows clipboard, recognises the item and rebuilds
     Craft Progress and the Crafting Plan. If no app window is open, one opens with the item.
  Change it in Settings (gear button at the top right): "Assign", press the new combination, "Save".
  Status: Active = registered; Conflict = another program uses it (the old key stays active);
  Not Registered = Windows refused it. Ctrl+C, Ctrl+V, Ctrl+Alt+C, Alt+F4 and similar keys are not allowed.
  The hotkey is registered with the standard RegisterHotKey function: no administrator rights, no keyboard hook.
  The app never reads game memory, never touches the game process and does not read game files — only the
  clipboard text after your own Ctrl+C. Pasting with Ctrl+V into the item field still works.

SETTINGS
  Gear button: scan hotkey, "show the app window after a scan", mini overlay (after each item a small window with
  the next step and price on top of the game, the game keeps the keyboard; ✕ hides it until the next item), colour
  palette (Workshop Green — default, Dark Amber, Dark Blue), Reset Settings.
  "Tutorial" in the left menu: a short tour of how to use the app. Saved in %LOCALAPPDATA%\PoE2 Crafting Lab\settings.json, so they
  survive updates.

GAME DATABASE UPDATE
  Once a day the app checks RePoE. If the data changed, the new database is downloaded to staging, verified
  (format, required fields, base and mod counts, references, checksums) and waits for "Activate".
  The previous database stays for rollback ("Roll back" / "Use built-in").

NOTE FOR 4.6.0 USERS
  Version 4.7 opens from a local address instead of a file, so item history and settings from 4.6.0 are not
  visible in the new version. Paste your item again.

LANGUAGE
  Українська / English — switch at the top right. The choice is remembered.

UPDATE
  Run the new PoE2-Crafting-Lab-Setup.exe over the old one — it shows "Update from … to …".
  Item history, settings, language and favourite guides are kept (they live outside the program folder).
  Close and reopen an open app window after the update.

UNINSTALL
  Settings → Apps → Installed apps (or "Apps & features") → PoE2 Crafting Lab → Uninstall.
  It asks whether to delete your data: "Yes" deletes it, "No" keeps it for a reinstall.

PORTABLE
  PoE2-Crafting-Lab-Portable.exe installs nothing and creates no shortcuts; it keeps data in the same place
  (%LOCALAPPDATA%\PoE2 Crafting Lab), so the installed and portable versions share one history.

KNOWN LIMITS
  • Base-item pictures (not currency) are loaded from the internet when available; offline, short labels are shown.
  • The window runs on Edge/Chrome, so Task Manager lists it as a browser process.
