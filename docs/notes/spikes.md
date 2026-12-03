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

**What this means for a run.** A birth costs the house about 1.5 HBAR on testnet: 1.01 in fees plus the 0.5
starting wealth. The simulation expects about 47 births and 33 deaths in 30 jobs, so a 30-job training run needs
roughly 100 test HBAR in the house. Creating accounts is the main cost; steps and settlements are small.

## Gate (planned for Fri Dec 4, 8 PM IST): passed at 2:39 AM IST

The plan's go/no-go needed spikes 01 and 03 to pass and the engine to run a full job against fakes with money
conserved. All three hold, so the build goes ahead as designed, with real swaps.

## Still open ❓

- 04: ENS subnames and records on Sepolia (ENSv2). Needs a Sepolia key with test ETH and a parent name.
- 05: a scheduled transaction, and cancelling it.
- 06: adding and removing liquidity.
