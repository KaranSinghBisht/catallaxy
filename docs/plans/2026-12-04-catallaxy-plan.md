# Catallaxy implementation plan

**Goal:** by Sun Dec 6, 2026, 10:30 PM IST, a working desk in which minds bid, pay one another, go bankrupt and
reproduce on Hedera testnet, with ENS names, a public dashboard, and an honest before-and-after test.

**Architecture:** a pure TypeScript core (the paper's mechanism, unit-tested, no I/O) that talks to four ports:
model, chain, registry and tools. Each port has a real implementation and a fake one, so the whole economy runs in
tests and in a simulation before any key or model is involved.

**Stack:** Node 22, TypeScript (strict), vitest, `@hiero-ledger/sdk`, viem (JSON-RPC reads, ENS), `@ensdomains/ensjs`,
`@anthropic-ai/sdk`, zod. The dashboard is a static Vite + React site.

**Status:** confirmed by the builder on Fri Dec 4, ~2 AM IST, together with the spec's §16. Work starts with
Phase 0.

**About this plan.** It gives exact files, interfaces, test cases and commands. To save hackathon hours it does not
repeat every function body here; the code is written test-first during each task. Phases after the gate are
outlined and get their detailed tasks when reached, because their shape depends on what the spikes find.

## Approach

| Option | What | For | Against |
|---|---|---|---|
| **A. Core first (chosen)** | Engine with fakes → spikes as soon as keys arrive → real adapters | Starts now with no keys; the mechanism is right before money moves; it is one of the gate's three conditions | Integration surprises come later; the spikes limit that |
| B. Vertical slice first | One real job end to end on testnet, then generalise | Finds plumbing problems earliest | Blocked until keys exist; the core gets shaped by the first job |
| C. Spikes first | Prove every external piece, then build | Safest for unknowns | Blocked until keys exist; idle hours now |

## Rules for every task

- Test first where there is logic. Run `npm run check` (types, tests, no `console.log` in `src/`) before each
  commit.
- One small commit per task, with the `Co-Authored-By: Claude` trailer when Claude wrote it.
- Files stay small (target under 400 lines), functions under 50 lines, errors handled explicitly, inputs validated
  with zod at every boundary (env, job files, tool arguments, model output).
- Secrets only in `.env`. Nothing secret is logged, printed or committed.
- Anything that spends money, registers a name, publishes or submits is the builder's action or needs the builder's
  go-ahead at that moment.
- Update `AI_USAGE.md` and the README's status when a part lands.

## File map

```
package.json  tsconfig.json  vitest.config.ts  .env.example
src/engine/
  types.ts        Mind, StepRecord, JobOutcome, EngineConfig
  config.ts       the paper's starting parameters; zod schema
  money.ts        units ↔ tinybars; exact integer splits
  rng.ts          seeded random source; tie-break hash
  ledger.ts       wealth map: debit, credit, snapshot, restore
  auction.ts      novice bid rule; winner
  payments.ts     the winner pays the previous winner (or the house)
  rewards.ts      signal = scale·(2s−1); split along the path; final-actor bonus
  credit.ts       who is bankrupt; rollback of survivors
  rent.ts         rent every K jobs; rent-free warm-up
  births.ts       which births happen (bankruptcy, periodic, refill, cap)
  settlement.ts   one job's net balance changes as transfer legs (≤ 10, sum 0)
  job.ts          the step loop, calling the ports
  economy.ts      job after job: credit check, settle, rent, births
  ports.ts        ModelPort, ChainPort, RegistryPort, ToolPort, Checker
  *.test.ts       next to each file
src/model/    standin.ts (scripted minds) · anthropic.ts · spend.ts · prompts.ts
src/chain/    client.ts · keys.ts · accounts.ts · transfer.ts · topics.ts · mirror.ts · schedules.ts · fake.ts
src/registry/ ens.ts · queue.ts · fake.ts
src/desk/     roles.ts · jobs.ts · evidence.ts · guardrails.ts · checker/<family>.ts · tools/<role>.ts
src/run/      simulate.ts · pilot.ts · train.ts · test.ts · replay.ts · env.ts · log.ts
spikes/       s1-swap.ts … s6-liquidity.ts
prompts/      frozen/<role>.md · mutate.md · amend.md · wake.md
jobs/         train/*.json · heldout/*.json
web/          the dashboard
docs/notes/   spikes.md · simulation.md · pilot.md · results.md
```

## Phase 0 — Scaffold (no keys needed)

### Task 0.1: project skeleton
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/run/env.ts`, `src/run/log.ts`.
- `npm run check` = `tsc --noEmit && vitest run && ! grep -rn "console\.log" src`.
- `env.ts` parses `.env` with zod and fails with a message that names the missing variable, never its value.
- `.env.example` lists every variable with a comment and no values: `HEDERA_NETWORK`, `HEDERA_OPERATOR_ID`,
  `HEDERA_OPERATOR_KEY`, `MIND_SEED`, `ANTHROPIC_API_KEY` (optional), `SEPOLIA_RPC_URL`, `ENS_WRITER_KEY`,
  `ENS_PARENT_NAME`, `MAX_USD_PER_RUN`, `MAX_USD_PER_DAY`.
- Done when: `npm run check` passes with one trivial test. Commit.

## Phase 1 — The engine core (no keys needed)

All amounts inside the engine are integer tinybars (1 HBAR = 100,000,000). Splits round down and the remainder
stays with the house, so every job's balance changes sum to exactly zero.

### Task 1.1: types, config, money
- Create: `src/engine/types.ts`, `config.ts`, `money.ts`, `money.test.ts`.
- Core types:
  ```ts
  type MindId = string; // "m07"
  interface Mind {
    id: MindId; serial: number; role: string;
    genome: string;            // the trainable prompt
    bid: number | null;        // tinybars; null until first eligible
    wealth: number;            // tinybars
    generation: number; parent: MindId | null;
    method: "seed" | "mutate" | "amend";
    status: "alive" | "bankrupt";
  }
  interface StepRecord {
    step: number; awake: MindId[]; bids: Record<MindId, number>;
    winner: MindId; paidTo: MindId | "house"; amount: number; actionHash: string;
  }
  ```
- Tests: 0.96 HBAR split over 3 → 32,000,000 each, remainder 0; 1 HBAR over 3 → 33,333,333 each, remainder 1.

### Task 1.2: ledger
- Create: `src/engine/ledger.ts`, `ledger.test.ts`.
- Tests: debit and credit; a snapshot followed by a restore returns every wealth; wealth may go negative inside a
  job; the house is an ordinary entry.

### Task 1.3: auction
- Create: `src/engine/rng.ts`, `auction.ts`, `auction.test.ts`.
- Tests:
  - veterans at 0.10 and 0.12 and one novice eligible → the novice's bid becomes 0.13 and it wins;
  - a novice with no eligible veteran gets the base bid plus ε;
  - a bid, once set, never changes;
  - a tie is broken by the hash of (job ID, step, mind ID), and the same inputs give the same winner;
  - nobody eligible → no winner, and the job ends (as in the authors' code; this first read "the step is skipped");
  - on the last step only minds tagged `terminal` are eligible.
- Before coding: re-read the novice rule in the paper's Appendix A and the authors' `mas.py` for the case of two
  novices in one step, and write the answer into the test.

### Task 1.4: payments
- Create: `src/engine/payments.ts`, `payments.test.ts`.
- Tests: step 1 pays the house; step n pays the winner of step n−1; the same mind winning twice in a row nets to
  zero.

### Task 1.5: rewards
- Create: `src/engine/rewards.ts`, `rewards.test.ts`.
- Tests (the spec's worked job): bids 0.11, 0.12, 0.10 and s = 0.98 → signal 0.96 → 0.32 per action and a 0.48
  bonus. Net: first mind +0.33, second +0.30, Reporter +0.70, house −1.33. With s = 0: −0.3333… per action and −0.5
  more for the Reporter. The switch "final actor only" pays the whole signal to the last mind.

### Task 1.6: credit check and rollback
- Create: `src/engine/credit.ts`, `credit.test.ts`.
- Tests: the failed job above takes a Reporter with 0.5 below zero → bankrupt; the survivors' wealth returns to the
  snapshot and their bids are kept; a mind at exactly 0 survives under "< 0" and is bankrupt under "≤ 0"; with
  rollback switched off the survivors keep their losses.

### Task 1.7: rent
- Create: `src/engine/rent.ts`, `rent.test.ts`.
- Tests: an idle mind with 0.5 is bankrupt at the third rent (0.5 − 3 × 0.2 < 0); no rent during the warm-up; rent
  is charged only every third job.

### Task 1.8: births
- Create: `src/engine/births.ts`, `births.test.ts`.
- Tests: after a bankruptcy the seeded source picks mutate, amend or none with the configured odds; every third job
  gives 2 births (mutate the richest or amend the poorest); the Reporter and `swap` roles are refilled if empty;
  nothing is born above the cap; a newborn has W0, no bid, generation = parent's + 1.

### Task 1.9: settlement
- Create: `src/engine/settlement.ts`, `settlement.test.ts`.
- Tests: the worked job gives four legs that sum to zero; 8 distinct minds plus the house fit in one transfer; a
  void job gives no legs.

### Task 1.10: the job loop and the economy
- Create: `src/engine/ports.ts`, `job.ts`, `economy.ts`, `src/model/standin.ts`, `src/chain/fake.ts`,
  `src/registry/fake.ts`, `job.test.ts`, `economy.test.ts`.
- Tests, all with fakes: the worked job reproduces the same step records and ledger; a failed job removes the
  Reporter, voids the job and triggers a birth; 30 jobs with seeded stand-in minds run without an error, total
  money (minds + house) is constant, and the same seed gives the same records.

### Task 1.11: simulation
- Create: `src/run/simulate.ts`, `docs/notes/simulation.md`.
- `npm run simulate` sweeps W0, rent, the bid rule and rollback on or off over stand-in minds with known skill, and
  writes a table: jobs until each bad mind dies, the wealth rank of good minds after 30 jobs, population over time.
- Done when: the table exists and one setting is chosen, with the reason written down.
- **Done Fri Dec 4.** As built: the stand-in minds are in `src/model/standin.ts`, the simulated jobs, tool and
  checker in `src/sim/`, and the table reports held-out scores before and after training instead of wealth ranks.
  Outcome: keep the paper's parameters, and protect every starting role (`docs/notes/simulation.md`).

## Phase 2 — Spikes (need a funded testnet account in `.env`)

One script each, kept in the repo. Results, with transaction links, go into `docs/notes/spikes.md`.

| Task | Script | Passes when |
|---|---|---|
| 2.1 | `spikes/s3-topic.ts` | A topic is created, a message posted, and read back from the mirror node |
| 2.2 | `spikes/s2-accounts.ts` | An account is created from a derived key; a transfer debiting two accounts settles with the operator paying the fee; an account is deleted and its balance arrives at the operator |
| 2.3 | `spikes/s1-swap.ts` | 1 HBAR → SAUCE on testnet; the received amount is read from the mirror node and compared with the quote taken just before |
| 2.4 | `spikes/s4-ens.ts` | A subname with text records exists on Sepolia and resolves; subnames can be listed (needs the Sepolia key, test ETH and the parent name) |
| 2.5 | `spikes/s5-schedule.ts` | A scheduled transfer is created with an admin key and deleted |
| 2.6 | `spikes/s6-liquidity.ts` | V1 liquidity is added and removed |

2.1–2.3 are needed for the gate. 2.4 is needed by Sat morning. 2.5 and 2.6 unlock layer 3.

**Gate, Fri Dec 4, 8 PM IST:** 2.2 and 2.3 pass and Task 1.10 is green. Otherwise: mechanism only, no learning
claim.

## Phase 3 — Real adapters (after the gate; detailed when reached)

| Task | Files | Check |
|---|---|---|
| 3.1 Chain | `src/chain/{client,keys,accounts,transfer,topics,mirror}.ts` | An integration test on testnet: birth → settlement → deletion, read back from the mirror node |
| 3.2 Layer-1 tools | `src/desk/tools/{powers,depth,holders,swap,reporter}.ts`, `evidence.ts`, `guardrails.ts` | Unit tests on recorded responses; guardrail tests (cap, allowlist, minimum output) |
| 3.3 Jobs and checker | `src/desk/jobs.ts`, `checker/{vet,execution}.ts`, 6 training briefs | Checker tests with hand-made memos: right, wrong decision, missing finding |
| 3.4 Model | `src/model/{anthropic,spend,prompts}.ts`, `prompts/` | A wake-up, an action and a birth each parse; the spend meter stops a run at the cap |
| 3.5 First real job | `src/run/train.ts` | One job end to end on testnet with real model calls, visible on HashScan |
| 3.6 Registry | `src/registry/{ens,queue}.ts` | Births and deaths appear as names and records; a restart rebuilds the population |
| 3.7 Replay | `src/run/replay.ts` | Recomputes every balance from the topics and matches the mirror node |

## Phase 4 — Pilot, training, tests (Sat)

| Task | What | Output |
|---|---|---|
| 4.1 | Pilot: 10 jobs at generation 0; tune toward a 20–40% pass rate | `docs/notes/pilot.md` |
| 4.2 | 30 training and 20 held-out jobs written; the builder edits and approves the briefs | `jobs/` |
| 4.3 | Held-out test at generation 0, three runs | `docs/notes/results.md` |
| 4.4 | Training run | Topics, names, traces |
| 4.5 | Held-out test at the end, three runs; the baseline agent | `docs/notes/results.md` |

## Phase 5 — Dashboard (Sat, alongside Phase 4)

`web/`: floor, minds, a mind's page, family tree, results, resolve-a-name, replay. It reads only the mirror node,
ENS and published trace files. Deploying it is the builder's action.

## Phase 6 — Breadth and more actions (Sat–Sun, independent modules)

Each module is a tool, a frozen prompt, job briefs with rules, and checker tests, and can be built in its own
session: `yields`, `flows`, `history`, `staking`, `feed`, `calc`; families C, D, E; then the guarded move with
cancel, `liquidity`, `stake`; then the optional parts in the spec's §12.

## Phase 7 — Submission (from Sun noon)

README (setup, architecture, how the desk decides, where it differs from the paper, what is custodial), the final
`AI_USAGE.md`, results with their ranges, a video outline for the builder to record, and the submission form
(the builder submits).

## What only the builder can do, and by when

| By | What |
|---|---|
| As soon as possible | Create a Hedera testnet account (ECDSA) at portal.hedera.com and put its ID and key in `.env`. This unblocks every spike |
| Fri evening | Claude API access for the minds: an API key in `.env`, or a Console sign-in |
| Fri 8:30 PM | Ask ENS staff which Sepolia deployment the judges read |
| Sat morning | A Sepolia key with test ETH in `.env`; choose the parent ENS name and approve registering it |
| Any time, early is better | Create the public GitHub repo and push |
| Sat | Edit and approve the job briefs |
| Sun | The mainnet final run, if wanted; record the video; publish the dashboard; submit |

## How the work is run

The engine core and the adapters are written in the main session, because they share one design. The independent
modules in Phases 5 and 6 can run as parallel sessions once the ports are fixed, each reviewed before it is merged.
