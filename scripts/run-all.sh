#!/usr/bin/env bash
# The order of a run (README, "The order of a run"), steps 2 to 8, start to finish:
# held-out generation 0, training, held-out final, baseline, reveal, replay, publish.
#
#   scripts/run-all.sh <run> [--ens]
#
# It stops at the first step that fails. Each command resumes or can be run again on its own,
# so after a failure run the remaining steps by hand, from the README's table.
# --ens writes every mind's name and records to ENSv2 on Sepolia: only with the builder's go-ahead.
set -euo pipefail

run="${1:?usage: scripts/run-all.sh <run> [--ens]}"
ens="${2:-}"
if [[ -n "$ens" && "$ens" != "--ens" ]]; then
  echo "the second argument may only be --ens" >&2
  exit 2
fi
ens_flag=()
if [[ -n "$ens" ]]; then ens_flag=(--ens); fi

step() { printf '\n=== %s: %s\n' "$(date '+%a %b %-d, %-I:%M %p')" "$*"; }

step "held-out, generation 0"
npm run -s heldout -- --run "$run" --label gen0 --repeat 3 ${ens_flag[@]+"${ens_flag[@]}"}
step "training"
npm run -s train -- --run "$run" ${ens_flag[@]+"${ens_flag[@]}"}
step "held-out, final population"
npm run -s heldout -- --run "$run" --label final --repeat 3 ${ens_flag[@]+"${ens_flag[@]}"}
step "baseline: one agent with every tool"
npm run -s baseline -- --run "$run" --repeat 3
step "reveal the held-out rules"
npm run -s reveal -- --run "$run" --send
step "replay from public data"
npm run -s replay -- --run "$run"
step "publish the traces to the dashboard's data"
npm run -s publish:traces -- --run "$run"
step "done"
