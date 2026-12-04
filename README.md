# Catallaxy

An investment desk with no manager, running on Hedera.

A population of narrow LLM agents ("minds"), each with one tool, does DeFi research and trading jobs for a user.
Nobody orchestrates them. At every step the minds bid for the right to do the next piece of work, the winner pays
the mind that acted before it, and the job's score is paid out along the path. Minds that waste money go bankrupt
and are removed; successful ones get children with rewritten prompts. Each mind is a Hedera account with an ENS
name, and every auction, payment, birth and deletion is recorded on Hedera so anyone can replay it.

It is an implementation of the paper **"Economy of Minds"** (Qi et al., NeurIPS 2026,
[arXiv 2606.02859](https://arxiv.org/abs/2606.02859)), whose experiments use simulated money. The mechanism is the
authors'; this project puts it on a chain. Their reference code is at
[github.com/zhentingqi/EoM](https://github.com/zhentingqi/EoM); the code here is written fresh in TypeScript.

Built for ETHGlobal Agentic Markets (Dec 3–6, 2026), "Building from Scratch" track. "Catallaxy" is a working name.

## Status

**Run-1, the first full run with real minds (Claude Haiku 5.5), played on Hedera testnet with ENS on Sepolia on Sat Dec 5 and replayed from public data in full. Run-2, with all seven job families, is next.** This section is updated as parts land.

| Part | State |
|---|---|
| Engine: auction, payments, rewards, credit check, rollback, rent, births, settlement (`src/engine/`) | Built, with unit tests |
| Simulation on stand-in minds (`npm run simulate`, [`docs/notes/simulation.md`](docs/notes/simulation.md)) | Done: the paper's parameters hold |
| Hedera: accounts, multi-signer settlement, deletion with a sweep, topics (`src/chain/`) | Wired to the engine and run on testnet: every mind's balance matched the ledger to the tinybar ([`docs/notes/spikes.md`](docs/notes/spikes.md)) |
| The desk (`src/desk/`): layer 1's five tools (`powers`, `depth`, `holders`, `swap`, `reporter`) and layer 2's `calc`, `history`, `yields` and `feed` (Chainlink's price feeds on Hedera against the V1 pool's price), layer 3's `schedule` and `liquidity`, guardrails in code, a checker in code for job families A (vet a token), B (best execution), C (place cash among DeFiLlama's Hedera pools), D (review a position: keep, reduce or exit), E (sell capacity), F (a guarded move: a payment above the desk's limit that waits for the client's signature, which the desk proposes or cancels) and G (provide liquidity: buy the token, then add it with HBAR to its SaucerSwap V1 pool) | Built, with unit tests. Run on testnet with a scripted expert: a real swap on SaucerSwap V1 and on V2, and a token refused for a 66.8% holder (spike 05). Family E's 12 drafted questions were played through the real tools at their recorded blocks by the scripted baseline: all scored 1.00 (Sat Dec 5, ~12:58 AM IST). Family C's 15 trial placements were played the same way: all scored 1.00 (Sat Dec 5, ~2:30 AM IST). Spike 07 scheduled, cancelled and approved moves on testnet, and family F's 13 trial moves scored 1.00 through the real tools (Sat Dec 5, ~3 AM IST). Spikes 08 and 08b added and removed liquidity on testnet, the second through the tools, and family G's six recorded trial jobs scored 1.00 in each of three passes (Sat Dec 5, ~3:35 AM IST). Vetting rules (A, F, G) may ask that the V1 pool price the token within a limit of Chainlink's price: at mainnet block 103100009 USDC's pool sat 0.15% from it and HBARX's 0.34%, while bridged LINK, WETH and WBTC sat 94–97% below it, in pools nobody arbitrages (Sat Dec 5, ~4:10 AM IST) |
| Model-backed minds (`src/model/`, `prompts/`): Claude Haiku 5.5, one strict tool call per decision, spend caps | Built. Calls go to the Anthropic API, or through OpenRouter (Anthropic as the only provider) when only an OpenRouter key is set, as in every run so far: two 10-job pilots ([`docs/notes/pilots.md`](docs/notes/pilots.md)) and run-1 |
| Job briefs (`jobs/`) | Drafted by `npm run jobs:draft` from scouted tokens, their pool histories (`npm run scout:history`) and Chainlink's view of them (`npm run scout:feeds`), and from DeFiLlama's Hedera pools at the same mainnet moments (`npm run scout:yields`, for placements), in blocks of two vetting jobs, one execution job, one position review and one depth question: 60 training jobs (vetting and execution live on testnet; reviews and depth questions recorded) and 25 held-out jobs (recorded, testnet and mainnet). `npm run jobs:check` works out each answer; one held-out execution job (h11) has venues too close to tell apart (Sat Dec 5, ~2 AM IST). **Not yet edited or approved by the builder**. `npm run jobs:draft` now also drafts placements (C) and guarded moves (F); `--pattern` sets the families in each block (by default `AABCDEF`), and the files in `jobs/` were drafted before either existed. Earlier job files are kept in `jobs/sample-3/` (the rehearsal) and `jobs/pilot/` (the first pilot) |
| Training and held-out runs, results | **Run-1** (Sat Dec 5, testnet, real minds, families A, B, D, E): the held-out mean fell from 0.390 (the founders) to 0.207 (after 60 training jobs), while one agent with every tool scored 0.496. A reporter born one job before the end, and the highest bidder, filed most of the final memos as if every job were a vetting job; the reporter's tool now refuses a memo that does not fit its job ([`docs/notes/run-1.md`](docs/notes/run-1.md)). **Run-2**, with all seven families, is next |
| ENS registry (`src/registry/ens/`, `spikes/06-ens.ts`, [`docs/notes/ens.md`](docs/notes/ens.md)) | Built against ENSv2 on Sepolia: each mind a subname with its records, a write queue that never blocks a job, a restart that reads the population back from ENS. Reads were run on Sepolia and writes were simulated. `npm run train` and `heldout` mirror every registry record to ENS when started with `--ens` (off by default; the run's file stays the dashboard's source), and `npm run ens:check` compares ENS with the run's file and with the `lineage` topic, read-only; where ENS and the topic differ, the topic wins: `--repair --send` writes the topic's version, and a run restarted with `--ens` queues those repairs itself (spec §7). `catallaxy.eth` is registered on ENSv2 Sepolia, and spike 06 wrote two minds' records there and read them back (Sat Dec 5, ~12:25 AM IST; [`docs/notes/spikes.md`](docs/notes/spikes.md)). **No run has used `--ens` yet**: the first one waits for the builder's go-ahead |
| ERC-8004 identities (`src/identity/`, `npm run identity`) | Built and tried on Hedera testnet (spike 09 in [`docs/notes/spikes.md`](docs/notes/spikes.md)): the funding account registers an agent in ERC-8004's Identity Registry, sets its registration file and hands it to the mind's own address, and the owner can then change it with its own key. `--ens` adds the ENSIP-25 record that ties the mind's ENS name to the entry. Not yet run on a run's minds |
| Dashboard (`web/`, `npm run web:dev`) | Built: floor (with live mode from the topics), minds, a mind's page, family tree, results (generation 0, final population and baseline side by side), replay. It shows run-1, and `sample-3`, a rehearsal with a scripted expert that is labelled as a pipeline test on every page. Its Resolve page reads a mind's ENS name live from Sepolia. **Not deployed** |
| Single-agent baseline (`npm run baseline`) | Run with the model in run-1: 0.496 over three passes of the 25 held-out jobs, for $0.24 |
| Replay from public data (`npm run replay -- --run <name>`) | Built. It recomputes a run from the three topics and the mirror node alone, with the engine's own code. Run-1 matched in full: 210 jobs (60 training, 150 held-out). The testnet rehearsal `sample-3` (9 training jobs and two held-out passes of 20, scripted expert) matched: every settlement, all 12 balances, and all 49 rule commitments once the held-out rules were revealed (`npm run reveal`). Its job files are kept as they were in `jobs/sample-3/`, so it replays with `npm run replay -- --run sample-3 --jobs jobs/sample-3/train --jobs jobs/sample-3/heldout` (matched again on Sat Dec 5, ~12:45 AM IST); the dashboard prints that command. Deaths and void jobs are tested against the fake chain only |

Run the checks with `npm install && npm run check`.

### The order of a run

Every command takes `--run <name>`; `--model scripted` swaps the minds for an expert that reads the hidden rule,
which tests the pipeline and proves nothing about the minds. The rehearsal `sample-3` was played in this order
on testnet on Fri Dec 4.

| Step | Command | What it does |
|---|---|---|
| 1 | `npm run model:check` | Three paid calls (well under a cent) to see that the model answers in the shapes the engine needs. Nothing touches the chain |
| 2 | `npm run heldout -- --run <name> --label gen0 --repeat 3` | Founds the economy and plays the held-out jobs frozen: nobody is paid, born or removed |
| 3 | `npm run train -- --run <name>` | Plays the training jobs for real: auctions, payments, deaths, births. Stop and start it at will; it resumes |
| 4 | `npm run heldout -- --run <name> --label final --repeat 3` | The same held-out jobs with the population as it now is |
| 5 | `npm run baseline -- --run <name> --repeat 3` | One agent with all the desk's tools on the same held-out jobs, scored by the same checker |
| 6 | `npm run reveal -- --run <name> --send` | Posts the held-out jobs' rules and salts, so their commitments can be checked. Only after the last held-out pass |
| 7 | `npm run replay -- --run <name>` | Recomputes the run from public data and compares it with the chain |
| 8 | `npm run publish:traces -- --run <name>` | Copies the run's traces into the dashboard's data. Do this before `npm run retire`, which is for test runs only |
| 9 | `npm run results -- --run <name>` | Prints the results from the run's own files, read-only: the three held-out evaluations overall and per family, job-by-job differences with a 95% interval from resampling the jobs, and training in blocks |
| 10 | `npm run identity -- --run <name> [--ens] --send` | Optional, after the run: an ERC-8004 identity on Hedera testnet for each living mind, owned by the mind, and with `--ens` the ENSIP-25 record on its name. About 1.4 test HBAR a mind from the funding account; without `--send` it lists the work |

Job files must not change once a run has started: the replay compares them with what was posted.

`scripts/run-all.sh <name> [--ens] [--jobs <folder>]` plays steps 2 to 9 in this order and stops at the first that
fails; each command can then be run again on its own. `--ens` writes every mind's name to ENSv2 on Sepolia, and at
the end writes whatever the ENS queue still holds and checks the names against the run (`npm run ens:check`); `--jobs`
names a folder holding `train/` and `heldout/` (default `jobs`).

### The mainnet final run (the builder funds and starts it)

The spec's last step (§12.1): the population a testnet run trained plays a few small jobs on mainnet, with real
money. Its founders copy every living mind of that run (role, strategy and bid), plus a new mind for each role the
run lacks. The founding message names the run they come from, and each founder's genome hash, in its birth
message, equals the hash of the mind it copies.

1. Make `.env.mainnet` next to `.env`, with these four lines and nothing else (everything else is read from
   `.env`, and an empty line here would hide `.env`'s value):
   `HEDERA_NETWORK=mainnet`, `HEDERA_OPERATOR_ID=` a mainnet ECDSA account you fund, `HEDERA_OPERATOR_KEY=` its
   key, and `MIND_SEED=` a new seed (`openssl rand -hex 32`). Git ignores the file.
2. Draft and check the jobs: `npm run jobs:draft -- --final 10 --out jobs/final`, then
   `npm run jobs:check -- --jobs jobs/final` (just before the run: live answers can change). Vetting, execution
   and liquidity jobs (A, B, G) are live, with real swaps and real liquidity on mainnet; the others are recorded
   and move no tokens.
3. Rehearse on testnet with testnet jobs (no `CATALLAXY_ENV`, no `--real-money`):
   `npm run final -- --run final-rehearsal --from run-2 --jobs jobs/run-2/train --limit 7`.
4. Start it: `CATALLAXY_ENV=.env.mainnet npm run final -- --run final-1 --from run-2 --jobs jobs/final --real-money --max-hbar 120`.
   It prints the founders, the jobs and the budget before sending anything, and refuses a budget above
   `--max-hbar`. The funding account creates the house with the budget, and the house creates the desk; nothing
   else is taken. Stop and start it at will: it resumes, and a resumed run that is short of HBAR says what to send.
5. Then `npm run replay -- --run final-1 --network mainnet` and `CATALLAXY_ENV=.env.mainnet npm run publish:traces -- --run final-1`.
   The tokens and LP tokens the desk bought stay in the desk account, whose key derives from the mainnet seed.

- Design spec: [`docs/specs/2026-12-04-catallaxy-design.md`](docs/specs/2026-12-04-catallaxy-design.md)
- Implementation plan: [`docs/plans/2026-12-04-catallaxy-plan.md`](docs/plans/2026-12-04-catallaxy-plan.md)
- How AI is used in this project: [`AI_USAGE.md`](AI_USAGE.md)

Setup, architecture, how the desk decides, and the departures from the paper will be documented here as they are
built.
