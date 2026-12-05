# Run-5: the bid rule of the paper's code

Sun Dec 6, 12:04–2:39 AM IST, on Hedera testnet. `BID_SCHEME=fixed scripts/run-all.sh run-5 --jobs jobs/run-2` played
the order of a run (README) on the same jobs as runs 2, 3 and 4. The minds were Claude Haiku 5.5 through OpenRouter,
with Anthropic as the only provider. The log is `runs/run-5.log` with side logs in `runs/run-5.logs/` (not committed,
like every run folder); the dashboard's copy is `web/public/data/run-5/`.

**The question.** In four runs the trained population never beat its founders, and the notes of runs 3 and 4 put the
cause in the bid rule of the paper's text: a newcomer takes the highest bid present plus ε and keeps it for life, so
the newest minds win every auction, and a held-out pass, where nobody goes bankrupt, measures the last newcomers. The
paper's released research configuration uses another rule: a newcomer bids the base bid plus ε once, and after that
the base bid like every other mind. The engine had both rules from the start (`bidScheme` in
`src/engine/config.ts`), and `npm run simulate` had compared them on stand-in minds only. Run-5 plays the second rule
with real minds.

**Code.** Tag `run-5-start` (`7746eae`), played from its own checkout. Between the tags `run-4-start` and
`run-5-start` the files a run loads (`src/`, `prompts/`, `jobs/`, `scripts/`, `package.json`) differ by that one
commit, which lets a run take its bid rule from `BID_SCHEME`. Prompts, jobs, tools, checker and every other economy
parameter are run-4's. The rule is in the run's founding message, so a replay plays the run by the rule it was
founded with, and the dashboard prints it.

**Jobs.** `jobs/run-2`, unchanged: 63 training and 28 held-out jobs, 9 and 4 of each of the seven families. Every
held-out job was played three times by each population and by the baseline.

## Result

| Evaluation | Mean of 3 passes | Lowest pass | Highest pass | Model spend |
|---|---:|---:|---:|---:|
| Generation 0 (the 12 founders) | 0.447 | 0.384 | 0.489 | $1.75 |
| Final population (24 minds, after 63 training jobs) | 0.487 | 0.432 | 0.566 | $3.96 |
| One agent with every tool | 0.685 | 0.667 | 0.695 | $0.45 |

| Family | Generation 0 | Final population | One agent |
|---|---:|---:|---:|
| A vetting | 0.544 | 0.667 | 0.597 |
| B execution | 0.750 | 0.492 | 0.958 |
| C placing cash | 0.198 | 0.582 | 0.770 |
| D position review | 0.354 | 0.492 | 0.925 |
| E depth question | 0.167 | 0.167 | 0.333 |
| F guarded move | 0.633 | 0.592 | 0.492 |
| G liquidity | 0.483 | 0.417 | 0.717 |

Job by job, with a 95% interval from 10,000 resamples of the 28 jobs: final − generation 0 is +0.040 (−0.129 to
+0.204; 17 jobs better, 10 worse, 1 the same). It is the first run in which the trained population ended above its
founders, and the interval includes zero: this test cannot tell the gain from no change. The single agent stayed ahead
of both (final − one agent −0.198, −0.324 to −0.074; generation 0 − one agent −0.237, −0.396 to −0.082).

**Against run-4, the same jobs by the other rule** (the same resampling over the 28 jobs' means, computed for these
notes): the final population scored 0.487 against 0.334, a difference of +0.152 (+0.050 to +0.256). The founders,
twelve minds with the same roles and prompts in both runs, scored 0.447 against 0.398 (+0.049, −0.076 to +0.173), and
the single agent 0.685 against 0.671 (+0.014, −0.065 to +0.099). So the difference between the two trained populations is
larger than the difference between two plays of the same founders or of the same agent.

## Training

| Jobs | Mean score | Mean of the jobs that stood | Void | Deaths | Births |
|---|---:|---:|---:|---:|---:|
| 1–10 | 0.597 | 0.597 | 0 | 1 | 7 |
| 11–20 | 0.643 | 0.715 | 1 | 9 | 15 |
| 21–30 | 0.404 | 0.760 | 5 | 26 | 26 |
| 31–40 | 0.570 | 0.950 | 4 | 17 | 17 |
| 41–50 | 0.619 | 0.805 | 3 | 18 | 18 |
| 51–60 | 0.613 | 0.767 | 2 | 22 | 22 |
| 61–63 | 0.267 | 0.400 | 1 | 9 | 9 |

Counted from the two runs' training records (`runs/<run>/train/`):

| In training | Run-4, the text's rule | Run-5, the code's rule |
|---|---:|---:|
| Mean score | 0.487 | 0.560 |
| Void jobs | 18 | 16 |
| Deaths | 126 | 102 |
| Births | 138 | 114 |
| Steps with a bid | 376 | 388 |
| Steps won by the youngest of several bidders | 224 (60%) | 133 (34%) |
| Steps at which one mind held the highest bid alone | 266 (71%) | 86 (22%) |
| Highest bid | 0.35 HBAR | 0.11 HBAR |
| Memos filed | 47, by 29 reporters | 51, by 32 reporters |
| Reporters alive at the end | 2 | 7 |
| …of them with a memo filed in training | 1 | 6 |

This is what the earlier notes expected of the rule. Bids no longer climb with every birth (the highest bid of the run
was 0.11 HBAR against 0.35), a newcomer wins its first step and then competes on equal terms, and most steps are
decided between minds that bid the same (the tie-break is a hash of the job, the step and the mind). Fewer minds went
bankrupt, and the reporters that reached the end had been tried: six of the seven had filed a memo in training.

## The held-out passes

| How a pass ended (84 passes each) | Run-4 founders | Run-4 final | Run-5 founders | Run-5 final |
|---|---:|---:|---:|---:|
| A memo was filed | 53 | 59 | 51 | 67 |
| Nobody woke up | 22 | 13 | 24 | 1 |
| Out of steps | 9 | 12 | 9 | 16 |

- **The stall is gone in the final population.** Run-4's notes traced "nobody woke up" to the reporters' reading of
  their prompt. The prompt is unchanged, and run-5's founders stalled as often as run-4's (24 of 84 passes). The final
  population stalled once.
- **Seven reporters shared the final memos** (15, 11, 11, 11, 7, 6 and 6 of the 67). Six of them had filed in
  training and wrote 61 of the 67. In runs 1 to 4 the final memos came from one or two reporters, or, in run-3, from
  reporters that had never filed.
- **Execution fell** (B: 0.750 to 0.492): 6 of the final population's 12 execution passes ran out of steps, against 2
  of the founders'. The depth question (E) stayed at 0.167 in both populations and 0.333 for the single agent.

## Where one agent is ahead

One agent with every tool scored higher than the desk in every run. A held-out pass ends in one of three ways: a
memo is filed, nobody bids for the next step, or the eight steps run out. A pass that ends without a memo has no
answer and scores 0. Counted from the records (`end` in each held-out record; the agent's figure is its mean of three
passes on the same jobs, weighted by the desk's passes), the gap splits into the passes with no answer and the
passes with one:

| Population | Gap to one agent | Passes with no answer | …their share of the gap | Desk, where it answered | One agent on those jobs |
|---|---:|---:|---:|---:|---:|
| Run-1 founders | 0.106 | 10 of 75 | 0.033 | 0.450 | 0.534 |
| Run-2 founders | 0.102 | 21 of 84 | 0.091 | 0.527 | 0.542 |
| Run-3 founders | 0.152 | 19 of 84 | 0.112 | 0.665 | 0.716 |
| Run-4 founders | 0.273 | 31 of 84 | 0.240 | 0.630 | 0.683 |
| Run-5 founders | 0.237 | 33 of 84 | 0.248 | 0.736 | 0.719 |
| Run-1 trained | 0.289 | 0 of 75 | 0.000 | 0.207 | 0.496 |
| Run-2 trained | 0.126 | 19 of 84 | 0.105 | 0.479 | 0.506 |
| Run-3 trained | 0.392 | 15 of 84 | 0.149 | 0.334 | 0.630 |
| Run-4 trained | 0.336 | 25 of 84 | 0.208 | 0.476 | 0.658 |
| Run-5 trained | 0.198 | 17 of 84 | 0.115 | 0.610 | 0.714 |

- **The founders' answers are about as good as the single agent's.** On the jobs of runs 2 to 5, where the twelve
  founders filed a memo it scored within 0.06 of the agent's score on the same jobs (in run-5 a little above it).
  Their gap is the passes they never finish: between 19 and 33 of 84.
- **The trained populations lost on both counts** in runs 1, 3 and 4, where barely tested newcomers filed the memos.
  In run-5, 0.115 of the 0.198 is the 17 passes with no answer (16 of them out of steps) and 0.083 is lower scores
  on the 67 answered.
- **What this does not show:** a pass and a job are not the same thing, and the passes a population finishes are not
  a random sample of its jobs. Comparing with the agent on the same jobs removes how hard the jobs are; it does not
  remove the chance that a desk finishes the passes that happened to go well.
- **So, on these jobs, one agent is the better tool for a single owner:** it has no hand-off to miss, and its 84
  passes cost $0.45 of model calls against the final population's $3.96. The desk is not built to beat it on score.
  What it adds is in how the work is held: every mind has one tool and its own Hedera account, bids for each step,
  pays the mind that set it up, is paid by the score and is removed when its money runs out, and nobody writes the
  order of the work. Matching the agent's score starts with finishing: the bid rule of this run ended the stalls
  (24 passes to 1), and the step limit is the next thing to test.

## What this run does and does not show

- It shows that with real minds on these jobs the population trained by the code's rule did better than the
  population trained by the text's rule, by more than two plays of the same founders differ.
- It does not show that training helps. The gain over the founders is +0.040 with an interval from −0.129 to +0.204,
  and it is one run. A second run by each rule would be needed before calling the direction settled.
- One agent with every tool is still ahead of the trained population by 0.198 (the section above splits it).
- The comparison with run-4 is between two runs. The intervals are over the 28 jobs; they do not measure how much two
  runs by the same rule differ from each other.

## Checks

- **Replay:** `npm run replay` recomputed run-5 from the topics and the mirror node, by the rule in its founding
  message: 231 jobs (63 training, 168 test), everything matches. All 168 held-out rules were revealed on the jobs
  topic before the replay. Runs 1 to 4 were replayed again the same night (210, 231, 231 and 231 jobs, everything
  matches) to write each run's `replay.json`, from which publishing takes the bid rule.
- **Balances:** at the start and the end of training, every mind's balance on Hedera equalled the ledger (12 minds,
  then 24).
- **Spend:** $8.85 of model calls in all: $1.75 generation 0, $2.68 training, $3.96 final population, $0.45 baseline.
- **Wake-ups:** 15 wake-ups were cut off at the 256-token cap and counted as no (1 in generation 0, 6 in training,
  8 in the final population's passes).
- **Published:** `publish:traces` attached the thoughts to all 231 job files in `web/public/data/run-5/`.
- **Not done:** ENS names and ERC-8004 identities for run-5's minds wait for the student's go-ahead.
