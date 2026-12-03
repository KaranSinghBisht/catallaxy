# Spikes: what was proven on Hedera testnet

Each spike is a script in `spikes/` that answers one question the design depends on. All of them run on testnet
only, with test HBAR. Links go to HashScan. Markers: ✅ run and confirmed here · ❓ still open.

The house (treasury) is account [`0.0.11719025`](https://hashscan.io/testnet/account/0.0.11719025). Its key is
derived from the seed in `.env`; the builder's portal account created and funded it once (200 test HBAR) and does
nothing else. From then on the house pays every fee.

## 01 — Accounts, a transfer signed by several minds, deletion with a sweep ✅

`npx tsx spikes/01-accounts.ts` · Fri Dec 4, 2026, ~2:40 AM IST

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

`npx tsx spikes/02-topic.ts` · Fri Dec 4, 2026, ~2:45 AM IST · topic
[`0.0.11719051`](https://hashscan.io/testnet/topic/0.0.11719051)

| Step | Result | Transaction |
|---|---|---|
| Create a topic with the house's key as its submit key | ✅ | see the topic page |
| Publish a step message as the engine writes it, with 24 bidders (the largest it can be) | ✅ 536 bytes, about half the limit | [message 1](https://hashscan.io/testnet/transaction/0.0.11719025@1796331914.573393978) |
| Publish a message of exactly 1,024 bytes | ✅ | [message 2](https://hashscan.io/testnet/transaction/0.0.11719025@1796331917.673445629) |
| A 1,025-byte message | ✅ refused by our code before sending, so the SDK never splits a message into paid chunks | — |
| Read both back from the mirror node | ✅ contents identical | — |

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

**What this means for a run.** A birth costs the house about 1.5 HBAR on testnet: 1.01 in fees plus the 0.5
starting wealth. The simulation expects about 47 births and 33 deaths in 30 jobs, so a 30-job training run needs
roughly 100 test HBAR in the house. Creating accounts is the main cost; steps and settlements are small.

## Still open ❓

- 03: a swap from code on SaucerSwap (testnet).
- 04: ENS subnames and records on Sepolia (ENSv2).
- 05: a scheduled transaction, and cancelling it.
- 06: adding and removing liquidity.
