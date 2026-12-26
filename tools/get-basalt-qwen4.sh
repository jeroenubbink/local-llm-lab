#!/usr/bin/env bash
# Download the Basalt pack of Qwen4-35B-A3B (NVFP4, 34 GB), capped at 800 Mbit/s. Safe to stop and rerun: it resumes.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; DEST="$HOME/ai/llm/models"
URL=https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt/resolve/main
BYTES=$(( ${MBIT:-800} * 125000 ))   # cap in Mbit/s, set MBIT to change it
while read -r size sum file; do
  out="$DEST/$file"; mkdir -p "$(dirname "$out")"
  if [[ ! -f "$out" ]]; then
    echo "$(date +%T) downloading $file"
    if [[ "$(stat -c %s "$out.part" 2>/dev/null || echo 0)" != "$size" ]]; then
      trickle -s -d $((BYTES / 1024)) curl -fsSL --limit-rate "$BYTES" --retry 10 --retry-delay 5 -C - -o "$out.part" "$URL/${file#*/}"
    fi
    echo "$sum  $out.part" | nice -n 19 sha256sum -c --quiet || { echo "CHECKSUM FAILED: $out.part"; exit 1; }
    mv "$out.part" "$out"
  fi
  echo "$(date +%T) OK $file"
done <<'F'
34384266513 09bc931b1a7b8e2544fcc2b9d8c567f72e778fd4b4cbad0d7c21f7a74e3d07c0 Qwen4-35B-A3B-NVFP4.basalt
F
echo "$(date +%T) ALL DONE"
