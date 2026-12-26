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
| Go back | **Escape**, **B**, or **Backspace** | **B** |
| Pause / resume | **P** (or **Escape** during play) | **Start** |
| Mute / unmute | **M** | Use **Sound: on/off** in the pause menu |

Hold jump for a higher leap; tap it for a short hop. The underwater chapter uses the same button to swim upward.

The gamepad must use the browser's **standard Gamepad API mapping**. For an 8BitDo Ultimate 2 Wireless, connect its USB receiver and press a controller button once so the browser can detect it. Menus, pause, retry, chapter select, and the ending all support both keyboard and gamepad navigation.

## How to play

- Collect **three floating lights** in each chapter.
- Reach the **beacon** at the end after all three lights are found.
- Touch a **lantern checkpoint** to restore your three hearts and set your respawn point.
- A fall costs one heart and returns you to the last checkpoint. Losing all three hearts opens the retry screen.
- You can stomp most enemies from above. Spikes, steam, sea creatures, and other hazards cost a heart.
- Finish all four chapters to see the ending. Unlocked chapters are saved in your browser's local storage and available from **Chapter select**.

## The four chapters

1. **Fernlight Hollow** — moonlit woodland platforming, shadow creatures, and spikes.
2. **Cog & Comet** — a sunset foundry with moving platforms, timed steam vents, and clockwork drones.
3. **Moonmilk Deep** — an underwater realm with buoyant swimming, currents, jellyfish, and urchins.
4. **The Last Lighthouse** — a vertical storm climb with wind, cracked collapsing platforms, and the final beacon.

## What is included

- `index.html` and `style.css` — the offline page and responsive 16:9 presentation.
- `levels.js` — the four original hand-designed level layouts and objectives.
- `game.js` — physics, input, camera, enemies, checkpoints, menus, rendering, and game flow.
- `audio.js` — original procedural music and sound effects generated with Web Audio.
- `README.md` — this guide.

All character art, scenery, level geometry, music, and sound effects were created for this game. The game uses system fonts and generated canvas graphics, so it does not depend on downloaded images, fonts, audio, or libraries.
