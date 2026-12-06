# MC Arcade — Manufacturing Community · IPM Games

A camera-controlled arcade for the MC booth. Visitors pick one of **4 team colors**, play a short round, and every round adds points to their color. At the end of the day, staff reveal the **winning color**.

Original *Gear Runner* by **Rimas Mahmoud & Raghad Alassaf**.

## Games

| # | Game | Control (camera) | No-camera fallback | Length |
|---|------|------------------|--------------------|--------|
| 1 | 🏃 Gear Runner | Raise hand / index finger = jump | Space / ↑ / click | until crash (max 90 s) |
| 2 | 🧺 Part Catcher | Move hand left/right to move the bin | Mouse / ← → | 60 s |
| 3 | 🔪 Laser Cutter | Index fingertip is the laser | Hold the mouse and swipe | 45 s |
| 4 | 🔍 Quality Check | Hand LEFT = reject, RIGHT = accept | ← / → or tap a side | 60 s |
| 5 | ⚔️ Team Duel (2 players) | Hands down, raise first on GO! | A vs L keys | first to 3 |

## Levels

Every game has 4 levels, picked on the how-to screen:

| Level | Speed | Points |
|---|---|---|
| 🎓 Tutorial | slow, 30 s, mistakes don't end the round | 0 (not saved) |
| 🟢 Easy | slower | ×1 |
| 🟡 Medium | the original speed | ×1.25 |
| 🔴 Hard | faster, more hazards | ×2 |

## Booth features

- **Wave to play:** on the booth laptop the camera starts with the page. After 25 s with nobody around, the home screen shows an idle demo ("✋ Wave to play"). Waving at the camera starts a game.
- **Hand cursor:** menus can be used by hand. Hold your hand over a team, game, level or button for about 1 s to press it.
- **Camera check:** before every game, a live camera view shows whether the camera is on and a hand is seen. The countdown starts once a hand is detected (or after 25 s, or straight away if there is no camera).
- **TV mode:** open `mc-arcade.vercel.app/#tv` in a second window on the same laptop (for example, on a TV). It cycles through the team race, booth records, latest rounds and the QR code. Esc goes back.
- **Comeback bonus:** during minutes :00–:05 of every hour, the team in last place gets ×1.5. Staff can trigger it now or turn it off in the dashboard.

## Using more than one device

Scores are saved on each device. To combine them:
1. On each extra device: ⚙ → **Export CSV**.
2. Send the files to the main device (AirDrop, WhatsApp, USB…).
3. On the main device: ⚙ → **Import CSV(s)** and select all the files at once.

Rounds are matched by time, team, game and score, so importing the same file twice never double-counts. The dashboard header shows how many devices' scores are merged.

## Points system

- Each round converts the raw score to **0–100 points** (raw ÷ the game's target), so no game is worth more than another.
- **At least 10 points** for taking part, so bringing more players helps your color.
- **+10** perfect round · **+15** new booth record for that game *at that level* · **+5** the first time a color plays each game.
- **Team Duel:** 15 per round won, +25 for the duel winner.
- **⚡ Double points:** staff can switch it on for 10 minutes to pull in a crowd.

## Running it at the booth

- Use **one laptop + webcam**, in Chrome. It must be served over **https** (e.g. Vercel) or `localhost`, otherwise the camera is blocked.
- **Works offline.** MediaPipe and the hand model are included in `vendor/` and `assets/`. Open the site once while online and it keeps working if the Wi-Fi drops (scores are saved in the browser).
- Offline/local alternative: in this folder run `python -m http.server 8000`, then open `http://localhost:8000`.
- Scores live in that browser's localStorage. **Don't clear browsing data or switch browsers during the day.**
- Optional: open a second window on the `🏆 Scoreboard` screen on a TV. It updates live on the same laptop.

## Staff panel

Click ⚙ (bottom-left on the home screen) or press **Ctrl+Shift+S**. The **staff password is `IPM`**. Typing it on an Arabic keyboard (هحة) works too, and phones get an on-screen keypad.
The panel has: team totals · double points · undo last round · manual adjust · export CSV · **reveal winner** · sound on/off · new day (type RESET; it downloads a CSV backup first).

**Esc** during a round cancels it with no points. Idle screens return home after 60 s.

## Files

```
index.html          screens
css/style.css       neon theme
js/core.js          teams, scoring, storage, game loop, staff panel
js/hand.js          shared camera + MediaPipe hand tracking (2 hands)
js/games/*.js       one file per game, registered with MC.registerGame({...})
vendor/             MediaPipe tasks-vision 0.10.21 (offline copy)
assets/             hand_landmarker.task model + logo
```

To add a game, copy any file in `js/games/`, give it a new `id`, `target` and `duration`, implement `init / update / draw`, and add a `<script>` tag in `index.html`.

## Editing (team)

Repo: https://github.com/Zsnt0/mc-arcade · Live: https://mc-arcade.vercel.app

Every push to `main` redeploys the live site automatically (about 30 s).

```
git clone https://github.com/Zsnt0/mc-arcade.git
cd mc-arcade
python -m http.server 8000      # test at http://localhost:8000
git add -A && git commit -m "what you changed" && git push
```

Tip: for bigger changes, push to a branch first. Vercel gives each branch its own preview link, so you can test before merging into `main`.
