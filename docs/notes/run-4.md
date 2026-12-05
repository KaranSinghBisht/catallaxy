# Run-4: what the minds thought, and why the desk stalls

Sat Dec 5, 12:42–3:19 PM IST, on Hedera testnet. `scripts/run-all.sh run-4 --jobs jobs/run-2` played the order of a
run (README) on the same jobs as run-2 and run-3, with the held-out passes and the baseline side by side: held-out
generation 0 beside the baseline, training, held-out final population, reveal, replay, publish. The minds were Claude
Haiku 5.5 through OpenRouter, with Anthropic as the only provider, and the economy kept the paper's parameters
(`PAPER_RESEARCH_CONFIG`). The log is `runs/run-4.log` with side logs in `runs/run-4.logs/` (not committed, like every
run folder); the dashboard's copy is `web/public/data/run-4/`.

**Code.** Tag `run-4-start` (`f2bd690`), played from its own checkout. The one change from run-3 is the wake-up: the
`decide` tool now asks for `{thought, act}`, a one-line thought on what the job needs and whether the mind's tool
provides it, written before the yes or no (`prompts/wake.md`, `src/model/thought.ts`). The engine sees only the answer;
the thought goes to the run's `calls.jsonl`, and publishing attaches it to the job files. Every one of the run's 27,273
wake-up records has a thought; 4,887 were longer than 200 characters and are stored cut with "…", as quoted below.

**Jobs.** `jobs/run-2`, unchanged: 63 training and 28 held-out jobs, 9 and 4 of each of the seven families. Every
held-out job was played three times by each population and by the baseline.

## Result

| Evaluation | Mean of 3 passes | Lowest pass | Highest pass | Model spend |
|---|---:|---:|---:|---:|
| Generation 0 (the 12 founders) | 0.398 | 0.258 | 0.476 | $1.76 |
| Final population (24 minds, after 63 training jobs) | 0.334 | 0.294 | 0.400 | $3.76 |
| One agent with every tool | 0.671 | 0.631 | 0.695 | $0.46 |

| Family | Generation 0 | Final population | One agent |
|---|---:|---:|---:|
| A vetting | 0.278 | 0.250 | 0.461 |
| B execution | 0.583 | 0.525 | 0.967 |
| C placing cash | 0.199 | 0.413 | 0.883 |
| D position review | 0.482 | 0.275 | 0.850 |
| E depth question | 0.167 | 0.000 | 0.250 |
| F guarded move | 0.808 | 0.564 | 0.633 |
| G liquidity | 0.267 | 0.314 | 0.650 |

Job by job, with a 95% interval from 10,000 resamples of the 28 jobs: final − generation 0 is −0.063 (−0.234 to
+0.106; 10 jobs better, 14 worse, 4 the same), so training made no difference that this test can see. The single agent
was ahead of both (generation 0 − one agent −0.273, −0.414 to −0.127; final − one agent −0.336, −0.467 to −0.210).

Against run-3 on the same jobs (the same resampling over the 28 jobs' means, computed for these notes): generation 0
fell from 0.514 to 0.398 (−0.117, −0.245 to +0.007), the final population rose from 0.274 to 0.334 (+0.060, −0.072 to
+0.196), and the single agent, which has no wake-ups, stayed where it was (0.667 to 0.671, +0.004, −0.091 to +0.104).
Why generation 0 fell is in "Asking for the thought changed the answer" below.

## Training

| Jobs | Mean score | Mean of the jobs that stood | Void | Deaths | Births |
|---|---:|---:|---:|---:|---:|
| 1–10 | 0.600 | 0.667 | 1 | 3 | 10 |
| 11–20 | 0.507 | 0.633 | 2 | 12 | 17 |
| 21–30 | 0.343 | 0.647 | 5 | 31 | 31 |
| 31–40 | 0.550 | 0.786 | 3 | 21 | 21 |
| 41–50 | 0.527 | 0.658 | 2 | 18 | 18 |
| 51–60 | 0.460 | 0.767 | 4 | 32 | 32 |
| 61–63 | 0.267 | 0.400 | 1 | 9 | 9 |

The training mean was 0.487 (run-3: 0.412, run-2: 0.34), and 18 of the 63 jobs were voided by a bankruptcy (run-3:
27). The jobs that stood scored 0.63–0.79 until job 60. Training's last 13 jobs again replaced much of the population:
41 deaths and 41 births, 5 jobs void, and nobody acted at all on the last one (t63). By family, training scored lowest
on C (0.156) and E (0.222) and highest on F (0.778).

150 minds lived; 24 were alive at the end. The other 126 went bankrupt, 28 in a job and 98 when they could not pay
rent. The 138 births were 43 refills of a role whose last mind had died, 77 births after a bankruptcy and 18 periodic
births: 85 amendments and 53 mutations, one birth prompt each, none cut off.

## What the thoughts show

### The reporters wait for a last step that a stalled job never reaches

The reporter's role prompt says: "You are the only member who can end it, and on the last step only you can act"
(`prompts/roles/reporter.md`, unchanged since the model layer was written, so the same in runs 1–3). The engine does
reserve step 8 for the reporters, entering them without asking. But a step at which no mind wakes ends the job at once
(`nobody_awake`), and step 8 is reached only if some mind acted at each of steps 1–7.

The thoughts show the reporters reading the sentence as "only on the last step". Of the founder reporters' 893 refusals
in generation 0, 322 tie the memo to the last step ("the memo must come last", "step 6 of 8", "only usable on the last
step"); so do 415 of the final population's 1,003 and 767 of the 2,237 in training. Generation 0 had 22 passes that
ended with nobody awake; in 16 of them a reporter, at the step where everyone declined, gave the last step as its
reason. In the final population it was 7 of 13.

Eight founder thoughts, in seven passes, state the memo's decision and still wait for the last step (found by a pattern
search and read one by one); five of those passes then ended with nobody awake and scored 0. Two of them:

> Pool holds about 187.5 HBAR, below the 250 HBAR floor, and the pause key exists; the job fails. Reporter must file a
> reject memo at the end, but it is not the final step yet (step 4 of 8), so waiting… (m11, h08 pass 1, step 4)

> Evidence shows an 18.64% price drop since purchase, well under the 60% exit threshold, so the verdict is keep. The
> reporter tool files the memo and ends the job; it is only usable on the last step (s… (m11, h05 pass 1, step 5)

That the prompt's sentence causes this is our reading: the thoughts paraphrase it, but no run has tested another
wording.

### Asking for the thought changed the answer

Run-4 differs from run-3 only in the wake-up's thought, and the founders' prompts and jobs are the same. Yet the founder
reporters said yes 92 times in 985 askings, against 220 in 926 in run-3, and less often at every step (step 4: 5 of 156
against 33 of 140; step 7: 42 of 78 against 53 of 64). Generation 0's passes that ended with nobody awake rose from 12
to 22 of 84, its memos fell from 65 to 53, and its mean fell from 0.514 to 0.398. Among the other roles, feed (65/493
against 114/463) and yields (75/493 against 149/463) also said yes about half as often; depth, history and calc changed
little, and powers said yes more often (238/492 against 195/463). A likely reading: writing the reason first lets the
reporter talk itself into waiting, as above. This compares two runs; it is not a controlled test, and the score
difference alone does not exclude zero. Run-4's generation 0 is close to run-2's (0.395).

### Family C stalls for two different reasons

In run-3 family C scored 0 for the founders, and the wake log kept only yes or no. Run-4's founders scored 0.199 on C
and left 7 of 12 passes without a memo, and the thoughts name two reasons, one per pair of jobs:

- **h07 and h11 ask that no pool hold a token with a freeze key.** 63 of the founder reporters' 71 refusals on them
  mention freeze checks; the powers tool checks one token per call, and the reporters wait for every pool's token:
  "Freeze-key checks so far cover only USDC (has freeze key, excluded) and WHBAR (no freeze key). Other pools' tokens
  are unchecked, and the memo is final, so the reporter should wait." (m11, h07 pass 3, step 5)
- **h15 and h23 have no freeze condition.** None of the 54 refusals on them mentions freezing; 29 tie the memo to the
  last step: "…my reporter tool ends the job and is only usable on the last step, so I should wait." (m12, h23 pass 2,
  step 5). Five of these six passes ended with nobody awake.

The final population shows the split cleanly: on h07 and h11 all six passes ended with nobody awake; on h15 and h23
five of six filed a memo, each scoring 0.99–1.00, which makes up all of its 0.413 on C. Run-3's reporters had the same
prompts, but their reasons were not recorded, so whether they stalled for these reasons is not known.

### Why the newcomers win the final passes: this time, calc minds

Under the paper's bid rule (`max_plus_eps`) a newcomer takes the highest eligible bid plus ε, so the newest minds bid
highest. Run-4's final reporter was not one of them. All 59 final memos came from m125, a refill born after training job
57, which had filed two memos in training (t58 and t59, both 0.80). Its bid is 0.11 HBAR, the base bid plus ε; no mind
with a bid bids less (the powers mind m136 bids the same).

The highest bids were the calc minds born after job 57: m130–m133 at 0.34 HBAR (only the swap mind, m129, bids more,
0.35). After job 57, m109, a calc mind, was the richest mind alive (0.71 HBAR), and four of the ten births that
followed were mutations of it (m130, m131, m133 and m134, which later died). m109's strategy, which m133 carries word
for word and m130 and m131 nearly so, says: "Act on every derived figure the brief's tests depend on, even when another
step already reports a ratio; recompute it yourself from raw record values. Silence is not a finding." Their thoughts
follow it:

> The job still needs the fee check and supply-concentration figures from raw record values; my calculator can
> recompute them, and E5 is a fee threshold I can re-verify. (m131, h26 pass 3, step 6)

The seven calc minds said yes to 1,403 of 3,871 askings in the final passes and won 300 of their 599 steps. m133, which
never won an auction in training, won 96, more than any other mind; m130–m133 together won 283, against 7 wins between
them in training. 77 of the 300 calculations multiply by a literal zero (37 of 64 on E, 25 of 55 on D), and the
reporters noticed: 34 of their thoughts, in 12 passes, call the evidence broken, for example "the evidence calcs are
multiplied by zero and useless" (m143, h13 pass 2, step 7).

- **E, the depth question, scored 0 again.** Every final E pass was a depth quote, then five or six calculations, then
  the memo on step 8: seven memos, all scored 0, and five refused because they gave no number of units.
- **The reporter was outbid more than it waited.** At steps 1–7, m125 said yes 60 times in 553 askings; it won 14 and
  was outbid 46 times, 39 of them by calc minds. 47 of its 59 memos were filed on step 8 (run-3's final population:
  2 of 69).

So in run-4, as in runs 1–3, the final passes were decided by the minds born in training's last jobs, with the highest
bids; the role was different.

### Minds with no bid cannot act, again

13 of the 24 survivors were born after job 60 and never won an auction, so in test mode they bid zero (as in the
paper's released code, `frozenBids`) and cannot win while any mind with a bid is awake. Every survivor of the history,
holders, liquidity and yields roles is one of them. On D, the history mind m138 woke on 83 of its 84 askings and won
none, though it knew the job was its own:

> The brief needs SHIBR's HBAR price change since Nov 18, 2026 01:51 UTC, a past value my history tool provides; no one
> has filled it yet. (m138, h05 pass 1, step 1)

The first step of all 12 final D passes went instead to the feed mind m127 (bid 0.24), and its action failed all 12
times; on h05 its own thought had expected the failure ("SHIBR is likely not covered by any feed"). D fell from 0.482
to 0.275. B went the other way: this time the swap role's survivor, m129, had a bid, won 39 steps on B, and the family scored
0.525 (run-3: 0.000; six final memos were refused for rejecting an execution job).

## Across four runs

The trained population has never beaten the founders (final − generation 0: −0.183, −0.024, −0.240, −0.063), and one
agent with every tool has scored above both in every run. Run-4 refines why. The final passes are taken over by the
minds born last, with the highest bids, whatever their role: in runs 1–3 reporters, in run-4 calc minds copied from the
richest mind. Late refills with no bid sit out. And the reporters' reading of their own prompt stalls jobs in both
populations: 22 of the founders' 84 passes in run-4 ended with nobody awake, 16 of them with a reporter waiting for the
last step.

## What a next run could change

None of these is made. The first is a change to a prompt; the others depart from the paper's mechanism and would be
named as changes:

- Tell the reporter that it may file at any step and that a step where nobody acts ends the job.
- Give a mind with no bid the entry bid in test mode, as in training, so that a late refill like m138 can act.
- End training with a few jobs without births, so that every mind tested has been paid or penalised at least once.
- Refill a role from a mind of that role that already has a bid.

A run that keeps the thought keeps its effect on behaviour; generation 0 is measured in the same run, so the comparison
within a run stays fair.

## Checks

- **Replay:** `npm run replay` recomputed run-4 from the topics and the mirror node: 231 jobs (63 training, 168
  test), everything matches, all 231 rule commitments kept.
- **Balances:** at the start and the end of training, every mind's balance on Hedera equalled the ledger (12 minds,
  then 24).
- **Spend:** $8.50 of model calls in all: $1.76 generation 0, $2.53 training ($0.12 of it births), $3.76 final
  population, $0.46 baseline.
- **Wake-ups:** 4 of the run's wake-ups were cut off at the 256-token cap and counted as no (3 in generation 0, 1 in
  training).
- **Data source:** three yields lookups in the final population's third pass of h23 failed when DeFiLlama answered 429;
  the pass still filed a memo that scored 0.99.
- **Published:** `publish:traces` attached the thoughts to all 231 job files in `web/public/data/run-4/`.
- **Not done:** ENS names and ERC-8004 identities for run-4's minds wait for the student's go-ahead.
