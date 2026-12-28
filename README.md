# local-llm-lab

Running local language models as a coding agent on one gaming PC, and testing which ones are actually good at the work:
code, IT infrastructure, security and sysadmin, driven through [pi coding agent](https://pi.dev).

**[Results](docs/results.md)** · **[Games the models made](https://jeroenubbink.github.io/local-llm-lab/)** · **[Lab notebook](docs/lab-notebook.md)**

Everything here was built in about a week (20-26 December 2026), mostly by Claude Code working with me: the servers, the test
sets, the checks and the runners. The local models then did the tests.

## The short version

On an RTX 5070 Ti (16 GB) with 123 GiB of RAM, mixture-of-experts models of 35-95B parameters run well, with the experts that
don't fit on the GPU in system RAM:

| Use | Model | Why |
|---|---|---|
| Default | **Mistral 5 Nano** (95B, 6.7B active, MXFP4) | Perfect on every test, best games, ~160 tokens/s |
| Quick jobs | **Qwen4-35B-A3B** (NVFP4) | ~370 tokens/s, slips on subtle requirements |
| Second opinion | **Qwen3.8-Flash-Next** (UD-IQ4_XS) | As accurate as Mistral and the most thorough, ~85 tokens/s |

The engine is [Basalt](https://github.com/jesdga95/basalt), which was 2.5-5x faster than llama.cpp for the same models on this
card. The full numbers, including the models that didn't make it (Gemma 4 26B, gpt-oss-20b, Inkling 2, Muse Glimmer 1.5,
Qwen3.8-27B), are in **[docs/results.md](docs/results.md)**.

## What was tested

1. **Speed**: writing and prompt reading per model and engine ([`evals/speed2.py`](evals/speed2.py)).
2. **Test set 1**: eight everyday tasks with automatic checks ([`evals/tasks.py`](evals/tasks.py)).
3. **Game comparison**: fix three bugs and add a move to an existing browser game, scored by 20 frame-stepped checks
   ([`compare/TASK.md`](compare/TASK.md), [`evals/game`](evals/game)).
4. **Test set 2**: ten harder security and sysadmin tasks (sshd hardening, systemd sandboxing, TLS chains, incident forensics,
   a backdoor in a git history, ...), with checks reviewed before any model ran them ([`evals/TASKS2.md`](evals/TASKS2.md)).
5. **Arcade**: make a maze-chase game and a 4-level platformer from scratch, playable with a gamepad
   ([`arcade/`](arcade), [play them](https://jeroenubbink.github.io/local-llm-lab/)).
6. **pi add-on overhead**: tokens each add-on adds to every request.

## Layout

| Path | What |
|---|---|
| [`basalt/`](basalt) | Serve scripts and [`router.json`](basalt/router.json) (one server, three models, swaps on demand). Basalt itself goes in `basalt/src` (not in this repo) |
| [`setup/`](setup) | The systemd user service, the `llm-gpu` helper and the everyday pi configuration |
| [`evals/`](evals) | Test sets, checks, runners and raw results ([`evals/results`](evals/results)) |
| [`compare/`](compare) | The game-comparison task, its starting game, every model's result and session |
| [`arcade/`](arcade) | The arcade prompts, runner, the games and the full model sessions; `games/opus-5.6` is the cloud reference |
| [`tools/`](tools) | Download and test-chain scripts |
| [`status`](status) | Like `ollama ps`: what is loaded, speed, VRAM |
| [`docs/`](docs) | [Results](docs/results.md) and the [lab notebook](docs/lab-notebook.md) |

## Setting it up

This is a record of one machine, not a polished installer, but it reproduces like this (Linux, NVIDIA GPU, CUDA):

1. **Basalt**: clone and build release 0.11.0 into `basalt/src`:
   ```sh
   git clone https://github.com/jesdga95/basalt basalt/src && git -C basalt/src checkout v0.11.0
   cd basalt/src && cmake --workflow --preset release
   ```
2. **Models** go in `~/ai/llm/models` (the paths in [`basalt/router.json`](basalt/router.json)); the `tools/get-*.sh` scripts
   download them with a bandwidth cap and checksums.
3. **Server**: `basalt/serve-router.sh` serves all three on `127.0.0.1:9960`. To start it at login, copy
   [`setup/basalt-router.service`](setup/basalt-router.service) to `~/.config/systemd/user/` and run
   `systemctl --user enable --now basalt-router`. It starts with nothing loaded and unloads after 15 idle minutes.
4. **Freeing the GPU** (for games): [`setup/llm-gpu`](setup/llm-gpu) `off | on | free | status`.
5. **pi**: copy [`setup/pi-agent`](setup/pi-agent) to `~/.pi/agent` (rename `models.example.json` to `models.json`), then
   `pi install npm:pi-web-access` and `pi install npm:@ayulab/pi-rewind`. Ctrl+P switches between the three local models.

## Notes

- The model sessions in `compare/sessions`, `arcade/sessions` and the attempt records in `evals/results` are the complete,
  unedited conversations, so every score can be traced back to what the model actually did.
- The arcade games were made by the models named on the [games page](https://jeroenubbink.github.io/local-llm-lab/); the
  maze-chase prompt asks for an original game in the genre, not a copy of an existing one.
