#!/usr/bin/env bash
# Run a download script (default get-flash-next.sh, or GET=get-glimmer.sh) only while the internet connection is responsive. Pauses on lag, resumes when clear.
# Bad: a lost ping, average over 20 ms or a peak over 40 ms (normal here is 7-8 ms). Clear: 30 s without any of that.
cd "$(dirname "${BASH_SOURCE[0]}")"; export MBIT="${MBIT:-200}"; LOG="$PWD/../download.log"; pid=""; clean=0
# Block sleep while this runs (only for this process, released when it ends):
[[ -z "${INHIBITED:-}" ]] && INHIBITED=1 exec systemd-inhibit --what=idle:sleep --mode=block --who="model download" --why="${GET:-get-flash-next.sh}" "$PWD/$(basename "$0")" "$@"
say() { echo "$(date +%T) $*" | tee -a "$LOG"; }
stop() { [[ -n "$pid" ]] && kill -- -"$pid" 2>/dev/null; wait "$pid" 2>/dev/null; pid=""; }
trap 'stop; exit 0' TERM INT
say "watching latency, download capped at $MBIT Mbit/s"
while :; do
  read -r loss avg max < <(LC_ALL=C ping -n -c 10 -i 0.2 -W 1 1.1.1.1 | awk '/packet loss/{for(i=1;i<=NF;i++)if($i~/%/)l=$i+0} /^rtt/{split($4,a,"/");v=a[2];m=a[3]} END{print l+0,(v==""?999:v),(m==""?999:m)}')
  if awk -v l="$loss" -v a="$avg" -v m="$max" 'BEGIN{exit !(l>0||a>20||m>40)}'; then
    clean=0
    if [[ -n "$pid" ]] && pgrep -g "$pid" -x curl >/dev/null; then stop; say "PAUSED: avg $avg ms, peak $max ms, loss $loss%"; fi
  else clean=$((clean + 1)); fi
  if [[ -n "$pid" ]] && ! kill -0 "$pid" 2>/dev/null; then
    if wait "$pid"; then say "FINISHED, all files verified"; exit 0; fi
    say "download stopped with an error, see above"; pid=""; clean=0; errors=$((${errors:-0} + 1)); ((errors < 5)) || { say "giving up after 5 errors"; exit 1; }
  fi
  if [[ -z "$pid" ]] && ((clean >= 10)); then
    setsid nice -n 19 ionice -c3 ./"${GET:-get-flash-next.sh}" >>"$LOG" 2>&1 & pid=$!; say "RUNNING: avg $avg ms, peak $max ms"
  fi
  sleep 1
done
