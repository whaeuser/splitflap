# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Split-flap display simulator (airport/train station style): 6 lines × 16 characters with
mechanical flip animation and synthesized click sound. It runs 24/7 on a Raspberry Pi 5 in
Firefox kiosk mode and is fed by Node-RED (solar/energy status, see `node-red-solar.js`).

**Current version is v2:** FastAPI server (`server.py`) + modular ES6 frontend
(`index.html`, `css/`, `js/`). Everything in `legacy/` is the old v1 (single-file
`flipboard.html`, `simple_server.py`) and its migration docs — reference only, do not
extend it and do not use it as a source of truth.

## Running

```bash
./start_server_v2.sh            # or: python3 server.py   (port 8001)
open http://localhost:8001/     # display
open http://localhost:8001/admin  # admin UI (status, MQTT panel)
open http://localhost:8001/docs   # FastAPI Swagger UI
```

Config via `.env` (see `.env.example`): `SPLITFLAP_API_KEY`, `RATE_LIMIT_REQUESTS`,
`RATE_LIMIT_WINDOW`, `MQTT_BROKER`, `MQTT_PORT`, `MQTT_USERNAME`, `MQTT_PASSWORD`,
`MQTT_TOPIC_PREFIX` (default `splitflap`), `MQTT_QOS`.

There is no automated test suite (`npm test` is a placeholder). Verify changes by running
the server and hitting the endpoints with curl, or by loading the page in a browser.

## Architecture

### Backend — `server.py`

- `AppState`: in-memory state (`current_display`, `datetime_mode`, bounded command queue,
  last browser heartbeat). Not persisted — after a restart the display is empty until the
  next push (Node-RED refreshes it regularly).
- `ConnectionManager`: WebSocket clients; commands are broadcast to all of them.
- MQTT manager (paho-mqtt, optional): subscribes to `{prefix}/command|display|clear|demo|datetime|sound`,
  publishes `{prefix}/status` and `{prefix}/event`.
- Command flow: REST/MQTT/WebSocket input → `AppState` update → broadcast via WebSocket,
  plus queued for clients that poll `GET /api/commands`.
- Auth/rate limiting: `WRITE_DEPS` (= `verify_api_key` + `check_rate_limit`) is attached to
  every state-changing POST endpoint. Read endpoints stay open on purpose (the kiosk
  browser has no key). WebSocket write actions (`WS_WRITE_ACTIONS`) require `?key=` on
  connect when `SPLITFLAP_API_KEY` is set. **New write endpoints must get
  `dependencies=WRITE_DEPS`.** MQTT is not covered by the key.

**Endpoints:** `GET /api/status`, `GET /api/display`, `GET /api/commands` (poll),
`GET /api/health` (browser liveness, see below), `POST /api/display`, `POST /api/clear`,
`POST /api/demo`, `POST /api/datetime`, `POST /api/sound`, `WS /ws`.
`POST /api/display` accepts `line1`..`line6` or `{"lines": [...]}`.

### Frontend — `index.html` + `js/`

| Module | Role |
|---|---|
| `js/main.js` | Bootstraps everything, exposes `window.splitflapPlugins` |
| `js/config.js` | Single source for lines (6), chars per line (16), character sets, timing |
| `js/display.js` | `SplitFlapDisplay`: DOM, flip sequences through intermediate chars, animation queue, demo, datetime mode |
| `js/audio.js` | `AudioSystem`: Web Audio click synthesis (sound is opt-in, `?sound=1` or `POST /api/sound`) |
| `js/api.js` | WebSocket client with heartbeat ping, reconnect, polling fallback; URL params; postMessage API; `window.splitflapAPI` |
| `js/modes.js` | Effects: scrolling, marquee, blink, wave, typewriter, countdown |
| `js/plugins.js`, `plugins/` | Plugin manager; browser-side MQTT and scheduler plugins |

`window.splitflapAPI` (v2) offers: `setLine`, `setDisplay`, `setLineColor`, `getColors`,
`getCurrentColors`, `clear`, `demo`, `datetime`, `toggleSound`, `getCurrentDisplay`,
`isAnimating`, `isDateTimeMode`, `isSoundEnabled`, `startScrolling`, `startMarquee`,
`stopAllModes`.

**Per-line colors:** `color1`..`color6` or `colors: [...]` on every input path (REST, MQTT,
WebSocket, URL params, postMessage). Names live in `config.colors` (`js/config.js`), hex
values are accepted, unknown values fall back to white. Implemented as CSS variable
`--line-color` on each `.display-line`, so a color change applies to the whole line at once.
`setDisplay` resets lines without a color to white; `setLine` without a color keeps it;
`clear` and datetime mode (line 1) reset to white. Examples: `COLOR_EXAMPLES.md`.

**Not supported in v2** (only existed in `legacy/flipboard.html`): templates, the in-page
scheduler API.

## Long-running stability (important)

The display runs for weeks without reload. A past OOM crash after days of uptime was caused
by an audio promise leak (fixed in ad5b8f0). When touching `js/audio.js`, `js/display.js`
or `js/api.js`, avoid anything that accumulates per flip/command: unresolved promises,
growing arrays/maps, un-cleared timers, listeners added repeatedly.

`GET /api/health` reports `browser_alive` based on the last heartbeat (WebSocket `ping`
or `/api/commands` poll); > 5 s without one means the kiosk browser is frozen or gone.

## Deployment

Production is the Pi reachable as `ssh pi5` (repo in `~/Entwicklung/splitflap`, systemd
service `splitflap`). Deploy with `./deploy.sh`: pushes `main`, pulls on the Pi, restarts the
service and waits until `/api/status` → `build.commit` equals the local commit and the kiosk
browser is connected again. `build` (commit, date, dirty, started_at) is read once at server
start, so it always reflects the code the running process loaded.

- `autostart/raspberry-pi/`: systemd unit for the server; the display on the Pi's screen is the user service
  `splitflap-anzeige` (`start-kiosk.sh`: Firefox kiosk on `/`, restarts itself when the browser is gone or frozen).
  Control it with `ssh pi5 splitflap neu|aus|status|log`; set up with `install-anzeige.sh`
- `autostart/macos/`: launchd plist
- `Dockerfile` / `docker-compose.yml`
- Details: `AUTOSTART.md`, MQTT: `MQTT.md`, Node-RED solar modes: `NODE_RED_SOLAR_MODES.md`
