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

**The economy runs on Hedera testnet with scripted minds. Model-backed minds and the desk's jobs come next.** This section is updated as parts land.

| Part | State |
|---|---|
| Engine: auction, payments, rewards, credit check, rollback, rent, births, settlement (`src/engine/`) | Built, with unit tests |
| Simulation on stand-in minds (`npm run simulate`, [`docs/notes/simulation.md`](docs/notes/simulation.md)) | Done: the paper's parameters hold |
| Hedera: accounts, multi-signer settlement, deletion with a sweep, topics (`src/chain/`) | Wired to the engine and run on testnet: after three scripted jobs every mind's balance matched the ledger to the tinybar ([`docs/notes/spikes.md`](docs/notes/spikes.md)) |
| SaucerSwap swap from the desk account (`src/desk/saucerswap.ts`) | Proven on testnet, both ways; not yet a mind's tool |
| The desk: tools, jobs, checker | Not started |
| Model-backed minds | Not started |
| ENS registry | Not started |
| Dashboard | Not started |

Run the checks with `npm install && npm run check`.

- Design spec: [`docs/specs/2026-12-04-catallaxy-design.md`](docs/specs/2026-12-04-catallaxy-design.md)
- Implementation plan: [`docs/plans/2026-12-04-catallaxy-plan.md`](docs/plans/2026-12-04-catallaxy-plan.md)
- How AI is used in this project: [`AI_USAGE.md`](AI_USAGE.md)

Setup, architecture, how the desk decides, and the departures from the paper will be documented here as they are
built.
