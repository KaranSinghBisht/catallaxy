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

## Dashboard, publishing and baseline — Fri Dec 4, 2026, ~2:50 PM IST (fixes ~3:10 PM)

A Claude Sonnet 5.5 agent that wrote none of it read `web/src`, `src/run/publish.ts`, `src/baseline/`,
`src/run/baseline.ts` and the baseline's model call. It changed no files. It found no injection and no leaked
secret: every untrusted string is rendered as text, the only links are built from checked Hedera IDs on a fixed
host, and the publish whitelist leaves out the call log and `.env`.

The fixes were applied with OpenAI's Codex CLI from a brief written from the findings, then read, checked and
completed by the main Claude session (which added rows 1 and 9's reset, and the tests for them).

| # | Finding | Fix |
|---|---|---|
| 1 | A held-out job's published notes named the conditions its token breaks, which is the hidden rule's answer, before the job is played again | `publish:traces` drops that line from held-out traces; the run's own files keep it |
| 2 | The baseline's result was never published, so the Results page had no baseline row | Published as `heldout-baseline.json` with its traces, and listed in the index |
| 3 | A scripted baseline or held-out pass (the expert that reads the rule) was not labelled, and could overwrite a real baseline | Held-out summaries carry `model` and `agent`; a scripted baseline is written to its own files; its row is tagged "scripted: a pipeline test, not a result" |
| 4 | Step cards said "pays" on held-out jobs, where nothing is paid | Held-out steps say the mind bids and acts, and that nothing is paid |
| 5 | Two paid commands at once each overwrote the other's day total, so the day cap could be passed | Each charge takes a lock, re-reads the file, adds its amount and replaces the file by rename. A corrupt file is reported by name |
| 6 | Copy claimed more than is true: "every payment is a Hedera transfer"; "nothing has to be taken on trust"; a name lookup that is not connected | Reworded: each job's net payments are settled as transfers; payments and balances can be recomputed; the lookup is described as coming |
| 7 | Publishing deleted the old data before checking the new | The new folder and index are built beside the old and swapped in only when every file has been read |
| 8 | A score could round up across the pass line (0.5999 shown as 0.60) | Scores and means are cut to two decimals, never rounded up |
| 9 | A page that failed to render left a blank screen | An error boundary shows the message as text; going to another page clears it |
| 10 | A job or mind named `__proto__` in a topic message would stall live mode | Lookups keyed by names from the network use own properties only |
| 11 | The whole deployment file was copied to the site | Only the network, house, desk and topic IDs are |
| 12 | Duplicate list keys; bidirectional text could reorder a token name; the baseline's failed-step text differed from the engine's | Keys include the index; text blocks are isolated; one shared constant |

**Not done:** live polling ignores a `Retry-After` header (it backs off to 60 s on its own); a job cut short
still shows as "in progress" in live view; the error boundary and the text-block styling have been checked by
tests only, not in a browser; a publish killed during the swap leaves a `.publishing` folder that the next
publish refuses to overwrite.
