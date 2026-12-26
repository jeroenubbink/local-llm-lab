#!/usr/bin/env bash
# Download the Basalt packs of Muse Glimmer 1.5 (NVFP4, 19 GB) and Qwen3.8-Flash-Next (UD-IQ4_XS, the same quant as our GGUF, 98 GB), capped at 800 Mbit/s. Safe to stop and rerun: it resumes.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; DEST="$HOME/ai/llm/models"
URL=https://huggingface.co
BYTES=$(( ${MBIT:-800} * 125000 ))   # cap in Mbit/s, set MBIT to change it
while read -r size sum repo file; do
  out="$DEST/$file"; mkdir -p "$(dirname "$out")"
  if [[ ! -f "$out" ]]; then
    echo "$(date +%T) downloading $file"
    if [[ "$(stat -c %s "$out.part" 2>/dev/null || echo 0)" != "$size" ]]; then
      trickle -s -d $((BYTES / 1024)) curl -fsSL --limit-rate "$BYTES" --retry 10 --retry-delay 5 -C - -o "$out.part" "$URL/$repo/resolve/main/$file"
    fi
    echo "$sum  $out.part" | nice -n 19 sha256sum -c --quiet || { echo "CHECKSUM FAILED: $out.part"; exit 1; }
    mv "$out.part" "$out"
  fi
  echo "$(date +%T) OK $file"
done <<'F'
19307681408 81e22de281e86879333edc91f5a0b1c9e0bbd98c58f9a6da013921260cab385e jesdga/Muse-Glimmer-1.5-Basalt Muse-Glimmer-1.5-30B-NVFP4.basalt
97645345884 e277c4326319f578b4095aecef2eb3c18efa58e01d7249af63570835ba8a9850 jesdga/Qwen3.8-Flash-Next-Basalt Qwen3.8-FN-UD-IQ4_XS.basalt
F
echo "$(date +%T) ALL DONE"
