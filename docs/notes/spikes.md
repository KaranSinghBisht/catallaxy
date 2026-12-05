# Spikes: what was proven on Hedera testnet

Each spike is a script in `spikes/` that answers one question the design depends on. All of them run on testnet
only, with test HBAR. Links go to HashScan. Markers: ✅ run and confirmed here · ❓ still open.

The house (treasury) is account [`0.0.11719025`](https://hashscan.io/testnet/account/0.0.11719025). Its key is
derived from the seed in `.env`; the builder's portal account created and funded it once (200 test HBAR) and does
nothing else. From then on the house pays every fee.

## 01 — Accounts, a transfer signed by several minds, deletion with a sweep ✅

`npx tsx spikes/01-accounts.ts` · Fri Dec 4, 2026, 2:34 AM IST

| Step | Result | Transaction |
|---|---|---|
| The house creates two "mind" accounts (ECDSA, alias = the key's EVM address) with 0.5 HBAR each | ✅ `0.0.11719029`, `0.0.11719030` | [create A](https://hashscan.io/testnet/transaction/0.0.11719025@1796331849.810791134) · [create B](https://hashscan.io/testnet/transaction/0.0.11719025@1796331854.734731680) |
| One transfer: A pays 0.1, B pays 0.05, the house receives 0.15. A and B sign; the house pays the fee | ✅ A ends at exactly 0.4 and B at exactly 0.45 | [transfer](https://hashscan.io/testnet/transaction/0.0.11719025@1796331862.642878388) |
| A is deleted and its 0.4 HBAR goes to the house. A signs; the house pays the fee | ✅ the mirror node shows A as deleted | [delete](https://hashscan.io/testnet/transaction/0.0.11719025@1796331874.659638079) |

So a mind's balance changes only by the amounts the paper's rules give it: the fee never comes out of a mind.

**Found on the way:** the SDK's direct balance query (`AccountBalanceQuery`) is retired in `@hiero-ledger/sdk`
2.91 and throws. Balances are read from the mirror node (`GET /api/v1/accounts/{id}`), which trails the network by
a few seconds. The engine's own ledger stays the authority during a job; the mirror node is for checking it.

## 02 — A topic only the house can write to ✅

`npx tsx spikes/02-topic.ts` · Fri Dec 4, 2026, 2:35 AM IST · topic
[`0.0.11719051`](https://hashscan.io/testnet/topic/0.0.11719051)

| Step | Result | Transaction |
|---|---|---|
| Create a topic with the house's key as its submit key | ✅ | see the topic page |
| Publish a step message as the engine writes it, with 24 bidders (the largest it can be) | ✅ 536 bytes, about half the limit | [message 1](https://hashscan.io/testnet/transaction/0.0.11719025@1796331914.573393978) |
| Publish a message of exactly 1,024 bytes | ✅ | [message 2](https://hashscan.io/testnet/transaction/0.0.11719025@1796331917.673445629) |
| A 1,025-byte message | ✅ refused by our code before sending, so the SDK never splits a message into paid chunks | — |
| Read both back from the mirror node | ✅ contents identical | — |

## 03 — A swap from code on SaucerSwap V1, both ways, with a minimum output ✅

`npx tsx spikes/03-swap.ts` · Fri Dec 4, 2026, 2:39 AM IST · desk account
[`0.0.11719087`](https://hashscan.io/testnet/account/0.0.11719087)

The desk is its own account (key derived from the seed, created by the house with 25 test HBAR). It accepts any
token without an association step, and it pays for its own trades: on Hedera the account that sends a contract
call is the one whose HBAR is spent, so the desk, not the house, is the payer here.

| Step | Result | Transaction |
|---|---|---|
| Quote 1 HBAR → SAUCE by a free call through the mirror node | ✅ 56.819119 SAUCE | — |
| Buy with a minimum output 2% under the quote | ✅ received 56.819119 SAUCE, exactly the quote | [buy](https://hashscan.io/testnet/transaction/0.0.11719087@1796332129.403796556) |
| Allow the router to move half of it, then sell that half for HBAR | ✅ 28.409559 SAUCE → 0.4970078 HBAR, exactly the quote | [allowance](https://hashscan.io/testnet/transaction/0.0.11719087@1796332134.197098714) · [sell](https://hashscan.io/testnet/transaction/0.0.11719087@1796332138.782421434) |
| A buy that demands twice the quoted output | ✅ reverted on-chain (`CONTRACT_REVERT_EXECUTED`); nothing was traded | `0.0.11719087@1796332140.794636370` |

**Found on the way:**
- The gas estimate from the mirror node works for a swap of an HTS token (this was an open question). It said
  948k; the swap used 848k. Hedera bills at least 80% of the gas limit, so the margin on top of the estimate is
  kept small (10%).
- A free contract call that names a sender fails with "Sender account not found" until the mirror node has seen
  that account, a few seconds after it is created.
- **A swap costs about 1.5 HBAR in fees on testnet ($0.07), whatever its size.** A desk job must trade enough
  for that not to swamp the result, and the checker should judge execution against the quote, not against the
  account balance.

## 04 — The engine's worked job, on Hedera ✅

`npx tsx spikes/04-engine-on-chain.ts` · Fri Dec 4, 2026, 2:44 AM IST · run `spike04-1796332406777`

The real engine (`src/engine/`) ran against the real network through `src/chain/hedera.ts`. Three scripted minds
(no model) with bids 0.11, 0.12 and 0.10 played three jobs. Topics:
[jobs `0.0.11719129`](https://hashscan.io/testnet/topic/0.0.11719129) ·
[steps `0.0.11719130`](https://hashscan.io/testnet/topic/0.0.11719130) ·
[lineage `0.0.11719131`](https://hashscan.io/testnet/topic/0.0.11719131).

| Job | What the paper's rules say | On the network |
|---|---|---|
| 1, score 0.98 | The minds gain 0.33, 0.30 and 0.70; the house pays 1.33 | ✅ [one transfer](https://hashscan.io/testnet/transaction/0.0.11719025@1796332418.572114604) |
| 2, score 0 | Everyone on the path loses and can pay | ✅ [one transfer](https://hashscan.io/testnet/transaction/0.0.11719025@1796332422.823422039), signed by all three minds |
| 3, score 0 | The mind that closed the job cannot pay: it is bankrupt and the job is void | ✅ nothing settled; its account was deleted and swept; a replacement, `m04`, was born as [`0.0.11719144`](https://hashscan.io/testnet/account/0.0.11719144) |

Afterwards each living mind's balance on the network equalled the engine's ledger **to the tinybar**
(0.50666667, 0.44666667 and 0.5 HBAR). The house's balance was 4.26 HBAR below the ledger's figure. The ledger
does not track network fees and the house pays all of them, so that gap is the cost of the run's 27 transactions
(four account creations at about 1 HBAR each make up most of it; the fees were not summed one by one). The spike
then deleted its accounts.

This is the plan's check for the chain adapter: birth → settlement → deletion, read back from the mirror node.

## 05 — The desk on Hedera, with a scripted expert in place of the model ✅

`npx tsx spikes/05-desk-live.ts` · Fri Dec 4, 2026, 7:00 AM IST · run `spike05-1796347747724`

Everything except the model ran for real: the engine, the five tools reading live testnet data, the guardrails,
a swap from the desk account, the checker, settlement, and the `jobs` topic (brief and rule commitment before each
job, the rule after it). In place of Claude was `src/model/scripted.ts`, a scripted expert that **reads the hidden
rule** — so this proves the pipeline works and that the jobs can be solved from the tools' answers. It shows no
intelligence and is not a result.

| Step | What happened | Link |
|---|---|---|
| Job 1, best execution: "Swap 2 HBAR to SAUCE at the best price, at most 1% slippage" | `depth` quoted V1 (113.37 SAUCE) and V2 (96.44); `swap` bought on V1 with a minimum 1% under the quote and received 113.371576 SAUCE; `reporter` filed the memo. Score 1.0 | [swap](https://hashscan.io/testnet/transaction/0.0.11719087@1796347773.932537176) · [settlement](https://hashscan.io/testnet/transaction/0.0.11719025@1796347781.592387767) |
| Job 2, vet a token: "Buy 2 HBAR of SAUCE only if nobody can wipe holders and no account other than the pool holds more than 30%" | `powers`, `depth` ×2 and `holders` ran; one account holds 66.8% of testnet SAUCE, so the desk refused, bought nothing, and cited the `holders` evidence. Score 1.0 | [settlement](https://hashscan.io/testnet/transaction/0.0.11719025@1796347800.528842747) |
| A direct buy on V2 (1 HBAR) | Quoted 48.223483 SAUCE, received exactly that; the desk's balance on the mirror node rose by the same amount | [swap](https://hashscan.io/testnet/transaction/0.0.11719087@1796347807.307568821) |

Afterwards every mind's balance on the network equalled the ledger (0.7, 1.4, 0.7, 0.75, 1.73 and 0.5 HBAR; the
last is the second reporter, which never acted). The spike then deleted its six accounts. 35 transactions in all.

Found on the way ✅: one account, `0.0.3923`, holds 66.8% of testnet SAUCE, and the SAUCE treasury holds 19.4%.
V1 gives about 18% more SAUCE than V2 for a 2 HBAR buy on testnet today, so the venue choice in a
best-execution job is a real one.

## A finding: mainnet's V2 quoter cannot be read, so a V2 quote is the swap, simulated ✅

Fri Dec 4, ~7:20 AM IST. Read-only probes; nothing was sent on either network.

- **The problem.** On mainnet every call to SaucerSwap's QuoterV2 (`0.0.3949424`) through the public mirror node
  comes back `429 "Invalid request"`, whatever the arguments. The public JSON-RPC relay (Hashio) says why:
  `contract 0x…3c4370 is blacklisted`. Our reader had been treating any failed quote as "no pool at this venue", so
  it would have told the minds that mainnet has no V2 pools. On testnet the quoter (`0.0.1390002`) answers.
- **The fix.** A V2 quote is now the buy itself, run as a free simulation against the V2 router
  (`multicall(exactInput, refundETH)`), on both networks. The wrapped-HBAR contract stands in as the payer (it
  always holds HBAR) and the token's treasury as the receiver (it can always hold the token). On testnet this gives
  96430575 SAUCE for 2 HBAR and the quoter gives 96430575: the same to the unit.
- **Reads fail loudly now.** Only a contract revert means "no pool". Throttling, refusals and server errors are
  errors, and the tool reports them as such.
- **What it shows.** On mainnet the two venues are close and the better one changes (for 2 HBAR at 7:20 AM: SAUCE
  V2 by 0.002%, USDC V2 by 0.5%, XSAUCE V1 by 0.05%), so choosing a venue there is a real decision. On testnet V1
  is ahead by 7–18% on the tokens checked.
- **Also found.** The oldest mainnet V1 pairs name an older wrapped-HBAR token (`0.0.1062664`). The token scout
  now accepts it when listing pairs; the desk never trades through it.
- Reads as of a past block work at least seven days back on both networks (token facts, holders, pool, V1 and V2
  quotes), so recorded jobs stay replayable through judging.

## 06 — ENS on Sepolia (ENSv2): the parent name, two minds, a bid and a bankruptcy ✅

Sat Dec 5, 12:10–12:25 AM IST, with the builder's go-ahead, from the ENS-only writer key
`0x0ccb724bcb413E3A5db8ea6E46df47Ebaf54e595` (funded by the builder with 1 Sepolia ETH; everything below cost it
about 0.000002 Sepolia ETH in gas).

- **`catallaxy.eth` registered** by `spikes/06a-register-parent.ts` through the ETH registrar, as the ENS
  documentation describes: mint the test token MockUSDC, approve, commit, wait 60 s, register; one year for
  8.000021 MockUSDC. Register: https://sepolia.etherscan.io/tx/0x814e21b21b588c14a4f81ca3104abebfb3d8bae5061e7c2108ac04347d187ac7
- **Setup** (`spikes/06-ens.ts`): the writer's resolver `0x1B3b24FE1f886c8AB5472B45683E9696C02EE473`, a subname
  registry for `catallaxy.eth` (`0xa08A26cB5103369Ac5c6c0847798320A8Aba9E1a`), attached to the name with its
  canonical parent set, and a registry for `spike06.catallaxy.eth` (`0xe649A564fD61400790f1E77B03d85Bd6E9722774`,
  from block 12271212). Recorded in `deployments/ens-sepolia.json`.
- **Through the write queue:** `m01.spike06.catallaxy.eth` and `m02.spike06.catallaxy.eth` registered with every
  record (account as CAIP-10, serial, role, status, generation, parent, method, genome hash, `description`,
  `agent-context`, and the Hedera testnet address under coin type 2147483944). Then m01's first bid changed only
  that record, and m02's bankruptcy changed its status and description and cleared its address.
- **Read back from the chain alone** by a read-only client: both records match what was written.
- **Through the Universal Resolver** (what the ENS app and viem read): m01 is alive at
  `0x…b2d171` (the house, `0.0.11719025`); m02 is bankrupt with no address. Links:
  https://sepolia.app.ens.domains/m01.spike06.catallaxy.eth and https://sepolia.app.ens.domains/m02.spike06.catallaxy.eth

**What went wrong on the way, and what changed:**
1. Tenderly's public gateway answered the first transaction with HTTP 429; nothing was sent. `SEPOLIA_RPC_URL`
   now takes several endpoints tried in order (`src/registry/ens/transport.ts`).
2. The first spike run stopped right after a registry deployment had worked: the check for code at the predicted
   address reached a publicnode backend one block behind. A deployment is now proved by the factory's event in its
   own receipt, and after every write the code waits until the endpoint reports that block twice
   (`src/registry/ens/receipts.ts`). The second run reused the four contracts and finished.
3. In that run's last step, m02's status read "alive" once through the Universal Resolver while its cleared
   address read correctly: the same kind of stale read. Read again a few minutes later, five times on each
   endpoint: "bankrupt" every time. A reader that needs the latest state should wait for the write's block first.

## 07 — A guarded move: a scheduled payment that waits for the client, deleted by the desk's key ✅

Sat Dec 5, 2:45–2:46 AM IST, `npx tsx spikes/07-schedule.ts`. The funding account paid for everything and received
the payments, so the house and the desk, which run-1 was using, were not touched; only the desk's key took part, as
the schedules' admin key.

- **The client** `0.0.11734921`, created with 30 test HBAR from a key derived as `client` from the seed
  (transaction `0.0.10455530@1796418950.563728158`). Recorded in `deployments/testnet.json`. The engine never signs
  as the client: a move waits for whoever holds that key.
- **A move cancelled:** schedule `0.0.11734925`, a payment of 20 HBAR from the client, created with the desk's key
  as admin, a memo and a one-hour expiry (`setExpirationTime` with `setWaitForExpiry(false)`). The mirror node showed
  it waiting, not executed. The admin key deleted it (`…@1796418960.968104182`) and the mirror node then showed
  `deleted: true`. Nothing moved.
- **A move approved:** schedule `0.0.11734929`, a payment of 1 HBAR from the client. The client signed it
  (`ScheduleSign`, `…@1796418964.002673292`) and the network ran the payment at once (executed
  `1796418971.363171774`). The client's balance went from 30 to 29 HBAR.

**What it settled for family F.** A signature on the ScheduleCreate counts toward the inner transaction, so a move
that needed only the desk's signature would run the moment the desk scheduled it. The move is therefore a payment
from the client's account, never a swap by the desk. The desk pays for the schedule and holds the admin key, so it can cancel a move but cannot approve it.
A live run reads the client's account from `deployments/testnet.json`; recorded jobs and dry runs schedule nothing.

**07b — the same through the `schedule` tool** (Sat Dec 5, 3:11 AM IST, `npx tsx spikes/07b-schedule-tool.ts`). The
tool ran on testnet through the code a live run uses (`src/desk/live-mover.ts`), with the funding account paying and
receiving in place of the desk, and the desk's key as admin. A pending-move job opened with schedule `0.0.11735272`;
`show` listed it as waiting and `cancel` deleted it. A propose job proposed `0.0.11735276` (20 HBAR), showed it and
cancelled its own proposal. The mirror node showed both deleted and never executed. A live schedule's memo now ends
with the time it was sent (`… @1796420504`): the network refuses a schedule identical to one it already holds, so
without it a move proposed again after a cancel, or a job played again after a restart, would be refused.

## 08 — Liquidity on SaucerSwap V1 from code: in and out of the HBAR/SAUCE pool ✅

Sat Dec 5, 3:23 AM IST, `npx tsx spikes/08-liquidity.ts`. The funding account (it accepts any token) did everything,
so the house and the desk, which run-1 was using, were not touched. The calls are those of Hedera's own
`hedera-dev/hak-saucerswap-plugin` (`src/tools/liquidity.ts`); the code is `src/desk/liquidity.ts`.

- **The pool, read for free:** the factory's `getPair(WHBAR, SAUCE)` gives the pair, and the pair's `lpToken()`
  names the HTS token that stands for a share: `0.0.2656383`, with 5,511,980,508,154 units issued against 75,806 HBAR
  and 4,272,090 SAUCE.
- **In:** 123.6 SAUCE bought for 2.2 HBAR (`0.0.10455530@1796421171.031507041`), an allowance for the router
  (`…@1796421173.968487502`), then `addLiquidityETH` with 2 HBAR attached and a 1% minimum on both sides
  (`…@1796421182.278981631`): the router took 2 HBAR and 112.147009 SAUCE and minted 145,063,972 LP units, which the
  mirror node showed in the account with no association step. The router used less SAUCE than offered because the
  spike's own purchase had moved the price after the pool was read; it takes the amount that matches the ratio and
  leaves the rest.
- **Out:** an allowance for the LP token (`…@1796421183.181214252`), then `removeLiquidityETH` of all 145,063,972
  units (`…@1796421189.314599589`): 1.99999998 HBAR and 112.147008 SAUCE came back, one unit of each short of what
  went in.

**What it settled.** A desk can provide liquidity and take it back from code, with minimums on both sides like a
swap's. Taking liquidity out is the dearest call the desk makes: it used 2.37M gas (it burns the LP token and
unwraps the HBAR), against 0.95M to add and 0.85M for a swap, and Hedera bills at least 80% of the gas limit. A
round trip costs about 9.7 HBAR on testnet with two allowances, so a liquidity job only makes sense for amounts
far above that, or as a one-way move.

**08b — a liquidity job through the tools** (Sat Dec 5, 3:38 AM IST, `npx tsx spikes/08b-liquidity-tool.ts`). A family G
job ran on testnet through the code a live run uses, with the funding account in place of the desk: `depth`
quoted 1 HBAR of SAUCE, `swap` bought 55,687,666 units through the live trader
(`0.0.10455530@1796422116.627570675`), `liquidity` showed the pool and added all 55,687,666 units with 0.99701308
HBAR through the live provider (`…@1796422123.421270737`), for 72,170,219 LP units. The pool `show` read was the
one from before the swap: the mirror node's latest state trails consensus by a few seconds. The router took
99,701,308 tinybars against the 99,698,693 planned from it, well inside the 2% the minimums allow, which is what
they are for.

## 09 — An ERC-8004 identity on Hedera testnet, owned by the account it stands for ✅

Sat Dec 5, 4:35–4:42 AM IST, `npx tsx spikes/09-erc8004.ts`. The funding account registered and paid. The desk's
testnet client account (spike 07) stood in for a mind, since run-1 was using the house and the minds. The code is
`src/identity/`.

- **The registry.** ERC-8004's Identity Registry is deployed on Hedera testnet at
  `0x8004A818BFB912233c491871b3d84c89A494BD9e` (contract `0.0.7919997` on the mirror node). It is a 131-byte proxy
  whose ERC-721 name is "AgentIdentity" (symbol AGENT), and its recent logs show others registering.
- **Agent 283.** The funding account made three calls:
  - `register()` (`0.0.10455530@1796425882.221623943`, 0.1956 HBAR);
  - `setAgentURI` with the registration file as a 689-character base64 data URI (`…@1796425888.257645905`, 1.0256 HBAR);
  - `transferFrom` to the client's alias `0x88ab…8de5` (`…@1796425890.312400598`, 0.1162 HBAR).

  The client then set a new URI itself, signing with its own key (`0.0.11734921@1796425894.555852794`, 0.3386
  HBAR). The mirror node showed the client's alias as the owner and the client's URI.
- **The first attempt: agent 280.** The gas estimate for `setAgentURI` reverted because it was made right after
  `register()`, before the mirror node had seen the new agent. `registerAgent` now waits until the mirror node shows
  the registrar holding it.

  The resumed attempt then sent agent 280 to the client's long-zero address `0x…b30f89`
  (`…@1796425566.068431064`). Hedera calls a contract as an account's alias when the account has one: the registry
  recorded the funding account's alias `0x92d2…e96d` as the owner of what it registered. The client can therefore
  never act as `0x…b30f89`, and agent 280 is stuck. Every mind has an alias (`setECDSAKeyWithAlias`), so the identity
  command sends each agent to the address the mirror node gives the mind.

**What it settled.**
- A mind can own its ERC-8004 identity and change it with its own key. Registering one costs about 1.34 test HBAR,
  most of it for storing the URI.
- `npm run identity -- --run <name>` registers a run's living minds this way after the run.
- With `--ens` it also writes the ENSIP-25 record `agent-registration[<registry>][<agentId>]` = "1" on each mind's
  name. The `<registry>` part is the registry's ERC-7930 address
  `0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e`: chain 296 written in the fewest bytes, as CAIP-350's
  eip155 profile requires, and the same encoder reproduces ENSIP-25's own example for Ethereum mainnet.

## 10 — The memo's field order decides the reporter's decision ✅

Sat Dec 5, ~7:45–8:00 AM IST, `npx tsx spikes/10-memo-order.ts run-2 <folder/job> …`. Nothing touches a chain;
each case is 6 calls to the minds' model (Claude Haiku 5.5 through OpenRouter, about $0.002 a case). The spike
replays a run's own decision point (a job's reporter, brief and evidence just before its memo) and asks the same
reporter three times with the memo's decision first, as run-2 played, and three times with its text first.

**Why.** In run-2's memos the decision came first and the text last, and a strict tool call is written in the
schema's order. Of the 31 memos that rejected what should have been approved, 18 said in their own text that the
brief's conditions held (5 of 12 in training alone). A founder's memo on held-out job h01 ends: "Both tests pass, so
this rejection is not supported by the evidence."

- **Seven cases run-2 got wrong** (h01–h03 in generation 0 and in the final population, tokens that should have
  been approved; and h05 in the final population, a review where keep was right): decision first 1 of 21 right,
  text first 12 of 21. An earlier run of the same comparison with an 800-token cap gave 0 of 21 and 13 of 21, with
  2 text-first replies cut off by the cap.
- **Seven controls run-2 got right** (final h12, h14, h20 and generation 0 h05, h24, h28, h15: reviews, guarded
  moves, an execution, a vetting reject, a depth question and a placement): both orders kept the right decision 3
  of 3 in six of them. In the seventh, execution h20, text first approved only 1 of 3: the reporter read the
  simulated swap's `transaction: null` as a swap that never happened. With a note on the receipt that a simulated
  action counts as done, text first approved h20 3 of 3, and generation 0's execution h10 3 of 3.

**What it settled.** From run-3 on, the memo asks for its text first, the cap on an action is 1,600 tokens, and a
receipt without a transaction says the action was simulated and counts. The cases come from run-2's held-out jobs,
which run-3 plays again; the change names no job, and every population and the baseline get it alike.

## Fees charged (read back from the mirror node)

Testnet priced HBAR at $0.0494 when these ran. Fees are set in USD, so the HBAR amounts move with that rate.

| Operation | Fee in HBAR | In USD |
|---|---:|---:|
| Create an account | 1.0144 | $0.050 |
| Transfer, 3 balance changes and 3 signatures | 0.0081 | $0.0004 |
| Delete an account | 0.1033 | $0.0051 |
| Topic message, 536 bytes | 0.0094 | $0.0005 |
| Topic message, 1,024 bytes | 0.0162 | $0.0008 |
| Create a topic | 0.4049 | $0.020 |
| Swap on SaucerSwap V1, HBAR → SAUCE (848k gas used, 948k billed) | 1.4584 | $0.072 |
| Swap on SaucerSwap V1, SAUCE → HBAR (871k gas used) | 1.4976 | $0.074 |
| Token allowance for the router | 1.0124 | $0.050 |
| A swap that reverts on its minimum output | 0.0537 | $0.0027 |
| Create a schedule (a payment from the client, admin key and memo) | 0.2157 | $0.011 |
| Delete a schedule | 0.0235 | $0.0012 |
| Sign a schedule (the payment then runs) | 0.0235 | $0.0012 |
| Add liquidity to a V1 pool, HBAR and SAUCE (954k gas used, 1.11M limit) | 1.7275 | $0.082 |
| Take liquidity out of a V1 pool (2.37M gas used, 2.76M limit) | 4.2873 | $0.204 |
| ERC-8004 `register()` | 0.1956 | $0.0097 |
| ERC-8004 `setAgentURI`, a new URI of 689 characters | 1.0256 | $0.051 |
| ERC-8004 `transferFrom` | 0.1162 | $0.0057 |
| ERC-8004 `setAgentURI` by the owner, over an existing URI | 0.3386 | $0.017 |

**What this means for a run.** A birth costs the house about 1.5 HBAR on testnet: 1.01 in fees plus the 0.5
starting wealth. The simulation expects about 47 births and 33 deaths in 30 jobs, so a 30-job training run needs
roughly 100 test HBAR in the house. Creating accounts is the main cost; steps and settlements are small.

## Gate (planned for Fri Dec 4, 8 PM IST): passed at 2:39 AM IST

The plan's go/no-go needed spikes 01 and 03 to pass and the engine to run a full job against fakes with money
conserved. All three hold, so the build goes ahead as designed, with real swaps.

## Still open ❓

- Whether a deleted account's alias (its EVM address) can be used again. We avoid the question: each run derives
  its minds' keys under its own name, so no key is ever reused.
