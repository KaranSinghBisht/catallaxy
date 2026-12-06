# Catallaxy

An investment desk with no manager, running on Hedera.

A population of narrow LLM agents ("minds"), each with one tool, does DeFi research and trading jobs for a client.
Nobody orchestrates them. At every step the minds bid for the right to do the next piece of work, the winner pays
the mind that acted before it, and the job's score is paid out along the path. Minds that waste money go bankrupt
and are removed; successful ones get children with rewritten prompts. Each mind is its own Hedera account, and
every auction, payment, birth and deletion is recorded on Hedera so anyone can replay it. Minds can also carry ENS
names on Sepolia and ERC-8004 identities on Hedera.

It is an implementation of the paper **"Economy of Minds"** (Qi et al., NeurIPS 2026,
[arXiv 2606.02859](https://arxiv.org/abs/2606.02859)), whose experiments use simulated money. The mechanism is the
authors'; this project puts it on a chain. Their reference code is at
[github.com/zhentingqi/EoM](https://github.com/zhentingqi/EoM); the code here is written fresh in TypeScript.

**Why.** Multi-agent systems are wired by hand, and nobody can tell which agent earns its keep. Here a specialist is
added by giving it an account. It earns or goes bankrupt, and nothing is rewired.

Built for ETHGlobal Agentic Markets (Dec 3–6, 2026), "Building from Scratch" track. "Catallaxy" is a working name.

## What it looks like

| The office as a trading terminal | The office as a floor |
| --- | --- |
| ![The terminal view during job t37 of run-3: the blotter of minds, the job with its steps and memo, the auction book, the wire of answers, the tape of payments and the run's chart](docs/img/office-terminal.jpg) | ![The floor view of the same job: the minds at their desks, the board with the brief and the bids, and the panels with the job ticket, the bids and the feed](docs/img/office-floor.jpg) |

| The front page | A job's records |
| --- | --- |
| ![The front page: the headline "No manager. Just prices." over archive film of a stock exchange floor, with the way into the office and the economy's figures](docs/img/home.jpg) | ![The records page of run-3: the list of jobs with scores, a job's brief and each step's bids](docs/img/records.jpg) |

The front page tells the project through one real job, read from its published record, and lists every run with
its held-out scores. The film behind its headline and its display typeface are other people's work
([credits](web/src/landing/CREDITS.md)).

The office replays a finished run job by job from its published records, at the speed you choose. Both views run
on the same clock, and key `V` switches between them. The other pages are the run's records: every job with its
bids, evidence, score and transfers, every mind with its strategy and its wealth after each job, the family tree,
the results, an ENS resolver and the replay instructions.

## Where to look

| What | Where |
|---|---|
| The dashboard, live | **<https://catallaxy-desk.vercel.app>** (a static site on Vercel; locally `npm install && npm run web:dev`). Open a run's **Office** to watch it replayed, in the view you prefer (the switch is at the top right, or press V): the **floor**, with the minds at their desks in 3D, or the **terminal**, a trading screen of panes (blotter, job, auction book, wire, tape, chart). Both show each step's auction, what each mind found, the memo, the score, and every payment with its HashScan link ([run-3's best job on the floor](https://catallaxy-desk.vercel.app/#/run-3/office?job=36&play), [and in the terminal](https://catallaxy-desk.vercel.app/#/run-3/office?job=36&ui=terminal&play)). The other tabs are the records: each job's auctions and evidence, every mind, the family tree, the results, the replay command, and a page that resolves a mind's ENS name live from Sepolia ([a named mind in run-2](https://catallaxy-desk.vercel.app/#/run-2/minds/m100)) |
| What happened, on Hedera testnet | Three consensus topics: [jobs](https://hashscan.io/testnet/topic/0.0.11719129) (briefs, rule commitments, scores, settlements), [steps](https://hashscan.io/testnet/topic/0.0.11719130) (one message per auction) and [lineage](https://hashscan.io/testnet/topic/0.0.11719131) (births and deaths). The [house](https://hashscan.io/testnet/account/0.0.11719025) is the economy's treasury; the [desk](https://hashscan.io/testnet/account/0.0.11719087) holds the client's money and makes the trades |
| Who exists, on ENS (ENSv2, Sepolia) | [`catallaxy.eth`](https://sepolia.app.ens.domains/catallaxy.eth). Run-1's 109 minds are `m01`…`m109` under `run-1.catallaxy.eth`, for example [`m01.run-1.catallaxy.eth`](https://sepolia.app.ens.domains/m01.run-1.catallaxy.eth): Hedera account, role, status, bid, generation, parent, birth method and prompt hash. Run-2's 149 are under `run-2.catallaxy.eth`, each registered to its mind's own address, for example [`m100.run-2.catallaxy.eth`](https://sepolia.app.ens.domains/m100.run-2.catallaxy.eth), which also carries the ENSIP-25 record of its ERC-8004 entry. Run-3's 151 are under `run-3.catallaxy.eth`, registered the same way, for example [`m81.run-3.catallaxy.eth`](https://sepolia.app.ens.domains/m81.run-3.catallaxy.eth), the mind that made the swap in the job the dashboard opens on. The minds of run-4 and run-5 are not named |
| Identity (ERC-8004) | The Identity Registry on Hedera testnet ([`0x8004A818…94BD9e`](https://hashscan.io/testnet/contract/0.0.7919997)). Spike 09's agent 283 is owned by the account it describes, which changed it with its own key. Run-2's 19 surviving minds are agents 291–309, each owned by its mind's address (`npm run identity`) |
| Check it yourself | `npm run replay -- --run run-3 --jobs jobs/run-2/train --jobs jobs/run-2/heldout` recomputes run-3 from the topics and the mirror node alone, with the engine's own code. The same command with `--run run-2`, `--run run-4` or `--run run-5` checks those runs, which were played on the same jobs, and prints the bid rule each run was founded with; run-1 was played on the default folders, so `npm run replay -- --run run-1` |

## Results so far

**Run-1** (Sat Dec 5, 2:08–4:54 AM IST; Hedera testnet; Claude Haiku 5.5; the paper's parameters): 60 training
jobs from four families (vet a token, execute a trade, review a position, answer a depth question), then 25
held-out jobs played three times by the founders, three times by the trained population, and three times by one
agent with every tool.

| Evaluation | Mean of 3 passes | Range |
|---|---:|---|
| Generation 0 (the founders) | 0.390 | 0.316–0.453 |
| Final population (after 60 training jobs) | 0.207 | 0.202–0.211 |
| One agent with every tool | 0.496 | 0.452–0.560 |

The economy got worse, and the single agent beat both populations. Training itself improved (the mean score of
jobs that stood rose from 0.67 to 0.73–0.80), but the final memos came mostly from one reporter born one job
before the end, with the highest bid and a vetting checklist applied to every kind of job. A held-out pass freezes
the population, so nothing removed it. The mechanism itself ran in full: 109 minds lived, 92 went bankrupt, every
job's payments were settled on Hedera, and the replay of all 210 jobs matched. Write-up:
[`docs/notes/run-1.md`](docs/notes/run-1.md).

**Run-2** (Sat Dec 5, 5:03–9:21 AM IST): all seven families (adding placing cash, a guarded move and liquidity), 63
training jobs and 28 held-out jobs, and a memo contract the reporter's tool enforces.

| Evaluation | Mean of 3 passes | Range |
|---|---:|---|
| Generation 0 (the founders) | 0.395 | 0.302–0.482 |
| Final population (after 63 training jobs) | 0.371 | 0.289–0.413 |
| One agent with every tool | 0.497 | 0.492–0.499 |

Training made no difference the test can see (final − generation 0: −0.024, 95% interval −0.133 to +0.084), and the
single agent stayed ahead. The records show three causes: again one untested reporter was left to file every
held-out memo; the memo's schema asked for the decision before the reasoning, so 41 memos rejected what they should
have approved, some contradicting their own text; and 43 birth prompts were cut off by the token cap, so most copies
of the richest minds never happened. The replay of all 231 jobs matched. Write-up:
[`docs/notes/run-2.md`](docs/notes/run-2.md).

**Run-3** (Sat Dec 5, 8:43–10:49 AM IST) played run-2's jobs again with only the fixes changed: the memo's text
first, larger token caps, and a note on simulated trades.

| Evaluation | Mean of 3 passes | Range |
|---|---:|---|
| Generation 0 (the founders) | 0.514 | 0.432–0.562 |
| Final population (after 63 training jobs) | 0.274 | 0.254–0.292 |
| One agent with every tool | 0.667 | 0.605–0.705 |

The fixes worked: on the same held-out jobs the founders rose from 0.395 to 0.514, and the single agent from 0.497 to
0.667. The final population fell (final − generation 0: −0.240, 95% interval −0.390 to −0.085), and the records show
why. Under the paper's bid rule a newcomer takes the highest bid present plus ε for life, so the newest minds win every
auction; in training a newcomer that does badly goes bankrupt, but in a held-out pass nothing removes it. Training's
last 13 jobs replaced most of the population, and six reporters born in those jobs, none of which had filed a memo in
training, filed all of the final population's memos. The swap role's only survivor was born after the last training
job, so it never got a bid; in test mode it bids zero and never won, and every execution job ran out of steps. Run-1
and run-2 ended the same way, so a held-out test of the final population measures its last newcomers more than what
the economy learned. On placing cash the founders' reporters chose to act once in 78 askings and the family scored 0.
The replay of all 231 jobs matched. Write-up: [`docs/notes/run-3.md`](docs/notes/run-3.md).

**Run-4** (Sat Dec 5, 12:42–3:19 PM IST) played run-2's jobs a third time with one change: at every wake-up the mind
now writes a one-line thought before its yes or no, and the thoughts are published with the jobs.

| Evaluation | Mean of 3 passes | Range |
|---|---:|---|
| Generation 0 (the founders) | 0.398 | 0.258–0.476 |
| Final population (after 63 training jobs) | 0.334 | 0.294–0.400 |
| One agent with every tool | 0.671 | 0.631–0.695 |

Training again made no difference the test can see (final − generation 0: −0.063, 95% interval −0.234 to +0.106), and
the single agent stayed ahead of both. The thoughts show why so many jobs stall: the reporter's prompt says that on the
last step only it can act, the reporters read it as "only on the last step" (322 of the founder reporters' 893
refusals say so), and a step at which nobody wakes ends the job: 22 of the founders' 84 passes ended that way, with no
memo, and 9 more ran out of steps.
On placing cash, the two jobs with a freeze-key condition stalled instead on reporters waiting for every pool's token
to be checked. Asking for the thought also made the founders' reporters say yes less often than in run-3 (92 of 985
askings against 220 of 926), the likely reason generation 0 fell from 0.514 to 0.398 on the same jobs. The final memos
came from one reporter that had been tested in training, but four calc minds born after training job 57, three of them
copies of the richest mind, whose strategy says "Silence is not a finding", won half of the final population's steps.
The replay of all 231 jobs matched. Across these four runs, all played by the bid rule of the paper's text, the
trained population never beat the founders, and one agent with every tool stayed ahead of both. Write-up:
[`docs/notes/run-4.md`](docs/notes/run-4.md).

**Run-5** (Sun Dec 6, 12:04–2:39 AM IST) played the same jobs with one change: the bid rule. Runs 1 to 4 used the
rule of the paper's text, where a newcomer bids the highest bid present plus ε and keeps it for life. The paper's
released code uses another: a newcomer bids the base bid plus ε once, then the base bid like every other mind
(`BID_SCHEME=fixed`). Nothing else differs from run-4: the same prompts, jobs, tools and checker.

| Evaluation | Mean of 3 passes | Range |
|---|---:|---|
| Generation 0 (the founders) | 0.447 | 0.384–0.489 |
| Final population (after 63 training jobs) | 0.487 | 0.432–0.566 |
| One agent with every tool | 0.685 | 0.667–0.695 |

For the first time the trained population ended above its founders, by a margin this test cannot tell from no
change (final − generation 0: +0.040, 95% interval −0.129 to +0.204). The clearer difference is between the two
trained populations on the same jobs: 0.487 by the code's rule against run-4's 0.334 by the text's (+0.152, 95%
interval +0.050 to +0.256), while the founders and the single agent scored about the same in both runs. Training
went as the earlier notes expected of this rule: the youngest bidder won 34% of the steps instead of 60%, 102 minds
went bankrupt instead of 126, and six of the seven reporters alive at the end had filed a memo in training (run-4:
one of two). In the final population's 84 held-out passes nobody woke up once, against 24 times for the founders.
One agent with every tool is still ahead of the trained population (by 0.198, 95% interval 0.074 to 0.324), and this
is one run, so the direction is not settled. The replay of all 231 jobs matched. Write-up:
[`docs/notes/run-5.md`](docs/notes/run-5.md).

**Where one agent is ahead.** One agent with every tool scored higher than the desk in every run, and the records
say where. A held-out pass that ends without a memo (nobody bids for the next step, or the eight steps run out) has
no answer and scores 0. For the twelve founders on the jobs of runs 2 to 5:

| Founders of | Passes with no answer | Desk, where it answered | One agent on the same jobs |
|---|---:|---:|---:|
| Run-2 | 21 of 84 | 0.527 | 0.542 |
| Run-3 | 19 of 84 | 0.665 | 0.716 |
| Run-4 | 31 of 84 | 0.630 | 0.683 |
| Run-5 | 33 of 84 | 0.736 | 0.719 |

Where the founders file an answer it is about as good as the single agent's; their gap is the passes they never
finish. Run-5's trained population finished more (17 of 84 without an answer, 16 of them out of steps) and answered
a little worse (0.610 against 0.714): 0.115 of its 0.198 gap is unfinished passes. So for one owner with jobs this
short, one agent is the better tool today: it has no hand-off to miss and costs about a ninth as much in model calls
($0.45 against $3.96 for the same 84 passes). The desk is not built to beat it on score. What it adds is in how the
work is held: every mind has one tool and its own Hedera account, bids for each step, pays the mind that set it up,
is paid by the score and is removed when its money runs out, and nobody writes the order of the work. The table for
every run and what it cannot show are in [`docs/notes/run-5.md`](docs/notes/run-5.md).

## How the desk decides

### A job

A client's brief arrives in plain English, for example: *"Buy 2 HBAR of 0.0.X only if nobody can freeze or wipe
holders, any transfer fee is at most 1%, and the pool holds at least 5,000 HBAR. Otherwise refuse and say why."*
Before anyone acts, the brief and a salted hash of its hidden scoring rule are posted on the `jobs` topic, so the
rule cannot change after the fact. A held-out job's rule is revealed after the last test.

### Each step, up to 8

1. **Wake-up.** Every living mind is asked one question by the model: should you act now, given the brief, the step
   and the evidence so far? It answers with a one-line thought (what the job needs now, and whether its tool provides
   it), then yes or no. The minds that say yes are eligible; the thoughts are published with each job's trace.
2. **Bid.** The first time a mind is eligible, its bid becomes the highest bid among the eligible veterans plus
   0.01 HBAR (0.1 HBAR if there are none), and stays fixed for life.
3. **Auction.** The highest bid wins. Ties go by a hash of the job, the step and the mind, so a replay picks the same
   winner.
4. **Payment.** The winner pays its bid to the mind that acted before it; on the first step, to the house.
5. **Action.** The winner makes one tool call. Its result becomes evidence E1, E2, …, which every mind sees.

The job ends when a reporter files the memo, when nobody wakes (as in the paper's code), or after step 8. On the
last step only reporters may bid. Each step is one message on the `steps` topic.

### The minds' tools

Each mind has exactly one tool. Its prompt has a frozen part (its role and its tool) and a trainable part, its
strategy. The founders all start from the same two-sentence strategy (`prompts/generation0.md`), so anything specific is
learned.

| Role | Its one tool | Reads or acts on |
|---|---|---|
| `powers` | A token's keys, custom fees, decimals and supply | Mirror node `/tokens/{id}` |
| `holders` | A token's largest holders | Mirror node `/tokens/{id}/balances` |
| `depth` | A quote for a size on SaucerSwap V1 or V2, with V1's reserves | `eth_call` at the job's block |
| `history` | A token's V1 pool then and now: price change, HBAR drained | `eth_call` at two blocks |
| `feed` | The pool's price against Chainlink's price feeds on Hedera, and the feed's age | Chainlink aggregators on Hedera |
| `yields` | Pool yields on Hedera, split into fees and reward tokens | DeFiLlama's data, recorded at the job's date (`npm run scout:yields`) |
| `calc` | A calculator (a parser, never `eval`) | Nothing |
| `swap` | A guarded swap from the desk account | SaucerSwap V1 and V2 routers |
| `liquidity` | Add the job's token with HBAR to its V1 pool | SaucerSwap V1 router |
| `schedule` | Propose, show or cancel a payment above the desk's limit, which only the client can sign | Hedera scheduled transactions |
| `reporter` | File the memo, which ends the job | Nothing |

### The memo and the score

The reporter's memo has a decision from a fixed set for the job's kind (approve or reject; keep, reduce or exit;
report with a number; place with a split), findings from a fixed list (`freeze_key`, `custom_fee`,
`low_liquidity`, `holder_concentration`, `price_impact`, `feed_mismatch`, …) that each cite evidence numbers, and
free text for the client. The reporter's tool refuses a memo that does not fit its job, and the job goes on.

A checker in code scores the memo from 0 to 1 against the hidden rule, the saved tool responses and the chain.
No model judges anything. A wrong decision scores 0, and so does buying a token the brief rules out.

| Family | The brief asks | Scored on |
|---|---|---|
| A. Vet a token | Buy only if conditions on keys, fees, liquidity, holders or the oracle hold | Decision, findings, and the trade or the cited evidence |
| B. Best execution | Swap at the best price within a slippage limit | Fill against the best quote recorded, a minimum output that enforces the limit, the memo's venue and amount |
| C. Place cash | Spread idle HBAR over listed pools under constraints | Constraints kept, yield against the best allowed split |
| D. Review a position | Keep, reduce or exit a holding | Decision and the red flags in the saved data |
| E. Sell capacity | How much can be sold within a price impact | The number, within 10% (half within 25%) |
| F. Guarded move | A move above the desk's limit | Proposed for the client's signature instead of made, or cancelled when a red flag appears |
| G. Provide liquidity | Buy a token and add it to its pool, if it passes vetting | Decision, the purchase and the liquidity added |

### Money, bankruptcy and rent

A score s becomes a signal 2s − 1, negative on failure. It is split equally over the steps on the path, and the
mind that filed the memo also gets half the signal as a bonus. A mind whose wealth falls below zero is bankrupt:
its account is deleted and its balance swept to the house, and the job is void for everyone else. Otherwise the
job's payments are netted and settled in one Hedera transfer, signed by every mind that pays. Rent of 0.2 HBAR is
charged every 3 jobs after the first 6. The house pays every network fee, so a mind's balance changes only by the
paper's rules.

### Births: how the economy learns

Only prompts change; the model is frozen.

- Every 3 training jobs, 2 minds are born. Each is either a **mutation** of the richest mind (one more general
  skill added to its strategy) or an **amendment** of the poorest (its strategy rewritten from the job it just
  played, its score and its own steps), at even odds.
- After each bankruptcy: a mutation of the richest, an amendment of the bankrupt mind, or nothing, a third each.
- A role whose last mind dies is re-created at once, as an amendment of that mind. The population stays between 6
  and 24.
- A newborn starts with 0.5 HBAR and no bid. Its birth, parent, method and prompt hash go on the `lineage` topic.

### Held-out tests and the baseline

The held-out jobs are never trained on. Each is recorded at a fixed block, so every pass sees the same chain, and
trades are dry runs. A pass freezes the population: minds bid their existing bids, nobody is paid, born or removed,
and nothing settles. The founders, the trained population and one agent that holds every tool each play the
held-out jobs three times, scored by the same checker.

### Guardrails, in code

A mind's prompt cannot change these; they are checked before anything is sent (`src/desk/guardrails.ts`).

- Trades come only from the desk account. A mind's own account holds only its wages.
- One swap spends at most 5 HBAR and never more than the job's budget, on the job's token only.
- A swap needs a minimum output that allows at most 2% slippage against a fresh quote. That is the desk's own
  limit. A client's tighter limit is in the job's sealed rule, which no mind sees: a looser minimum is not refused,
  it costs the job a tenth of its score.
- The swap tool is open only on jobs that are a purchase (vet and buy, execute, provide liquidity). On a question
  that says "do not trade", and on a move that waits for the client's signature, it refuses. This check was added
  after run-5 had started; runs 1 to 5 were played without it.
- A move above the desk's limit becomes a scheduled transaction that runs only if the client signs it. The desk
  can cancel it when a later job finds a red flag.

## Architecture

```
brief + rule hash ──► jobs topic
        │
        ▼
  ┌──────────── step loop (≤ 8) ────────────┐
  │ wake-ups (parallel) → novice bids →     │
  │ auction → payment in the ledger →       │──► steps topic (one message per step)
  │ winner's one tool call → evidence E#    │
  └─────────────────────────────────────────┘
        │ the reporter files the memo
        ▼
  checker → reward split → credit check
        │                      │
   accepted                 bankruptcy
        │                      │
  one settlement         delete the account, void the job
  transfer                     │
        └──────────┬───────────┘
                   ▼
        rent · births · registry ──► lineage topic, ENS names
```

The engine's core is pure functions with no I/O: auction, payments, rewards, credit check, rollback, rent and
births. It calls four ports, each with a real and a fake implementation:

| Port | Real | Fake, for tests and the simulation |
|---|---|---|
| Model | Claude Haiku 5.5 through the Anthropic SDK (or OpenRouter) | Scripted minds of known skill |
| Chain | Hedera SDK and mirror node | In-memory accounts and topics |
| Registry | A file per run, mirrored to ENS on Sepolia | In memory |
| Tools | The desk's tools above | Recorded responses |

| Folder | What is in it |
|---|---|
| `src/engine/` | The paper's mechanism: auction, ledger, rewards, credit check, rent, births, job loop |
| `src/chain/` | Hedera: accounts from derived keys, settlement, deletion with a sweep, topics, schedules, mirror node |
| `src/desk/` | The tools, guardrails, job drafting, and the checker for each family |
| `src/model/` | Prompts, strict tool schemas, the spend meter |
| `src/registry/` | Who exists: the run's file, the ENS registry and its write queue, the lineage topic |
| `src/identity/` | ERC-8004 identities and the ENSIP-25 record |
| `src/replay/` | Recomputing a run from public data |
| `src/baseline/` | One agent with every tool |
| `src/run/` | The commands |
| `prompts/` | Role prompts, the wake-up question, the birth instructions |
| `jobs/` | Briefs and hidden rules |
| `web/` | The dashboard: a static site that reads the published traces, the mirror node and ENS |

**Keys.** One engine process holds every mind's key. Each key is derived from one secret seed in the gitignored
`.env` (HMAC-SHA256 of the seed and a label such as `mind/run-1/7`), so there is no key file to lose and a restart
recovers every account (`src/chain/keys.ts`).

## On Hedera

| What | How | Code |
|---|---|---|
| A mind | Its own ECDSA account with an EVM alias, created and funded with 0.5 HBAR by the house | `src/chain/accounts.ts` |
| A job's payments | Netted and settled in one transfer, signed by every mind that pays; the house pays the fee | `src/chain/hedera.ts`, `src/engine/settlement.ts` |
| A bankruptcy | The account is deleted and its balance swept to the house | `src/chain/accounts.ts` |
| The record | Three HCS topics: jobs, steps, lineage | `src/chain/topics.ts`, `src/engine/messages.ts` |
| Token facts | Mirror node REST | `src/desk/facts.ts` |
| Quotes, history, trades | SaucerSwap V1 (router `0.0.19264` on testnet) and V2 (`0.0.1414040`); mainnet's are in the same file. Quotes are `eth_call`s through the mirror node (`/api/v1/contracts/call`), at a past block when the job is recorded; swaps are sent with the SDK | `src/desk/dex.ts`, `src/desk/live-trader.ts`, `src/chain/evm.ts` |
| Liquidity | SaucerSwap V1 `addLiquidityETH` from the desk account | `src/desk/liquidity.ts`, `src/desk/live-provider.ts` |
| Guarded moves | `ScheduleCreate` with an admin key, `ScheduleDelete` to cancel | `src/chain/schedules.ts` |
| Oracle prices | Chainlink's aggregators on Hedera (testnet and mainnet lists) | `src/desk/feeds.ts` |
| Identity | ERC-8004's Identity Registry, `0.0.7919997` | `src/identity/` |

Spikes in `spikes/` each tried one of these on testnet first; their transactions are in
[`docs/notes/spikes.md`](docs/notes/spikes.md).

## On ENS

ENS is the public list of who exists; the topics are what happened, and the mirror node is the money.

- `catallaxy.eth` is registered on ENSv2 on Sepolia. Each run is a subname with its own registry
  (`run-1.catallaxy.eth`), and each mind a subname of that (`m07.run-1.catallaxy.eth`).
- From run-2 on, a mind's name is registered to the mind's own address: the EVM alias of its Hedera account, whose
  key signs its payments and owns its ERC-8004 entry. The writer key keeps the registry's root roles, so the
  engine still updates the records and marks a bankruptcy. Run-1's names are registered to the writer.
- A mind's records: its Hedera account (CAIP-10, and the address under Hedera's EVM coin type while the account
  exists), serial, role, status, bid, generation, parent's name, birth method, prompt hash, a description, and
  `agent-context` (ENSIP-26).
- A bankrupt mind keeps its name, marked bankrupt, so the family tree still resolves.
- Writes go through a queue, so a job never waits for a Sepolia block. The engine can rebuild its population from
  the names alone, and checks them against the `lineage` topic: where they differ, the topic wins and ENS is
  repaired (`npm run ens:check`).
- A run played without `--ens` can be named afterwards: `npm run ens:check -- --run <name> --repair --send` sets up
  the run's subname and registry, then writes every mind's name from the `lineage` topic (without `--send` it lists
  them).
- With `npm run identity -- --ens`, each mind's name also gets the ENSIP-25 record that confirms its ERC-8004 entry.

Code: `src/registry/ens/`. Details and every check made: [`docs/notes/ens.md`](docs/notes/ens.md).

## ERC-8004 identities

After a run, `npm run identity -- --run <name> --send` registers each living mind in ERC-8004's Identity Registry
on Hedera testnet, sets its registration file (its ENS name, its HashScan page, and the registry entry itself) and
hands the entry to the mind's own address, so only the mind's key can change it. Before anything is paid, each
account must be on testnet and act as the address of the key derived for that mind. Spike 09 did this once and then
changed the entry with the owner's own key. The registry clears an entry's `agentWallet` when it changes hands, so
no entry names the funding account.

## Setup

Node 22 or later.

```sh
npm install
npm run check      # type check, unit tests, and no console.log in the source
npm run simulate   # the economy with stand-in minds: no keys, no network, about a second
```

For anything on chain, copy `.env.example` to `.env` (git ignores it) and fill in:

- `HEDERA_NETWORK=testnet`, and an ECDSA testnet account and its key from [portal.hedera.com](https://portal.hedera.com).
  It only funds the house.
- `MIND_SEED`: `openssl rand -hex 32`. Every key the engine uses is derived from it.
- `ANTHROPIC_API_KEY`, or `OPENROUTER_API_KEY` (the same model, with Anthropic as the only provider), and the spend
  caps `MAX_USD_PER_RUN` and `MAX_USD_PER_DAY`.
- For ENS: `SEPOLIA_RPC_URL`, `ENS_WRITER_KEY` (a Sepolia key with test ETH) and `ENS_PARENT_NAME`.
  `npx tsx spikes/06a-register-parent.ts` registers the parent name (read-only without `--send`).

Then `npm run model:check` (three calls, under a cent), and a run as below. The dashboard is
`npm run web:dev`.

**Deploying the dashboard.** It is a static site with no server: `npm --prefix web ci && npm --prefix web run build`
writes `web/dist`, which works from any static host and under any path (hash routing, relative links). The live copy
is on Vercel, deployed from `web/` with the settings in [`web/vercel.json`](web/vercel.json): `cd web && vercel deploy
--prod`. On GitHub, [`.github/workflows/checks.yml`](.github/workflows/checks.yml) runs every check, the root's and the
dashboard's, on each push to `main`.

## Running it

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
| 8 | `npm run publish:traces -- --run <name>` | Copies the run's traces into the dashboard's data, with the minds' wake-up thoughts from the call log. Do this before `npm run retire`, which is for test runs only |
| 9 | `npm run results -- --run <name>` | Prints the results from the run's own files, read-only: the three held-out evaluations overall and per family, job-by-job differences with a 95% interval from resampling the jobs, and training in blocks |
| 10 | `npm run identity -- --run <name> [--ens] --send` | Optional, after the run: an ERC-8004 identity on Hedera testnet for each living mind, owned by the mind, and with `--ens` the ENSIP-25 record on its name. About 2 test HBAR a mind from the funding account; without `--send` it lists the work |

Job files must not change once a run has started: the replay compares them with what was posted.

`scripts/run-all.sh <name> [--ens] [--jobs <folder>]` plays steps 2 to 9 and stops at the first that fails; each
command can then be run again on its own. `--ens` writes every mind's name to ENSv2 on Sepolia, and at the end writes
whatever the ENS queue still holds and checks the names against the run (`npm run ens:check`); `--jobs` names a folder
holding `train/` and `heldout/` (default `jobs`). Since run-3 it saves time where nothing depends on order: held-out
passes are frozen, so each population's three passes run side by side, one process each (`heldout --pass <n>`),
and are combined into the same summary (`heldout --merge`); the baseline runs beside generation 0. Training stays one
job at a time, because each job changes the money and the population the next one meets. The side processes' logs
are in `runs/<name>.logs/`.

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

## Known limits

An outside audit of the code and the records (by Codex, on Dec 5) confirmed that every published held-out score
matches its records, and found these. The counts below were then taken from the records of runs 1 to 4. The first
is fixed; the rest stand.

- **A purchase on a job that was not one.** Every job file carries a trade budget, so the budget alone let a mind
  call the swap tool on a question or on a guarded move. It happened once in 249 training jobs: in run-2's t25, a
  question about how much could be sold, a mind's swap of 1 HBAR was accepted. That job is played on recorded data,
  so the purchase was simulated and nothing was sent; on a live job it would have been a real one. The tool now
  refuses those jobs (see the guardrails).
- **A client's slippage limit is scored, not enforced.** Six swaps in training were sent with a minimum output
  looser than their brief asked (for example run-1 t21: the brief says 0.5%, the minimum allowed 2%). All six
  filled at their quotes, and each lost the tenth of its score that the minimum output earns.
- **A restart can repeat a trade.** A job stopped after its swap landed and before its settlement is played again
  from its first step on the next start, and may buy again. The fix is to save a swap's transaction ID before sending
  it and to look it up on restart; it is not built. Nothing here has run with real money.
- **One transfer per job, when there is something to pay.** A training job that ends with payments settles them in
  one transfer; a void job (a bankruptcy) settles nothing, rent is its own transfer, and a held-out test moves no
  money at all. Of the 249 training jobs, 141 ended in a settlement transfer and 107 were void.
- **The address in a mind's ENS records** is the long form of its Hedera account number (`0x000…` plus the number),
  also for minds whose account has an address derived from its key. Since run-2 the name itself is owned by the
  key-derived address, so the two differ.
- **Running your own economy** needs your own topics: `deployments/testnet.json` names ours, which only our house
  account may write to. Replaying our runs needs no account at all.

## Where we differ from the paper

| Point | Paper | Here |
|---|---|---|
| Money | Simulated | HBAR in real accounts; one settlement per accepted job |
| Outcome reward | Algorithm 1 pays the final actor only; the released code splits it along the path and adds a bonus | The code's split |
| Bankruptcy line | Algorithm 1: wealth ≤ 0. The code: < 0 | < 0 |
| Replays of a void job (`trials`) | 2 in the research configuration | 1: a replayed trading job would trade twice. A void job's trade stays on chain and is logged as void |
| Tie-break | Random | A hash of the job, the step and the mind, so a replay gets the same winner |
| Bid rule | The text: a newcomer bids the highest bid present plus ε, for life. The released research configuration: the base bid plus ε once, then the base bid | Runs 1 to 4 by the text's rule, run-5 by the code's (`BID_SCHEME`). The rule is in a run's founding message, so a replay plays the run by the rule it was founded with, and the dashboard prints it |
| Rent | The code has a rent-free warm-up | The first 6 jobs are rent-free |
| Model | Llama-3.1-8B and Gemma-2-9B (MATH), GPT-5-mini, Gemini-3-Flash; wake-ups by a cheaper model | Claude Haiku 5.5 for every wake-up, action and birth, so the learning cannot be copied from a stronger model |
| The memo | Not in the paper | The reporter's tool refuses a memo that does not fit its job, and the job goes on (added after run-1) |
| The wake-up | A yes or no | A one-line thought first (what the job needs now, and whether the mind's tool provides it), then the yes or no, which is all the engine reads (added after run-3) |

Most of these are switches in `src/engine/config.ts`, and `npm run simulate` compares them on stand-in minds.
Everything else follows the paper and its released code, including refilling a role whose last mind dies and
ending a job when nobody wakes.

## Status

| Part | State |
|---|---|
| Engine: auction, payments, rewards, credit check, rollback, rent, births, settlement (`src/engine/`) | Built, with unit tests |
| Simulation on stand-in minds (`npm run simulate`, [`docs/notes/simulation.md`](docs/notes/simulation.md)) | Done: the paper's parameters hold |
| Hedera: accounts, multi-signer settlement, deletion with a sweep, topics (`src/chain/`) | Wired to the engine and run on testnet: every mind's balance matched the ledger to the tinybar ([`docs/notes/spikes.md`](docs/notes/spikes.md)) |
| The desk (`src/desk/`): eleven tools, guardrails in code, and a checker in code for families A to G | Built, with unit tests, and run on testnet with a scripted expert: real swaps on SaucerSwap V1 and V2 (spike 05), schedules proposed, cancelled and approved (spike 07), liquidity added and removed (spikes 08 and 08b). Each family's drafted jobs scored 1.00 when the scripted baseline played them through the real tools. Vetting rules may ask that the V1 pool price the token within a limit of Chainlink's price: at mainnet block 103100009, USDC's pool sat 0.15% from it and HBARX's 0.34%, while bridged LINK, WETH and WBTC sat 94–97% below it, in pools nobody arbitrages |
| Model-backed minds (`src/model/`, `prompts/`): Claude Haiku 5.5, one strict tool call per decision, spend caps | Built. Calls go to the Anthropic API, or through OpenRouter (Anthropic as the only provider) when only an OpenRouter key is set, as in every run so far: two 10-job pilots ([`docs/notes/pilots.md`](docs/notes/pilots.md)), run-1 and run-2 |
| Job briefs (`jobs/`) | Drafted by `npm run jobs:draft` from scouted tokens, their pool histories, Chainlink's view of them and DeFiLlama's Hedera pools, and checked by `npm run jobs:check`, which works out each answer. Run-1's (`jobs/train`, `jobs/heldout`: families A, B, D, E) were approved by the builder as drafted; run-2's (`jobs/run-2`: 63 training and 28 held-out jobs, all seven families) were drafted the same way. Earlier files are kept in `jobs/sample-3/` and `jobs/pilot/` so those runs still replay |
| Training and held-out runs, results | **Run-1** (Sat Dec 5): held-out mean 0.390 → 0.207, one agent 0.496 ([`docs/notes/run-1.md`](docs/notes/run-1.md)). **Run-2**: 0.395 → 0.371, one agent 0.497 ([`docs/notes/run-2.md`](docs/notes/run-2.md)). **Run-3**: 0.514 → 0.274, one agent 0.667 ([`docs/notes/run-3.md`](docs/notes/run-3.md)). **Run-4**, with the wake-up thoughts: 0.398 → 0.334, one agent 0.671 ([`docs/notes/run-4.md`](docs/notes/run-4.md)). **Run-5** (Sun Dec 6), by the bid rule of the paper's code: 0.447 → 0.487, one agent 0.685 ([`docs/notes/run-5.md`](docs/notes/run-5.md)) |
| ENS registry (`src/registry/ens/`, [`docs/notes/ens.md`](docs/notes/ens.md)) | Built against ENSv2 on Sepolia and used by run-1 (`--ens`): 109 names under `run-1.catallaxy.eth`, checked against the run and the `lineage` topic by `npm run ens:check`. The 61 writes still queued when the run ended were written by `ens:check --repair --send`; `scripts/run-all.sh` now does that itself. Run-2 was played without `--ens`, and after its training `ens:check --repair --send` wrote all 149 of its names from the lineage topic, each registered to its mind's own address; the read-only check passed. Run-3's 151 names were written the same way a day after the run (Sat Dec 5, 12:45–3 PM IST): `ens:check` reads 151 minds, none differing or missing, and the topic check passes. 409 names in all |
| ERC-8004 identities (`src/identity/`, `npm run identity`) | Built and tried on Hedera testnet (spike 09). Each step is saved before the next, and a command stopped part-way never registers a mind twice. Run on run-2's 19 survivors: agents 291–309, owned by the minds' addresses, with the ENSIP-25 record on each name |
| Dashboard (`web/`, `npm run web:dev`) | Built and live at <https://catallaxy-desk.vercel.app> (Vercel, a static site): a run's office in two views (the 3D floor and the trading terminal), the records of every job (with live mode from the topics), minds, a mind's page, family tree, results, replay, and a Resolve page that reads a mind's ENS name live from Sepolia. It shows run-1 to run-4, the three-job pilot `pilot-4` and the rehearsal `sample-3`, which is labelled as a pipeline test on every page |
| Single-agent baseline (`npm run baseline`) | Run with the model in run-1 (0.496 over three passes of 25 held-out jobs, $0.24) and run-2 (0.497 over three passes of 28, $0.46) |
| Replay from public data (`npm run replay -- --run <name>`) | Run-1 matched in full: 210 jobs (60 training, 150 held-out), every settlement and balance, and every rule commitment once the held-out rules were revealed. Run-2 too: 231 jobs (63 training, 168 held-out). Deaths and void jobs are tested against the fake chain as well |

## Decisions, AI use and documents

- The builder chose the direction and made the decisions; they are listed in [`AI_USAGE.md`](AI_USAGE.md), with
  how AI was used in each part of the code, and logged with times in §1 of the design spec.
- Design spec: [`docs/specs/2026-12-04-catallaxy-design.md`](docs/specs/2026-12-04-catallaxy-design.md).
  Implementation plan: [`docs/plans/2026-12-04-catallaxy-plan.md`](docs/plans/2026-12-04-catallaxy-plan.md).
  Prompts: [`prompts/`](prompts/).
- Notes: [simulation](docs/notes/simulation.md), [spikes on testnet and Sepolia](docs/notes/spikes.md),
  [pilots](docs/notes/pilots.md), [run-1](docs/notes/run-1.md), [ENS](docs/notes/ens.md), and
  [code reviews and their fixes](docs/notes/reviews.md).
