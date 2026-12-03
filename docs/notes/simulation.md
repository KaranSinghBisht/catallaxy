# Simulation: do the money rules select for skill?

Run on Fri Dec 4, 2026, before any model call. Reproduce with:

```
npm run simulate -- --jobs 30 --seeds 60 --start even
npm run simulate -- --jobs 60 --seeds 60 --start even
```

## What this is, and is not

The whole engine (auction, payments, rewards, credit check, rollback, rent, births, settlement) runs on
**stand-in minds**: scripted minds with one number, a skill between 0 and 1, and no model behind them
(`src/model/standin.ts`). A stand-in's action is good with probability equal to its skill; a low-skill mind also
speaks up when it is not needed. A mutated child is usually a little better than its parent, and an amended child
is better than its failed source by up to 0.3. The world (`src/sim/world.ts`) scores a job like the desk will: a
wrong decision scores 0; a right one scores 0.6 plus up to 0.2 for findings and 0.2 for not wasting steps.

So the tables below test **the money rules**: given minds of differing skill, do the rules kill the bad ones,
enrich the good ones and raise the team's score on jobs it has not seen? They say **nothing** about how well real
model-backed minds will do the desk's work, or whether real births improve prompts. The pilot answers that.

"Held-out" is the mean score on 30 jobs never used in training, played frozen (no money moves, no bid is set)
by the starting population ("before") and by the trained one ("after"). Every number is a mean over 60 seeds.

## Results

### The real starting line-up: one mind per role and two Reporters, all skill 0.5

Stand-in minds, 30 training jobs, mean of 60 seeds. One mind per role and two Reporters, all skill 0.5.

| Setting | train, first third | train, last third | held-out, before | held-out, after | void jobs | deaths | births | alive at end | roles alive (of 5) | skill, alive | skill, dead | skill, richest | house HBAR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| defaults (the paper's research configuration, trials 1) | 0.35 | 0.55 | 0.33 | 0.63 | 12.60 | 33.10 | 47.10 | 20.00 | 5.00 | 0.83 | 0.69 | 0.84 | -9.71 |
| only Reporter and swap protected (spec, first draft) | 0.36 | 0.36 | 0.33 | 0.35 | 14.62 | 34.80 | 46.33 | 17.53 | 3.75 | 0.84 | 0.70 | 0.84 | -7.58 |
| replay a void job once (trials 2) | 0.53 | 0.71 | 0.33 | 0.66 | 5.03 | 34.72 | 48.17 | 19.45 | 5.00 | 0.81 | 0.70 | 0.79 | -11.02 |
| no rent-free warm-up | 0.38 | 0.55 | 0.33 | 0.63 | 12.70 | 35.52 | 49.42 | 19.90 | 5.00 | 0.87 | 0.71 | 0.88 | -10.35 |
| starting wealth 1.0 | 0.32 | 0.49 | 0.33 | 0.55 | 10.12 | 21.65 | 36.73 | 21.08 | 5.00 | 0.79 | 0.65 | 0.87 | -15.60 |
| rent 0.1 | 0.36 | 0.45 | 0.33 | 0.49 | 13.15 | 22.57 | 37.83 | 21.27 | 5.00 | 0.76 | 0.68 | 0.76 | -11.80 |
| no rent | 0.36 | 0.39 | 0.33 | 0.43 | 12.60 | 15.08 | 31.97 | 22.88 | 5.00 | 0.69 | 0.69 | 0.70 | -17.38 |
| bid rule: fixed | 0.40 | 0.49 | 0.33 | 0.58 | 13.20 | 31.10 | 44.90 | 19.80 | 5.00 | 0.79 | 0.67 | 0.81 | -9.31 |
| bankrupt at zero or below | 0.36 | 0.54 | 0.33 | 0.62 | 12.37 | 33.10 | 47.02 | 19.92 | 5.00 | 0.84 | 0.69 | 0.89 | -9.73 |
| reward to the final actor only | 0.34 | 0.64 | 0.33 | 0.71 | 12.20 | 38.02 | 52.78 | 20.77 | 5.00 | 0.89 | 0.70 | 0.92 | -9.08 |
| no rollback | 0.37 | 0.58 | 0.33 | 0.61 | 0.00 | 37.40 | 51.43 | 20.03 | 5.00 | 0.87 | 0.70 | 0.89 | -10.17 |
| at most 16 minds | 0.35 | 0.57 | 0.33 | 0.63 | 12.22 | 30.68 | 40.63 | 15.95 | 5.00 | 0.82 | 0.68 | 0.85 | -8.74 |
| 1 birth every 3 jobs | 0.38 | 0.63 | 0.33 | 0.65 | 10.65 | 23.53 | 31.18 | 13.65 | 5.00 | 0.81 | 0.66 | 0.83 | -9.17 |
| step limit 12 | 0.36 | 0.53 | 0.34 | 0.65 | 12.65 | 33.10 | 46.95 | 19.85 | 5.00 | 0.84 | 0.69 | 0.84 | -9.82 |

Stand-in minds, 60 training jobs, mean of 60 seeds. One mind per role and two Reporters, all skill 0.5.

| Setting | train, first third | train, last third | held-out, before | held-out, after | void jobs | deaths | births | alive at end | roles alive (of 5) | skill, alive | skill, dead | skill, richest | house HBAR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| defaults (the paper's research configuration, trials 1) | 0.40 | 0.70 | 0.33 | 0.76 | 20.18 | 79.10 | 96.40 | 23.30 | 5.00 | 0.91 | 0.80 | 0.87 | -12.79 |
| only Reporter and swap protected (spec, first draft) | 0.38 | 0.28 | 0.33 | 0.24 | 29.17 | 92.93 | 107.50 | 20.57 | 2.83 | 0.96 | 0.82 | 0.96 | -7.79 |
| replay a void job once (trials 2) | 0.57 | 0.84 | 0.33 | 0.79 | 7.22 | 76.27 | 93.60 | 23.33 | 5.00 | 0.89 | 0.78 | 0.89 | -14.88 |
| no rent-free warm-up | 0.43 | 0.75 | 0.33 | 0.79 | 19.37 | 77.47 | 94.95 | 23.48 | 5.00 | 0.92 | 0.81 | 0.92 | -14.00 |
| starting wealth 1.0 | 0.34 | 0.67 | 0.33 | 0.71 | 16.38 | 52.83 | 70.67 | 23.83 | 5.00 | 0.90 | 0.75 | 0.89 | -20.22 |
| rent 0.1 | 0.39 | 0.56 | 0.33 | 0.62 | 23.35 | 51.80 | 69.67 | 23.87 | 5.00 | 0.83 | 0.75 | 0.78 | -16.31 |
| no rent | 0.37 | 0.41 | 0.33 | 0.48 | 23.15 | 27.60 | 45.60 | 24.00 | 5.00 | 0.70 | 0.74 | 0.77 | -22.81 |
| bid rule: fixed | 0.41 | 0.71 | 0.33 | 0.77 | 20.78 | 72.82 | 90.45 | 23.63 | 5.00 | 0.90 | 0.77 | 0.87 | -13.29 |
| bankrupt at zero or below | 0.41 | 0.69 | 0.33 | 0.79 | 19.75 | 78.45 | 95.70 | 23.25 | 5.00 | 0.91 | 0.80 | 0.88 | -12.83 |
| reward to the final actor only | 0.38 | 0.73 | 0.33 | 0.73 | 19.85 | 94.87 | 112.65 | 23.78 | 5.00 | 0.97 | 0.84 | 0.97 | -11.39 |
| no rollback | 0.43 | 0.74 | 0.33 | 0.82 | 0.00 | 84.45 | 101.60 | 23.15 | 5.00 | 0.93 | 0.81 | 0.91 | -13.96 |
| at most 16 minds | 0.40 | 0.73 | 0.33 | 0.77 | 18.38 | 58.23 | 68.22 | 15.98 | 5.00 | 0.89 | 0.77 | 0.87 | -12.78 |
| 1 birth every 3 jobs | 0.43 | 0.72 | 0.33 | 0.74 | 16.95 | 47.60 | 58.55 | 16.95 | 5.00 | 0.88 | 0.76 | 0.87 | -13.29 |
| step limit 12 | 0.41 | 0.71 | 0.34 | 0.77 | 19.48 | 77.00 | 94.15 | 23.15 | 5.00 | 0.89 | 0.79 | 0.89 | -12.83 |

### A mixed start: a good (0.7) and a bad (0.35) mind per role

Stand-in minds, 30 training jobs, mean of 60 seeds. Two minds per role, skill 0.7 and 0.35.

| Setting | train, first third | train, last third | held-out, before | held-out, after | void jobs | deaths | births | alive at end | roles alive (of 5) | skill, alive | skill, dead | skill, richest | house HBAR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| defaults (the paper's research configuration, trials 1) | 0.43 | 0.56 | 0.40 | 0.62 | 11.57 | 35.42 | 46.32 | 20.90 | 5.00 | 0.81 | 0.69 | 0.82 | -10.35 |
| only Reporter and swap protected (spec, first draft) | 0.43 | 0.51 | 0.40 | 0.51 | 12.05 | 35.85 | 45.85 | 20.00 | 4.32 | 0.81 | 0.69 | 0.82 | -9.72 |
| replay a void job once (trials 2) | 0.60 | 0.74 | 0.40 | 0.63 | 4.32 | 36.47 | 47.08 | 20.62 | 5.00 | 0.83 | 0.70 | 0.86 | -12.28 |
| no rent-free warm-up | 0.42 | 0.61 | 0.40 | 0.64 | 11.35 | 39.00 | 49.90 | 20.90 | 5.00 | 0.85 | 0.71 | 0.83 | -11.33 |
| starting wealth 1.0 | 0.36 | 0.50 | 0.40 | 0.57 | 9.48 | 24.32 | 37.22 | 22.90 | 5.00 | 0.78 | 0.64 | 0.82 | -16.90 |
| rent 0.1 | 0.43 | 0.46 | 0.40 | 0.54 | 11.92 | 23.33 | 36.15 | 22.82 | 5.00 | 0.75 | 0.66 | 0.77 | -12.78 |
| no rent | 0.43 | 0.43 | 0.40 | 0.44 | 11.27 | 12.95 | 26.78 | 23.83 | 5.00 | 0.68 | 0.69 | 0.77 | -20.08 |
| bid rule: fixed | 0.47 | 0.61 | 0.40 | 0.62 | 10.43 | 30.13 | 41.63 | 21.50 | 5.00 | 0.82 | 0.68 | 0.84 | -10.74 |
| bankrupt at zero or below | 0.42 | 0.55 | 0.40 | 0.61 | 11.60 | 35.58 | 46.57 | 20.98 | 5.00 | 0.81 | 0.69 | 0.83 | -10.14 |
| reward to the final actor only | 0.42 | 0.62 | 0.40 | 0.68 | 11.33 | 41.75 | 54.07 | 22.32 | 5.00 | 0.90 | 0.72 | 0.93 | -9.30 |
| no rollback | 0.42 | 0.56 | 0.40 | 0.63 | 0.00 | 40.73 | 51.18 | 20.45 | 5.00 | 0.86 | 0.69 | 0.86 | -10.09 |
| at most 16 minds | 0.43 | 0.61 | 0.40 | 0.65 | 10.68 | 30.52 | 36.33 | 15.82 | 5.00 | 0.81 | 0.68 | 0.84 | -9.60 |
| 1 birth every 3 jobs | 0.42 | 0.60 | 0.40 | 0.64 | 9.90 | 27.00 | 31.97 | 14.97 | 5.00 | 0.82 | 0.67 | 0.84 | -9.25 |
| step limit 12 | 0.45 | 0.61 | 0.44 | 0.68 | 10.37 | 33.62 | 44.88 | 21.27 | 5.00 | 0.83 | 0.69 | 0.86 | -10.42 |

Stand-in minds, 60 training jobs, mean of 60 seeds. Two minds per role, skill 0.7 and 0.35.

| Setting | train, first third | train, last third | held-out, before | held-out, after | void jobs | deaths | births | alive at end | roles alive (of 5) | skill, alive | skill, dead | skill, richest | house HBAR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| defaults (the paper's research configuration, trials 1) | 0.46 | 0.69 | 0.40 | 0.77 | 19.68 | 83.70 | 96.90 | 23.20 | 5.00 | 0.90 | 0.78 | 0.87 | -12.75 |
| only Reporter and swap protected (spec, first draft) | 0.46 | 0.43 | 0.40 | 0.43 | 23.80 | 91.42 | 103.00 | 21.58 | 3.63 | 0.93 | 0.80 | 0.91 | -9.71 |
| replay a void job once (trials 2) | 0.63 | 0.85 | 0.40 | 0.79 | 6.28 | 78.48 | 92.03 | 23.55 | 5.00 | 0.88 | 0.79 | 0.84 | -15.18 |
| no rent-free warm-up | 0.48 | 0.72 | 0.40 | 0.78 | 18.50 | 84.03 | 97.32 | 23.28 | 5.00 | 0.91 | 0.80 | 0.88 | -13.50 |
| starting wealth 1.0 | 0.38 | 0.62 | 0.40 | 0.68 | 16.63 | 58.27 | 71.98 | 23.72 | 5.00 | 0.89 | 0.74 | 0.88 | -19.28 |
| rent 0.1 | 0.44 | 0.64 | 0.40 | 0.66 | 20.33 | 51.40 | 65.28 | 23.88 | 5.00 | 0.84 | 0.73 | 0.78 | -18.57 |
| no rent | 0.44 | 0.47 | 0.40 | 0.51 | 19.65 | 22.77 | 36.77 | 24.00 | 5.00 | 0.69 | 0.73 | 0.77 | -25.60 |
| bid rule: fixed | 0.49 | 0.73 | 0.40 | 0.79 | 17.78 | 72.67 | 86.15 | 23.48 | 5.00 | 0.90 | 0.79 | 0.87 | -13.73 |
| bankrupt at zero or below | 0.46 | 0.72 | 0.40 | 0.77 | 18.75 | 83.28 | 96.43 | 23.15 | 5.00 | 0.91 | 0.78 | 0.90 | -13.39 |
| reward to the final actor only | 0.45 | 0.75 | 0.40 | 0.75 | 19.05 | 100.80 | 114.50 | 23.70 | 5.00 | 0.97 | 0.84 | 0.97 | -11.28 |
| no rollback | 0.46 | 0.74 | 0.40 | 0.80 | 0.00 | 89.17 | 102.42 | 23.25 | 5.00 | 0.94 | 0.80 | 0.92 | -13.21 |
| at most 16 minds | 0.47 | 0.69 | 0.40 | 0.77 | 17.42 | 59.68 | 65.65 | 15.97 | 5.00 | 0.88 | 0.76 | 0.86 | -11.85 |
| 1 birth every 3 jobs | 0.48 | 0.70 | 0.40 | 0.74 | 16.45 | 53.98 | 60.85 | 16.87 | 5.00 | 0.88 | 0.76 | 0.80 | -12.97 |
| step limit 12 | 0.48 | 0.73 | 0.44 | 0.77 | 17.30 | 79.10 | 92.75 | 23.65 | 5.00 | 0.89 | 0.80 | 0.85 | -13.29 |

## What we take from it

1. **The paper's rules work as stated.** With its research configuration the held-out score goes from 0.33 to 0.63
   in 30 jobs and to 0.76 in 60, and the mean skill of the living minds from 0.5 to 0.83 and then 0.91.
2. **Every starting role must be kept alive.** The spec's first draft protected only the Reporter and `swap` and
   let other roles die out. That fails: children inherit their parent's role, so the richest lineage crowds out the
   rest, a role the jobs need disappears (2.8 of 5 roles left after 60 jobs) and the held-out score falls *below*
   where it started (0.24) while individual skill keeps rising (0.96). The paper's code re-creates any starting
   role that dies out. **We now do the same**; the spec is corrected.
3. **Rent does the selecting.** Without rent the held-out score barely moves (0.33 → 0.43 in 30 jobs). Halving it
   to 0.1 gives up about half the gain. We keep 0.2 every 3 jobs.
4. **Starting wealth 0.5 beats 1.0** (0.63 against 0.55 after 30 jobs): a richer newborn survives more failures
   before the rules remove it. We keep 0.5.
5. **Replaying a void job (trials 2)** cuts void jobs from about 13 to 5 in 30, but the held-out score is about the
   same (0.66 against 0.63). The higher training score in that row is not comparable: it counts the second
   attempt. A replay costs a second set of model calls and could repeat a desk trade, so we keep **1**.
6. **The bid rule** (highest + ε for life, against a fixed base bid) makes no clear difference here. We keep the
   paper's.
7. **The rent-free warm-up, the bankruptcy line (< 0 or ≤ 0) and rollback on or off** make no clear difference to
   the held-out score. We keep the spec's choices. Rollback matters on-chain for another reason: it is what makes
   a job accept-or-void, which is how settlement works.
8. **A smaller cap (16 minds) scores the same**, with a quarter fewer deaths over 60 jobs. The cap sets how many wake-up calls
   each step costs, so the pilot's cost per job decides between 16 and 24.

## Things to expect in the real run

- **About 4 jobs in 10 are void** at the start: a failed job usually bankrupts the mind that submitted the final
  answer (it loses its share and half the signal again), and any bankruptcy voids the job for everyone else. Void
  jobs settle nothing on-chain; they show up as a deleted account and a newborn.
- **Turnover is high**: 33 deaths and 47 births in 30 jobs for a population of at most 24. That is many
  account creations and deletions, which is the point of the demo but also the main on-chain cost.
- **The house loses about 10 HBAR per 30 jobs** at this scale. It pays the rewards and the starting wealth, and
  takes first-step bids, rent and swept balances.
- A mind that never earned a bid bids zero in tests (as in the paper's code), so an untested newborn acts in a
  held-out job only when no proven mind wants to.

## Limits

- A stand-in's skill is one number; real minds are good at some jobs and bad at others.
- Stand-in births improve skill on average by construction. Whether real mutate and amend prompts improve a mind
  is exactly what the real run tests.
- Wake-up noise is independent per mind here. Real minds may all want to act at once, or none may.
