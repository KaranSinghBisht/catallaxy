# How AI is used in this project

ETHGlobal asks projects to document where and how AI tools were used. This file is kept current as the project
grows.

## Tools

- **Claude Code** (Anthropic), with the models Claude Fable 5.2, Claude Opus 5.5 and Claude Sonnet 5.5, for
  research, the design spec, planning and code.
- **Codex CLI** (OpenAI), for applying one code review's list of fixes and for connecting the ENS registry to the
  run commands (Fri Dec 4, afternoon). Claude wrote the
  brief from the reviewer's findings, read Codex's diff, ran both checks and added what it had missed. Those
  commits say "Fixes applied with Codex" in their message.
- **Codex as an outside auditor.** The builder had Codex audit the finished code and the runs' records twice (Sat
  Dec 5, evening) and brought its findings to Claude. Claude checked each against the code and the records, fixed
  one in code and wrote the rest into the README's "Known limits". Codex wrote no code in that step.
- **At run time** the desk's minds are calls to Claude Haiku 5.5 with the Anthropic SDK (`src/model/anthropic.ts`),
  sent either to the Anthropic API or, with an OpenRouter key, to OpenRouter's endpoint for the same API with
  Anthropic as the only provider (`src/model/client.ts`). Every prompt they are given is a file in `prompts/`; `prompts/README.md` says which
  parts are fixed and which part the economy rewrites.

## How the work is split

- The builder chooses the direction and makes the decisions. They are logged with times in §1 of the design spec,
  and the open ones are listed in its §16.
- Claude drafts the spec, the plan and most of the code. The builder reviews them, edits the job briefs in `jobs/`,
  runs anything that spends money or publishes, and records the demo video in their own voice.
- Commits that Claude wrote or co-wrote carry a `Co-Authored-By: Claude` trailer, so the history shows it commit
  by commit.
- Code that handles money is read by a second Claude agent that did not write it. Its findings and the fixes are
  in `docs/notes/reviews.md`.
- Independent parts (the dashboard, the baseline, replay, the ENS registry, the office's floor and its panels) were
  each written by a separate Claude
  agent on its own branch from a written brief, then read, tried and merged by the main session. The commit
  trailers name the model that wrote each commit.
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
- Running the minds on the builder's own OpenRouter key, with Anthropic as the only provider.
- Registering `catallaxy.eth` on Sepolia.
- Approving run-1's job briefs as drafted, and running run-1 with every mind named on ENS.
- Naming run-2's minds on ENS after the run and giving its survivors ERC-8004 identities.
- Playing run-3 on the same jobs with the fixes from run-2.
- Hosting the dashboard on Vercel.
- The office: watching the desk at work in 3D, with what each mind thinks and does.
- Naming run-3's minds on ENS, and playing run-4 with every mind's thought recorded.
- A second view of the office, a trading terminal, that the viewer can switch to.
- The look of the dashboard's record pages.
- Playing run-5 on the same jobs under the bid rule of the paper's released code.
- Having the code and the runs' records audited by a second tool (Codex) before submitting.
- Having the gap between the desk and a single agent broken down by how each held-out pass ended (README, "Where
  one agent is ahead").
- The site's mark and address.
- The dashboard's front page.

## The demo video

- The builder asked for a short film, narrates it in their own voice, chose to have no music and approved each cut.
- Claude drafted the script from the project's records and built the edit in code, from screen recordings of the
  dashboard and HashScan and public-domain archive film.
- No generated voice, image or video is used.

## Files

| Path | Written by | Notes |
|---|---|---|
| `docs/specs/2026-12-04-catallaxy-design.md` | Claude, from the design discussion | §1 logs who decided what |
| `docs/plans/2026-12-04-catallaxy-plan.md` | Claude | Confirmed by the builder Fri Dec 4, ~2 AM IST |
| `README.md`, `AI_USAGE.md`, `.gitignore` | Claude | |
| `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/run/env.ts`, `src/run/log.ts` | Claude | Project skeleton |
| `src/engine/` (and its tests) | Claude | Written fresh in TypeScript from the paper and from reading the authors' released Python (`hayekmas/base/mas.py`); no code was copied. Worked numbers in the tests come from the spec |
| `src/chain/fake.ts`, `src/registry/fake.ts` | Claude | In-memory stand-ins for Hedera and ENS, used by tests and the simulation |
| `src/registry/file.ts` | Claude | The registry kept as a file in the run's folder until the ENS registry is connected |
| `src/model/standin.ts`, `src/sim/`, `src/run/simulate.ts` | Claude | Scripted minds and a simulated world; no model is called |
| `src/chain/` (keys, client, mirror node, accounts, topics, EVM calls, the engine's chain port, setup), `src/desk/saucerswap.ts`, `spikes/` | Claude | Written against the Hedera SDK's type definitions and SaucerSwap's developer docs; each spike was run on testnet and its output is in `docs/notes/spikes.md` |
| `docs/notes/simulation.md` | Claude | Tables are the command's output; the conclusions changed one spec parameter (logged in the spec's §1) |
| `src/desk/` (facts, tools, guardrails, checker, scout, the V2 swap, the live trader) and its tests | Claude | The scoring rules are the spec's §3.3; `src/desk/testing.ts` holds a token recorded from testnet |
| `prompts/` | Claude | The wake-up question and the two birth instructions follow the paper's; the wording is ours. The builder may edit them before the training run |
| `src/model/` (Anthropic adapter, prompt builder, strict schemas, spend meter) and its tests | Claude | Written from Anthropic's SDK reference; tested against a stand-in client |
| `src/model/scripted.ts` | Claude | A scripted expert that reads the hidden rule. It tests the pipeline and is never reported as a result |
| `docs/notes/run-5.md` and the README's run-5 section | Claude (the main session, with counts taken from the run's records and logs by scripts) | What changed when the same jobs were played by the bid rule of the paper's code |
| The README's "Where one agent is ahead" and the section of that name in `docs/notes/run-5.md` | Claude (the main session, counted from every held-out record by a script) | The gap to the single agent, split into passes with no answer and passes with one |
| `docs/notes/run-4.md` and the README's run-4 section | Claude (a separate agent wrote them from the run's records and call log; the main session checked its counts against the published records and edited) | What run-4's recorded thoughts show |
| `src/model/thought.ts`, `src/run/thoughts.ts` | Claude (an Opus 5.5 agent) | Each mind's one-line thought at a wake-up: asked for before the yes or no, kept in the run's call log, and published with each job's trace after a check against the job's record |
| `src/baseline/`, `src/run/baseline.ts`, `prompts/baseline.md` | Claude | The single-agent baseline of spec §8–§9: one model agent with all the desk's tools, scored by the same checker on the held-out jobs. Shown what the minds are shown together, never the hidden rule |
| `src/run/commit.ts`, `src/run/scout.ts` | Claude | Rule commitments for the `jobs` topic; a read-only token profiler |
| `web/` (the dashboard) and `src/run/publish.ts` | Claude (a Sonnet 5.5 agent; fixes by the main session) | A static site that reads published trace files and the Hedera mirror node. `web/public/data/` holds published runs; `sample-3` is a scripted pipeline test |
| `web/src/office/timeline/` | Claude (the main session) | The office's data: a published run compiled into timed jobs, steps, payments and lifecycle events (`compile.ts`, `schedule.ts`, `minds.ts`, `flows.ts`), what the floor shows at any instant (`stateAt.ts`, `poses.ts`), one-line summaries of each tool's output (`summarize.ts`), a caption for every moment (`narrate.ts`), and the jobs worth watching first (`highlights.ts`, `tour.ts`). Tested against every published run: the coins reproduce each job's recorded wealth |
| `web/src/office/scene/` | Claude (a separate agent; `stage/Finite.tsx` by the main session) | The 3D floor, drawn with three.js through react-three-fiber from the timeline's state at the clock: the minds at their desks, the board with the brief and the bids, the client's office, the house's vault, coins for every payment, and a director that picks a shot for each moment and composes it for the area the panels leave clear. `stage/Finite.tsx` stops one broken pixel from blacking out the frame |
| `web/src/office/hud/` | Claude (a separate agent) | The panels over the floor: the job ticket with each step's evidence and the memo, the bid ladder, the feed of thoughts, bids and payments with HashScan links, the wealth race, a mind's dossier (its ENS records read live from Sepolia, its ERC-8004 entry), the caption bar, the tour, the landing card, the scrubber and the run picker |
| `web/src/office/terminal/`, `web/src/office/view.ts`, `useOfficeView.ts`, `ViewSwitch.tsx`, `clock.ts`, `useFrameClock.ts`, `useOpening.ts`, `SceneBoundary.tsx`, `hud/watchStore.ts` | Claude (a separate agent, from the main session's brief; read, tried in a browser and merged by the main session) | The office's second view, asked for by the builder: a trading terminal of panes (blotter, job, auction book, wire, tape or a mind's page, chart strip) with a command line, drawn from the same clock and records as the floor; the switch between views; one driver for the replay clock with or without a canvas; and a boundary so a floor that cannot start (no WebGL) leaves the panels running |
| `web/src/styles/`, `web/src/components/SessionStrip.tsx`, `web/src/pages/home/`, `web/src/data/scores.ts` | Claude (the main session) | The record pages' look, redone at the builder's request: the tokens and the frame, the strip of a run's figures under the header, and the board of runs with each run's held-out means |
| `web/src/landing/` | Claude (the main session) | The front page: the hero, the paper and the mechanism, one job told from its published record (`story.ts`), what the desk does on Hedera, a mind's ENS records resolved live, the board of runs and the replay command. The film behind the headline and the typeface are other people's work (`CREDITS.md`) |
| `web/src/office/safeArea.ts` | Claude (the main session) | The contract between the two: the panels report what they cover and the camera composes for the rest |
| `web/src/office/sound/` | Claude (the main session) | The office's sounds, synthesised in the browser with WebAudio (no audio files), timed to the same events as the picture; off until the viewer turns it on |
| `web/src/office/store.ts`, `web/src/office/pits.ts`, `web/src/office/OfficePage.tsx`, `web/src/office/office.css` | Claude (the main session) | The replay clock, where each role sits, and the page that holds the floor and the panels |
| `src/run/float.ts` | Claude | Tops up the house and the desk with test HBAR before a testnet run |
| `src/run/reveal.ts`, `src/run/reveals.ts` | Claude | Posts the held-out jobs' rules after the last held-out pass. What is owed is read from the jobs topic |
| `src/model/client.ts` | Claude | Chooses where model calls go from the key that is set; OpenRouter's request shape was taken from its documentation and tested against a local stand-in server |
| `spikes/06a-register-parent.ts` | Claude | Registers the parent .eth name on Sepolia through the ETH registrar, with call shapes from the ENS documentation; read-only unless `--send` |
| `src/run/ens.ts`, `src/run/ens-check.ts`, `src/registry/both.ts` | Codex from Claude's brief; read, checked and corrected by Claude | Connects the ENS registry to the run commands behind `--ens`, and a read-only comparison of ENS with the run's file |
| `src/registry/ens/`, `src/registry/queue.ts`, `spikes/06-ens.ts`, `docs/notes/ens.md` | Claude (an Opus 5.5 agent) | The ENSv2 registry on Sepolia through viem. Contract calls were checked against the ENS contracts' source and documentation; reads were run on Sepolia, writes only simulated |
| `src/registry/lineage.ts`, `src/run/ens-topic.ts` | Claude | ENS checked against the `lineage` topic, in `ens:check` and at a restart with `--ens`; the topic wins (spec §7) |
| `src/replay/`, `src/run/replay.ts` | Claude (an Opus 5.5 agent; run and checked by the main session) | Recomputes a run from public data only and compares it with the chain. It reuses the engine's functions; it adds a founding message to the jobs topic |
| `src/run/` (train, heldout, model-check, retire, assemble, files, jobs, report) and its tests | Claude | The commands that play jobs on testnet, save a run's files and resume it |
| `src/desk/dex.ts`, `src/desk/v2-call.ts` | Claude | Addresses from SaucerSwap's documentation; a V2 quote is the buy itself, simulated (see `docs/notes/spikes.md`) |
| `src/desk/draft.ts`, `src/run/jobs-draft.ts`, `src/run/jobs-check.ts` | Claude | Draft job files from scouted tokens and work out each job's right answer |
| `src/desk/calc.ts`, `src/desk/tools/calc.ts`, `src/desk/checker/capacity.ts`, `prompts/roles/calc.md` | Claude | Layer 2 begins: a calculator (a small parser; no text is ever run as code) and family E, how much of a token one sale on SaucerSwap V1 can take within a price impact. The pool formula was checked against the router's own quotes at past blocks on mainnet and testnet; those quotes are test vectors |
| `src/desk/review.ts`, `src/desk/tools/history.ts`, `src/desk/when.ts`, `src/desk/checker/review.ts`, `src/desk/checker/evidence.ts`, `prompts/roles/history.md` | Claude | Family D, a review of a held position (keep, reduce or exit), and its analyst `history`, which reads a token's V1 pool at a past moment and now. Exact integer arithmetic; the sale's price impact is the formula family E inverts, and a test ties the two |
| `src/desk/pool-history.ts`, `src/run/scout-history.ts`, `src/run/scout-file.ts`, `src/desk/draft-review.ts` | Claude | Read every usable pool at a scout's block and four earlier moments, and draft reviews from them with every number well clear of its limit |
| `jobs/history-*.json` | Output of `npm run scout:history` | Pool reserves read from the chain at past blocks |
| `src/desk/yields.ts`, `src/desk/place.ts`, `src/desk/tools/yields.ts`, `src/desk/checker/placement.ts`, `prompts/roles/yields.md`, `src/desk/testing-place.ts` | Claude | Family C, a placement among the pools DeFiLlama tracks on Hedera: the `yields` analyst, the best allowed plan and the checker |
| `src/desk/draft-place.ts`, `src/run/scout-yields.ts`, `src/run/yields-file.ts` | Claude | Read every pool's figures and its tokens' freeze keys at recorded moments, and draft placements whose conditions change the answer |
| `jobs/yields-mainnet.json` | Output of `npm run scout:yields` | DeFiLlama's figures for Hedera's pools, and which of their tokens could be frozen, at five mainnet moments |
| `web/src/pages/floor/AllocationView.tsx` | Claude | A placement memo's plan on the dashboard |
| `src/chain/schedules.ts`, `spikes/07-schedule.ts` | Claude | Hedera scheduled payments: created with an admin key, deleted by it, or signed by the client; spike 07 ran each on testnet |
| `src/desk/mover.ts`, `src/desk/live-mover.ts`, `src/desk/tools/schedule.ts`, `src/desk/checker/guarded.ts`, `prompts/roles/schedule.md` | Claude | Family F, a guarded move: the `schedule` role, live and dry schedules, and the checker |
| `src/desk/draft-guarded.ts`, `src/desk/draft-vet.ts` | Claude | Guarded moves drafted on family A's vetting rules, which moved out of `src/desk/draft.ts` unchanged (the same seed drafts the same jobs) |
| `web/src/pages/floor/EvidenceItem.tsx` | Claude | Each step's transaction (a swap, a move scheduled or cancelled) linked to HashScan |
| `src/run/results.ts`, `src/run/results-stats.ts` | Claude | `npm run results`: a run's held-out evaluations per family, job-by-job differences with a bootstrap interval, and training in blocks |
| `src/desk/liquidity.ts`, `spikes/08-liquidity.ts`, `spikes/08b-liquidity-tool.ts` | Claude | SaucerSwap V1 liquidity from code (the calls follow Hedera's own `hak-saucerswap-plugin`); spikes 08 and 08b ran on testnet |
| `src/desk/provider.ts`, `src/desk/live-provider.ts`, `src/desk/tools/liquidity.ts`, `src/desk/checker/provide.ts`, `src/desk/draft-provide.ts`, `prompts/roles/liquidity.md` | Claude | Family G, provide liquidity: the `liquidity` role, its limits, its score and its drafted briefs |
| `src/desk/feeds.ts`, `src/desk/tools/feed.ts`, `prompts/roles/feed.md`, the oracle conditions in `src/desk/checker/truth.ts` and `src/desk/draft-vet.ts` | Claude | The `feed` analyst: Chainlink's feeds on Hedera against a token's V1 pool, and the vetting rule's price-gap and feed-age conditions |
| `src/run/scout-feeds.ts`, `src/run/feeds-file.ts` | Claude | `npm run scout:feeds`: Chainlink's view of every scouted token a feed covers, at its scout's block, for the drafter |
| `jobs/scout-testnet-oracle.json` | Output of `npm run scout -- --network testnet --tokens 0.0.429274` | Circle's testnet USDC, whose V1 pool Chainlink's feed vouches for |
| `jobs/feeds-scouted.json` | Output of `npm run scout:feeds` | Each covered token's feed, its V1 pool's gap from it and the feeds' age |
| `src/desk/tools/memo-contract.ts` | Claude | The memo each job family takes, checked by the reporter's tool (from run-1's held-out passes) |
| `src/identity/`, `src/run/identity.ts`, `spikes/09-erc8004.ts` | Claude | ERC-8004 identities for a run's living minds on Hedera testnet, and the ENSIP-25 record (ERC-7930 address checked against ENSIP-25's example and CAIP-350) |
| `src/chain/evm.ts` (retry) | Claude | Contract calls tried again when the mirror node's simulation fails by chance with a "Safe … failed" reason |
| `src/run/final.ts`, `src/run/final-plan.ts`, `jobs:draft --final`, `CATALLAXY_ENV` in `src/run/env.ts` | Claude | The mainnet final run's command: a trained population as founders, a budget the builder caps, mainnet only with `--real-money`; the builder starts it |
| `src/run/config.ts`, `BID_SCHEME` in `src/run/env.ts` | Claude | A run's bid rule chosen from the environment: the paper's text (the default) or its released code (`fixed`), published in the run's founding message so a replay plays by the same rule |
| `src/replay/summary.ts`, `web/src/data/bids.ts`, the "Bid rule" column of the home board and cell of a run's strip | Claude | A replay can write what it found (`--summary`), publishing takes the run's bid rule from that file, and the dashboard prints it beside each run |
| `closedToBuying` in `src/desk/guardrails.ts` | Claude, from a finding of the builder's Codex audit | The swap tool refuses jobs that are not a purchase |
| `web/src/components/Mark.tsx`, `web/public/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `mark.svg`, `og.png` | Claude | The project's mark, drawn in code (twelve minds on a ring, each joined to the one five places round), as the header's logo, the icons and the link preview |
| `jobs/pilot/train/` | A frozen copy of `jobs/train` as drafted at ~12:45 AM on Sat Dec 5 | The jobs the first pilot played, kept so it can be replayed ([`docs/notes/pilots.md`](docs/notes/pilots.md)) |
| `jobs/scout-*.json` | Output of `npm run scout` | Facts about real tokens, read from the mirror node at one block |
| `jobs/train/`, `jobs/heldout/` | Drafted by `npm run jobs:draft` (Claude's code), then edited and approved by the builder | Each file is a brief and its hidden rule. The drafter picks the token and the thresholds and writes the brief from sentence patterns |
