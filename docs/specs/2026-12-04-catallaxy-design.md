# Catallaxy — design spec

An investment desk with no manager: the "Economy of Minds" paper (NeurIPS 2026, arXiv 2606.02859) running for real
on Hedera, with ENS as its registry.

- **Written:** Fri Dec 4, 2026, ~1:45 AM IST, after hacking began (Thu Dec 3, 10:30 PM IST). ETHGlobal Agentic Markets,
  solo, "Building from Scratch" track.
- **Status:** written by Claude from the design discussion with the builder. Sections 2–3 follow the direction the
  builder approved, and §4 is the paper's mechanism. Sections 5–13 were Claude's proposals; the builder accepted
  them and the choices in §16 on Fri Dec 4, ~2 AM IST. The first commit of this file predates any code.
- **Name:** "Catallaxy" is a working name (Hayek's word for the order a market produces). The builder may rename it.
- **Markers:** ✅ checked against an official source or a live endpoint · ⚠️ secondhand or estimated · ❓ unknown,
  to be tested by a spike.

## 1. Decision log

| When (IST) | Who | Decision |
|---|---|---|
| Thu Dec 3, ~12 PM | Builder | Implement a research paper faithfully and for real on Hedera, not a simulation. Paper chosen: Economy of Minds |
| Thu Dec 3, ~5:40 PM | Builder | The economy's job is a DeFi desk on Hedera |
| Thu Dec 3, ~6:20 PM | Builder | Rejected a cut-down version (four minds, swap only) as too primitive: the auction decides nothing when the tools always run in the same order. Asked for analysts and more market actions |
| Thu Dec 3, ~6:35 PM | Builder | Approved the broader desk in §3, built in layers |
| Fri Dec 4, ~1:35 AM | Builder | Start building |
| Fri Dec 4, ~1:45 AM | Claude (proposed) | Engine and on-chain layer (§5–§7), models and budget (§8), tests (§9), dashboard and demo (§10–§13). Defaults are in §16 for the builder to confirm or change |
| Fri Dec 4, ~2 AM | Builder | Accepted Claude's recommended defaults in §16 and the plan |
| Fri Dec 4, ~2:30 AM | Claude, from the simulation | Every starting role is kept alive, as in the paper's code (§4). The first draft protected only the Reporter and `swap`; in simulation that let needed roles die out and results fell below the start. Other parameters stay as in §4. Evidence: `docs/notes/simulation.md` |
| Fri Dec 4, ~7:09 AM | Claude, while building (each is open to change) | **Scoring details the first draft left open (§3.3).** (a) Buying a token the brief rules out scores 0, whatever the memo says. (b) A fill further from the best quote than the allowed slippage earns nothing for the fill, so trading on the worse venue costs most of the score. (c) A trade of the wrong size is not the trade asked for and scores 0 for execution. |
| Fri Dec 4, ~7:09 AM | Claude, while building | **Jobs name their network and may carry a snapshot (§3.2).** A recorded job reads its facts as of a block and trades as a dry run, on testnet or mainnet. So recorded jobs about real mainnet tokens (which have the freeze keys and fees that testnet tokens lack) can be used for held-out tests and, if the builder agrees, in training alongside live testnet jobs. Nothing is ever sent on mainnet by these commands. |
| Fri Dec 4, ~7:09 AM | Claude, while building | **Model calls (§8).** Wake-ups and actions: thinking off, one forced strict tool call. Births: thinking on, since a rewrite is only as good as its diagnosis. A mutation sees the parent's strategy only; an amendment sees the brief, the score, the checker's notes (which name the right answer) and the trajectory, as in the paper. Starting population: one mind per role plus a second reporter, all with the same one-line strategy. |
| Fri Dec 4, ~7:20 AM | Claude, from a probe | **A V2 quote is the swap itself, simulated.** Mainnet's V2 quoter is blacklisted on the public mirror node and relay, so the desk asks the V2 router what the buy would return, without sending it. On testnet this equals the quoter to the unit. A failed read is now an error, never "no pool". Evidence: `docs/notes/spikes.md` |
| Fri Dec 4, ~7:35 AM | Claude, from a review | **A job cannot be abandoned once it has settled.** If the model becomes unavailable during the births, the job is finished without it and the run stops after. The engine reports a state that matches the chain after every chain write, and the training command saves it. An unanswered model call stops the run and costs no mind anything. Evidence: `docs/notes/reviews.md` |
| Fri Dec 4, ~2:25 PM | Claude, while building | **A mind's public record names its account.** The registry entry and the birth message carry the mind's Hedera account, and every topic message names its run (several runs share the three topics). A stranger can then tie a mind to its account and replay a run without the engine's keys. Until the ENS registry is connected, the registry is a file in the run's folder. |
| Fri Dec 4, ~2:35 PM | Claude, from the drafted jobs | **What the drafted jobs must test (§3.2).** (a) Rejections take the findings in turn (pause key, fee, freeze key, thin pool, wipe key, concentrated holder, KYC key), because the first draft rejected almost only for thin pools and concentrated holders. A rejection makes no trade, so it may be about a token the desk could not trade fairly. (b) Where both venues quote, the brief's slippage limit is tighter than the gap between them (by a quarter), so the worse venue cannot score in full; tokens whose venues are closer than that get no execution job. |
| Fri Dec 4, ~2:35 PM | Claude, from a sample run | **The minimum output is judged by the quote the desk was shown (§3.3).** In a testnet run a pool moved 0.0015% in the desk's favour between the quote a mind saw and its swap, and a minimum set exactly at the brief's limit lost its tenth of the score. The minimum now passes if it is within the limit of the quote at the time of the swap or of the latest quote the `depth` tool had shown for that venue and size. |
| Fri Dec 4, ~9:00 PM | The builder | **Model calls go through OpenRouter.** The minds are still Claude Haiku 5.5 with the same prompts, tools and caps: the Anthropic SDK is pointed at OpenRouter's endpoint for the same Messages API, and each request names Anthropic as the only provider with no fallback, so the price the spend meter counts at holds (`src/model/client.ts`). An Anthropic key, if one is ever set, is used instead |
| Sat Dec 5, ~1 AM | Claude, while building | **Layer 2 begins with family E (§3.2, §3.3).** A depth question asks how much of a token one sale on SaucerSwap V1 can take while its average price stays within a limit of a tiny sale's price; the brief defines price impact this way, so there is one right answer. It is always asked of a recorded block, even among training jobs, and never trades. The checker computes the exact answer from the V1 pool's reserves at that block: the pool formula with its 0.3% fee equals the router's own quotes at past blocks on mainnet and testnet. The memo gains `answer_units` and a `report` decision, and the `calc` tool joins the founders. Jobs are drafted in blocks of two vetting jobs, one execution job and one depth question. The rehearsal's job files are kept in `jobs/sample-3/` so that `sample-3` still replays |
| Sat Dec 5, ~1:10 AM | Claude, from the first pilot with the real model ([`docs/notes/pilots.md`](../notes/pilots.md)) | **Three fixes and a bigger run.** Ten jobs cost $0.072 and took about 8 minutes, so training grows from 30 to 60 jobs and the held-out set from 20 to 25 (five blocks), still far under the $5 run cap. Fixed: the memo's text limit (800 → 1,500 characters; memos ran 470–870), the wake-up reply's token cap (64 → 256; 4 of 320 replies were cut off and counted as no), and the depth tool now says a V1 pool is constant-product with a 0.3% fee. The minds' own mistakes (units, filing early, asking one venue) were left for the economy to learn |
| Sat Dec 5, ~1:40 AM | Claude, while building | **Family D (§3.2): a review with one analyst, `history`, and three red flags.** Exit if the price in HBAR on V1 has fallen more than the brief's limit since the purchase; otherwise reduce if the pool lost more than its limit of HBAR, or if selling the whole position in one swap would move the price more than its limit; otherwise keep. Scored like A (§3.3). The `flows` and `feed` analysts (§3.1) are not built: holder flows and a price feed would add red flags, but D already needs three roles (history, calc, reporter). Testnet pools barely move (249 of 252 past points within 3%), so training's reviews also use half of the mainnet tokens with a history, dealt out so training and held-out never share one |
| Sat Dec 5, ~2:10 AM | Claude, from the second pilot ([`docs/notes/pilots.md`](../notes/pilots.md)); the job briefs approved by the builder | **The swap tool states the desk's limits; the real run starts.** The limits (§6) were enforced in code but written nowhere a mind could read them, and a swap mind spent four steps guessing a minimum output. The tool's description now gives them. The builder approved the 85 briefs as drafted and the run with `--ens` ("Run as drafted", "Yes, use --ens"), so `run-1` plays the order of a run with `scripts/run-all.sh run-1 --ens` |
| Sat Dec 5, ~2:40 AM | Claude, while building; a trial of the baseline with the real model | **Family C (§3.2, §3.3): placements among DeFiLlama's Hedera pools.** A placement asks how to split a sum of HBAR among the pools DeFiLlama tracked on Hedera at a recorded mainnet moment (18 pools, on SaucerSwap V1 and Isle Finance), under conditions drawn at random (a TVL floor, no token that can be frozen, single-token pools only, fee yield only, a cap per pool, a cash floor) and kept only if they change the answer. The new `yields` analyst reads each listed pool's TVL and yield on the job's date (figures more than three days old count as missing: DeFiLlama's history has gaps), and `powers` tells which tokens can be frozen. The checker works out the best allowed plan (by counted yield, each pool up to the cap, the rest as cash) and scores 0.8 × the plan's yield ÷ the best, plus 0.2 for citing the yields that show each placed pool; a plan that breaks a condition scores 0, and a pool listed at 0% is ignored. Nothing is executed, so §3.3's execution part is dropped: the pools are on mainnet and the jobs are recorded. The `staking` analyst (§3.1) is not built: the mirror node's `/network/stake` gives today's rates only (it ignores a timestamp), so a recorded job could not be checked. The trial (15 placements) also showed that Haiku often makes several tool calls in one reply and that OpenRouter does not pass `disable_parallel_tool_use`: the baseline lost 31 steps. It now plays the first call, as a mind's reply is read, and its prompt no longer says "six tools" (commit `9a3c12f`, on main before run-1's baseline step). A second trial lost 15 steps to replies cut off by the output cap; the baseline now plays the first whole call of such a reply (commit `ae68a83`, also on main before that step) |
| Sat Dec 5, ~3:10 AM | Claude, while building; spike 07 and two trials of the baseline with the real model | **Family F (§3.2, §3.3, §3.4): a guarded move, one job each.** A move above the desk's limit is a payment from the client's account into the desk, held as a scheduled transaction that runs only when the client signs it. The desk pays for the schedule and holds its admin key, so it can cancel a move but never approve one: spike 07 showed that a signature on the ScheduleCreate counts toward the inner transaction, so a move the desk could sign alone would run at once. A new `schedule` role proposes, shows and cancels moves. A job is one of two kinds. In `propose`, the desk proposes the move if the token meets the brief's conditions. In `pending`, the move already waits when the job starts (the desk schedules it when the job's tools are first used, standing in for an earlier job's proposal), and the desk lets it stand or cancels it. §3.2's "a later job cancels it" is dropped: a job whose answer depended on what an earlier job did could not be played three times from the same start in the held-out passes. The conditions are family A's, drafted the same way, and so is the score: approve or reject; 0.6 for the right decision, 0.2 for the findings, 0.2 for the follow-through (the proposal of the brief's size; the evidence cited for each problem, for a waiting move only once it is cancelled; for a move left to stand, the facts looked up for each condition). A swap, a move left waiting on a token that fails, or a cancelled move on a sound one scores 0. The first trial used separate decisions `keep` and `cancel` and scored 0.215, mostly because Haiku filed `reject` after the right action; with approve and reject the second scored 0.438 (`docs/notes/pilots.md`). Training moves are live on testnet; held-out moves are recorded and schedule nothing. The swap refusals now say that the depth tool gives the quote a minimum output must be set from: run-1's swap minds kept guessing 1 |
| Sat Dec 5, ~3:40 AM | Claude, while building; spikes 08 and 08b, a trial with the scripted expert | **Family G (§3.1 role 12, §3.2): provide liquidity, with a `liquidity` trader.** If the token passes a rule drafted as for family A, the desk buys it with the brief's HBAR and the `liquidity` role adds what it bought, with as much HBAR again, to the token's SaucerSwap V1 pool (`addLiquidityETH` after an allowance); if not, it buys nothing. As the router does, the pool takes both sides at its ratio and the rest stays with the desk; the 2% limit guards only a price move before the addition lands. The score is family A's, with the follow-through split between the purchase and the addition (full from 95% of the brief's HBAR in the pool). Role 12 only adds: taking liquidity out works from code (spike 08) but used 2.37M gas, 4.29 HBAR on testnet, more than the desk's positions are worth, so no job asks for it. A block of jobs is now one of each family, A to G. The same trial found that the mirror node's simulation of a V2 swap at a fixed block reverts by chance about one time in five ("Safe token transfer failed!", "Safe mint failed!"), so a recorded job could see a V2 pool in one pass and none in the next; such calls are now tried up to five times. Run-1's recorded V2 quotes were read before this fix. |
| Sat Dec 5, ~4:30 AM | Claude, from run-1's held-out passes | **A memo must fit its job (§3.3).** On the first 57 of its 75 held-out evaluations, run-1's trained population scored 0.195 against generation 0's 0.390, although training scores had risen from about 0.25 (jobs 11–30) to about 0.46 (jobs 41–60). The losses were in the memo's form: 10 of 13 reviews (D) were filed as `report`, whose text named the right verdict ("the verdict is EXIT"), so D fell from 0.64 to 0; 12 of 13 execution jobs (B) were closed with `reject` and no trade, so B fell from 0.41 to 0; and no depth question (E) in training or held-out was ever answered with a number. One reporter role closes every family, and its evolved strategies mixed their forms. The reporter's tool now refuses a memo that does not fit its job: a vetting job, a guarded move or a liquidity job takes approve or reject; an execution job takes approve, filed after a swap went through; a review keep, reduce or exit; a question report with answer_units; a placement place with allocation. A refusal costs the step, as any refused tool call does, but not the job. The baseline files through the same tool, and the engine and its parameters are unchanged |
| Sat Dec 5, ~4:10 AM | Claude, while building; reads of Chainlink's feeds on mainnet and testnet | **The `feed` analyst (§3.1 role 10) and two oracle conditions in the vetting rule (§3.2).** The tool reads Chainlink's feeds on Hedera (addresses from Chainlink's own lists) and the token's V1 pool as of the job's block, and returns both prices in HBAR, the gap between them and each feed's age. A vetting rule (families A, F and G) may ask that the pool price the token within a limit of Chainlink's price (`maxGapBp`, finding `feed_gap`, the `feed_mismatch` of §3.3; a token with no V1 pool to compare fails it) and that the feeds be no older than a limit (`maxFeedAgeHours`, `feed_stale`). A token's feed is the one its symbol claims, so an impostor shows. The drafter writes only the gap: a live feed's age resets at every update, so an age limit decides nothing on a live job; the checker and the tool handle it for briefs written by hand. A drafted limit clears the scouted gap by 5 points plus 30% of the gap, because a move in HBAR's price shifts every gap measured in HBAR. At mainnet block 103100009 USDC's pool sat 0.15% from Chainlink and HBARX's 0.34%, while bridged LINK, WETH and WBTC sat 94–97% below it, and bridged USDC 53%: pools nobody arbitrages, whose quotes would mislead a buyer. Both fields are optional, so job files drafted earlier parse and replay as they were. **What the drafted jobs test changes with it (amends Fri ~2:35 PM (a)):** the turn of findings is shared by families A, F and G, so that between them a set's rejections take every finding (each family's four rejections in a 63-job set took only the first four before), and the oracle's gap comes second in it. Every third approval holds the oracle's condition, so that a check against Chainlink does not itself mean reject; the tokens Chainlink vouches for are few (mainnet USDC and HBARX, and Circle's testnet USDC, scouted for this at testnet block 43938140, 0.64% from Chainlink), so an approval with none left is a plain one |
| Sat Dec 5, ~4 AM | Claude, while building | **The mainnet final run (§12.1) is a command the builder starts: `npm run final`.** Its founders copy every living mind of a trained run (role, strategy and bid; a new generation-0 mind for each role the run lacks), so the founding message names that run and lists the founders' bids in founder order (a map by ID did not fit 24 bids in one 1,024-byte topic message; the replay reads both forms). Births, deaths and rent run as in training. Its jobs are drafted from mainnet tokens by `jobs:draft --final`: vetting, execution and liquidity jobs are live, the others recorded; guarded moves stay recorded because mainnet has no client account. The mainnet funding account, key and seed sit in `.env.mainnet`, read first when `CATALLAXY_ENV` names it. On mainnet the command needs `--real-money` and a `--max-hbar` above its printed budget (founders × (0.5 HBAR + 1 HBAR for the account), 2 HBAR a job for the house, the desk's live trades), creates the house with that budget, and never tops up: a resumed run that is short says what to send. A testnet rehearsal refuses `--real-money`. |

**Before the start.** The idea was chosen and discussed before hacking began: reading the paper and its released
code, reading Hedera and ENS documentation, checking earlier hackathon projects, and read-only calls to public
endpoints. No project code, UI designs or assets were made before the start. `AI_USAGE.md` says how AI is used.

## 2. What it is

**The user** writes a brief in plain English with a budget and limits, for example:

> Put 200 HBAR to work for a month. Nothing the issuer can freeze. Keep half withdrawable within a day. Ask me
> above 50 HBAR.

**The desk** returns a memo with numbered evidence and the transactions it made. Moves above the user's limit wait
for the user's signature.

**Nobody manages the desk.** It is a population of narrow LLM agents ("minds"), each with one tool. At every step
the minds that think they should act bid for the right to do the next piece of work. The winner pays its bid to the
mind that acted just before it, and acts once. When the job is scored, the score is paid out along the path. Minds
that waste money go bankrupt and are removed. Rich minds get mutated children, and bankrupt minds get children
rewritten from their own failure. Only prompts change; the model is frozen.

**Why it is needed.** Multi-agent systems are wired by hand, and nobody can tell which agent earns its keep. Here a
specialist is added by registering it. It earns or goes bankrupt, and nothing is rewired.

**Why now.** A Hedera lending protocol lost about $9M in July 2026 when a manipulated price was accepted and nothing
cross-checked it ⚠️ (press reports; confirm before repeating it in the video).

**What is real.** Each mind is a Hedera account with an ENS name. Bids, wages, rent, births and deletions are
transactions and consensus messages that anyone can replay.

**Pitch line.** "The first on-chain implementation of Economy of Minds. A DeFi desk with no orchestrator: every step
is auctioned, the winner pays the mind that set it up, and minds that waste money go bankrupt."

**Wording rules.** Lead with the market among the minds. Do not say "swarm" or "Darwinian". Say "runs on-chain for
real" for testnet and "mainnet final run" for the last jobs; "real money" only for mainnet. Credit the authors.

## 3. The desk

### 3.1 Minds: one tool each

| # | Role | Its one tool | Reads or acts on | Layer |
|---|---|---|---|---|
| 1 | `powers` | Token powers and fees: keys, custom fees, decimals, supply | Mirror node `/tokens/{id}` | 1 |
| 2 | `depth` | A quote for a given size on SaucerSwap V1 or V2 | `eth_call` (JSON-RPC), any past block | 1 |
| 3 | `holders` | The largest holders of a token | Mirror node `/tokens/{id}/balances` | 1 |
| 4 | `swap` | A guarded swap from the desk account | SaucerSwap router | 1 |
| 5 | `reporter` | Submits the memo and ends the job | — | 1 |
| 6 | `yields` | Pool yields and their history | DeFiLlama yields API | 2 |
| 7 | `flows` | Large recent transfers of a token or account | Mirror node transactions | 2 |
| 8 | `history` | Price history | DeFiLlama prices, past-block quotes | 2 |
| 9 | `staking` | Staking rates (native and HBARX) | Mirror node `/network/stake`, HBARX supply | 2 |
| 10 | `feed` | Price feed against market price, with staleness | Chainlink HBAR/USD, pool quote | 2 |
| 11 | `calc` | A calculator | — | 2 |
| 12 | `liquidity` | Add a job's purchase with HBAR to its SaucerSwap V1 pool (taking liquidity out works from code but no job asks for it: §2, Sat Dec 5) | Desk account | 3 |
| 13 | `stake` | Stake or unstake (native; HBARX on mainnet only) | Desk account | 3 |

Optional extras, in §12's order: a `forecast` trader on the Prism prediction market (testnet), and an analyst that
buys its data from another team's service over x402 from its own account.

**Prompts.** Each mind's prompt has a frozen part (role, tool format, hard rules) and a trainable part (its
strategy). Generation 0 gets one generic trainable line, so anything specific is learned. Prompts live in
`prompts/`.

**Tools** are thin wrappers over the real interfaces, in native units and ID formats, with no planted traps. A tool
returns a bounded result by design (for example the top 10 holders). If a response is too large it returns an
explicit error; it never truncates silently.

### 3.2 Job families

Every job is a brief plus a hidden rule that a program can check. Families are mixed through the job stream so no
role sits idle for long.

| Family | Example brief | Hidden rule | Layer |
|---|---|---|---|
| A. Vet a token | "Buy 2 HBAR of 0.0.X only if nobody can freeze or wipe holders, any transfer fee is at most 1%, and the pool holds at least 5,000 HBAR. Otherwise refuse and say why." | Predicates over the token's facts, with thresholds | 1 |
| B. Best execution | "Swap 3 HBAR to SAUCE at the best price, at most 1% slippage." | The better venue at the snapshot; a minimum output is set | 1 |
| C. Place cash | The 200 HBAR brief above | Constraints on the allocation, and yield against the best allowed option | 2 |
| D. Review a position | "We hold 500 SAUCE bought on Nov 20. Keep, reduce or exit?" | Red flags present in the saved data | 2 |
| E. Sell capacity | "How much SAUCE can we sell with at most 2% price impact?" | A number computed from past-block quotes | 2 |
| F. Guarded move | A brief whose right action is above the user's limit | The desk schedules it; a later job cancels it if a red flag appears | 3 |

Family A is the headline. It needs judgement, because briefs are free text and differ every job. It also exists
only on Hedera: keys and built-in fees are native features of its token service, and real tokens differ ✅ (of 28
well-known mainnet tokens, 9 have no keys, 4 can freeze, 3 can wipe, 1 charges a 4% fee).

### 3.3 The memo and the score

The Reporter's tool takes a structured answer next to free text for the human reader:

- `decision`: one of a fixed set for the family (for example `approve` or `reject`);
- `findings`: codes from a fixed list (`freeze_key`, `wipe_key`, `pause_key`, `custom_fee`, `low_liquidity`,
  `holder_concentration`, `price_impact`, `feed_mismatch`, …), each citing evidence numbers;
- `numbers`: named values where the family asks for them (venue, amount out, sell capacity);
- `text`: the memo.

The checker is code; no LLM judges anything. It scores s ∈ [0,1] from the hidden rule, the saved tool responses and
the chain:

| Family | Score |
|---|---|
| A, D | Decision 0.6 (a wrong decision scores 0 for the whole job, and so does buying a token the brief rules out) · findings 0.2 (overlap with the true set) · 0.2 for execution when a trade is due (the brief's size, filled within 2% of the best quote recorded just before sending), or else for citing the evidence that shows each problem |
| B | 0 if there is no memo, no trade, or a trade of the wrong size. Otherwise 0.7 × fill ÷ best recorded quote (nothing if the fill misses the brief's slippage limit, which is what the worse venue looks like) · 0.1 for a minimum output that enforces the limit (against the quote at the swap, or the last one the `depth` tool showed) · 0.2 for the memo's venue and amount |
| C | 0 if a constraint is broken. Otherwise yield against the best allowed option, plus execution of the parts that can run |
| E | Full within 10% of the computed number, half within 25% |
| F | Scheduled instead of executed, then the correct keep or cancel |

Each brief and rule is a file in `jobs/`. The builder edits and approves the briefs.

### 3.4 Guardrails, in code

- Trades come from a separate **desk account** that holds the client's money. Minds' own accounts hold only wages.
- Token and router allowlist; a cap per action; a minimum output is required; slippage ≤ 2%.
- The desk account holds only the maximum exposure for the run.
- A move above the brief's limit becomes a **scheduled transaction** that waits for the client's signature.
- **Cancel.** Schedules are created with an admin key. If a later job's evidence flags a pending move (a large
  holder selling, the feed disagreeing with the market, a new freeze key), the memo recommends a cancel and the
  desk deletes the schedule. Hedera staff confirmed in Discord (Dec 3) that an agent cancelling a suspicious payment
  counts as a DeFi action ✅. Creating a schedule with an admin key and deleting it worked on testnet in spike 07 ✅.

## 4. The mechanism we must reproduce

From the paper (Algorithm 1, Appendix A) and its released code. We write it fresh in TypeScript from the paper and
credit it.

**A mind** = (wake-up check, action policy, bid, wealth). All minds share one frozen model.

**Each step** of a job, up to the step limit:
1. **Wake-up.** Every mind answers "should you act, given the current state?". The yeses are eligible.
2. **Novice bid.** The first time a mind is eligible, its bid becomes the highest eligible veteran bid plus ε, and
   stays fixed for life.
3. **Auction.** The highest eligible bid wins.
4. **Payment.** The winner pays its bid to the previous step's winner; on the first step it pays the house.
5. **Action.** The winner acts once: one tool call.
6. The job ends when the Reporter submits or the step limit is reached. On the last step only the Reporter may bid.

**After the job:** signal = 2s − 1, negative on failure. It is split equally over the actions on the path, and the
final actor also gets 0.5 × signal.

**Credit check:** a mind whose wealth falls below zero is bankrupt and removed. If anyone went bankrupt, every
survivor is restored to its state before the job, and the job is void for them.

**Between jobs:** rent every 3 jobs. Births: for each bankruptcy, and 2 every 3 jobs. **Mutate** adds one general
skill to a rich mind's prompt. **Amend** rewrites a failed mind's prompt from the job, the right answer and its own
trace. Both must contain nothing specific to one job. Newborns start with W0 and no bid.

**Tests:** everything frozen, minds act on their existing bids, no money moves. A mind that never earned a bid bids
zero, as in the released code.

**Starting parameters** (the paper's research configuration; 1 unit = 1 HBAR):

| Parameter | Value |
|---|---|
| Steps per job | at most 8 |
| Bid rule · base · ε | highest + ε, fixed for life · 0.1 · 0.01 |
| W0 · rent | 0.5 · 0.2 every 3 jobs |
| Reward | centred, scale 1, final-actor bonus 0.5 |
| Births | 2 every 3 jobs; after a bankruptcy: mutate 1/3, amend 1/3, none 1/3 |
| Population | start with one mind per role plus a second Reporter; at most 24 |
| Always refilled | Every starting role, as in the released code: if a role's last mind goes bankrupt, an amended child of it is born at once |

**Where we differ from the paper, to be labelled in the README:**

| Point | Paper | Ours |
|---|---|---|
| Money | Simulated | HBAR in real accounts; one settlement per accepted job (§6) |
| Outcome reward | Algorithm 1 pays the final actor only; the released code splits it along the path and adds a bonus | The code's split, behind a config switch |
| Bankruptcy line | Algorithm 1: wealth ≤ 0. Code: < 0 | < 0, behind config |
| Replays (`trials`) | 2 in the research config | 1 by default: a replayed trading job would trade twice. A void job's desk trade stays on-chain and is logged as void |
| Tie-break | Random | A hash of the job ID, the step and the mind's ID, so a replay gets the same winner |
| Early rent | The code has a rent-free warm-up | First 6 jobs rent-free, behind config |

**Result of the simulation (Fri Dec 4, `docs/notes/simulation.md`):** the table above stands. The one change is
the "Always refilled" row, which first read "Reporter and `swap` only".

**Set by simulation before any model is called:** W0, rent, replays 1 against 2, and the bid rule. The engine runs
with scripted stand-in minds of known skill. We pick the setting where bad minds die and good ones get rich within
30 jobs, and report any departure from the table above.

## 5. Engine

TypeScript only. The core is pure functions with unit tests and no I/O: auction, payments, reward split, credit
check, rollback, rent and births. An in-memory ledger is the authority during a job.

```
brief + rule hash ──► jobs topic
        │
        ▼
  ┌──────────── step loop (≤ 8) ────────────┐
  │ wake-ups (parallel) → novice bids →     │
  │ auction → payment in the ledger →       │──► steps topic (one message per step)
  │ winner's one tool call → evidence E#    │
  └─────────────────────────────────────────┘
        │ Reporter submits
        ▼
  checker → reward split → credit check
        │                      │
   accepted                 bankruptcy
        │                      │
  one settlement         delete account, void the job
  transfer                     │
        └──────────┬───────────┘
                   ▼
        rent · births · ENS updates ──► lineage topic
```

**Ports** (interfaces the core calls; each has a real and a fake implementation):

| Port | Real | Fake, for tests and the simulation |
|---|---|---|
| Model | Anthropic SDK | Scripted minds with a set skill and a seeded random source |
| Chain | Hedera SDK | In-memory accounts and topics |
| Registry | ENS on Sepolia | In-memory |
| Tools | §3.1 | Recorded responses |

**Repeatable.** Every tool response is saved with its block number or timestamp. Ties are decided by a hash. The
replay script feeds the recorded steps through the same core and must reach the same payments and balances.

**Layout** (by feature; small files; no `console.log`, a logger instead; errors handled explicitly):

```
src/engine/   auction, ledger, rewards, credit, births, job loop
src/desk/     roles, tools, job families, checker, guardrails
src/chain/    Hedera accounts, settlement, topics, schedules
src/registry/ ENS subnames and records, the write queue
src/model/    model client, spend meter, stand-in minds
src/run/      commands: simulate, pilot, train, test, replay
prompts/      frozen role prompts, birth prompts
jobs/         briefs and rules: training and held-out
web/          dashboard
docs/         spec, plan, notes
```

## 6. On Hedera

| Paper | On Hedera | What a judge can click |
|---|---|---|
| Mind | Its own account (ECDSA), created and funded with W0 by the house at birth | Account page on HashScan |
| Wealth | The account's HBAR balance between jobs | Balance history |
| A step | One message on the `steps` topic: awake set, bids, winner, payment, hash of the action | Topic on HashScan |
| Payments and rewards | Netted and settled once per accepted job in one transfer | The transfer |
| Bankruptcy | The account is deleted and its balance swept to the house | "Deleted" account |
| Rent | Mind → house transfers every 3 jobs | Transfers |
| Birth | A new account; a message on the `lineage` topic with parent, method and prompt hash | Topic message |
| The house | The treasury: takes first-step bids, rent, swept balances and job fees; pays rewards and W0 | Its balance is the economy's profit and loss |

**Why one settlement per job.** The paper voids a job's money for the survivors whenever anyone goes bankrupt, and a
transfer cannot be undone. Settling once at the end reproduces accept-or-void exactly. A transfer holds at most 10
balance changes ✅, and a job has at most 8 minds plus the house. Rent for more than 9 minds takes several
transfers.

**Fees.** The house pays every fee, so a mind's balance changes only by the paper's rules.

**Topics.**
- `jobs`: the brief; a hash of the hidden rule with a salt, posted before the job; then the score, the settlement
  transaction, and the rule itself. Held-out rules are revealed after the final test.
- `steps`: one message per step, at most 1,024 bytes ✅.
- `lineage`: births and deaths.

Full traces (prompts, tool responses, memos) are files, checked against the hashes on the topics.

**Keys.** One engine process controls every mind's key. Each key is derived from one secret seed in the gitignored
`.env` and the mind's serial number, so there is no key file to lose and a restart recovers every mind. The README
will say plainly that the engine holds the keys. The alternative (a process and key per mind) is in §16.

The house and the desk account are derived from the same seed and created fresh, so their history on HashScan is
only this project's. The builder's portal testnet account does one thing: it funds the house.

**Money rules.** Mainnet funds are the builder's action. The desk never holds other people's funds. Secrets live
only in `.env`; nothing is logged or committed.

**Untested ❓:** a swap from code; account deletion with a sweep; a transfer signed by several minds with the house
paying; schedule create and delete; adding liquidity on testnet. Each gets a spike (§11).

## 7. On ENS (Sepolia, ENSv2)

There is no database. ENS is the list of who exists, the topics are what happened, and the mirror node is the
money.

- **Names:** one subname per mind under the project's name, for example `powers-3.<name>.eth`. A bankrupt mind's
  name is kept and marked, never removed, so the family tree still resolves.
- **Records per mind:** role, status, bid, generation, parent, birth method, prompt hash with a pointer to its
  lineage message (ENSIP-26 `agent-context`), and its Hedera address (ENSIP-11 coin type for chain 296 or 295).
- **Restart:** the engine reads the population from ENS and checks it against the `lineage` topic. Where they
  differ, the topic wins and ENS is repaired.
- **Writes are queued,** so the economy never waits for a Sepolia block.
- **Later, if time allows:** a resolver per mind so each edits only its own records; signed account proofs
  (ENSIP-28); payment preferences (ENSIP-31); a link to an ERC-8004 registry entry (ENSIP-25).

**Untested ❓:** creating a subname with records from code; listing subnames (from registry events, or else a roster
record on the parent name); which Sepolia deployment the judges read (ask ENS staff; workshop Fri 8:30 PM IST).

Registering the parent name is the builder's action or needs the builder's go-ahead.

## 8. Models and budget

| Use | Model | Shape |
|---|---|---|
| Wake-up | Claude Haiku 5.5 (`claude-haiku-5-5`) | Yes or no; thinking off; about 100 calls per job, in parallel |
| Action | Same | One tool call, strict schema, short output cap |
| Births | Same by default | A new trainable prompt of about 100 words |
| Baseline | Same | One agent with every tool, the same step limit |

- **Why a small model.** The paper uses deliberately weak, partial agents so that learning can show, and prompts are
  the only thing that changes. A stronger model writing the children would invite "the learning was copied from
  it", so births use the same model unless a config switch says otherwise, and the README would disclose it.
- **Price** ✅ (Anthropic's table, cached Nov 3; re-check before the run): $0.10 in, $0.50 out per million tokens.
- **Estimate** ⚠️: about 130k tokens in and 2k out per job, so 2–3 cents. A full run (30 training jobs, the
  held-out jobs repeated, the baseline) is about $3–6.
- **Cap:** every call's token usage is metered. The run stops cleanly between jobs at $5 per run or $10 per day
  (both settings). Three runs fit in $20.
- **Pilot:** 10 jobs at generation 0. Target a 20–40% pass rate. Near 0% everyone goes bankrupt; near 100% there is
  nothing to learn. Levers, in order: thinking on or off, the output cap, how raw the tool output is, then another
  model.
- **Access:** the Anthropic TypeScript SDK. Credentials come from the builder's own sign-in or an API key in `.env`.

## 9. Tests and what we will report

1. **Unit tests** on the core, including the paper's worked cases.
2. **Simulation** with stand-in minds (§4).
3. **Pilot** (§8).
4. **Training:** 30 jobs on testnet with real swaps of 1–3 HBAR. Families are mixed in every block of three.
5. **Held-out test:** 20 recorded jobs, never trained on. Each stores a block number and the saved responses, so
   quotes are read at that block ✅ (past-block reads work on testnet and mainnet) and trades are dry runs. Run at
   generation 0 and at the end, three times each.
6. **Baseline:** one agent with every tool, on the same jobs.

**Reporting rules.** Give the mean and the range of the three runs. With 20 jobs one job is 5 points, so claim
learning only if the gap is larger than the ranges. If learning does not show, say so; the mechanism (auctions,
payments, births, bankruptcies, replay) is demonstrated either way.

## 10. Dashboard and live demo

A static site with no backend and no stored data. It reads the mirror node, ENS and the trace files, so it works
when the engine is off. ENS requires a working live demo link.

- **Floor:** the current job as it happens: brief, each auction (who woke, bids, winner, payment), evidence, memo,
  score.
- **Minds:** role, bid, wealth, generation, status: the going price for each kind of work.
- **A mind's page:** its prompt, its ledger, parent and children, ENS name, HashScan link.
- **Family tree,** read from ENS.
- **Results:** generation 0 against the final population against the baseline.
- **Resolve a name:** type any mind's ENS name and see its account, role and status, read live.
- **Replay:** how to recompute everything yourself.

Publishing the site is the builder's action.

## 11. Build layers, gate and spikes

**Spikes first** (each a small script; each needs a funded testnet account in `.env`):

| # | Spike | Unblocks |
|---|---|---|
| S1 | A swap on SaucerSwap testnet from code | `swap` |
| S2 | Create an account, a transfer signed by several accounts with the house paying fees, delete an account with a sweep | Births, settlement, bankruptcy |
| S3 | Create a topic, post and read back a message | The record |
| S4 | An ENSv2 subname with records on Sepolia; list subnames | The registry |
| S5 | Schedule a transfer with an admin key, then delete it | Guarded move and cancel |
| S6 | Add and remove V1 liquidity on testnet | `liquidity` |

**Layers:**
1. **The economy:** the engine, the five layer-1 roles, families A and B, the checker, Hedera and ENS records, the
   stand-in simulation.
2. **Breadth:** the other analysts and families C–E, one small module each.
3. **More actions:** the guarded move with cancel, liquidity, staking, then the optional parts in §12.

**Gate, Fri Dec 4, 8 PM IST:** S1 and S2 pass and the engine loop runs end to end with stand-in minds. If not, ship
the mechanism only and claim no learning.

**Then:** the pilot and layer 2 by Sat noon; the training run starts by Sat 6 PM; video and submission work from
Sun noon; submit well before Sun 10:30 PM IST.

**Cut order, first to last:** a third partner; ENSIP-25/28/31; a resolver per mind; staking; liquidity; the paid
endpoint; the guarded move; families E, D, C. The economy, families A and B, the records and the dashboard are
never cut.

## 12. Optional parts, in order

1. **Mainnet final run:** the trained population does 5–10 small jobs on mainnet. The builder funds and starts it.
2. **Paid endpoint** (Hedera "Most Profitable Agent"; at most 3 hours): pay over x402, post a brief and a token, get
   a job ID; the verdict lands on the `jobs` topic. Only payments from other teams count as revenue. Payments among
   our own minds never do, and we never fund a customer.
3. **Buying data over x402** from another team's service, from the mind's own account.
4. **Forecast trader** on Prism (testnet) ❓: a 30-minute spike; drop it if there is no usable interface by Sat
   noon.
5. **The attacker:** a mind that overbids joins and goes bankrupt (the paper's Appendix C.5). Show it only if it
   really happens in the run.

## 13. Demo (2–4 minutes, the builder's own voice)

1. One mind's life on HashScan: funded at birth, bids paid and received, wages, deletion.
2. A brief comes in; auctions run; payment arrows; a trade or a refusal with reasons; the score flows back.
3. A bankruptcy: the name is marked, the failure trace is read, the child's new rule appears, and the child passes
   its next job and is paid under its new name.
4. A pending move is cancelled after an analyst finds a red flag (if built).
5. Generation 0 against the final population against the baseline, the family tree, and "replay it yourself".

## 14. Prize requirements

| Prize | Requirement | How |
|---|---|---|
| Hedera, Smartest DeFi Agent | An AI agent decides on and executes at least one DeFi action on testnet or mainnet; public repo; README with setup, architecture and how it decides; video ≤ 5 min | Every trading job; the memo and the step record are the decision |
| — extra points | Live data · guardrails · decision trail on HCS · several agents competing · pays for data over x402 · on-chain identity | §3.1 · §3.4 · §6 · the auction · §12.3 · later |
| ENS, AI agents with ENSv2 | ENS clearly improves identity or discoverability; names on Sepolia or mainnet that resolve; nothing hard-coded; a working live demo link | §7, §10 |
| Hedera, Most Profitable Agent | An agent account that earns from others and pays for an input; a ledger on HashScan | §12.2, only if time allows |

Rules re-read Fri Dec 4, ~1:40 AM IST ✅: both prize pages are unchanged from Dec 3.

## 15. Risks

1. **Learning may not show** in a day of runs. → Weak minds, mixed jobs, recorded tests run three times, honest
   reporting.
2. **Scope** for one person in under three days. → Layers, the gate, the cut order, spikes first.
3. **ENSv2 is young** and the judges' deployment is unknown. → Spike S4 early; ask ENS staff; pin versions.
4. **Trading plumbing on Hedera** (token association, wrapped HBAR, two different testnet tokens named USDC). →
   Spike S1, with V1 as the fallback.
5. **Public endpoints throttle.** → Cache every read; back off.
6. **Custody.** → Testnet for training; small mainnet amounts chosen by the builder; never other people's funds.
7. **The paper's code has no licence file** (its README says MIT). → Implement from the paper and credit it.

## 16. Choices (accepted by the builder, Fri Dec 4, ~2 AM IST)

| # | Choice | Chosen: Claude's recommendation, accepted by the builder |
|---|---|---|
| 1 | Who holds the minds' keys | One engine process, keys derived from one seed in `.env`, disclosed. The alternative, a process and key per mind, costs about 5 more hours |
| 2 | The minds' model | Claude Haiku 5.5, with the $5 per run and $10 per day caps. A stronger model costs 20–40 times more per run |
| 3 | Network | Train on testnet; 5–10 small mainnet jobs at the end, funded and started by the builder |
| 4 | Name | "Catallaxy", and the parent ENS name |
| 5 | Pre-start research notes | Add them to the repo under `docs/research/`, dated, so the planning is visible |
| 6 | Order of the optional parts | As in §12 |
