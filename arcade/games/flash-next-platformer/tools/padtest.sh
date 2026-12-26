#!/bin/bash
# dev-only: drive the whole game with the virtual standard gamepad only.
cd "$(dirname "$0")/.." || exit 1
export VERIFY_TIMEOUT=${VERIFY_TIMEOUT:-300}
P() { echo "pad:$1:$2"; }
exec node tools/verify.mjs index.html \
  wait:1500 \
  "eval:'title state='+EMBERLING.game.state+' padSeen='+EMBERLING.game.padSeen" \
  pad:0:150 wait:500 "eval:'after A -> '+EMBERLING.game.state" \
  pad:0:150 wait:600 "eval:'after A -> '+EMBERLING.game.state+' x='+Math.round(EMBERLING.game.player.x)" \
  padaxis:1,0 wait:1500 "eval:'stick right -> x='+Math.round(EMBERLING.game.player.x)" \
  padaxis:0,0 wait:200 \
  pad:15:1200 "eval:'dpad right -> x='+Math.round(EMBERLING.game.player.x)" \
  "eval:'y before jump='+Math.round(EMBERLING.game.player.y)" \
  pad:0:80 wait:150 "eval:'y mid jump='+Math.round(EMBERLING.game.player.y)+' vy='+EMBERLING.game.player.vy.toFixed(1)" \
  wait:1500 \
  pad:9:150 wait:350 "eval:'after Start -> '+EMBERLING.game.state" \
  shot:pad-pause \
  pad:13:150 wait:250 "eval:'pause menu sel='+EMBERLING.game.menu.i" \
  pad:1:150 wait:400 "eval:'after B -> '+EMBERLING.game.state" \
  pad:8:150 wait:350 "eval:'after Select -> musicOn='+EMBERLING.audio.musicOn()+' sfxOn='+EMBERLING.audio.sfxOn()" \
  pad:9:150 wait:300 pad:13:150 pad:13:150 pad:13:150 wait:250 shot:pad-menu \
  pad:0:150 wait:1200 "eval:'after quit-to-title -> '+EMBERLING.game.state+' padSeen='+EMBERLING.game.padSeen+' name='+JSON.stringify(EMBERLING.input.padName())+' src='+EMBERLING.input.source()"
