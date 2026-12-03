# How AI is used in this project

ETHGlobal asks projects to document where and how AI tools were used. This file is kept current as the project
grows.

## Tools

- **Claude Code** (Anthropic), with the models Claude Opus 5.5 and Claude Fable 5.2, for research, the design
  spec, planning and code.
- **At run time** the desk's minds are calls to a Claude model through the Anthropic API (planned: Claude Haiku
  5.5). Their prompts will live in `prompts/`.

## How the work is split

- The builder chooses the direction and makes the decisions. They are logged with times in §1 of the design spec,
  and the open ones are listed in its §16.
- Claude drafts the spec, the plan and most of the code. The builder reviews them, edits the job briefs in `jobs/`,
  runs anything that spends money or publishes, and records the demo video in their own voice.
- Commits that Claude wrote or co-wrote carry a `Co-Authored-By: Claude` trailer, so the history shows it commit
  by commit.
- This is a spec-driven workflow. The spec (`docs/specs/`), the plan (`docs/plans/`) and the prompts (`prompts/`)
  are in the repo.

## Before the hackathon started

Hacking began Thu Dec 3, 2026, 10:30 PM IST. Before that, the builder and Claude chose the idea and discussed the
design: reading the paper and its released code, reading Hedera and ENS documentation, checking earlier hackathon
projects for overlap, and making read-only calls to public endpoints. No project code, UI designs or assets were
made before the start. The spec in this repo was written after the start, from that discussion.

## The builder's own decisions

- Implement a research paper faithfully and for real on Hedera, and which paper.
- The job the economy does: a DeFi desk.
- Rejecting a first, cut-down design (four agents, swaps only) as too thin, and asking for analysts and more market
  actions. That produced the current design.
- Accepting Claude's recommended defaults for the six open choices in the spec's §16 (keys, model, network, name,
  research notes, order of optional parts) and the implementation plan.

## Files

| Path | Written by | Notes |
|---|---|---|
| `docs/specs/2026-12-04-catallaxy-design.md` | Claude, from the design discussion | §1 logs who decided what |
| `docs/plans/2026-12-04-catallaxy-plan.md` | Claude | Confirmed by the builder Fri Dec 4, ~2 AM IST |
| `README.md`, `AI_USAGE.md`, `.gitignore` | Claude | |
| `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/run/env.ts`, `src/run/log.ts` | Claude | Project skeleton |
| `src/engine/` (and its tests) | Claude | Written fresh in TypeScript from the paper and from reading the authors' released Python (`hayekmas/base/mas.py`); no code was copied. Worked numbers in the tests come from the spec |
| `src/chain/fake.ts`, `src/registry/fake.ts` | Claude | In-memory stand-ins for Hedera and ENS, used by tests and the simulation |
| `src/model/standin.ts`, `src/sim/`, `src/run/simulate.ts` | Claude | Scripted minds and a simulated world; no model is called |
| `src/chain/` (keys, client, mirror node, accounts, topics, EVM calls, the engine's chain port, setup), `src/desk/saucerswap.ts`, `spikes/` | Claude | Written against the Hedera SDK's type definitions and SaucerSwap's developer docs; each spike was run on testnet and its output is in `docs/notes/spikes.md` |
| `docs/notes/simulation.md` | Claude | Tables are the command's output; the conclusions changed one spec parameter (logged in the spec's §1) |
