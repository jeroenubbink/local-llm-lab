# NEON FURY — Arcade Fighter

A synthwave arcade fighting game that runs in the browser and plays with a **controller** (or keyboard). No build step, no dependencies — just static files.

## Run it

The Gamepad API requires a secure context, so serve it over `localhost` (not `file://`):

```bash
# in this folder
python3 -m http.server 8123
# then open http://localhost:8123
```

## How to play

1. **Title** — press any button / any controller button.
2. **Character select** — move across the 4 fighters, confirm. The opponent is then chosen.
3. **Fight** — best of 3 rounds, 60s each. Deplete the opponent's health or have more HP when time runs out.

### Controls

| Action | Keyboard | Controller (standard mapping) |
|---|---|---|
| Move | A / D or ← / → | Left stick / D-pad |
| Jump | W / ↑ / Space | A |
| Crouch | S / ↓ | D-pad down |
| Punch (light) | J | X |
| Kick (heavy) | K | B |
| Throw | J + K together | X + B together |
| Special | L (full meter) | Y / RB |
| Block | hold U or Shift | LB / LT |
| Dash | double-tap A / D or ← / → | double-tap left / right (D-pad or stick) |
| Pause | Enter / Esc | Start |
| CPU difficulty | U on the select screen | LB on the select screen |
| Controls help | F1 | — |

### Mechanics
- **Meter** builds when you land or block hits. At 100% you can unleash a **Special** for big damage (and chip damage through block).
- **Input buffer** (~7 frames): a press made during recovery, hitstun, hitstop or landing recovery is remembered and comes out at the first frame you can act — buttons stop feeling swallowed.
- **Chains / cancels**: on a hit *or* block, a move can be cancelled into its next link — punch → punch/kick, kick → kick/special. Whiffed attacks never cancel, so they stay punishable.
- **Frame data**: punch 4/4/7, kick 7/5/11, air 4/6/8, special 10/8/18, throw 5/4/16 (startup/active/recovery). Hitstun is tuned so buffered chains are true combos (punch → punch → kick → special).
- **Blocking** reduces damage but specials still chip. Blocking causes **pushback** (defender slides, attacker is shoved back) and **5 frames of blockstun** — no instant counter-attack. **Throws** are the counter to turtling.
- **Throw** (punch + kick together — the two buttons may be up to 3 frames apart, in either order): grabs a **standing, crouching or blocking** opponent within 80px, straight through block, for **15× your power** damage. The victim is hurled at least 120px away and can't act for 30 frames. It can't grab an airborne opponent, and a whiff leaves you locked in recovery for 25 frames.
- **Combos** are tracked; land hits in quick succession to build the counter.
- **Dash**: double-tap a direction — the second tap must land **within 14 frames** of the first (slow taps don't dash); works on keyboard, D-pad and stick. 3 frames startup, 10 frames of travel, 8 frames eased recovery, with an afterimage trail.
- **Movement** eases into and out of walk speed (no instant snapping); walking away from the opponent is 30% slower. Landing has 4 frames of recovery before you can attack or jump again.
- **Impact feel**: hits freeze the action for a few frames (hitstop); KOs play out in slow motion.
- **Fixed 60 Hz logic**: the simulation steps at a locked 1/60 s regardless of display refresh rate; rendering happens once per animation frame.
- **CPU difficulty**: EASY / NORMAL / HARD, cycled on the character select screen (U / LB). The CPU throws too — mostly when you keep blocking — but normal attacks stay its common answer.
- Fighters have distinct **speed / power / defense** stats (KAI balanced, RAVEN grappler, VOLT rusher, EMBER zoner).

## Project layout

```
index.html        page + HUD/menus markup
css/style.css     neon/CRT theme, HUD, screens
js/audio.js       WebAudio-synthesized SFX + looping music (no asset files)
js/input.js       unified keyboard + Gamepad API input
js/characters.js  roster definitions
js/fighter.js     physics, state machine, procedural pose animation, rendering
js/effects.js     particles, screen shake, floating combat text
js/ai.js          opponent AI controller
js/game.js        game states, arena, rounds, HUD, combat resolution
js/main.js        bootstrap + main loop
```

## Notes
- Everything is drawn/procedural — no images or sound files. Fighters are animated skeletons; audio is synthesized live.
- A headless smoke test (not included here) boots the whole game with stubbed DOM/canvas/audio, pumps the loop, and asserts menu→select→fight transitions, hit detection, meter gain, KO/round flow, and a 1500-frame soak. All checks pass.