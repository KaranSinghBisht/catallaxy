# Run-1: the first full run with real minds

Sat Dec 5, 2:08–~5:00 AM IST, on Hedera testnet with ENS on Sepolia. `scripts/run-all.sh run-1 --ens` played the
order of a run (README): held-out generation 0, training, held-out final population, baseline, reveal, replay,
publish. The minds were Claude Haiku 5.5 through OpenRouter, with Anthropic as the only provider. The economy
kept the paper's parameters (`PAPER_RESEARCH_CONFIG`). The log is `runs/run-1.log` (not committed, like every
run folder); the dashboard's copy is `web/public/data/run-1/`.

**Code.** The run started from tag `run-1-start` (`25f3164`). Two commits landed before training began (2:37 and
2:42 AM): `9a3c12f` and `ae68a83`. They change only how the baseline's replies are read (a reply with several tool
calls plays its first, as a mind's already did) and the baseline's prompt. The minds' code path is the same in
both.

**Jobs.** 60 training jobs and 25 held-out jobs in blocks of families A, A, B, D, E: vetting (A), execution (B),
position review (D) and a depth question (E). Every held-out job was played three times by each population.

## Result: the economy got worse at the held-out jobs

| Evaluation | Mean of 3 passes | Lowest | Highest | Model spend |
|---|---:|---:|---:|---:|
| Generation 0 (the founders) | 0.390 | 0.316 | 0.453 | $0.57 |
| Final population (after 60 training jobs) | 0.207 | 0.202 | 0.211 | $0.98 |
| Baseline: one agent with every tool | 0.496 | 0.452 | 0.560 | $0.24 |

Job by job (95% intervals from 10,000 resamples of the 25 jobs):

| Comparison | Mean difference | 95% interval | Better / worse / same |
|---|---:|---|---|
| Final population − generation 0 | −0.183 | −0.317 to −0.062 | 3 / 12 / 10 |
| Final population − one agent | −0.289 | −0.460 to −0.128 | 2 / 13 / 10 |
| Generation 0 − one agent | −0.106 | −0.220 to +0.000 | 3 / 11 / 11 |

The single agent beat both populations.

| Family | Jobs | Generation 0 | Final population |
|---|---:|---:|---:|
| A: vet a token | 10 | 0.450 | 0.487 |
| B: execute a trade | 5 | 0.413 | 0.000 |
| D: review a position | 5 | 0.638 | 0.060 |
| E: answer a depth question | 5 | 0.000 | 0.000 |

Training itself went the other way. Mean score per block of 10 jobs: 0.334, 0.250, 0.240, 0.373, 0.480, 0.440.
Among the jobs that stood (not voided by a bankruptcy), the mean rose from 0.67 in the first block to 0.73–0.80
later, and voided jobs fell from 5–7 a block to 4. 109 minds lived in all; 17 were alive at the end.

## Why: an untested newcomer filed most of the final memos

The reporter files the memo that ends a job, and the memo's decision is what the checker scores. Counting the
decisions over the three passes of each population:

| Family | Generation 0 | Final population |
|---|---|---|
| A (approve or reject) | 27 reject, 3 approve | 28 reject, 2 approve |
| B (an execution: approve after the trade) | 7 approve, 5 reject, 1 "report", 2 with no memo | 14 reject, 1 approve |
| D (keep, reduce or exit) | 8 keep, 3 exit, 2 reduce, 2 with no memo | 11 "report", 3 keep, 1 exit |
| E (report, with the number asked for) | 3 with a number, 6 without, 6 with no memo | 15 without a number |

Training did not teach this. In its second half (jobs 31–60), execution jobs were mostly approved after a trade
(4 of 6, mean 0.48) and reviews took keep, reduce or exit (mean 0.67). The final memos came from one mind:

- **m106 filed 26 of the 30 final memos on B and D jobs** (12 of 15 and 14 of 15). It never asked for a trade:
  no B job in the final passes tried a swap, against 13 of 15 in generation 0 (9 of them completed).
- **m106 was untested.** It was born after training job 59, by "amend" from m102, a reporter that went bankrupt in
  that job. It played one training job, the last (scored 1.00), before the population was frozen.
- **It outbid the reporters that had survived.** Its bid was 0.34 HBAR; the other living reporters bid 0.11 (m84),
  0.28 (m96) and 0.33 (m105).
- **Its strategy is a vetting checklist applied to everything:** check each condition, "all pass means approve;
  any fail means reject". It says nothing about making the trade an execution job asks for, or about keeping,
  reducing or exiting a position.

In training, a mind that bids high and files bad memos loses money and dies, and the economy learns. A held-out
pass freezes the population: nobody is paid, born or removed, so the newest mind keeps its place for as long as it
outbids the others. Run-1's final population was a snapshot taken one job after m106 arrived.

## What changed for run-2

- **The memo contract** (`src/desk/tools/memo-contract.ts`). The reporter's tool now refuses a memo that does not
  fit its job, and the job goes on. A vetting job, a guarded move or a liquidity job takes approve or reject; an
  execution takes approve, filed after the swap; a review takes keep, reduce or exit; a depth question takes report
  with the number; a placement takes place with the split. Each of the final population's wrong memos above would
  have been refused. The engine and its parameters are unchanged.
- **Swap refusals that explain the quote** (`aa8836f`). In training, 17 swaps were refused for allowing more than
  2% slippage and 8 for a minimum of zero.
- **More kinds of work.** Families C (place cash), F (a guarded move) and G (liquidity), the `feed` analyst with
  Chainlink's prices on Hedera, and 63 training and 28 held-out jobs across all seven families
  (`jobs/run-2`).

## Checks

- **Replay** (`npm run replay -- --run run-1`, 4:53 AM): 210 jobs (60 training, 150 held-out) recomputed from the
  three topics and the mirror node with the engine's own code. Everything matches. Its five notes are periodic
  births the engine skipped because a model call failed (jobs t30, t33, t42, t45, t54).
- **Model spend:** $2.61 in all: $0.57 for generation 0 (3,142 calls), $0.83 for training (3,844), $0.98 for the
  final population (4,824) and $0.24 for the baseline (394). The caps ($5 a run, $10 a day) were never reached.
- **Hedera:** the house went from 264.9 to 95.5 test HBAR, about 2.8 a training job. Run-2's top-up now asks for 3
  HBAR a job (`src/run/float.ts`).
- **ENS:** every mind is a subname of `run-1.catallaxy.eth` on ENSv2 Sepolia (109 names). The run ended with 61
  writes still queued for 7 minds (the last births, and two deaths), because the write queue runs in the background
  and no step after the final held-out pass opens it. `npm run ens:check -- --run run-1 --repair --send` wrote them
  at ~5 AM, and the read-only check then passed: 109 minds, none differing, the lineage topic in agreement.
  `scripts/run-all.sh --ens` now ends with that repair and check. The ENS writer still held about 1 Sepolia ETH
  after its first 420 transactions (read at ~4:50 AM).
