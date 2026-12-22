# PoE2 Crafting Lab

**English** · [Українська](README.uk.md)

**Copy a Path of Exile 2 item, press a hotkey, get the next crafting step.** A free Windows app that turns your item into a step-by-step plan: what to use, what it costs in Chaos, what counts as a hit and when to stop.

### [⬇ Download for Windows 10/11](https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/PoE2-Crafting-Lab-Setup.exe)

[All files and release notes](https://github.com/2klight/POE2-Crafting-Lab/releases/latest) · [Install guide](docs/INSTALL.md#english-short) · [Report wrong advice](https://github.com/2klight/POE2-Crafting-Lab/issues/new/choose)

![Demo: an item is pasted, the app shows whether it is worth crafting, the next step and its cost](docs/img/demo.gif)

## What it does

- **Step-by-step plan for your item.** Each step shows the currency, the price of one attempt, the mods that count as a hit, an estimated chance and what to do on a miss.
- **A clear verdict.** Items are graded A to D, so you know whether to craft, sell or leave them alone.
- **An overlay with the next step.** A small window on top of the game (windowed or borderless mode).
- **What to craft today.** Compares crafting routes by the price of the base, the currency and the finished item.
- **Current mechanics.** Essences, Omens, Abyss bones and the Well of Souls, Catalysts, Varric's Reforging Bench.
- **Guides, a mod database and a craft journal** that counts your real profit.

| The plan | The overlay |
|---|---|
| ![Crafting plan for a pair of boots](docs/img/plan-en.png) | ![Small overlay with the next step](docs/img/overlay-en.png) |

## How to use it

1. Point at an item in game and press **Alt+G**. The app copies the item and shows the plan.
2. Do the step, press **Alt+G** on the item again, and the plan is rebuilt.

You can also press **Ctrl+C** in game and **Ctrl+V** anywhere in the app window. The key can be changed in Settings.

## Before you install

- **Windows may show a SmartScreen warning.** The installer is not signed with a paid Microsoft certificate. Choose *More info → Run anyway*, or check the file against `SHA256SUMS.txt` in the release first.
- **It does not touch the game.** It doesn't read game memory or change game files. When you press the item key, it presses the game's own *copy item* key once and reads the clipboard once. Nothing else is sent to the game, there are no timers or loops, and you can turn the copying off in Settings.
- **No account needed.** It never asks for your Path of Exile login, cookies or POESESSID.
- **What it connects to:** poe.ninja for currency prices, RePoE for game data, the official trade site for item prices (only when you press a button, unless you turn the automatic check on), and GitHub for updates.
- **Chances are estimates.** GGG does not publish mod weights, so the app uses community measurements and shows a range.

## Found bad advice?

That is the most useful thing you can send. Click **Advice is wrong** in the app or [open an issue](https://github.com/2klight/POE2-Crafting-Lab/issues/new/choose) and paste the item text.

If the app saved you some currency, a ⭐ helps other players find it.

## Development

- Web app: `src/` (engine, UI, translations). `node build.mjs` builds the single page `dist/poe2-crafting-lab.html`.
- Windows: `windows/` (Go): launcher, local service, updater, installer. `cd windows && bash build.sh` (needs Go and llvm-rc).
- Tests: `npm test`, `npm run test:real-data`, `npm run test:e2e` (Playwright), `npm run test:go`.
- Third-party assets: Lucide icons (ISC), Fira Sans and IBM Plex Mono (SIL OFL 1.1), see `licenses/`.

---

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
