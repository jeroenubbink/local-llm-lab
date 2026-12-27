# Moonward

**Moonward** is an original, offline browser platformer about a tiny lantern keeper restoring four sleeping realms. It is made with HTML, CSS, Canvas, and procedural Web Audio; there are no external assets, packages, fonts, or network requests.

## Start

Open **`index.html`** in a desktop browser. No server, install, or internet connection is needed.

If your browser restricts local files, you can optionally serve this folder with Python 3:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`. The direct `index.html` launch is the normal way to play.

## Controls

| Action | Keyboard | Standard gamepad |
| --- | --- | --- |
| Move | **A / D** or **Left / Right arrows** | **D-pad** or **left stick** |
| Jump / swim upward | **Space**, **W**, **Up arrow**, or **Z** | **A** (hold in the underwater chapter to swim) |
| Confirm a menu choice | **Enter**, **Space**, or **Z** | **A** |
| Go back | **Escape**, **Backspace**, or **B** | **B** |
| Pause / resume | **P** (or **Escape** during play) | **Start** |
| Retry from checkpoint | **R**, or the pause/game-over menu | Pause menu → **Retry from checkpoint** |
| Mute / unmute | **M** | Use **Sound: on/off** in a settings menu |

Hold jump for a higher leap; tap it for a short hop. The underwater chapter uses the same button to swim upward.

The gamepad must use the browser's **standard Gamepad API mapping**. For an 8BitDo Ultimate 2 Wireless, connect its USB receiver and press a controller button once so the browser can detect it. Menus, pause, retry, chapter select, settings, and the ending all support both keyboard and gamepad navigation.

Audio starts only after a real keyboard, mouse, or touch interaction, as required by browser autoplay rules. The first keyboard key enables sound without also activating a menu item; clicking/tapping the page or **Enable sound & continue** also works. A gamepad button cannot unlock Web Audio, so controller-only players need one keyboard key or click first. Open **Audio settings** from the title, pause, or ending menu to adjust music and effects separately or toggle mute. Settings are saved locally.

## How to play

- Collect **three floating lights** in each chapter.
- Reach the **beacon** at the end after all three lights are found.
- Touch a **lantern checkpoint** to restore your three hearts and set your respawn point.
- A hit or fall costs one heart and returns you to the last lantern. Losing all three hearts opens the retry screen.
- **R**, **Retry from checkpoint** in pause, or retry after defeat restores three hearts without replaying the chapter. Collected lights, bonus starlight, and activated lanterns are kept; crumbled stone is reset. **Restart chapter** is the separate option that resets the level.
- You can stomp most enemies from above. Spikes, steam, sea creatures, and other hazards cost a heart. Respawning includes a short protection window.
- Optional **bonus starlight** rewards upper routes and secret alcoves; the three required lights stay on the main route.
- Finish all four chapters to see the ending. Unlocked chapters are saved in your browser's local storage and available from **Chapter select**.

## The four chapters

1. **Fernlight Hollow** — moonlit woodland platforming, shadow creatures, and spikes.
2. **Cog & Comet** — a sunset foundry with moving platforms, timed steam vents, and clockwork drones.
3. **Moonmilk Deep** — an underwater realm with buoyant swimming, currents, jellyfish, and urchins.
4. **The Last Lighthouse** — a vertical storm climb with wind, cracked collapsing platforms, and the final beacon.

## Round 2: feel, fairness, and sound

This round keeps the story, four realm identities, underwater movement, and vertical lighthouse climb while making the game more responsive and readable.

- **Movement:** faster acceleration and air steering, variable jump height, stronger fall gravity, a **120 ms coyote window**, and a **140 ms jump buffer**. Landing squash, particles, footsteps, and distinct jump/land sounds acknowledge input without delaying it.
- **Fairness:** smaller hurtboxes, deterministic enemy patrols, slower enemies, warning glows and hisses before steam, proximity warnings for enemies, and clear wind/crumble cues. Lantern respawns were checked against complete enemy patrol envelopes and hazard rectangles so a retry does not begin inside another danger.
- **Checkpoints:** hits and falls return to the last lantern; explicit retry is immediate and preserves earned pickups. The camera uses a focus zone, smoothed look-ahead, and steadier vertical tracking instead of following every small jump.
- **Level design:** teaching signs and chapter tips introduce mechanics before combining them. Upper/lower routes, optional starlight, additional lanterns, and safer main-route lights make the four chapters less punishing without removing their challenges.
- **Original audio:** `audio.js` synthesizes a local score for the title, Fernlight, Cog, Moonmilk, the lighthouse, and the ending. Danger, goal proximity, climb height, underwater state, pause, and defeat change the mix. Effects cover movement, pickups, checkpoints, hazards, enemies, UI, beacon completion, and respawning. Music and effects have separate volume controls and a persisted master mute.
- **Research:** see [`RESEARCH.md`](RESEARCH.md) for the design sources and the specific round-2 decisions.

## What is included

- `index.html` and `style.css` — the offline page and responsive 16:9 presentation.
- `levels.js` — the four original hand-designed level layouts and objectives.
- `game.js` — physics, input, camera, enemies, checkpoints, menus, rendering, and game flow.
- `audio.js` — original procedural music and sound effects generated with Web Audio.
- `README.md` — this guide and the round-2 design notes.
- `RESEARCH.md` — research sources and implementation decisions.

All character art, scenery, level geometry, music, and sound effects were created for this game. The game uses system fonts and generated canvas graphics, so it does not depend on downloaded images, fonts, audio, or libraries.
