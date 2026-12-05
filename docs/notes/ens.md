# ENS: the minds' public registry on ENSv2 (Sepolia)

Every mind is a subname, such as `m07.train.catallaxy.eth`. Its records hold its Hedera account, role, status,
bid, generation, parent, birth method and prompt hash. A bankrupt mind keeps its name and is marked as bankrupt.
The engine can rebuild its population from these names alone.

Markers: ✅ checked against an official source or on chain · ⚠️ secondhand · ❓ unknown.

**Status, Fri Dec 4, 2026, ~3 PM IST.** The code is written and unit-tested, and the adapter's read paths have been run
against Sepolia. **No transaction has been sent.** Everything that writes to Sepolia is untested until the builder
runs spike 06 with their own key. Some writes were simulated with `eth_call`, which sends nothing; this file says
which ones.

## What was checked, read-only

All of these were run from this repo on Fri Dec 4 against Sepolia, with no key. The scratch scripts that did it
were not committed. Each one used `createPublicClient` from viem 2.58.8 with only `getCode`, `readContract`,
`getLogs`, `estimateContractGas` and `simulateContract`. The most recent run was at Sepolia block 12,268,665.

**Sources read** ✅
- The ENSv2 docs at `ensdomains/docs` (master): deployments, registry hierarchy, permissioned registry and
  resolver, verifiable factory, ETH registrar, indexing, subnames, and the app and contract developer tutorials.
- The contracts at `ensdomains/contracts-v2`, tree `07e55a05`: `PermissionedRegistry`, `UserRegistry`,
  `PermissionedResolver(Lib)`, `EnhancedAccessControl` and `RegistryRolesLib`.
- ENSIP-5, 11 and 26 (drafts), and 25, 28 and 31 (drafts, read but not used).
- `@ensdomains/ensjs` 5.4.0 was installed in a scratch folder so its types and addresses could be read. It was
  **not** added to this project; the adapter uses viem directly.

| Check | Result |
|---|---|
| Each address in `SEPOLIA_ENS` (`src/registry/ens/contracts.ts`) has code | ✅ RootRegistry 16,000 bytes, ETHRegistry 16,000, VerifiableFactory 1,524, UserRegistryImpl 18,982, PermissionedResolverImpl 15,608, Universal Resolver 2,491 |
| `RootRegistry.getSubregistry("eth")` | ✅ the ETHRegistry `0xD4eB…A8B4` |
| `VerifiableFactory.proxyLogic()` | ✅ `0xC41576B4B809B99CF0fF2e5B41b4F147cd9b6BDd` |
| `predictProxyAddress` (CREATE2, the docs' EIP-1167 init code) against every `ProxyDeployed` in the last 20,000 blocks | ✅ 474 of 474 predicted correctly |
| The docs' resolver salt `keccak256("OwnedResolver", owner, 0)` | ✅ in use: 78 of the 293 recent resolver proxies use it. One is the vector in `proxies.test.ts` |
| The docs' registry salt `keccak256("UserRegistry", namehash, 0)` | ✅ `levly.eth`'s registry `0x4Eb9…f227` was deployed with it (vector in `proxies.test.ts`) |
| `ViemEnsClient.listLabels` and `readRecords` on someone else's name, `scoutandsettle.eth` | ✅ `["scout"]`; its records came back through `resolve(name, multicall(...))` |
| `readPopulation` on the same name | ✅ the name is returned in `skipped` with the reason "no Hedera testnet account in eth.scoutandsettle.account", not dropped |
| Resolution through the Universal Resolver (viem `getEnsAddress` and `getEnsText`) for subnames in a UserRegistry: `watchoor.doombloom.eth`, `scout.scoutandsettle.eth` | ✅ the same values as reading the resolver directly |
| `ensureEnsSetup` (`setup.ts`) on `spike06.levly.eth`, with a wallet stand-in that only simulates its first write and then stops | ✅ reuses the owner's resolver and `levly.eth`'s registry; finds that registry's deployment block (12,268,239); the `deployProxy` for the new registry simulates without a revert |
| The same against an unregistered name (`catallaxy.eth`) | ✅ stops with "catallaxy.eth is not registered. Register it first at …" before deploying anything |
| `eth_call` from `levly.eth`'s owner: `register` of a subname, a birth's 12-setter `multicall`, a one-setter bid update, a death (`setText` status + `setAddress(coin, 0x)`), `setParent`, `setSubregistry` | ✅ none revert (the first three as gas estimates) |
| `setAddress` with a 21-byte address for the Hedera coin type | ✅ reverts `InvalidEVMAddress`, as the source says (EVM coin types take 0 or 20 bytes) |
| `register` from a stranger in someone else's registry | ✅ reverts `EACUnauthorizedAccountRoles` |
| `npx tsx spikes/06-ens.ts --dry-run --parent levly.eth --writer 0xaAE3…0AB8` | ✅ prints the contracts, the parent's owner, the writer's balance, and what setup would reuse or deploy |
| `catallaxy.eth` on the ETH registrar | ✅ available; 1 year costs 8.000021 MockUSDC plus a premium of 0. MockUSDC (`0x240b…14aa`) is an accepted payment token; `MIN_COMMITMENT_AGE` is 60 s; `MIN_REGISTER_DURATION` is 28 days |
| `MockUSDC.mint(100 USDC)` from an arbitrary address | ✅ simulates without a revert, so anyone can mint it, as the docs say |

**RPC limits, observed Dec 4** ✅
- `ethereum-sepolia-rpc.publicnode.com` answers `eth_getLogs` over older ranges with "pruned history
  unavailable".
- drpc caps a call at 100 blocks and 1rpc at 50.
- `sepolia.gateway.tenderly.co` answered every 20,000- and 50,000-block window used here.

`scanBlocks` (`logs.ts`) halves a failing window down to 32 blocks before giving up. Restore still needs an RPC
that keeps log history.

**Sat Dec 5, ~12:15 AM IST:** Tenderly's public gateway answered the first transaction (a mint) with HTTP 429, and
nothing was sent. `SEPOLIA_RPC_URL` now takes several endpoints separated by commas, tried in order with viem's
`fallback` transport (`src/registry/ens/transport.ts`): a request moves to the next endpoint only when one refuses
it, and a revert is never sent elsewhere. The `.env` uses
`https://ethereum-sepolia-rpc.publicnode.com,https://sepolia.gateway.tenderly.co`: publicnode sends, waits for
receipts and gives nonces, all on one node; Tenderly answers the old-log queries publicnode has pruned. A single
Alchemy, Infura or Tenderly-account URL also works.

**Two UserRegistry implementations** ⚠️
- The docs list `0x9BD8…366a`; ensjs 5.4.0 has `0x0822…a126`. Both have code, and both had proxies deployed in
  the last hundred blocks.
- The adapter uses the docs' address. Which one ENS considers current is ❓ (ask with the deployment question
  below).

## Design

| File | What it does |
|---|---|
| `src/registry/queue.ts` | `DurableQueue<T>`, a generic write queue kept in a JSON file in the run's folder (atomic write: temporary file, then rename) |
| `src/registry/mind-record.ts` | The zod schema for `MindRecord` (the queue checks each item against it, on enqueue and on load) |
| `src/registry/errors.ts` | One short, loggable line per error, with URLs (which can carry an RPC key) replaced by `<url>` |
| `src/registry/ens/names.ts` | Labels, DNS encoding, the namespace, ENSIP-11 coin types, CAIP-10, the long-zero address |
| `src/registry/ens/records.ts` | A mind turned into record values and back, and the diff between two sets of values |
| `src/registry/ens/client.ts`, `fake-client.ts` | The 4-call `EnsClient` interface and an in-memory fake for tests |
| `src/registry/ens/viem-client.ts`, `contracts.ts`, `logs.ts`, `proxies.ts` | The real client on Sepolia, the addresses and ABIs, chunked log scans, proxy addresses |
| `src/registry/ens/registry.ts` | `EnsRegistry implements RegistryPort`, and `syncMind` |
| `src/registry/ens/restore.ts` | `readPopulation`: restart from the chain |
| `src/registry/ens/setup.ts`, `deployment.ts` | Deploys or reuses the resolver and registries; keeps `deployments/ens-sepolia.json` |

**Names.**
- The label is the mind's ID (`m07`). It is checked to be a normalized label.
- Mind IDs start again at `m01` in every run, so **each population needs its own parent.** Setup makes a sub-parent
  per run: `train.catallaxy.eth`, `heldout-1.catallaxy.eth`, and `spike06.catallaxy.eth` for the spike.
- Each sub-parent gets its own UserRegistry, registered in the parent's registry and pointing to it.
- The adapter only needs to be told which parent to use.

**Records.** These are written on the writer's own PermissionedResolver. The namespace comes from the `.eth` name,
reversed, as ENSIP-5 asks for service keys (`eth.catallaxy`).

| Key | Value | Example |
|---|---|---|
| `eth.catallaxy.account` | CAIP-10 account ID; kept after death | `hedera:testnet:0.0.11719025` |
| `eth.catallaxy.serial` | the engine's serial | `7` |
| `eth.catallaxy.role` | role | `powers` |
| `eth.catallaxy.status` | `alive` or `bankrupt` | `bankrupt` |
| `eth.catallaxy.bid` | the bid in tinybars, or empty before the first bid | `11000000` |
| `eth.catallaxy.generation` | generation | `2` |
| `eth.catallaxy.parent` | the parent mind's full ENS name, or empty for a founder | `m03.train.catallaxy.eth` |
| `eth.catallaxy.method` | `seed`, `mutate` or `amend` | `mutate` |
| `eth.catallaxy.genome-hash` | SHA-256 of the prompt | 64 hex characters |
| `description` (ENSIP-5) | one line | "Catallaxy mind m07: powers, generation 2, born by mutate from m03. Bankrupt." |
| `agent-context` (ENSIP-26, draft) | under 300 characters: what the agent is, its CAIP-10 account, where its records are, the lineage topic | — |
| `agent-endpoint[web]` (ENSIP-26, draft) | only if the wiring passes `agentWebUrl` (for example the dashboard's page for that mind) | — |
| coin type `2147483944` (ENSIP-11, chain 296) | the account's long-zero EVM address while alive; cleared (`0x`) once bankrupt | `0x…00b2d171` |

On mainnet the coin type is `2147483943` (chain 295), selected by `hederaNetwork`.

**Who owns a name.** From run-2 on, `register` names the mind's own address as the owner: the alias of its
Hedera account, derived from the run's seed as the engine derives the mind's key, so the ENS app's owner, the
account's EVM address and the ERC-8004 entry's owner are one address. The name gets no roles of its own
(`roleBitmap` 0); the writer keeps the registry's and the resolver's root roles and goes on writing the records.
`ens:check --repair --send` first checks each derived address against the address the account acts as on the
mirror node (which keeps it after a deletion), so a wrong seed registers nothing. Registering to another owner
was simulated with `eth_call` on run-1's registry before run-2 used it ✅ (Sat ~5:54 AM). Run-1's names were
registered to the writer and stay so. What ENSv2 at `contracts-v2@07e55a05` allows, read in its source and
checked with read-only calls on Sepolia (Sat ~5:50 AM):
- A name registered with no roles cannot be moved: a transfer needs the owner to hold the transfer-admin role on
  that name, which cannot be granted after registration. Hence owners are set at registration.
- The resolver delegates record editing per text key or coin type, for every name it serves, never for one name.
  Letting each mind edit only its own records would need a resolver per mind, so the minds do not edit records.
- The ENS app reads a name's owner from its registry token (`findExactOwner`), so it shows the mind's address.

**Why this form for the Hedera account.**
- ENSIP-11 is the standard way to give an address on an EVM chain, and Hedera testnet is chain 296 ✅.
- The long-zero address is derived from the account ID alone, so the record needs nothing the engine doesn't have.
  For the house, the relay reported the same balance for the long-zero address and for the alias ✅. Sending value
  to a long-zero address has not been tried ❓.
- The address is cleared at death, so nothing reading ENS pays a dead mind. The CAIP-10 text keeps the account for
  the family tree.
- SLIP-44 coin 3030 was rejected: it means Hedera mainnet, and a testnet account number there would point at
  someone else's mainnet account.

**Draft agent ENSIPs.**
- ENSIP-25 is written by `npm run identity -- --ens` once a mind has an ERC-8004 entry on Hedera testnet: the
  text record `agent-registration[<registry, ERC-7930>][<agent id>]` set to `1` (`src/identity/ensip25.ts`).
- ENSIP-28 needs a signature by each account, and signing proofs is not built.
- ENSIP-31 is for payment preferences, but the minds take no payments from outside.

These are listed as "later" in the spec, §7.

**Writes.**
1. `EnsRegistry.put(record)` adds the record to the queue and returns at once. It never throws: a record that fails
   the schema goes straight to the failed list with an error log.
2. The queue keeps `ens-queue.json` in the run's folder and sends one item at a time, in order.
3. For each item, `syncMind`:
   - registers the label only if it is not yet registered;
   - reads the name's current records in one `eth_call` (`resolve(name, multicall(text…, addr…))`);
   - sends one `multicall` containing only the setters whose values changed.
4. Because every item is the mind's whole desired state and each step checks before it writes, retrying is safe. A
   crash between registration and the records leads to the records being written on the retry, never to a second
   registration (tested on the fake).
5. A failure is logged as a warning and retried after 1, 2, 4 … up to 60 seconds. After 8 attempts the item goes to
   the failed list in the same file, with an error log.
   - Later items keep going.
   - `queue.status()` shows `pending`, `failed` and `lastError`.
   - `queue.retryFailed()` puts failed items back.
   - On a restart, the file is loaded and sending resumes.

**Restart.**
1. `readPopulation(client, layout)` lists labels from the run registry's `LabelRegistered` events, starting at its
   deployment block. It skips labels that are no longer registered.
2. It reads each name's records and checks them with zod.
3. It returns the minds in the order they were first registered, plus `skipped` names, each with a reason.

The spec (§7) says the engine compares this list with the `lineage` topic, the topic wins, and ENS is repaired. Reconciliation against the topic is future work.

## Wiring

Training and held-out runs use `runs/<run>/registry.json` by default. To mirror updates to ENS, set
`SEPOLIA_RPC_URL`, `ENS_WRITER_KEY` and `ENS_PARENT_NAME`, then pass `--ens` on each start, for example:

```sh
npm run train -- --run pilot --ens
npm run heldout -- --run pilot --label gen0 --ens
```

Both commands use `<run>.<ENS_PARENT_NAME>`. The first ENS start for that parent runs setup on Sepolia
and saves its deployment in `deployments/ens-sepolia.json`. Later starts reuse it. Each registry update
goes to the dashboard file first, then to the background queue in `runs/<run>/ens-queue.json`.
At exit the command gives the queue up to 120 seconds to drain. Its final ENS line counts mind records
written during this invocation, records still queued for the next ENS start, and failures (the queue’s failed list plus any enqueue rejections during this invocation).

Run `npm run ens:check -- --run pilot` with `SEPOLIA_RPC_URL` and `ENS_PARENT_NAME` to compare ENS with
the run's file and with the `lineage` topic. This read-only command needs no writer key. It reports each
mind and any skipped names, then checks ENS against the topic (spec §7: the topic is what happened, so
it wins): a name ENS lacks, a field ENS has wrong (account, serial, role, status, generation, parent,
method, genome hash; the topic carries no bids), a name the topic never mentions, and topic messages that
do not fit (a second birth, a death without a birth). It exits with code 1 if anything differs.
`--repair` lists the names it would write from the topic; `--repair --send` writes them from the writer
key (Sepolia transactions; the bid comes from the run's file, or else stays as ENS has it).

**A run played without `--ens`.** It has no deployment, so the read-only check reports that the run has no
names yet and lists every mind as missing. `--repair --send` first runs the same setup as a run's first ENS
start (the run's subname and registry, saved in `deployments/ens-sepolia.json`, and the note
`runs/<run>/ens.json` for the dashboard and `npm run identity -- --ens`), then writes every name from the
topic. It reads the run's file before setting anything up. This is how run-2, started without `--ens`, got
its names after its training ended: held-out jobs are frozen and never change a mind's record, so the
population is final once training is over.

**At a restart.** A run started with `--ens` that has played before (its `state.json` exists) does the
same check before the first job and queues the topic's version of every differing name. If Sepolia or the
mirror node cannot be read, the run goes on with a warning. The run's own file is never changed by
this. The engine itself resumes from its state file: ENS holds a hash of each mind's prompt, not the
prompt, so it is the public list of who exists, checked against the topic, not a backup of the minds.

The `--ens` wiring in the run commands is tested against the fake client; the same registry code wrote on
Sepolia in spike 06 (`docs/notes/spikes.md`). The topic check was run read-only against Sepolia and the
testnet mirror node on Sat Dec 5, ~1 AM IST: it read the two spike names (`m01` alive, `m02` bankrupt)
and reported them as unknown to the topic, which is right, since the spike published no births.

Use the writer key for this queue only. The queue sends one transaction at a time, which keeps nonces simple.
If a start fails in setup, the error gives the reason in one line with any URL removed.

## What the builder does

1. **Make a writer key for ENS only**, a new Sepolia account (any wallet).
   - Put the key in `.env` as `ENS_WRITER_KEY`. Do not reuse a key that holds real funds.
   - The spike never prints the key, and error lines remove URLs.
2. **Get Sepolia ETH**: 0.2 is plenty. Any public faucet works, according to the ENS docs ✅. Which faucet is up
   today was not checked ⚠️.
3. **Register the parent** at <https://sepolia.app.ens.domains> with the writer as owner.
   - `catallaxy.eth` was available at 2:55 PM IST ✅. One year costs 8.000021 MockUSDC ✅, and anyone can mint
     MockUSDC ✅.
   - Registration is commit, wait at least 60 s, then register ✅.
   - Whether the Sepolia app offers MockUSDC at checkout is ❓. The registrar can be called directly instead:
     `npx tsx spikes/06a-register-parent.ts` (added Fri Dec 4, ~9:05 PM) shows the price and what it would send,
     and with `--send` it mints the test token, approves, commits, waits 60 s and registers, with the writer as
     owner. Its read-only mode was run on Sepolia ✅ (the name was still available, the registrar holds the
     registrar role in the ETH registry); **`--send` has not been run**, and is run only on the builder's go-ahead.
4. **Fill in `.env`:**
   - `SEPOLIA_RPC_URL`: an Alchemy, Infura or Tenderly URL that keeps log history.
   - `ENS_WRITER_KEY`
   - `ENS_PARENT_NAME=catallaxy.eth`
5. **Dry run**, which is read-only: `npx tsx spikes/06-ens.ts --dry-run --writer 0x<writer address>`. Check that it
   says "owns catallaxy.eth: true".
6. **Real run**: `npx tsx spikes/06-ens.ts`. With a fresh writer and parent, that is 13 transactions:
   - the resolver;
   - for `catallaxy.eth`: a registry, `setSubregistry` and `setParent`;
   - for `spike06.catallaxy.eth`: a registry, `register` and `setParent`;
   - for the two minds: two registrations and two record writes;
   - one bid update and one death.

   The spike prints an Etherscan link for each, plus ENS app links. Running it again is safe.
7. Commit `deployments/ens-sepolia.json`, and add a "06 — ENS" section to `docs/notes/spikes.md` with the links.

**Costs.**
- Estimated with `eth_estimateGas`, Dec 4:

  | Step | Gas |
  |---|---|
  | Resolver deploy | 817,000 |
  | Registry deploy | 928,000 |
  | Register a subname | 397,000 (a real one, `alpha.levly.eth`, used 495,000) |
  | A birth's 12 records | 3,320,000 |
  | A bid update | 301,000 |
  | A death | not estimated |

- Real single `setText` writes by others used about 152,000 gas.
- Text is expensive, which is why `agent-context` was cut from about 630 to under 300 characters; that took the
  birth's records down from 4,490,000 gas.
- Sepolia gas cost 424,000–479,000 wei (about 0.0005 gwei) on Dec 4. At that price the whole spike (about 12M gas)
  costs under 0.00001 ETH, and a 40-mind run (about 4.5M gas per mind) about 0.0001 ETH. **If Sepolia gas rises to
  10 gwei, the spike costs about 0.12 ETH and the run about 1.8 ETH.**
- Each write waits for its receipt, about 12 s per block, so ENS trails a busy run by minutes. The jobs never wait.

## Untested (say so in the demo if it matters)

- ~~A whole run with `--ens` on Sepolia~~ ✅ run-1 (Sat Dec 5, 2:08–4:54 AM IST): 109 names under
  `run-1.catallaxy.eth`; the 61 writes still queued at the end were written by `ens:check --repair --send`, and
  both comparisons (with the run's file and with the `lineage` topic) then passed. Every kind of write was first
  made in spike 06 ✅, and a name three levels down resolves through the Universal Resolver ✅.
- ~~`ens:check --repair --send` against a real chain~~ ✅ (above).
- ~~Whether the ENS app lists names under a UserRegistry~~ ✅ checked Sat ~5:22 AM: sepolia.app.ens.domains shows
  `catallaxy.eth` (owner, registered Dec 5, 2026, expires Dec 5, 2027) and `m01.run-1.catallaxy.eth` with its
  description, `agent-context` and `eth.catallaxy.*` records. How far its index lags is not measured ❓.
- A transaction stuck with too little gas.
  - The queue waits 180 s for a receipt, then retries.
  - The retry checks the chain first, so nothing is registered twice.
  - But a later transaction from the same key can queue behind the stuck one ❓.
- A restore over a range larger than the RPC's history, and the time it takes on a long run ❓.
- Sending HBAR to a long-zero address through the relay ❓.

## Open question to carry forward

**Which ENSv2 deployment do the judges read?** Answered in practice (Sat ~5:22 AM): the Sepolia ENS app reads
this deployment and shows the minds' names and records (above), so a judge using the app sees them. The two
questions below were never put to ENS staff.
- Herit (ETHOnline 2026, Best ENSv2) used a "frozen ENSv2 hackathon set", and its names did not show in the
  ENS app ⚠️ (`../docs/PLATFORM.md`).
- The docs say the Sepolia ENS app and the Universal Resolver use the deployment in `SEPOLIA_ENS` ✅, which is
  the one used here.
- Ask ENS staff (Fri 8:30 PM IST, in the plan's "What only the builder can do"):
  1. Is this the set the judges use?
  2. Which UserRegistry implementation is current, `0x9BD8…` or `0x0822…`?
  3. Will names three levels deep show in the app?
- If the answer is a different set, only the addresses in `contracts.ts` change. Re-run the dry run against the
  new set before anything else.
