<div align="center">

<a href="https://2klight.github.io/POE2-Crafting-Lab/uk/"><img src="docs/img/banner-uk.webp" width="100%" alt="PoE2 Crafting Lab: наведіть на предмет, натисніть клавішу, побачте наступний крок, його ціну та шанс"></a>

[English](README.md) · **Українська**

<a href="https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/PoE2-Crafting-Lab-Setup.exe"><img src="docs/img/btn-download-uk.png" height="58" alt="Завантажити для Windows"></a>&nbsp;
<a href="https://2klight.github.io/POE2-Crafting-Lab/uk/"><img src="docs/img/btn-site-uk.png" height="58" alt="Сайт"></a>&nbsp;
<a href="https://www.tiktok.com/@poe2craftinglab"><img src="docs/img/btn-tiktok.png" height="58" alt="TikTok"></a>

</div>

# PoE2 Crafting Lab

Безкоштовний **помічник крафту Path of Exile 2** для Windows 10 і 11. Наведіть на предмет у грі, натисніть **Alt+G** — і отримаєте покроковий план: що використати, скільки це коштує, який шанс і коли зупинитися.

![Демонстрація: предмет додано однією клавішею, застосунок показує оцінку й ланцюжок кроків](docs/img/demo.gif)

❄️ *У грудні та січні застосунок прикрашений снігом і гірляндою. Нічого не рухається, а вимикається все однією галочкою в налаштуваннях.*

## Що вміє

| | |
|---|---|
| <img src="docs/site/plan-uk.webp" alt="План крафту чобіт"><br>**План для вашого предмета.** Кроки, ціна спроби, що вважати влучанням, приблизний шанс і що робити, якщо повз. | <img src="docs/site/guides-uk.webp" alt="Перевірені гайди"><br>**Перевірені гайди.** Короткі перекази гайдів спільноти з посиланням на оригінал. |
| <img src="docs/site/mods-uk.webp" alt="База модів"><br>**База модів.** Усі моди кожного типу предмета: шукайте словом або числом, як-от «життя 125», і бачите тир та способи його отримати. | <img src="docs/img/compact.png" alt="Маленьке вікно з наступним кроком"><br>**Оверлей.** Наступний крок у маленькому вікні поверх гри. |

- **Зрозуміла оцінка.** Від A до D. Коли крафт іде погано, застосунок каже зупинитися й ховає решту кроків, щоб ви не зливали валюту в поганий предмет.
- **Що крафтити сьогодні.** Яку базу купити, за яку ціну і як закінчити.
- **Актуальні механіки.** Essences, Omens, кістки Abyss і Well of Souls, Catalysts, Varric's Reforging Bench.
- **Журнал крафтів** рахує, скільки ви справді заробили.

## Встановлення

1. [Завантажте інсталятор](https://github.com/2klight/POE2-Crafting-Lab/releases/latest/download/PoE2-Crafting-Lab-Setup.exe) і запустіть. Права адміністратора не потрібні.
2. Windows може показати «Windows захистив ваш ПК», бо файл не підписаний платним сертифікатом Microsoft → **Докладніше → Усе одно запустити**. Спершу можна звірити файл із `SHA256SUMS.txt` у [релізі](https://github.com/2klight/POE2-Crafting-Lab/releases/latest).
3. Ярлик «PoE2 Crafting Lab» з'явиться в меню «Пуск» і на робочому столі.

Інструкція з картинками: [docs/INSTALL.md](docs/INSTALL.md).

**Оновлення.** Встановлений застосунок сам перевіряє нові версії: у шапці з'являється кнопка «Оновити до …». Підпис релізу й контрольна сума перевіряються, ваші дані зберігаються. Портативну копію оновлюють вручну.

## Що варто знати

- **Гру він не читає й не змінює.** Коли ви натискаєте клавішу, застосунок один раз натискає звичайне копіювання предмета в грі й один раз читає буфер обміну. Таймерів і повторів немає, копіювання можна вимкнути.
- **Акаунт не потрібен.** Він ніколи не просить логін Path of Exile, cookies чи POESESSID.
- **Шанси — це оцінки.** GGG не публікує ваги модів, тому застосунок використовує виміри спільноти й показує діапазон.

## Порада неправильна?

Натисніть **«Порада неправильна»** в застосунку або [створіть issue](https://github.com/2klight/POE2-Crafting-Lab/issues/new/choose) і вставте текст предмета. Це найкорисніше, що можна надіслати. Короткі ролики — у [TikTok](https://www.tiktok.com/@poe2craftinglab).

<details>
<summary><b>Для розробників</b></summary>

- Веб-застосунок: `src/`, збірка — `node build.mjs` → `dist/poe2-crafting-lab.html`.
- Windows: `windows/` (Go): лаунчер, локальний сервіс, автооновлення, інсталятор. Збірка — `cd windows && bash build.sh` (потрібні Go і llvm-rc).
- Сайт: `docs/`, збірка — `node tools/site/build.mjs`.
- Тести: `npm test`, `npm run test:real-data`, `npm run test:e2e` (Playwright), `npm run test:go`.
- Реліз і підпис оновлень: `release/RELEASING.md`. Приватний ключ підпису в репозиторій не потрапляє.
- Сторонні ресурси: іконки Lucide (ISC), шрифти Fira Sans, Lora та IBM Plex Mono (SIL OFL 1.1) — `licenses/`.

</details>

---

Неофіційний фанатський інструмент. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
