# PoE2 Crafting Lab

Помічник крафту **Path of Exile 2** для Windows 10/11: вставляєте предмет (Ctrl+C у грі → гаряча клавіша) — застосунок показує покроковий план крафту під ваш білд, ризики, ціни валют (poe.ninja), оцінку предмета на офіційному трейді (Market Valuation) і компактне вікно з наступним кроком поверх гри.
Неофіційний фан-інструмент, не пов'язаний із Grinding Gear Games.

## Завантажити

Покрокова інструкція з картинками: **[docs/INSTALL.md](https://github.com/2klight/POE2-Crafting-Lab/blob/main/docs/INSTALL.md)**.

👉 **[Остання версія](https://github.com/2klight/POE2-Crafting-Lab/releases/latest)** → файл **PoE2-Crafting-Lab-Setup.exe**

1. Запустіть `PoE2-Crafting-Lab-Setup.exe` → «Так». Права адміністратора не потрібні.
2. Windows може показати «Windows захистив ваш ПК» (файл не підписаний сертифікатом Microsoft) → **Докладніше → Усе одно запустити**.
3. Ярлик «PoE2 Crafting Lab» з'явиться в меню «Пуск» і на робочому столі.

## Що вміє

- План крафту для вставленого предмета: кроки, вартість, шанси, коли зупинитися.
- «Що крафтити сьогодні»: яку Magic-базу купити, за яку ціну і як закінчити (оцінка за цінами трейду й poe.ninja).
- Ціна готового предмета на трейді, журнал із реальним прибутком, гайди.
- Міні-оверлей поверх гри з відповіддю одним словом і власна палітра кольорів.

## Оновлення

Встановлена програма сама перевіряє нові версії. Коли вийде нова — у шапці з'явиться кнопка **«Оновити до …»**: програма завантажить інсталятор, перевірить цифровий підпис релізу й контрольну суму, встановить і перезавантажить вікно. Ваші дані (історія предметів, налаштування) зберігаються.
Портативну копію (`PoE2-Crafting-Lab-Portable.exe`) оновлюють вручну.

---

**English.** Path of Exile 2 crafting assistant for Windows 10/11. Download **PoE2-Crafting-Lab-Setup.exe** from the [latest release](https://github.com/2klight/POE2-Crafting-Lab/releases/latest). The installed app updates itself: an "Update to …" button appears when a new version is out; the installer's release signature and checksum are verified before it runs. Unofficial fan tool, not affiliated with Grinding Gear Games.

---

## Для розробки / Development

- Веб-застосунок: `src/` (ядро, UI, i18n), збірка однофайлової сторінки — `node build.mjs` → `dist/poe2-crafting-lab.html`.
- Windows: `windows/` (Go): лаунчер, локальний сервіс (ціни poe.ninja, оновлення бази RePoE, прайс-чек трейду, автооновлення), інсталятор. Збірка — `cd windows && bash build.sh` (потрібні Go і llvm-rc).
- Тести: `npm test`, `npm run test:real-data`, `npm run test:e2e` (Playwright), `npm run test:go`.
- Реліз і підпис оновлень: `release/RELEASING.md`, `windows/cmd/pcl-release`. Приватний ключ підпису в репозиторій не потрапляє.
- Сторонні ресурси: іконки Lucide (ISC), шрифти Fira Sans та IBM Plex Mono (SIL OFL 1.1) — `licenses/`.
