#!/usr/bin/env bash
# The order of a run (README, "The order of a run"), steps 2 to 9, start to finish:
# held-out generation 0, training, held-out final, baseline, reveal, replay, publish, results.
#
#   scripts/run-all.sh <run> [--ens] [--jobs <folder>]
#
# --jobs names a folder holding train/ and heldout/ (default: jobs, so jobs/train and jobs/heldout).
# It stops at the first step that fails. Each command resumes or can be run again on its own,
# so after a failure run the remaining steps by hand, from the README's table.
# --ens writes every mind's name and records to ENSv2 on Sepolia: only with the builder's go-ahead.
#
# Held-out passes are frozen (no money moves, nobody is born or dies), so the passes of each population
# run side by side, one process each, and are then combined into its summary. The baseline touches
# neither the economy nor the topics, so it runs beside generation 0. Each side process writes its own
# log under runs/<run>.logs/, copied into this one when it ends.
set -euo pipefail

usage="usage: scripts/run-all.sh <run> [--ens] [--jobs <folder>]"
run="${1:?$usage}"
shift
ens_flag=()
jobs="jobs"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --ens) ens_flag=(--ens); shift ;;
    --jobs)
      jobs="${2:?--jobs needs a folder}"
      shift 2
      ;;
    *) echo "$usage" >&2; exit 2 ;;
  esac
done
for part in train heldout; do
  if [[ ! -d "$jobs/$part" ]]; then
    echo "$jobs/$part is not a folder of jobs" >&2
    exit 2
  fi
done

step() { printf '\n=== %s: %s\n' "$(date '+%a %b %-d, %-I:%M %p')" "$*"; }

repeat=3
logs="runs/$run.logs"
mkdir -p "$logs"

# Starts `npm run -s <args…>` in the background with its output in $logs/<name>.log; sets $last_pid.
start() {
  local name="$1"
  shift
  npm run -s "$@" > "$logs/$name.log" 2>&1 &
  last_pid=$!
}

# Waits for every <name>:<pid> given, copies each one's log into this one, and fails if any failed.
finish() {
  local entry failed=0
  for entry in "$@"; do
    if ! wait "${entry##*:}"; then failed=1; fi
    printf '\n--- %s\n' "${entry%%:*}"
    cat "$logs/${entry%%:*}.log"
  done
  return "$failed"
}

# One population's held-out passes side by side, then combined. Pass 1 founds the economy when the run
# has none, so the others start once its state file is written. Only pass 1 takes --ens: the others
# would send the same ENS writes from the same key at the same time.
heldout_passes() {
  local label="$1" n waited=0 entries=()
  start "$label-r1" heldout -- --run "$run" --jobs "$jobs/heldout" --label "$label" --repeat "$repeat" --pass 1 ${ens_flag[@]+"${ens_flag[@]}"}
  entries+=("$label-r1:$last_pid")
  until [[ -f "runs/$run/state.json" ]] || ! kill -0 "$last_pid" 2>/dev/null || (( waited >= 900 )); do
    sleep 5
    waited=$(( waited + 5 ))
  done
  for (( n = 2; n <= repeat; n++ )); do
    start "$label-r$n" heldout -- --run "$run" --jobs "$jobs/heldout" --label "$label" --repeat "$repeat" --pass "$n"
    entries+=("$label-r$n:$last_pid")
  done
  finish "${entries[@]}"
  npm run -s heldout -- --run "$run" --jobs "$jobs/heldout" --label "$label" --repeat "$repeat" --merge
}

step "baseline: one agent with every tool, beside generation 0 ($logs/baseline.log)"
start baseline baseline -- --run "$run" --jobs "$jobs/heldout" --repeat "$repeat"
baseline="baseline:$last_pid"
step "held-out, generation 0: $repeat passes side by side"
heldout_passes gen0
step "training"
npm run -s train -- --run "$run" --jobs "$jobs/train" ${ens_flag[@]+"${ens_flag[@]}"}
step "held-out, final population: $repeat passes side by side"
heldout_passes final
step "baseline (started beside generation 0)"
finish "$baseline"
step "reveal the held-out rules"
npm run -s reveal -- --run "$run" --jobs "$jobs/heldout" --send
step "replay from public data"
npm run -s replay -- --run "$run" --jobs "$jobs/train" --jobs "$jobs/heldout" --summary "runs/$run/replay.json"
step "publish the traces to the dashboard's data"
npm run -s publish:traces -- --run "$run" --jobs "$jobs/train" --jobs "$jobs/heldout"
step "results"
npm run -s results -- --run "$run"
if [[ ${#ens_flag[@]} -gt 0 ]]; then
  # The ENS queue writes in the background and can still hold writes when the last --ens step ends
  # (run-1 left 61). Write the topic's version of every name that differs, then check: the first
  # command's exit code describes ENS before its repairs, so only the second one counts.
  step "ENS: write what is still queued, then check"
  npm run -s ens:check -- --run "$run" --repair --send || true
  npm run -s ens:check -- --run "$run"
fi
step "done"
