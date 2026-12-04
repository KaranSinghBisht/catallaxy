# Pilots with the real model

Short runs with real minds (Claude Haiku 5.5 through OpenRouter, Anthropic as the only provider) to check the
pipeline and the jobs before the run that counts. Each is a training run of 10 jobs on Hedera testnet, with the
spend meter's caps on. Pilots are not results: their minds start from generation 0 and learn for ten jobs only.

## Pilot 1: Sat Dec 5, ~1:10 AM IST

`npm run train -- --run pilot --jobs jobs/pilot/train --limit 10`, at commit `ee1cd6b`, on a frozen copy of the
training jobs drafted at ~12:45 AM (families A, B and E). The copy is kept in `jobs/pilot/train`, so the run still
replays after the training jobs were redrafted.

**Result:** 10 jobs in about 8 minutes. Mean score 0.43; 5 jobs passed (score ≥ 0.6); 4 were voided by a
bankruptcy. 7 founders; at the end 11 minds alive and 5 dead. $0.0719 for 372 model calls (320 wake-ups, 39
actions, 9 births). Every mind's balance on the network equalled the ledger.

| Job | Family | Steps | Score | What happened |
|---|---|---|---|---|
| t01 | A | holders → depth → reporter | 0 (void) | Refused for low liquidity, though the pool's 197.7 HBAR met the brief |
| t02 | A | powers → calc → holders → reporter | 0.90 | Right refusal (a pause key), with one finding too many |
| t03 | E | depth ×3 → calc | 0 (void) | A wrong formula, then nobody woke |
| t04 | B | depth → powers → depth → swap → reporter | 1.00 | Bought on V2, the only venue with a pool |
| t05 | A | powers → calc → holders → reporter ×4 | 0.80 | Right approval but no trade; three memos refused for running past 800 characters |
| t06 | E | depth → calc → depth → reporter | 0 | The reporter filed without a number |
| t07 | B | depth → calc → swap → reporter | 1.00 | |
| t08 | A | depth ×2 → reporter | 0.60 | Right refusal for the wrong reason: the fee that broke the brief was never read |
| t09 | B | depth → holders → powers → reporter | 0 (void) | V1 had no pool; nobody asked V2; the desk refused |
| t10 | A | reporter | 0 (void) | The reporter filed at step 1 with no evidence |

**What it changed** (commit `d5690ea`):

- The memo's text limit went from 800 to 1,500 characters. The minds' memos ran 470–870 characters.
- The wake-up reply's token cap went from 64 to 256. 4 of 320 replies were cut off and counted as "no"; every
  other reply used 32 tokens. A cut-off now names what the reply held.
- The depth tool now says a V1 pool is constant-product with a 0.3% fee. Both depth questions failed without it.
- At about $0.007 and 50 seconds a job, training grew from 30 to 60 jobs and the held-out set from 20 to 25.

**What it did not change:** the minds' own mistakes (units, filing early, asking one venue) are what the economy is
meant to learn away. No prompt was tuned for them.

## Pilot 2: Sat Dec 5, ~1:35 AM IST

`npm run train -- --run pilot-2 --limit 10`, at commit `1a6137b`: the first ten of the redrafted training jobs,
which include position reviews (family D) and the fixes from pilot 1.

**Result:** 10 jobs in about 8 minutes. Mean score 0.44; 5 jobs passed; 4 were voided by a bankruptcy. 8 founders;
at the end 14 minds alive and 5 dead. $0.0926 for 501 model calls (448 wake-ups, 42 actions, 11 births). Every
mind's balance on the network equalled the ledger. No memo was refused and no wake-up reply was cut off.

| Job | Family | Steps | Score | What happened |
|---|---|---|---|---|
| t01 | D | holders → history → powers → reporter | 1.00 | Right verdict (keep), with its evidence |
| t02 | A | powers → reporter | 0 (void) | Refused a token that met the brief, after one analyst |
| t03 | A | depth → holders → reporter | 0.60 | Right refusal for the wrong reason: the pause key that broke the brief was never read |
| t04 | B | swap ✗ ×4 → history → depth → reporter | 0 (void) | The swap mind tried four swaps before anyone had quoted the token (minimum outputs `0`, `<UNKNOWN>`, `1`, `1`); the desk refused each |
| t05 | E | depth → calc ✗ → calc → calc → reporter | 1.00 | 1.04% off the exact answer; full marks are within 10% |
| t06 | E | depth → reporter | 0 (void) | The reporter filed without a number |
| t07 | B | history ✗ → depth → calc → powers → holders → reporter | 0 | Treated an order to buy as a vetting job and refused it (one holder has 88.9%) |
| t08 | A | holders → powers → reporter | 0 (void) | Refused a token that met the brief |
| t09 | D | holders → calc → depth → calc → calc → reporter | 0.90 | Right verdict (reduce: selling it all moves the price 5.64%), with one finding too many |
| t10 | A | depth → calc → powers → reporter | 0.88 | Right refusal, with three findings no tool had shown |

The two position reviews scored 1.00 and 0.90, and the history analyst was used in both its jobs.

**What it changed:** the swap tool's description now states the desk's limits, which are enforced in code but were
written nowhere a mind could read them: at most 5 HBAR a swap and never more than the job's budget, and a minimum
output between 98% and 100% of the current quote for the same amount and venue. A minimum output of zero is now
refused as "must be above zero" rather than "is required".

**What it did not change:** filing early (t02, t06, t08), refusing an order to buy (t07) and a date beyond the
history tool's 60 days (t07) are the minds' own mistakes.

## Trials of families C and F: Sat Dec 5, ~2:15–3:05 AM IST

Before families C and F joined the jobs, each was played by the one-agent baseline (`npm run baseline`: one Haiku 5.5
agent holding every tool, the same checker) on trial jobs drafted into scratch folders, one pass each. These are not
runs of the economy, and their jobs are not in `jobs/`. The scripted expert scored 1.00 on every trial job through the
real tools, so the checkers and tools agree with the drafted answers.

| Trial | Jobs | Mean | Spend | What it changed |
|---|---|---:|---:|---|
| C, first | 15 placements | 0.293 | $0.072 | 31 steps were lost to replies holding several tool calls: OpenRouter does not pass `disable_parallel_tool_use`. The baseline now plays the first call, as a mind's reply is read (commit `9a3c12f`) |
| C, second | the same 15 | 0.382 | $0.086 | 15 replies were cut off by the output cap while writing a later call. The baseline now plays the first whole call of a cut-off reply (commit `ae68a83`). Both fixes touch the baseline only and were made on main before run-1's baseline step |
| F, first | 13 guarded moves | 0.215 | $0.045 | In four jobs Haiku made the right move and then filed `reject` where the separate decisions `keep` or `cancel` were expected, and in one it filed `reject` with every condition met. F now uses family A's decisions (approve, reject), and the reporter's description says what they mean for a move |
| F, second | the same 13 | 0.438 | $0.041 | Nothing. Five jobs rejected tokens that met the brief, as family A's pilots did; two filed "should be cancelled" without cancelling (0.8 each: the follow-through needs the cancel); one cancelled a move on a sound token (0) |

What is left in both families is the minds' own judgement (too many freeze-key checks before running out of steps,
placing cash in a pool whose token can be frozen, refusing a sound token), which is what the economy is meant to
improve on.
