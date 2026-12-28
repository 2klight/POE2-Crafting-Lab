<div align="center">

<a href="https://2klight.github.io/POE2-Crafting-Lab/"><img src="docs/img/banner-en.webp" width="100%" alt="PoE2 Crafting Lab: point at an item, press one key, see the next crafting step, its price and chance"></a>

**English** · [Українська](README.uk.md)

<a href="https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/PoE2-Crafting-Lab-Setup.exe"><img src="docs/img/btn-download-en.png" height="58" alt="Download for Windows"></a>&nbsp;
<a href="https://2klight.github.io/POE2-Crafting-Lab/"><img src="docs/img/btn-site-en.png" height="58" alt="Website"></a>&nbsp;
<a href="https://www.tiktok.com/@poe2craftinglab"><img src="docs/img/btn-tiktok.png" height="58" alt="TikTok"></a>

![Latest version](https://img.shields.io/github/v/release/2klight/POE2-Crafting-Lab?style=flat-square&label=version&color=2f8a5d&labelColor=12201a)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-2f8a5d?style=flat-square&labelColor=12201a)
![Path of Exile 2](https://img.shields.io/badge/Path%20of%20Exile%202-1.0-c9b67c?style=flat-square&labelColor=12201a)

</div>

# PoE2 Crafting Lab

A free **Path of Exile 2 crafting helper** for Windows. Point at an item in the game, press **Alt+G**, and get a step-by-step plan: what to use, what it costs in Chaos, how likely it is to work and when to stop.

![Demo: an item is added with one key, the app shows a verdict and a chain of crafting steps](docs/img/demo.gif)

❄️ *In December and January the app wears snow and lights. Nothing moves, and one check box in Settings turns it off.*

## What it does

| | |
|---|---|
| <img src="docs/site/plan-en.webp" alt="Crafting plan for a pair of boots"><br>**A plan for your item.** Each step shows the currency, the price of one attempt, the mods that count as a hit, an estimated chance and what to do on a miss. | <img src="docs/site/guides-en.webp" alt="Checked crafting guides"><br>**Checked guides.** Short summaries of community crafting guides, matched to your item, with a link to each original. |
| <img src="docs/site/mods-en.webp" alt="Mod database"><br>**A mod database.** Every mod of every item type: search by a word or a number, such as “life 125”, see its tier and the ways to get it. | <img src="docs/img/overlay-en.png" alt="Small overlay with the next step"><br>**An overlay.** The next step in a small window on top of the game (windowed or borderless mode). |

Also inside:

- **A clear verdict.** Items are graded A to D. When a craft goes badly, the app says stop and hides the remaining steps, so you do not pour currency into a bad item.
- **A built-in assistant.** Press *Ask* and write in plain words: why this step, what you are trying to roll, what the chance is, why not another Orb. It also knows the rules of crafting (tiers, Item Levels, Essences, Omens, bones, Catalysts, the bench) and every page of the app, and typing mistakes are fine. It answers from the plan and the game data, works offline and is free. It is not a language model, so it does not make up mods or odds.
- **What to craft today.** Compares crafting routes by the price of the base, the currency and the finished item.
- **Current mechanics.** Essences, Omens, Abyss bones and the Well of Souls, Catalysts, Varric's Reforging Bench.
- **Loot filters.** A checked list from the softest to the strictest, with links to the pages of their authors.
- **A craft journal** that counts what you really earned.

## How to use it

1. [Download the installer](https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/PoE2-Crafting-Lab-Setup.exe) and run it. No admin rights are needed.
2. Point at an item in the game and press **Alt+G**. The app copies the item and shows the plan.
3. Do the step, press **Alt+G** on the item again, and the plan is rebuilt.

You can also press **Ctrl+C** in the game and **Ctrl+V** anywhere in the app window. The key can be changed in Settings. More in the [install guide](docs/INSTALL.md#english-short); all files are on the [release page](https://github.com/2klight/POE2-Crafting-Lab/releases/latest).

## Before you install

- **Windows may show a SmartScreen warning.** The installer is not signed with a paid Microsoft certificate. Choose *More info → Run anyway*, or check the file against `SHA256SUMS.txt` in the release first.
- **It does not read or change the game.** It doesn't read game memory or change game files. When you press the item key, it presses the game's own *copy item* key once and reads the clipboard once. Nothing else is sent to the game, there are no timers or loops, and you can turn the copying off in Settings.
- **No account needed.** It never asks for your Path of Exile login, cookies or POESESSID.
- **What it connects to:** poe.ninja for currency prices, RePoE for game data, the official trade site for item prices (only when you press a button, unless you turn the automatic check on), and GitHub for updates.
- **Chances are estimates.** GGG does not publish mod weights, so the app uses community measurements and shows a range.

## Found bad advice?

That is the most useful thing you can send. Click **Advice is wrong** in the app or [open an issue](https://github.com/2klight/POE2-Crafting-Lab/issues/new/choose) and paste the item text.

If the app saved you some currency, a ⭐ helps other players find it. Short clips are on [TikTok](https://www.tiktok.com/@poe2craftinglab).

<details>
<summary><b>For developers</b></summary>

- Web app: `src/` (engine, UI, translations). `node build.mjs` builds the single page `dist/poe2-crafting-lab.html`.
- Windows: `windows/` (Go): launcher, local service, updater, installer. `cd windows && bash build.sh` (needs Go and llvm-rc).
- Website: `docs/`, built by `node tools/site/build.mjs`.
- Tests: `npm test`, `npm run test:real-data`, `npm run test:e2e` (Playwright), `npm run test:go`.
- Third-party assets: Lucide icons (ISC), Fira Sans, Lora and IBM Plex Mono (SIL OFL 1.1), see `licenses/`.

</details>

---

Unofficial fan tool. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
