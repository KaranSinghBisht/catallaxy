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

**The whole pipeline runs on Hedera testnet with a scripted expert in place of the model. No model call has been made yet; the first real job waits on API access.** This section is updated as parts land.

| Part | State |
|---|---|
| Engine: auction, payments, rewards, credit check, rollback, rent, births, settlement (`src/engine/`) | Built, with unit tests |
| Simulation on stand-in minds (`npm run simulate`, [`docs/notes/simulation.md`](docs/notes/simulation.md)) | Done: the paper's parameters hold |
| Hedera: accounts, multi-signer settlement, deletion with a sweep, topics (`src/chain/`) | Wired to the engine and run on testnet: every mind's balance matched the ledger to the tinybar ([`docs/notes/spikes.md`](docs/notes/spikes.md)) |
| The desk, layer 1 (`src/desk/`): five tools (`powers`, `depth`, `holders`, `swap`, `reporter`), guardrails in code, a checker in code for two job families | Built, with unit tests. Run on testnet with a scripted expert: a real swap on SaucerSwap V1 and on V2, and a token refused for a 66.8% holder (spike 05) |
| Model-backed minds (`src/model/`, `prompts/`): Claude Haiku 5.5, one strict tool call per decision, spend caps | Built and tested against a stand-in client. **Not yet run against the real API** |
| Job briefs (`jobs/`) | Drafted by `npm run jobs:draft` from scouted tokens: 30 training jobs (live on testnet) and 20 held-out jobs (recorded, testnet and mainnet). **Not yet edited or approved by the builder**; `npm run jobs:check` works out each answer |
| Training and held-out runs, results | Commands built (`npm run train`, `heldout`, `model:check`) and tried on testnet with a scripted expert in place of the model. **No run with real minds yet** |
| ENS registry (`src/registry/ens/`, `spikes/06-ens.ts`, [`docs/notes/ens.md`](docs/notes/ens.md)) | Built against ENSv2 on Sepolia: each mind a subname with its records, a write queue that never blocks a job, a restart that reads the population back from ENS. Reads were run on Sepolia and writes were simulated. **Nothing has been written to Sepolia yet** (it needs the builder's key and parent name), and it is not yet connected to the run commands |
| Dashboard (`web/`, `npm run web:dev`) | Built: floor (with live mode from the topics), minds, a mind's page, family tree, results, replay. It shows `sample-2`, a scripted pipeline test, until there is a real run. **Not deployed**; resolving ENS names waits on the registry |
| Single-agent baseline (`npm run baseline`) | Built and tried on the 20 held-out jobs with the scripted expert. **Not yet run with the model** |
| Replay from public data (`npm run replay -- --run <name>`) | Built. It recomputes a run from the three topics and the mirror node alone, with the engine's own code. The 9-job testnet sample (`sample-2`, a scripted pipeline test) matched: every settlement, all 12 balances, all 9 rule commitments. Deaths and void jobs are tested against the fake chain only |

Run the checks with `npm install && npm run check`.

- Design spec: [`docs/specs/2026-12-04-catallaxy-design.md`](docs/specs/2026-12-04-catallaxy-design.md)
- Implementation plan: [`docs/plans/2026-12-04-catallaxy-plan.md`](docs/plans/2026-12-04-catallaxy-plan.md)
- How AI is used in this project: [`AI_USAGE.md`](AI_USAGE.md)

Setup, architecture, how the desk decides, and the departures from the paper will be documented here as they are
built.
