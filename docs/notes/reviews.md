# Reviews

Reviews of the code by a second reader, what they found, and what was done. The reviewer here is a separate Claude
agent (Sonnet) that was given the code and asked to find defects; it did not write any of it and could not edit it.

## Engine and chain port — Fri Dec 4, 2026, ~6:45 AM IST (fixes ~7:35 AM)

Scope: `src/engine/` and `src/chain/`. Question: can the engine's ledger and the chain ever disagree, and what
happens when something fails part-way through a job?

**Nothing found** in the money arithmetic: rounding stays zero-sum, no negative balance reaches a transfer, the
sweep of a bankrupt account matches the ledger in every case, a void job settles nothing, and no key or seed
reaches a log or an error message.

**Found:** the engine did not survive a failure after a job had settled on the chain.

| # | Finding | What was done |
|---|---|---|
| 1 | A stop after the settlement lost the new state. The likeliest case: the model's spend cap trips during the births. The run would restart from a ledger the chain had already left behind | Births no longer abandon a job. If the model becomes unavailable, births that need it are skipped, the job is finished and recorded, and the run stops after it (`TrainedJob.stopped`). The engine also hands the caller a checkpoint after every chain write that moves money or accounts (`Ports.checkpoint`); `npm run train` saves each one, so the state on file always matches the chain |
| 2 | A birth could leave a funded account that the ledger did not know, if the lineage message or the registry write failed after the account was made. A burial had the mirror problem | The ledger and the checkpoint are updated right after the account is made or deleted, before anything is announced. Creating an account also picks up one left by a cut-short attempt, if it holds exactly the starting funds |
| 3 | A settlement of several transfers (rent for more than nine minds) could fail half-way with no record of what had gone through | Every account is looked up before the first transfer is sent, and a failure names the transfers already sent. At a restart the command compares the ledger with the network and stops if they differ; `--trust-chain` takes the network's balances and files the adjustment |
| 4 | A failed topic message after an action or after the job could abort the job | Before the settlement an abort is clean (nothing has moved). After it, the checkpoint keeps the state. A restart reports the job as cut short and refills any protected role it left empty (`refillRoles`) |
| 5 | With rollback switched off and more than one trial, a job that stood was replayed and paid twice | Only a void job is replayed |
| 6 | Ties were ordered with a locale-aware comparison, which need not be the same on every machine | Plain string order |
| 7 | An outage of the model API was charged to the minds: a failed call cost the winner its bid, and a job could end "nobody awake" | Any call the API does not answer, after the client's own retries, now stops the run. Only an answer that came back unusable spoils an action |

Tests added with each fix (`src/engine/economy.test.ts`, "a job cut short after it has settled"): the spend cap
tripping during births, the checkpoints compared with the fake chain after every write, a restart from the last
checkpoint after a failed write, and the replay rule. The training command was then run on testnet with a
cut-short job simulated: it reported the job, found the balances equal and carried on.

**Not done:** there are still no tests of `HederaChain` against a fake of the Hedera SDK; it is exercised by the
spikes and by every run's balance check.
