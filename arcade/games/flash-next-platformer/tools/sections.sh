#!/bin/bash
# dev-only: drive the play bot through every section of every level, screenshot as it goes.
cd "$(dirname "$0")/.." || exit 1
export VERIFY_TIMEOUT=${VERIFY_TIMEOUT:-1800}
STEPS=(
  wait:1200 key:Space:200 wait:400
  goto:1
  warp:3,14   bot:1400:god:fr shot:s-l1a
  warp:50,14  bot:1400:god:fr shot:s-l1b
  warp:91,14  bot:1400:god:fr shot:s-l1c
  warp:135,14 bot:1800:god:fr shot:s-l1d
  goto:2
  warp:2,14   bot:1400:god:fr shot:s-l2a
  warp:62,14  bot:1400:god:fr shot:s-l2b
  warp:93,14  bot:1600:god:fr shot:s-l2c
  warp:145,10 bot:1400:god:fr shot:s-l2d
  warp:181,14 bot:1400:god:fr shot:s-l2e
  goto:3
  warp:3,14   bot:1400:god:fr shot:s-l3a
  warp:51,19  bot:1400:god:fr shot:s-l3b
  warp:78,19  bot:1600:god:fr shot:s-l3c
  warp:121,17 bot:1600:god:fr shot:s-l3d
  warp:155,17 bot:1600:god:fr shot:s-l3e
  goto:4
  warp:3,42   bot:1400:god:fr shot:s-l4a
  warp:18,42  bot:1400:god:fr shot:s-l4b
  warp:50,34  bot:1600:god:fr shot:s-l4c
  warp:106,21 bot:1600:god:fr shot:s-l4d
  warp:132,21 bot:2600:god:fr shot:s-l4-boss
)
exec node tools/verify.mjs index.html "${STEPS[@]}"
