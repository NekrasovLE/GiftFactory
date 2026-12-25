# GiftFactory

Instructions for AI coding agents working in this repository.

## Project

* **Stack:** Node.js HTTP + WebSocket server (`ws`, port `8080`) + 2.5D HTML5 Canvas / Vanilla JS / CSS frontend (4 screens, zero build step).
* **Entry point:** `Start_GiftFactory.bat` → `WebServer/server.js` (student auto-launcher: `scripts/Play_GiftFactory.bat`, uses UDP `41234` auto-discovery).
* **Screens:**
  * `/` (`WebServer/public/index.html`, `js/laptop/*`, `css/workshop.css`) — kid laptop game (100% mouse-only)
  * `/capsule` (`WebServer/public/capsule.html`, `js/capsule/*`, `css/capsule.css`) — main classroom Energy Capsule screen
  * `/entrance` (`WebServer/public/entrance.html`, `js/entrance.js`, `css/entrance.css`) — hallway New Year countdown & nominations screen
  * `/admin` (`WebServer/public/admin.html`, `js/admin.js`, `css/admin.css`) — teacher remote (PC & mobile; PIN-protected on LAN, open on localhost)
  * Shared catalog: `WebServer/public/js/shared/catalog.js` (`WRAP_COLORS`, `WRAP_PATTERNS`, `PATTERN_NAMES`, `escapeHtml`, `stripEmojis`).
* **Detailed map:** see `docs/PROJECT_STRUCTURE.md`.

## Common tasks

| Task | Command |
|------|---------|
| Start server + open `/admin` & `/capsule` | `Start_GiftFactory.bat` |
| Launch game on student laptops | `scripts\Play_GiftFactory.bat` (or download from `/admin`) |
| Build release archive | `scripts\Build_Release.bat` |
| Update classroom PC via Git | `scripts\Update_GiftFactory.bat` |
| Upload classroom logs to GitHub | `scripts\Upload_Logs.bat` |
| Push updates from dev PC | `scripts\Push_Update.bat` |
| Offline update from release zip | `scripts\Update_From_Zip.bat` |
| Run server manually | `node WebServer\server.js` |
| Run unit tests | `node WebServer\test_unit.js` |
| Run client unit tests | `node WebServer\test_client.js` |
| Run 15-laptop simulation test | `node WebServer\test_sim15.js` |
| Syntax-check JS files | `node -c WebServer\public\js\laptop\main.js` |

## Conventions

* Keep `WebServer/` self-contained with `ws` as its only runtime dependency so `GiftFactory_Release.zip` works offline in classrooms.
* Always verify syntax (`node -c`) and run both `test_unit.js` and `test_sim15.js` after editing server or shared protocol code.
* Keep all gameplay screens strictly `100vw × 100vh` (zero scrollbars on `1366×768` and `1920×1080`) and 100% mouse-only on `/`.
