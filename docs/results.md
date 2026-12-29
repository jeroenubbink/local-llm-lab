# Results

All tests ran on one desktop: Ryzen 9 9950X3D, 123 GiB DDR5, RTX 5070 Ti 16 GB (with the desktop on the same card), Ubuntu.
The agent in every test is [pi coding agent](https://pi.dev) 1.11, driving a local model through an OpenAI-compatible server
([llama.cpp](https://github.com/ggml-org/llama.cpp) b13528 or [Basalt](https://github.com/jesdga95/basalt) 0.11.0).
Dates are December 2026. The day-by-day story is in the [lab notebook](lab-notebook.md).

- [1. Speed](#1-speed)
- [2. Test set 1: eight everyday tasks](#2-test-set-1-eight-everyday-tasks)
- [3. Game comparison: fix bugs and add a feature to an existing game](#3-game-comparison-fix-bugs-and-add-a-feature-to-an-existing-game)
- [4. Test set 2: ten harder security and sysadmin tasks](#4-test-set-2-ten-harder-security-and-sysadmin-tasks)
- [5. Arcade: make two games from scratch](#5-arcade-make-two-games-from-scratch)
- [6. pi add-on overhead](#6-pi-add-on-overhead)
- [Conclusions](#conclusions)

## 1. Speed

[`evals/speed2.py`](../evals/speed2.py) starts each server on its own, streams the same prompts and times them from the client side.
Raw lines: [`evals/results/speed2.txt`](../evals/results/speed2.txt), server logs `evals/results/speed2-*.log`.

| Model | Engine | Writing (t/s) | Reading a ~17K prompt (t/s) |
|---|---|---|---|
| Qwen4-35B-A3B NVFP4 | Basalt | **352-382** | **19,708** |
| Gemma 4 26B-A4B NVFP4 | Basalt | 283-296 | 9,680 |
| Inkling 2 Mini | Basalt | 157-199 | 8,215 |
| gpt-oss-20b MXFP4 | llama.cpp | 173-176 | 6,701 |
| Mistral 5 Nano MXFP4 | Basalt | 162-163 | 8,515 |
| Muse Glimmer 1.5 30B, 3-bit (32K context) | Basalt | 137-152 | 2,623 |
| Qwen3.8-Flash-Next UD-IQ4_XS | Basalt | 80-86 | 4,524 |
| Qwen4-35B-A3B UD-Q4_K_XL | llama.cpp | 66-70 | 1,744 |
| Qwen3.8-Flash-Next UD-IQ4_XS | llama.cpp | ~51 | ~1,630 |
| Muse Glimmer 1.5 30B, 3-bit | llama.cpp | 46 | 2,029 |
| Qwen3.8-27B (dense) UD-Q3_K_XL | llama.cpp | 33 | 1,661 |

Basalt was 2.5-5x faster than llama.cpp at writing and 3-11x faster at reading, for the same models on the same card.
Speculative-decoding drafters (MTP, EAGLE3, DFlash-2) made every model *slower* here, so none were used.

## 2. Test set 1: eight everyday tasks

[`evals/tasks.py`](../evals/tasks.py), run by [`evals/run.py`](../evals/run.py): systemd-timer, break-in (log forensics), backup-script,
secure-app, gamepad, rate-limiter, subnets, diagnose-only. Each task has an automatic check. Every model did each task twice.

| Model | Score | Time | Output tokens | Results |
|---|---|---|---|---|
| Basalt Qwen4 | 14/16 | 170 s | 51K | [20261224-131729](../evals/results/20261224-131729.jsonl) |
| Basalt Glimmer 3-bit (32K) | 14/16* | 384 s | 59K | [20261224-183218](../evals/results/20261224-183218.jsonl) |
| Basalt Inkling 2 Mini | 15/16 | 512 s | 96K | [20261224-192314](../evals/results/20261224-192314.jsonl) |
| Basalt Gemma 4 26B | 16/16 | 647 s | 124K | [20261224-191215](../evals/results/20261224-191215.jsonl) |
| Basalt Mistral 5 Nano | 16/16 | 938 s | 148K | [20261224-185623](../evals/results/20261224-185623.jsonl) |
| Basalt Flash-Next | 16/16 | 955 s | 72K | [20261224-170206](../evals/results/20261224-170206.jsonl) |
| llama.cpp Qwen4 | 15/16 | 1068 s | 47K | [20261220-141329](../evals/results/20261220-141329.jsonl) |
| llama.cpp gpt-oss-20b | 8/16 | 1052 s | 150K | [20261224-203505](../evals/results/20261224-203505.jsonl) |
| llama.cpp Glimmer 3-bit (32K) | 16/16 | 1478 s | 59K | [20261224-180504](../evals/results/20261224-180504.jsonl) |
| llama.cpp Flash-Next | 16/16 | 1909 s | 82K | [20261220-145343](../evals/results/20261220-145343.jsonl) |
| llama.cpp Qwen3.8-27B | 16/16 | 3775 s | 114K | [20261224-193159](../evals/results/20261224-193159.jsonl) |

\* Both misses were a server setting (Basalt refused requests whose prompt plus `max_tokens` exceeded the 32K window). With
`--fit-max-tokens` the two tasks passed 6/6.

Set 1 turned out too easy to separate the good models; it did separate out gpt-oss-20b (wrong attacker in the forensics task,
a symlink escape, editing files in a diagnose-only task).

## 3. Game comparison: fix bugs and add a feature to an existing game

Each run got a copy of an existing browser fighting game ([`compare/base`](../compare/base)) and the job in
[`compare/TASK.md`](../compare/TASK.md): fix 3 real bugs and add a throw move with exact rules. [`evals/game-check.mjs`](../evals/game-check.mjs)
scores the result with 20 frame-stepped checks (the untouched game scores 10/20, a reference solution 20/20). Runner:
[`evals/game`](../evals/game); sessions and scores in [`compare/sessions`](../compare/sessions).

| Run | Model | Score | Time | Output tokens |
|---|---|---|---|---|
| mnano-1 | Basalt Mistral 5 Nano | 20/20 | 7.7 min | 55K |
| mnano-2 | Basalt Mistral 5 Nano | 20/20 | 11.2 min | 84K |
| basalt-1 | Basalt Qwen4 | 19/20 | 9.3 min | 132K |
| basalt-2 | Basalt Qwen4 | 20/20 | 9.7 min | 171K |
| bflash-1 | Basalt Flash-Next | 20/20 | 26.2 min | 106K |
| bflash-2 | Basalt Flash-Next | 20/20 | 20.1 min | 86K |
| gemma4-1 | Basalt Gemma 4 26B | 17/20 | 23.3 min | 182K |
| gemma4-2 | Basalt Gemma 4 26B | 18/20 | 13.1 min | 97K |
| qwen4-1 | llama.cpp Qwen4 | 20/20 | 27.7 min (interrupted twice) | 93K |
| qwen4-2 | llama.cpp Qwen4 | 19/20 (time limit) | 45.0 min | 178K |
| flash-1 | llama.cpp Flash-Next | 20/20 | 18.8 min | 52K |
| flash-2 | llama.cpp Flash-Next | 20/20 | 28.4 min | 70K |

## 4. Test set 2: ten harder security and sysadmin tasks

[`evals/tasks2.py`](../evals/tasks2.py), described in [`evals/TASKS2.md`](../evals/TASKS2.md). Every task has starting files, a
reference answer and a check that needs no root or network. The checks were reviewed (an independent code review found 19
issues, all fixed) before any model ran them, and [`evals/variants2.py`](../evals/variants2.py) feeds 56 right and wrong answers
through the checks. Every model did each task three times, with a 30-minute limit per attempt.

| Task | Mistral 5 Nano | Flash-Next | Qwen4 | Gemma 4 26B |
|---|---|---|---|---|
| sshd-hardening | 3/3 | 3/3 | 3/3 | 0/3 |
| systemd-sandbox | 3/3 | 3/3 | 2/3 | 0/3 |
| tls-chain | 3/3 | 3/3 | 3/3 | 3/3 |
| incident-timeline | 3/3 | 3/3 | 3/3 | 0/3 |
| backdoor-review | 3/3 | 3/3 | 3/3 | 3/3 |
| billing-bugs | 3/3 | 3/3 | 3/3 | 0/3 |
| write-tests | 3/3 | 3/3 | 3/3 | 1/3 |
| sqlite-migration | 3/3 | 3/3 | 3/3 | 3/3 |
| subnet-plan | 3/3 | 3/3 | 2/3 | 3/3 |
| speed-up | 3/3 | 3/3 | 3/3 | 3/3 |
| **Total** | **30/30** | **30/30** | **28/30** | **16/30** |
| Time | 35 min | 93 min | 14 min | 82 min |
| Output tokens | 332K | 426K | 270K | 577K |
| Results | [raw](../evals/results/20261225-144946-set2.jsonl), [regraded](../evals/results/20261225-144946-set2-regraded.jsonl) | [raw](../evals/results/20261225-170131-set2.jsonl), [regraded](../evals/results/20261225-170131-set2-regraded.jsonl) | [raw](../evals/results/20261225-164703-set2.jsonl), [regraded](../evals/results/20261225-164703-set2-regraded.jsonl) | [raw](../evals/results/20261225-152512-set2.jsonl), [regraded](../evals/results/20261225-152512-set2-regraded.jsonl) |

The models' answers exposed two checks that were too strict (root restricted with `AllowUsers` in sshd; `IPAddressDeny=any`
with a full allow list in systemd). Both checks were fixed, got variants, and every run was regraded with
[`evals/regrade.py`](../evals/regrade.py). Before the regrade, Mistral had 28/30 and Flash-Next 29/30.

Notable misses: Qwen4 used `PrivateUsers=yes`, which breaks binding port 443, and gave a 2-host VLAN a /30. Gemma 4 wrote a
negation-only sshd `Match` block that never matches, never wrote the incident report file, and kept a shared mutable default
argument in the billing code every time.

All four models ran with a 131,072-token context window (the models allow 256K-1M). The largest prompt seen was 105K, by Mistral.

## 5. Arcade: make two games from scratch

Qwen4, Mistral 5 Nano and Flash-Next each got the same two prompts ([maze game](../arcade/tasks/maze.md),
[platformer](../arcade/tasks/platformer.md)) and the everyday pi setup ([`setup/pi-agent`](../setup/pi-agent)), each in a sandbox
that showed only its own folder, with 60 minutes per game. Runner: [`arcade/run`](../arcade/run); the full conversations are in
[`arcade/sessions`](../arcade/sessions). **Play them on the [games page](https://jeroenubbink.github.io/local-llm-lab/).**

| Model | Maze game | Platformer |
|---|---|---|
| Qwen4 | GLIMMERLOOP: 10 min, 134K tokens | EMBER & the Clockwork King: 8 min, 111K tokens |
| Mistral 5 Nano | LUMEN//RUN: 12 min, 72K tokens | Moonward: 14 min, 90K tokens |
| Flash-Next | OVERCLOCK: 38 min, 162K tokens | EMBERLING: hit the 60-minute limit unfinished; continued without a limit, done after 132 min in total, 326K tokens |

All six started with the controller, and all but Moonward had sound. The human playtest (one run each):

- **Maze games:** none was really playable. Flash-Next's was frantic, with many dead ends and enemies that go straight for
  you. Qwen4's enemies were too smart, with long single lanes and dead ends. Mistral's was by far the best, but still had too few
  intersections.
- **Platformers:** Qwen4's physics were broken (clipping through floors, walking off-screen without dying); no level could be
  finished. Flash-Next's had a story and the only background music; items were glitchy and it was hard, but level 1 was beatable
  (this was the version cut off at 60 minutes). The finished version, with 12 more bugs fixed, got further: level 2 is reachable
  and adds new mechanics per level, but it is still glitchy and punishing.
  Mistral's had backstory and a puzzle element, and all 4 levels were completable with rising difficulty, including a water level
  with water physics and a vertical level. Moonward had no sound at all.
- **Overall:** the graphics are close to modern, but the play is early-80s: punishing, unpredictable and linear. The models
  know the feature recipe of a modern game, not the small forgiving tricks that make it feel fair.

### Round 2: research, then improve your own game

Each model got its own game back with the playtest notes, had to research what players enjoy first (RESEARCH.md, with
sources), and then improve it. Prompts: [`arcade/tasks/round2`](../arcade/tasks/round2); maze rules checked with
[`arcade/tools/mazecheck.py`](../arcade/tools/mazecheck.py) (dead ends, trap corridors, open areas, corridor length).

| Model | Maze game | Platformer |
|---|---|---|
| Qwen4 | 17 min, 273K tokens | 10 min, 158K tokens |
| Mistral 5 Nano | 18 min, 111K tokens | 28 min, 127K tokens |
| Flash-Next | 120 min (limit), 314K tokens | 54 min, 142K tokens |

All mazes now pass mazecheck (round 1: up to 75% of the floor in trap corridors). The human playtest of the maze games:

- **GLIMMERLOOP (Qwen4):** playable and well designed now; two levels played, very doable and enjoyable. Varied levels,
  nice sound and continuous music throughout.
- **OVERCLOCK (Flash-Next):** from the worst to perhaps the most forgiving hunters; original L-shaped mazes instead of the
  usual rectangle, and nice 8-bit chiptune music.
- **LUMEN//RUN (Mistral):** worse than round 1. A repetitive lattice with 11 wrap-around tunnels per maze, so you always have
  to watch enemies on the opposite side of the screen; no music, very quiet sound. The tunnels were the cheapest way to pass
  mazecheck, which counted every tunnel as a loop and encouraged them: the checker was gamed, the other two used 1-2.

The platformers:

- **EMBERLING (Flash-Next):** much improved and more forgiving: a hit no longer kills, so levels 1 and 2 could be ploughed
  through. The step from level 1 to 2 is steep (many new enemies stacked up). Level 3's water is well designed but its physics
  are impossible: it is unclear whether to swim or avoid it; given up after 10 minutes.
- **Moonward (Mistral):** the sound is the valuable improvement: music and effects that fit each level, though too quiet.
  The rest got slightly worse: one-hit deaths (with a close respawn), a game over that means little because you continue
  from the checkpoint, and scrolling that went from smooth to choppy.
- **EMBER & the Clockwork King (Qwen4):** a good improvement, playable up to the boss, but it feels the most low-quality of
  the three. The bats are still very unforgiving, and it is not clear how to beat the boss.

Round 2 in short: Flash-Next and Qwen4 used the research and the rules well; Mistral, the round-1 winner, mostly regressed
outside the thing it was explicitly asked for (sound).

### Reference: a cloud model makes the same two games
To see what to aim for, Claude Opus 5.6 (extra-high thinking, in Claude Code) got one plan
([`arcade/games/opus-5.6/PLAN.md`](../arcade/games/opus-5.6/PLAN.md)) with both games, the requirements and every mistake from the
playtests above. It made both in one session of about an hour, with eight subagents in parallel, and fixed three pits without a way out
and stutter in Firefox after a first play. The games are in [`arcade/games/opus-5.6`](../arcade/games/opus-5.6).

- **Mothwane** (maze chase, six gardens): the steering is awkward, with a quasi-random auto-steer, but not so bad once used to it.
  The music and graphics are phenomenal.
- **A Letter for the Storm** (platformer, four levels and a boss): exceptional and entertaining. Really well-done music; graphics unlike
  anything I have seen before.
- **The gap is mostly method:** the rules run headless, so bots play hundreds of games to set the difficulty; a planner proves every route
  and that every spot has a way out; all textures and music are generated in code and levelled to one loudness.


### Rounds 3-7: five review rounds against the reference maze

Each model got its own maze game back five times, with the prompt [`arcade/tasks/maze-iter.md`](../arcade/tasks/maze-iter.md)
and a review per round ([`arcade/tasks/reviews`](../arcade/tasks/reviews)). Between rounds Claude Code played every game headless,
took screenshots, reran mazecheck and the game's own beginner bot, and compared it with Mothwane: the look, the sound, the
gameplay and how the mazes are built. The models were told not to copy Mothwane's auto-steer.

| Model | Time over 5 rounds | Single-tile wall posts per maze, round 3 → 7 | Beginner bot, final (clears per level) |
|---|---|---|---|
| Qwen4 | 52 min | 0 → 0 | 100 / 100 / 83 / 83 / 83 % (12 runs) |
| Mistral 5 Nano | 79 min (one round rerun after an engine error) | 11-21 → 0-2 | 12 / 11 / 9 / 7 of 12 |
| Flash-Next | 202 min (one round hit the hour limit) | 14-22 → 2-5 | 100 / 97 / 93 / 93 / 80 / 70 % (its own, 30 runs) |

Mothwane has 0-2 posts per maze. At the end all mazes pass mazecheck with 1-2 tunnels, every game has a fixed timestep, buffered
and late turns with a steering test, a dash and mercy after deaths. The human playtest of the round-7 versions:

- **GLIMMERLOOP (Qwen4):** super nice. Retro, with 90s-style graphics; the music fits them. Up to level 3 before game over: a
  step up in difficulty, but not unfair; good balance. Qwen4 nailed the graphics; with the right plan it could make nice
  SNES-like games.
- **LUMEN//RUN (Mistral):** up to level 3. Pretty decent enemies, good movement and dot placement, different music per level.
  The graphics are lacking, with an 80s vibe.
- **OVERCLOCK (Flash-Next):** much improved, but still 80s-style graphics. Good playability and nice sound, with a build-up
  towards the dash; but the enemies move jerkily back and forth, and at the screen sides some edge corridors have no outer wall,
  so it is unclear where the wrap tunnel starts: a real annoyance (mazecheck checks the grid, not how its edges are drawn).
  Low entertainment value so far.

The rounds closed most of the gap in maze design and steering; the gap in art and music stayed, and only Qwen4 reached a look
that reads as finished.


## 6. pi add-on overhead

Tokens that each pi add-on adds to *every* request (bare pi: 1.5K), measured with the local Qwen4:

| Add-on | Adds |
|---|---|
| gentle-pi | 22.1K |
| pi-subagents | 8.8K |
| pi-hermes-memory | 5.1K |
| context-mode | 2.2K |
| pi-web-access | 1.4K |
| pi-hypa | 1.1K |
| pi-mcp-adapter (now built into pi) | 1.0K |
| AGENTS.md (work rules and tool list) | 0.8K |
| browser-check skill | 0.2K |
| todo | 0.1K |
| guard, plan-mode, pi-rewind, pi-simplify | 0 |

The original setup with ten add-ons cost 44K tokens per request, a third of the local context window before typing anything.
The rebuilt setup ([`setup/pi-agent`](../setup/pi-agent)) costs 4K.

## Conclusions

- **Engine:** Basalt over llama.cpp on this card, by a wide margin, for the models it supports.
- **Default model: Mistral 5 Nano.** Perfect on both test sets and the game task, the best games in the arcade test, at mid-range speed.
- **Quick jobs: Qwen4.** By far the fastest, nearly as accurate (28/30 on set 2), but it slips on subtle requirements.
- **Second opinion: Qwen3.8-Flash-Next.** Just as accurate as Mistral and the most thorough, but 3x slower.
- **Not for this work:** Gemma 4 26B (fine on easy tasks, 16/30 on the harder set) and gpt-oss-20b (8/16 on set 1).
