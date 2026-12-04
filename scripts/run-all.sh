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

step "held-out, generation 0"
npm run -s heldout -- --run "$run" --jobs "$jobs/heldout" --label gen0 --repeat 3 ${ens_flag[@]+"${ens_flag[@]}"}
step "training"
npm run -s train -- --run "$run" --jobs "$jobs/train" ${ens_flag[@]+"${ens_flag[@]}"}
step "held-out, final population"
npm run -s heldout -- --run "$run" --jobs "$jobs/heldout" --label final --repeat 3 ${ens_flag[@]+"${ens_flag[@]}"}
step "baseline: one agent with every tool"
npm run -s baseline -- --run "$run" --jobs "$jobs/heldout" --repeat 3
step "reveal the held-out rules"
npm run -s reveal -- --run "$run" --jobs "$jobs/heldout" --send
step "replay from public data"
npm run -s replay -- --run "$run" --jobs "$jobs/train" --jobs "$jobs/heldout"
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
