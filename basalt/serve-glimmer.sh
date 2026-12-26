#!/usr/bin/env bash
# Muse Glimmer 1.5 30B, STQ 3.00bpw community pack, on Basalt, this PC only, port 9953 (pi: --model basalt-gl/glimmer3). Dense: must fit on the GPU; 32K and a 192 MiB reserve (default 1024) just fit next to the desktop.
cd "$(dirname "$0")/src" && exec ./bin/basalt serve ../models/Muse-Glimmer-1.5-30B-STQ-3.00bpw-Attn3.50.basalt --alias glimmer3 --kv int8 --fit-max-tokens \
  --max-context ${CTX:-32768} --vram-reserve-mib 192 --vision dynamic --host 127.0.0.1 --port 9953 "$@"
