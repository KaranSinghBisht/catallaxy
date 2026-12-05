# Run-2: seven families, the memo contract, and no change from training

Sat Dec 5, 5:03–9:21 AM IST, on Hedera testnet. `scripts/run-all.sh run-2 --jobs jobs/run-2` played the order of a
run (README): held-out generation 0, training, held-out final population, baseline, reveal, replay, publish. The
minds were Claude Haiku 5.5 through OpenRouter, with Anthropic as the only provider, and the economy kept the paper's
parameters (`PAPER_RESEARCH_CONFIG`). The log is `runs/run-2.log` (not committed, like every run folder); the
dashboard's copy is `web/public/data/run-2/`.

**Code.** Tag `run-2-start` (`0784381`). Nothing in `src/`, `prompts/`, `jobs/` or `scripts/` changed on `main` while
it ran; the fixes it led to were built on a branch and are listed at the end.

**Jobs.** `jobs/run-2`: 63 training and 28 held-out jobs, 9 and 4 of each of the seven families: vetting (A),
execution (B), placing cash (C), position review (D), a depth question (E), a guarded move (F) and liquidity (G).
Every held-out job was played three times by each population and by the baseline.

## Result

| Evaluation | Mean of 3 passes | Lowest pass | Highest pass | Model spend |
|---|---:|---:|---:|---:|
| Generation 0 (the 12 founders) | 0.395 | 0.302 | 0.482 | $1.35 |
| Final population (19 minds, after 63 training jobs) | 0.371 | 0.289 | 0.413 | $2.94 |
| One agent with every tool | 0.497 | 0.492 | 0.499 | $0.46 |

| Family | Generation 0 | Final population | One agent |
|---|---:|---:|---:|
| A vetting | 0.411 | 0.456 | 0.483 |
| B execution | 0.375 | 0.333 | 0.725 |
| C placing cash | 0.331 | 0.412 | 0.527 |
| D position review | 0.681 | 0.521 | 0.533 |
| E depth question | 0.167 | 0.000 | 0.083 |
| F guarded move | 0.339 | 0.450 | 0.425 |
| G liquidity | 0.464 | 0.425 | 0.700 |

Job by job, with a 95% interval from 10,000 resamples of the 28 jobs: final − generation 0 is −0.024 (−0.133 to
+0.084; 9 jobs better, 11 worse, 8 the same), so training made no difference that this test can see. The single agent
was ahead of both populations (final − one agent −0.126, −0.278 to +0.023). Run-1 had gone from 0.390 to 0.207; run-2
did not fall, but it did not learn either.

## Training

| Jobs | Mean score | Mean of the jobs that stood | Void | Deaths | Births |
|---|---:|---:|---:|---:|---:|
| 1–10 | 0.289 | 0.577 | 5 | 7 | 12 |
| 11–20 | 0.340 | 0.680 | 5 | 17 | 18 |
| 21–30 | 0.365 | 0.650 | 5 | 25 | 26 |
| 31–40 | 0.555 | 0.694 | 2 | 19 | 19 |
| 41–50 | 0.342 | 0.804 | 6 | 18 | 22 |
| 51–60 | 0.180 | 0.400 | 7 | 38 | 34 |
| 61–63 | 0.233 | 0.350 | 1 | 6 | 6 |

31 of the 63 jobs were voided by a bankruptcy. The jobs that stood scored 0.58–0.80 until job 50 and 0.35–0.40 after,
when deaths and births doubled. Family E, the depth question, scored 0 on all nine of its training jobs: five ended
without a memo, and the other four reported 0 (twice) or a number 26% or 1,290% off.

149 minds lived; 19 were alive at the end and 130 had gone bankrupt. The 137 births were 48 refills of a role whose
last mind had died, 59 births after a bankruptcy and 30 periodic births, of the 42 the schedule gives.

## Why

### One reporter decided every held-out memo, again

The reporter files the memo that ends a job, and the memo's decision is what the checker scores. 43 reporters lived in
training; one survived: m100, a periodic mutation of m76 born after training job 45. It acted twice in the 18 jobs that
followed: at t48 it filed a memo that scored 1.00, and at t60 its memo was refused (it rejected an execution job). The
reporters that outbid it went bankrupt carrying the jobs' losses. In the held-out passes, where nobody is paid, born or
removed, m100 is the only reporter left and files every memo. Run-1 ended the same way with m106.

The reward is centred as in the paper's code (`2·score − 1`, `hayekmas/base/config.py`), so a job scored under one
half takes money from its path, and the final actor's bonus makes the reporter carry most of it. On jobs this hard
(training mean 0.34) the reporters go bankrupt fastest. This is the mechanism as published, not a bug.

### The memo asked for the decision before the reasoning

A strict tool call is written in the schema's order, and the memo's decision came first and its text last. 41 filed
memos rejected what should have been approved: 12 in training, 16 by the founders and 13 by the final population in
the held-out passes. Some contradict their own text. A founder's memo on held-out job h01 (pass 1) ends: "Both tests
pass, so this rejection is not supported by the evidence."

Spike 10 (`spikes/10-memo-order.ts`, results in `docs/notes/spikes.md`) asked the same reporters to decide the same jobs
again from the evidence they had. On seven memos run-2 got wrong, 1 of 21 answers were right with the decision first
and 12 of 21 with the text first. On seven it got right, six were unchanged and the seventh was fixed by the receipt
note below.

### Most of the births that copy a winner were cut off

A birth prompt thinks first, and its 2,000-token cap counted the thinking. 42 of the 71 mutation prompts (the richest
mind's strategy with one general skill added) and 1 of the 109 amendment prompts were cut off before the new strategy
was written, and each of those 43 births was skipped. The births that did happen were mostly amendments of bankrupt or
poor minds, so the richest minds had far fewer children than the paper's mechanism gives them.

## What changed for run-3

- **The memo's text comes first** (`b8755c0`), described as the place to check each condition against the evidence.
- **Caps:** 1,600 tokens for an action (`07b807c`), so a long text fits before the decision, and 8,000 for a birth
  (`49a9198`).
- **A simulated trade says that it counts** (`b5a0c69`). Held-out jobs simulate swaps, liquidity and scheduled moves
  at recorded prices, so their receipts have no transaction; a reporter that reasons first read that as no trade.
- **The held-out step fills the house before it founds a run** (`8ef8505`).
- **Held-out passes run side by side** (`3a93668`), and the baseline beside generation 0, so a run takes about three
  hours instead of four and a half. Nothing in a pass depends on another.
- Run-3 plays the same jobs (`jobs/run-2`), so the fixes are the only difference. The fixes came from run-2's memos,
  held-out ones included; none names a job, and every population and the baseline get them alike.

## Checks

- **Replay:** `npm run replay` recomputed run-2 from the topics and the mirror node: 231 jobs (63 training, 168
  test), everything matches, all 231 rule commitments kept. Its only findings are notes on the 12 periodic births the
  engine skipped when a birth prompt was cut off.
- **Balances:** at the start and the end of training, every mind's balance on Hedera equalled the ledger (12 minds,
  then 19).
- **Spend:** $6.32 of model calls in all: $1.35 generation 0, $1.57 training, $2.94 final population (19 minds wake
  more often than 12), $0.46 baseline.
- **ENS:** after training, `ens:check --run run-2 --repair --send` set up `run-2.catallaxy.eth` with its own subname
  registry and wrote all 149 names from the lineage topic, each registered to its mind's own address (the alias of its
  Hedera account). The read-only check afterwards: 149 minds agree with the run's file, and the topic check passed.
- **ERC-8004:** the 19 survivors have identities in the registry on Hedera testnet, agents 291–309, each owned by its
  mind's address. Their names carry the ENSIP-25 record that points back at the entry; read through ENS's Universal
  Resolver for m100 (agent 291) and m149 (agent 309).
