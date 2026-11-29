# 第四監視室 (Monitoring Room Four)

4-player co-op "spot the anomaly" horror, one night = exactly 600 s. Server-authoritative (`server.js`).

## Art direction
- Style line: night-vision CCTV still, monochrome grey-green infrared, wide-angle lens from a high ceiling corner, soft sensor grain, slight vignette, abandoned 1970s Japanese apartment, no people, no text
- Console: photoreal brushed-steel booth, 2x2 black monitors, four desk microphones, one red dome button (the creator's reference picture)
- Palette: #070908 room, #9aa3a6 steel, #e2231a red, #7dffa0 phosphor, #dfe6e2 text
- Type: "Shippori Mincho B1" titles, "DotGothic16" OSD / meters, "Zen Kaku Gothic New" body
- Sound: dark ambient drone, CRT hum, heavy mechanical button; speech is Japanese only, subtitled in ja and en

## How it is built
- `js/catalog.js`: timeline (`TL`), camera angle cycle and the apparition placements per camera angle (`CAT`). `server.js` keeps its own copy of `TL`, `CAM_OFF`, `COUNTS`; `node test/sim.mjs` fails when they differ.
- `js/main.js` page flow, `js/view.js` monitor drawing, `js/audio.js` mixer / distorted chorus / opt-in microphone, `js/i18n.js` all text.
- Seats nobody takes: the host's page calls `palcade.gameservice.bot.create()`; what is still empty becomes a "ghost" seat run inside `server.js`. Non-human seats speak with the stock voices `audio/v{0,1,2}_*.mp3`.
- Finale at 420 s: `mim` when any seat is not a person (the AI voices break down), `iso` when all four are people (voice groups are split with `ctx.setVoice`, each player is shown a fabricated miss of their own).
- Two fabricated misses (150 s, 313 s) are pinned on whoever watched that camera most; the result screen reveals them.
- Recording is opt-in on the lobby consent box, asked again every night, only where the page may use a microphone (`micPossible`). Clips are relayed in pieces and never stored; `discardRecordings()` runs at the final report. Never record without that consent.

## Testing
- `node test/sim.mjs` — rules, bots, mixed seats, 60 ms / variable steps, replay.
- The preview harness cannot run server rooms. To drive the page there: `cp server.js test/server.copy.js`, then in the game frame `import('./test/localroom.js')`, call `install()` before pressing Enter (`window.__sim.to(seconds)` jumps the clock). Delete the copy afterwards.
- `?page=test/sheet.html` shows every apparition placement on its camera angle.
