# Run-3: the fixes worked, and the final population fell again

Sat Dec 5, 8:43–10:49 AM IST, on Hedera testnet. `scripts/run-all.sh run-3 --jobs jobs/run-2` played the order of a
run (README) on the same jobs as run-2, with the held-out passes and the baseline side by side: held-out generation 0
beside the baseline, training, held-out final population, reveal, replay, publish. The minds were Claude Haiku 5.5
through OpenRouter, with Anthropic as the only provider, and the economy kept the paper's parameters
(`PAPER_RESEARCH_CONFIG`). The log is `runs/run-3.log` with side logs in `runs/run-3.logs/` (not committed, like every
run folder); the dashboard's copy is `web/public/data/run-3/`.

**Code.** Tag `run-3-start` (`3a93668`), played from its own checkout so that work on `main` could go on. It has the
fixes listed at the end of `run-2.md`: the memo's text before its decision, the larger caps, the note that a simulated
trade counts, and the side-by-side passes.

**Jobs.** `jobs/run-2`, unchanged: 63 training and 28 held-out jobs, 9 and 4 of each of the seven families. Every
held-out job was played three times by each population and by the baseline.

## Result

| Evaluation | Mean of 3 passes | Lowest pass | Highest pass | Model spend |
|---|---:|---:|---:|---:|
| Generation 0 (the 12 founders) | 0.514 | 0.432 | 0.562 | $1.28 |
| Final population (24 minds, after 63 training jobs) | 0.274 | 0.254 | 0.292 | $1.65 |
| One agent with every tool | 0.667 | 0.605 | 0.705 | $0.47 |

| Family | Generation 0 | Final population | One agent |
|---|---:|---:|---:|
| A vetting | 0.567 | 0.358 | 0.429 |
| B execution | 0.717 | 0.000 | 0.958 |
| C placing cash | 0.000 | 0.382 | 0.723 |
| D position review | 0.700 | 0.450 | 0.839 |
| E depth question | 0.417 | 0.000 | 0.250 |
| F guarded move | 0.725 | 0.350 | 0.650 |
| G liquidity | 0.475 | 0.381 | 0.817 |

Job by job, with a 95% interval from 10,000 resamples of the 28 jobs: final − generation 0 is −0.240 (−0.390 to
−0.085; 8 jobs better, 17 worse, 3 the same). This time the test can see the difference: the final population did
worse than the founders. The single agent was ahead of both (generation 0 − one agent −0.152, −0.300 to −0.022; final
− one agent −0.392, −0.529 to −0.257).

On the same jobs as run-2, the fixes raised generation 0 from 0.395 to 0.514 and the single agent from 0.497 to
0.667. The final population fell from 0.371 to 0.274.

## Training

| Jobs | Mean score | Mean of the jobs that stood | Void | Deaths | Births |
|---|---:|---:|---:|---:|---:|
| 1–10 | 0.410 | 0.586 | 3 | 4 | 10 |
| 11–20 | 0.571 | 0.713 | 2 | 15 | 18 |
| 21–30 | 0.345 | 0.650 | 5 | 24 | 27 |
| 31–40 | 0.611 | 0.872 | 3 | 20 | 20 |
| 41–50 | 0.482 | 0.803 | 4 | 20 | 20 |
| 51–60 | 0.157 | 0.522 | 7 | 34 | 34 |
| 61–63 | 0.067 | – | 3 | 10 | 10 |

The training mean was 0.412 (run-2: 0.34). 27 of the 63 jobs were voided by a bankruptcy. The jobs that stood scored
0.59–0.87 until job 50. Then the economy came apart: of jobs 51–63, 10 were void, with 44 deaths and 44 births, and
none of the last three stood.

151 minds lived; 24 were alive at the end. The other 127 went bankrupt, 29 in a job and 98 when they could not pay
rent. The 139 births were 42 refills of a role whose last mind had died, 75 births after a bankruptcy and 22 periodic
births.

## Why the final population fell

### The newest minds hold the highest bids

Under the paper's bid rule (`max_plus_eps`, `src/engine/auction.ts`), a mind gets its bid the first time it is
eligible: the highest bid among the eligible veterans plus ε, kept for life. So every newcomer outbids the minds
present, and bids only rise. In training, money keeps this in check: a newcomer that wins and does badly pays for it and
goes bankrupt. In the held-out passes nobody is paid, born or removed, so nothing does: the newest minds win every
auction they enter.

Run-3's last 13 training jobs replaced most of the population. Of the 10 reporters alive at the end, 9 were born after
training job 57 or later, and 7 of the 10 never acted in training. Their bids are the population's highest: 0.32–0.35
HBAR, against 0.29 for the calc mind. In the final passes six of them filed all 68 memos (m130 32, m134 23, m128 6,
m127 3, m135 3, m126 1), and none of the six had filed a memo in training. Generation 0's memos were filed by the two
founder reporters, m12 and m11.

- **E, the depth question, scored 0.** 10 of the 12 final passes ended with a memo. Every one answered 0 units, and
  no calculation had been made. The calc mind, m100, loses any auction a reporter enters.

### The only trader was born after the last training job

- **B, execution, scored 0.** All 12 final passes ran out of steps without a memo. The swap role's only survivor, m149,
  was a refill born after job 63. It never bid in training. In test mode a mind with no bid bids zero (as in the
  paper's released code, `frozenBids`), so it cannot win while any veteran is awake. It woke on 78 of the 84 steps it
  was asked and won none. The reporters tried to file anyway: 27 memos were refused for rejecting an execution job and
  18 because no swap had been made.

Run-1 and run-2 ended the same way, with a single late reporter (m106, then m100) deciding every held-out memo. So a
held-out test of the final population measures the last wave of newcomers more than what the economy learned.

### The founders' reporters stalled on C

Generation 0 scored 0 on family C. In 11 of its 12 passes nobody woke after the yields analyst (and the calc mind,
where it acted): the founder reporters chose to act once in 78 askings, even on the jobs where the yields analyst had
already shown everything the brief asks about. The wake log keeps only yes or no, so the reason is not recorded. The
final population's late reporters did file on C (0.382).

## What a next run could change

None of these is made. Each departs from the paper's mechanism and would be named as a change:

- Give a mind with no bid the entry bid in test mode, as in training, so that a late refill like m149 can act.
- End training with a few jobs without births, so that every mind tested has been paid or penalised at least once.
- Refill a role from a mind of that role that already has a bid.

## Checks

- **Replay:** `npm run replay` recomputed run-3 from the topics and the mirror node: 231 jobs (63 training, 168
  test), everything matches, all 231 rule commitments kept.
- **Balances:** at the start and the end of training, every mind's balance on Hedera equalled the ledger (12 minds,
  then 24).
- **Spend:** $5.25 of model calls in all: $1.28 generation 0, $1.85 training ($0.14 of it births), $1.65 final
  population, $0.47 baseline.
- **ENS:** the 151 minds were named under `run-3.catallaxy.eth` after the run. They have no ERC-8004 identities.
