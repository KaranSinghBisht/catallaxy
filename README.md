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

**Design only.** Nothing is built yet. This section is updated as parts land.

- Design spec: [`docs/specs/2026-12-04-catallaxy-design.md`](docs/specs/2026-12-04-catallaxy-design.md)
- Implementation plan (draft): [`docs/plans/2026-12-04-catallaxy-plan.md`](docs/plans/2026-12-04-catallaxy-plan.md)
- How AI is used in this project: [`AI_USAGE.md`](AI_USAGE.md)

Setup, architecture, how the desk decides, and the departures from the paper will be documented here as they are
built.
