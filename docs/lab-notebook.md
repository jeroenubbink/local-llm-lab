# Lab notebook

The day-by-day record of this project, written as it happened (2026-12-20 to 2026-12-26). The first sections describe the
llama.cpp setup, which was removed on 2026-12-25 in favour of Basalt; see the end of this file and [README.md](../README.md) for the
current state.

## What runs where

- **Machine:** Ryzen 9 9950X3D, 123 GiB DDR5, RTX 5070 Ti 16 GB. The monitor is on the NVIDIA card's HDMI port, so the desktop uses ~2.6 GB of its VRAM. The CPU's built-in AMD Radeon graphics are unused.
- **Server:** `./serve.sh` starts the llama.cpp router (build b13528 in `runtime/`) on 127.0.0.1:9931. It loads one model at a time, on the first request. Unload: `curl -X POST 127.0.0.1:9931/models/unload -d '{"model":"ID"}'`.
- **Models** (`models.ini`): `qwen4-35b-a3b` is the default, and `qwen3.8-flash-next` is also set up.
- **pi:** `./qwen` starts pi with the lean profile in `pi-qwen/`. That profile has extensions `todo.ts`, `plan-mode` and `guard.ts`, the `browser-check` skill and `AGENTS.md`. Switch models with `/model`.
- **Status:** `watch -n1 ./status` shows the loaded model, tokens/s and GPU.
- **LAN service:** `service/install.sh` sets up a systemd unit, an API key and a ufw rule for 10.0.0.0/24. It hasn't been run yet; the user has to run it, because it needs sudo. Before that, stop the manual server.

## Measured speeds (RTX 5070 Ti, desktop on the same GPU)

| Model | Setup | Writing | Reading prompts |
|---|---|---|---|
| Qwen4 35B-A3B UD-Q4_K_XL | GPU/RAM `fit`, vision, MTP draft n=4 | ~68 t/s | ~1640 t/s |
| Qwen3.8-Flash-Next UD-IQ4_XS (94 GB) | `moe-cache-fit`, cpu-share 0.5, mmproj in RAM, no MTP, 128K ctx | ~51 t/s | ~1630 t/s |

Flash-Next findings, from `evals/speed.py` and the logs in `evals/results/speed-*.log`:
- **Expert cache:** 33 -> 51 t/s.
- **MTP:** made it slower, 24-33 t/s.
- **Vision:** on the GPU it costs ~7 t/s; from RAM it's free.
- **64K context:** ~58 t/s.

## Tests

1. **Test set:** `evals/run.py --model llama.cpp/ID --repeat 2 --limit 1800` runs 8 tasks. `--selftest` checks the checks.
   - Qwen4: 15/16 in 18 min, 47K tokens.
   - Flash-Next: 16/16 in 32 min, 82K tokens.
   - Too easy to separate the models.
2. **Game comparison:**
   - **Commands:** `evals/game resume | pause | status`. It can be paused, survives reboots and blocks sleep only while it runs.
   - **Setup:** each attempt gets a copy of `compare/base` (the user's game `~/dev/qwen_test` as of 2026-12-20) and the job in `compare/TASK.md`: 3 real bugs plus a throw mechanic.
   - **Sandbox:** it runs in bwrap with the original read-only and the checks hidden.
   - **Scoring:** `evals/game-check.mjs <folder>` runs 20 frame-stepped checks. The base game scores 10/20, a reference solution 20/20.
   - **Saved:** sessions, logs and scores are in `compare/sessions/`, the state in `compare/state.json`.
   - **Plan:** qwen4-1, flash-1, qwen4-2, flash-2.
   - **Results so far:**
     - qwen4-1: 20/20, 27.7 min, 93K tokens. It was interrupted twice, by sleep and a pause, so its time is inflated.
     - flash-1: 20/20, 18.8 min, 52K tokens.

## Next steps

1. Let `qwen4-2` and `flash-2` finish, then compare the code and throw animations by hand, because both score 20/20.
2. **Muse Glimmer 1.5 30B** (Meta, dense, Apache 2.0) goes in `models/Muse-Glimmer-1.5-30B/`:
   - **Files:**
     - The official INT4 Q4_K (15.7 GB).
     - The DFlash-2 drafter (1.9 GB).
     - The mmproj (1.7 GB).
     - Unsloth's `UD-Q3_K_XL/` (14.1 GB).
   - **Download:** `tools/get-glimmer.sh` and `tools/get-glimmer-q3.sh` fetch them through `tools/polite-download.sh` (`GET=... MBIT=800`). The log is `download.log`.
   - **Fit:** the 4-bit doesn't fit in VRAM; the 3-bit should, with ~32K context.
   - **Plan:** measure speed, with and without DFlash, then the test set, then the game task. Then compare all four models in one table.
   - **Moving the monitor to the motherboard port** would free ~2.6 GB of VRAM. That makes gaming slightly slower, so only suggest it if the numbers justify it.

## Basalt (second backend, experiment) — 2026-12-24
- Source: github.com/jesdga95/basalt tag v0.11.0 (commit 14a54d7), cloned to basalt/src. Built from source, not the release binaries.
- Code check (v0.11.0): no prebuilt binaries in the repo (only small expert-usage tables, data/profiles/*.prof); Python deps pinned, PyPI only;
  build downloads only uv, and only if missing, checked by SHA256. At run time: no telemetry ("telemetry" = local GPU/CPU readings for /metrics),
  web UI fetches only its own server; /docs and /redoc load Swagger/ReDoc from unpkg.com in the browser; doctor only probes the local /health.
  Notes: a request from this machine (loopback, no Origin) may name any local file or URL as an image; LAN requests only data: URLs unless allowed.
  So when serving to the LAN, bind Basalt directly with --host/--api-key, don't put a local reverse proxy in front.
  The in-app "Salty" config assistant can't change paths/hosts/keys (by_hand flags), and saving only works from the server's own page.
  before_load shell hook exists in code but nothing sets it in v0.11.0.
- Models in .basalt format only (no GGUF). Qwen4 pack: basalt/models/Qwen4-35B-A3B-NVFP4.basalt (34.4 GB), tools/get-basalt-qwen4.sh.
- cmake 4.5.1 + ninja installed with `uv tool install` (~/.local/bin). Note: trickle hangs uv, so don't wrap uv in trickle.
- Build: `cd basalt/src && CMAKE_BUILD_PARALLEL_LEVEL=16 nice -n 19 cmake --workflow --preset release` (log basalt/build.log).
- Plan: same speed/test-set/game tests as llama.cpp, one table. Then Flash-Next and Muse Glimmer packs if it does well.

## Game comparison result (finished 2026-12-24 13:11)
| run | time | tokens | turns | score |
|---|---|---|---|---|
| qwen4-1 | 27.7 min (interrupted by power loss, inflated) | 92,698 | 40 | 20/20 |
| flash-1 | 18.8 min | 52,419 | 34 | 20/20 |
| qwen4-2 | 45.0 min (time limit) | 178,486 | 69 | 19/20 (controls screen/README not updated: ran out of time) |
| flash-2 | 28.4 min | 70,442 | 58 | 20/20 |
Changed lines vs base: 244 / 222 / 189 / 223. Flash-Next: fewer tokens, finishes; but fills VRAM (15.1/16 GB) and uses CPU for experts.

## Basalt first results (2026-12-24)
- evals/speed2.py: backend-neutral speed test (client-side timing, streams). Results in evals/results/speed2.txt.
  llama-qwen4 : write 69.5/65.7 t/s, read 17K at 1744 t/s, GPU 15.2 GB
  basalt-qwen4: write 381.5/352.3 t/s, read 17K at 19708 t/s, GPU 15.3 GB (12.6 GB weights on GPU, 16.8 GB experts in RAM, n-gram table 10.7 GB RAM)
- Basalt caps thinking when max_tokens is small (answer-room auto = 1/4 of the cap); pi sends 131072 so it barely applies.
- basalt/serve-qwen4.sh: port 9950, localhost. pi provider "basalt" in pi-qwen/models.json -> --model basalt/qwen4. Smoke test (fix + run) OK.
- pi is now 1.11.0 (brew, upgraded 2026-12-24 11:32, not by me).
- Test set on basalt/qwen4: 14/16 in 170 s, 51,329 tokens (llama.cpp Qwen4: 15/16, 1068 s, 46,935). Both misses: systemd-timer left
  WantedBy=multi-user.target (should be timers.target); llama.cpp Qwen4 passed that task twice.
- evals/game now takes "provider/model" runs; basalt-1/basalt-2 added. It starts the needed server and unloads the other one first.
  Basalt: POST /models/unload frees the GPU, the next request loads it again.
- Game on basalt/qwen4: basalt-1 19/20 (CPU throws more than it hits: 28 throws vs 20 hits), 9.3 min, 131,897 tokens, 78 turns;
  basalt-2 20/20, 9.7 min, 170,647 tokens, 80 turns. 3-5x faster than llama.cpp Qwen4, but Qwen4 stays token-hungry.
- Downloading (tools/get-basalt-more.sh): Basalt Muse Glimmer NVFP4 (19.3 GB) and Flash-Next UD-IQ4_XS (97.6 GB, same quant as our GGUF;
  the default NVFP4-DQ6_K is 131.7 GB, more than our RAM). Into basalt/models/.
- speed2.py has llama-glimmer4/3 (-df = DFlash-2 drafter), 32K context, vision on CPU.
- Muse Glimmer on llama.cpp (32K ctx, vision on CPU), evals/results/speed2.txt:
  4-bit 21.6 t/s write, 1556 read | 4-bit + DFlash2 24.2, 1122 | 3-bit 46.4, 2029 | 3-bit + DFlash2 22.4, 1399.
  The dense 30B only fits on the GPU at 3-bit; the drafter's 1.8 GB pushes layers to the CPU (needs fit-target 3072 or it OOMs).
- Basalt runs a dense model only fully on the GPU: Glimmer NVFP4 (19.3 GB) failed with out of device memory and was deleted (user OK).
  Replacement: florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt STQ-3.00bpw-Attn3.50 (14.9 GB, community upload), tools/get-basalt-glimmer3.sh,
  queued after the Flash-Next pack. speed2.py setup basalt-glimmer now points at it (131K ctx).
- Flash-Next on Basalt: basalt/serve-flash-next.sh (port 9951, --ram-reserve-mib 16384 because Basalt page-locks its RAM copy),
  pi --model basalt-fn/flash-next, speed2 setup basalt-flash, game runs bflash-1/2.

## Extra models queued (2026-12-24, user: may use disk down to 500 GB free) — tools/get-more-models.sh, 125 GB
- Basalt: Mistral 5 Nano MXFP4 (95B/6.7B active MoE, 59 GB), Gemma 4 26B-A4B NVFP4-F8 (18 GB), Inkling 2 Mini NVFP4-MX8 (26B/3.4B MoE, 20 GB).
- llama.cpp: Qwen3.8-27B UD-Q3_K_XL (dense, 13 GB) + MTP drafter, gpt-oss-20b MXFP4 (12 GB) + EAGLE3 drafter.
- Skipped: Hy4-flash (159 GB) and DeepSeek-V4.1-Flash (222+ GB) exceed RAM; Qwen3.8-27B Basalt pack (dense, 21 GB) won't fit the card.
- User is gaming (14:20): no GPU tests until they say so. Pending tests: Flash-Next on Basalt (speed, test set, bflash-1/2), Glimmer STQ-3 on Basalt, then the new models.
- Ideas: monitor on the iGPU (+2.6 GB VRAM: more experts on GPU, Glimmer 4-bit fits); one front endpoint for both engines (a proxy in front of
  Basalt must send X-Forwarded-For so LAN requests count as remote); Basalt slots for parallel pi agents; per-task model choice.
- All downloads done 15:20 and verified (disk 1.4 TB free). Sleep block released.
- Ready to run (when the user isn't gaming), in this order:
  1. python3 -I evals/speed2.py basalt-flash basalt-glimmer ; evals/run.py --model basalt-fn/flash-next --repeat 2 --limit 1800 ; evals/game resume (bflash-1/2)
  2. python3 -I evals/speed2.py basalt-mistral-nano basalt-gemma4-26b basalt-inkling2 llama-qwen38-27b llama-qwen38-27b-mtp llama-gptoss-20b llama-gptoss-20b-eagle
  3. test set on the fastest/most promising ones (needs pi entries + serve scripts for each), then one table.
- 2026-12-24 17:00 user done gaming. Flash-Next on Basalt (tools/chain-flash.sh, then tools/chain-glimmer.sh queued):
  - speed: write 86.3/80.5 t/s, read 17K at 4524 t/s, 15.1 GB VRAM (llama.cpp: ~51 t/s, ~1600 t/s).
  - test set 16/16 in 955 s, 72,155 tokens (llama.cpp Flash-Next: 16/16 in 1909 s, 82,274 tokens).
  - Glimmer STQ-3 on Basalt at 131K: "needs 3063 MiB, 1558 MiB available"; chain-glimmer retries 64K, 32K.
  - Added: serve-glimmer3.sh (llama.cpp :9952), basalt/serve-glimmer.sh (:9953), pi glimmer-llama/glimmer3 and basalt-gl/glimmer3
    (Glimmer template takes only reasoning_effort low|medium|high|xhigh). ./status and evals/game status show Basalt servers.
  - game: bflash-1 20/20 in 26.2 min (106,409 tokens, 75 turns); bflash-2 20/20 in 20.1 min (85,832 tokens, 52 turns).
    llama.cpp Flash-Next: 18.8 / 28.4 min, 52K / 70K tokens. Basalt is faster per token, but this model wrote more here.
  - 17:56 chain-glimmer started (llama.cpp glimmer3 first).
- Glimmer 3-bit on llama.cpp (serve-glimmer3.sh, 32K): test set 16/16 in 1478 s, 59,209 tokens.
- Glimmer STQ-3 on Basalt didn't fit at 131K/64K/32K with the default 1024 MiB VRAM reserve (32K needed 2400, 1580 free).
  With --vram-reserve-mib 192 (Linux floor 128) 32K fits (needed 1632 at reserve 256). serve-glimmer.sh and speed2 now use that;
  pi basalt-gl contextWindow 32768. Tight: a game or more desktop VRAM will push it out. tools/chain-glimmer-basalt.sh running.
- Glimmer STQ-3 on Basalt (32K, reserve 192): write 137-152 t/s, read 16K at 2623 t/s, 15.3 GB VRAM. Test set 14/16 in 384 s.
  Both misses were HTTP 400 from Basalt: pi's max_tokens (window minus its prompt estimate) + a 23K prompt > 32K; Basalt refuses
  instead of shortening (llama.cpp shortens). Fix: --fit-max-tokens, now in all basalt/serve-*.sh. Reran both tasks x3: 6/6.
- 2026-12-24 extra models (tools/chain-new.sh, ./serve-new.sh NAME, pi providers basalt-mn/-g4/-ink, llama-q27, llama-oss). Drafters (MTP for
  Qwen3.8-27B, EAGLE3 for gpt-oss) halved speed, so not used. Gemma 4 pack takes only --kv fp16/fp8 (fp8 used).
  Test set x2 (score, seconds, output tokens), write speed:
  | basalt/qwen4            | 14/16 |  170 s |  51K | 352-382 t/s |
  | basalt-gl/glimmer3 (32K)| 14/16*|  384 s |  59K | 137-152 t/s |  *both were the max_tokens 400, fixed since
  | basalt-ink/inkling2     | 15/16 |  512 s |  96K | 157-199 t/s |
  | basalt-g4/gemma4-26b    | 16/16 |  647 s | 124K | 283-296 t/s |
  | basalt-mn/mistral-nano  | 16/16 |  938 s | 148K | 162 t/s     |
  | basalt-fn/flash-next    | 16/16 |  955 s |  72K | 80-86 t/s   |
  | llama.cpp/qwen4         | 15/16 | 1068 s |  47K | 66-70 t/s   |
  | llama-oss/gpt-oss-20b   |  8/16 | 1052 s | 150K | 173-176 t/s |  wrong attacker, symlink escape, edited in diagnose-only
  | glimmer-llama (32K)     | 16/16 | 1478 s |  59K | 46 t/s      |
  | llama.cpp/flash-next    | 16/16 | 1909 s |  82K | ~51 t/s     |
  | llama-q27/qwen38-27b    | 16/16 | 3775 s | 114K | 33 t/s      |
- Next candidates for the game runs: Gemma 4 26B, Mistral 5 Nano (both 16/16 and fast).
- Game runs (evals/game, Basalt): gemma4-1 17/20 23.3 min 182K tok; gemma4-2 18/20 13.1 min 97K; mnano-1 20/20 7.7 min 55K; mnano-2 20/20 11.2 min 84K.
  Mistral 5 Nano: fastest perfect game runs so far. Gemma 4 dropped checks in bug/new/keep. Chain done 2026-12-24, sleep blocks gone.
- 2026-12-25 task set 2 written (evals/tasks2.py, evals/TASKS2.md, evals/variants2.py; run.py --set 2). 10 tasks, selftest ok,
  21 variants ok. Waiting for the user's code review before any model runs it.
- Code review (/code-review xhigh) found 19 issues in set 2: all fixed (process-group kill in run.py, --set=2, status scan with -I,
  systemd parsing like systemd: drop-ins, continuations, quotes, ~-lists, PrivateUsers modes, SocketBind/IPAddressDeny/NoExecPaths;
  sshd login-ability; format leniency; semver fullmatch + same-behaviour copy). Selftest 10/10, variants 51/51, mutants 13/13.
- Set 2 run (tools/chain-set2.sh, 2026-12-25): Mistral 5 Nano 30/30 in 2114 s, 332K tokens (after regrade: sshd check was too strict
  for AllowUsers root@10.0.0.5; fixed, evals/regrade.py; regrade keeps tls-chain verdicts since its certs are made per process).
  Gemma 4 26B: 16/30 in 4902 s, 577K tokens. 0/3 sshd (negated-only Match never matches; MaxAuthTries left at 6), 0/3 systemd
  (PrivateUsers=yes; one 30-min timeout), 0/3 incident (never wrote answer.json), 0/3 billing (shared default kept), 1/3 write-tests.
  Qwen4: 28/30 in 858 s, 270K tokens. Misses: systemd PrivateUsers, subnet-plan gave VLAN 90 a subnet.
  Flash-Next: 29/30 raw, 30/30 after regrade (IPAddressDeny=any + IPAddressAllow=0.0.0.0/0 ::/0 is valid; check fixed), 5563 s, 426K tokens.
  Set 2 final (regraded): Mistral Nano 30/30 35 min | Flash-Next 30/30 93 min | Qwen4 28/30 14 min | Gemma 4 16/30 82 min.
  Recommendation: Mistral 5 Nano (Basalt) as pi's default; Qwen4 for quick jobs; Flash-Next as second opinion. Gemma 4 not for this work.
  Model-run check fixes: sshd root via AllowUsers, IPAddressDeny overridden by IPAddressAllow (variants now 56).
- 2026-12-25 everyday pi rebuilt from scratch (old one moved to ~/.pi/agent.old-2026-12-25, nothing deleted):
  - basalt/router.json + basalt/serve-router.sh: one Basalt server on 127.0.0.1:9960 with qwen4, mistral-nano, flash-next; loads what a
    request names (swap 11-22 s), lazy start, idle-unload 900 s (frees the GPU for games). Ports 9950-9958 stay for the evals.
  - ~/.pi/agent: providers basalt (:9960) + routstr (:8008 via SSH tunnel to the VPS, 20 cloud models); default basalt/qwen4, thinking high;
    Ctrl+P cycles the three local models, /model picks anything. Add-ons: guard, todo, plan-mode (copied from pi-qwen), browser-check skill,
    npm:pi-web-access, npm:@tintinweb/pi-subagents; MCP is built into pi 1.11 (pi mcp add / /mcp). AGENTS.md: work rules + systems/security rules.
  - The eval wrapper ./qwen still uses pi-qwen/ (unchanged).
- 2026-12-25 CLI tools for pi: brew (yq v4, gitleaks, ast-grep, difftastic, hadolint, trivy, dive, osv-scanner, watchexec, biome, pnpm,
  cargo-binstall/nextest/audit/deny); uv tool (ruff, mypy, pyright, pip-audit, semgrep, ansible-lint); apt one-liner left for the user.
  pi settings shellCommandPrefix sets PAGER/GIT_PAGER=cat; tool list in ~/.pi/agent/AGENTS.md.
  Basalt router is now systemd user service basalt-router (enabled, lazy); `llm-gpu off|on|free|status` (~/.local/bin) frees the GPU for games.
- 2026-12-25 pi add-ons measured (tokens added to every request; bare pi 1.5K): old setup 44K (gentle-pi 22.1K, subagents 8.8K, hermes-memory 5.1K,
  context-mode 2.2K, web-access 1.4K, hypa 1.1K, mcp-adapter 1.0K). Removed subagents, added @ayulab/pi-rewind (0 tokens, git checkpoints in
  ~/.pi/agent/ayu/checkpoints; maxFileMB 25 + model/venv/node_modules/target excluded). New setup: 4.0K tokens. hypa left out (it rewrote
  commands in ways that confused DeepSeek).
- 2026-12-25 cleanup: deleted all llama.cpp GGUFs (models/, 184G) and the Basalt packs for Gemma 4, Inkling 2 and Glimmer (51G). Kept only
  basalt/models: Qwen4-35B-A3B-NVFP4, Mistral-5-Nano-Preview-MXFP4, Qwen3.8-FN-UD-IQ4_XS. llama.cpp serve scripts, models.ini, ./qwen and
  eval runs on llama.cpp/other models now need a re-download first.
- 2026-12-25 models moved to ~/ai/llm/models (router.json, basalt/serve-*.sh, serve-new.sh, speed2.py, get-* scripts updated; all 3 tested).
- 2026-12-25 llama.cpp removed: router stopped, deleted runtime/ (b13528), dl/, service/ (LAN unit was never installed), models.ini, serve.sh,
  serve-glimmer3.sh, ./qwen, evals/speed.py, llama-only chain/get scripts, llama.cpp entries in pi auth/model stores and pi-qwen providers.
  status now shows Basalt only (router :9960 + eval ports); evals default to basalt/qwen4; game/speed2 have Basalt setups only.
  Copies of the edited files from before: /tmp/claude-1000/s/149314543743/scratchpad/pre-llama-removal (temporary).
  Old llama.cpp results stay in compare/, evals/results/ and this file.
- 2026-12-25 21:40 arcade experiment started: arcade/run (resume|pause|status). qwen4, mistral-nano, flash-next each make a maze-chase game
  (original, Pac-Man-style genre) and a 4-level platformer, browser + 8BitDo gamepad, 60 min limit each, everyday ~/.pi/agent on router :9960,
  bwrap sandbox (own folder only). Games in arcade/games/NAME, sessions in arcade/sessions. Blocks sleep while running; restores llm-gpu off after.
- 2026-12-26 arcade results (all start from index.html, no server, no errors; gamepad A starts each game; screenshots checked):
  qwen4: GLIMMERLOOP maze 10.1 min/134K tok/2374 lines; EMBER & the Clockwork King platformer 7.7 min/111K/2075 lines (4 levels + boss).
  mistral-nano: LUMEN//RUN maze 11.5 min/72K/1401 lines (bundled Lato OFL); Moonward platformer 13.5 min/90K/1947 lines (4 chapters).
  flash-next: OVERCLOCK maze 37.6 min/162K/2586 lines (own maze validator); platformer (4 worlds, ~4300 lines, own test bot) hit the 60 min
  limit: no README, canvas not centred; its last fix (enemy hitbox overlap) did land.
- 2026-12-26 user playtest: Mistral best in both (Moonward all 4 levels completable; LUMEN//RUN most playable maze), Flash-Next platformer
  has story + only background music, Qwen4 platformer physics broken, all mazes too hard. Both Qwen models named a hero "Ember":
  checked, no copying (sandbox showed only their own folder, no web calls).
- 2026-12-26 published: https://github.com/jeroenubbink/local-llm-lab (public), games page https://jeroenubbink.github.io/local-llm-lab/
  (Pages via .github/workflows/pages.yml, deploys arcade/index.html + games + tasks + AGENTS.md). NOTES.md became docs/lab-notebook.md;
  docs/results.md and README.md added; setup/ holds the service, llm-gpu and pi config (routstr key replaced by a placeholder).
- 2026-12-26 Flash-Next platformer (EMBERLING) continued without a time limit: CONTINUE_MSG=... LIMIT=999999 arcade/run resume.
- 2026-12-26 EMBERLING done: 71.7 more minutes (131.7 total, 326K tokens, 5,164 lines), 12 bugs fixed by playing, README written, canvas
  centred. Pushed; games page redeployed. Not playtested by the user yet.
- 2026-12-27 arcade round 2: each model researched (RESEARCH.md, pi-web-access) and improved its own games (tasks/round2, maze games
  checked with arcade/tools/mazecheck.py). Verdicts in docs/results.md §5. Commit 330b304.
- 2026-12-28 reference: Claude Opus 5.6 (cloud, xhigh, Claude Code) made Mothwane (maze) and A Letter for the Storm (platformer) from
  ~/dev/example_games/PLAN.md; copied with `git archive HEAD` into arcade/games/opus-5.6 (commits 1e40038, 1e740e1 touch, 93073e8 touch
  down button = example_games 09f6eb0). Update the same way: archive into a temp dir, diff -rq, copy over.
- 2026-12-28/29 arcade rounds 3-7: five review rounds, each model on its OWN maze (games/NAME-maze-3..7; run's prev() copies NAME-maze-(N-1)).
  Per round: Claude Code reviews (screenshots with games/opus-5.6/tools/play.mjs, mazecheck, the game's beginner bot) into
  tasks/reviews/NAME-maze-N.md, `python3 tools/mkiter.py N` fills tasks/maze-iter.md into tasks/roundN, then
  `GAME=maze ROUND=N LIMIT=3600 ./run resume >> run-maze-iter.log`. Totals 52 / 79 / 202 min (qwen4 / mistral / flash).
  If pi stops with code 1 (Basalt "prompt failed"), move the session to sessions/failed, reset the state entry, resume.
  Final verdicts on the page (#iterate) and in docs/results.md. Commit e59ac47.
- Open ideas: a fix round for OVERCLOCK (edge corridors without an outer wall hide where the wrap tunnels are; enemies jitter back and
  forth); a plan with a clear art direction for Qwen4 ("SNES-like games"); the cross-over rounds prepared in arcade/tasks/crossover
  (all improve the worst maze; a platformer cross-over on EMBER). Start none without the user's go.
