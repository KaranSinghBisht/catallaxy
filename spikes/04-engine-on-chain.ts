import { connectChain } from "../src/chain/setup";
import { mirrorBalance, waitForMirror } from "../src/chain/mirror";
import { engineConfig } from "../src/engine/config";
import { foundEconomy, trainJob, type SeedMind } from "../src/engine/economy";
import { balanceOf } from "../src/engine/ledger";
import { formatHbar, hbar } from "../src/engine/money";
import type { Job, JobView, Ports } from "../src/engine/ports";
import { seededRng } from "../src/engine/rng";
import { HOUSE, type Mind } from "../src/engine/types";
import { FakeRegistry } from "../src/registry/fake";
import { createLogger } from "../src/run/log";
import { link, run, say, testnetEnv } from "./lib";

/**
 * Spike: the engine's worked job on Hedera. Three scripted minds (no model) with bids 0.11, 0.12
 * and 0.10 play a job that scores 0.98, then two that score 0. Expected, from the spec:
 *   job 1: +0.33, +0.30, +0.70 for the minds, settled in one transfer;
 *   job 2: everyone on the path loses but can pay, so it settles as payments to the house;
 *   job 3: the closing mind cannot pay, so it is bankrupt and the job is void: nothing settles,
 *          its account is deleted and swept, and a replacement is born.
 * Afterwards every mind's on-chain balance must equal the engine's ledger to the tinybar.
 *
 * Usage: npx tsx spikes/04-engine-on-chain.ts
 */

const seeds: SeedMind[] = [
  { role: "powers", genome: "scripted", terminal: false, bid: hbar(0.11) },
  { role: "depth", genome: "scripted", terminal: false, bid: hbar(0.12) },
  { role: "reporter", genome: "scripted", terminal: true, bid: hbar(0.1) },
];
const job = (id: string, scoreBp: number): Job => ({ id, brief: "scripted spike job", data: { scoreBp } });

run("spike 04", async () => {
  const env = testnetEnv();
  const runName = `spike04-${Date.now()}`;
  const { chain, house } = await connectChain(env, runName, hbar(200));
  try {
    const ports: Ports = {
      model: {
        wake: async (mind: Mind, view: JobView) => mind.serial <= view.step,
        act: async (_mind, view) => ({ step: view.step }),
        mutate: async (parent) => `${parent.genome}+skill`,
        amend: async (source) => `${source.genome}+fix`,
      },
      tools: { run: async (mind, _input, view) => ({ output: `${mind.role} at step ${view.step}`, ok: true, final: mind.terminal }) },
      checker: { score: async (scored) => ({ scoreBp: (scored.data as { scoreBp: number }).scoreBp, notes: [] }) },
      chain,
      registry: new FakeRegistry(),
      log: createLogger("spike04"),
    };
    const config = engineConfig({ maxSteps: 3, birthInterval: 0, minPopulation: 0, rentInterval: 0, pMutateOnBankruptcy: 0, pAmendOnBankruptcy: 0 });
    const houseStart = (await mirrorBalance("testnet", house.id.toString())) ?? 0;

    let state = await foundEconomy(seeds, houseStart, config, ports);
    say(`Run ${runName}. House ${house.id.toString()}. Minds: ${state.minds.map((m) => `${m.id}=${chain.accountOf(m.id).toString()}`).join(", ")}`);

    const first = await trainJob(state, job(`${runName}-1`, 9_800), ports, config, seededRng(1));
    state = first.state;
    say(`1. Job scoring 0.98: void=${String(first.record.void)}, settlement ${first.record.transactions.map((id) => link("transaction", id)).join(" ")}`);

    const second = await trainJob(state, job(`${runName}-2`, 0), ports, config, seededRng(1));
    state = second.state;
    say(`2. Job scoring 0: void=${String(second.record.void)}, settlement ${second.record.transactions.map((id) => link("transaction", id)).join(" ")}`);

    const third = await trainJob(state, job(`${runName}-3`, 0), ports, config, seededRng(1));
    state = third.state;
    say(`3. Job scoring 0 again: void=${String(third.record.void)}, deaths ${JSON.stringify(third.record.deaths)}, births ${third.record.births.map((b) => `${b.mind.id} (${b.reason}, ${chain.accountOf(b.mind.id).toString()})`).join(", ")}`);

    say("4. Ledger against the network, per mind:");
    let allEqual = true;
    for (const mind of state.minds) {
      const expected = balanceOf(state.ledger, mind.id);
      const accountId = chain.accountOf(mind.id).toString();
      const actual = await waitForMirror(async () => {
        const balance = await mirrorBalance("testnet", accountId);
        return balance === expected ? balance : null;
      }, 8).catch(async () => (await mirrorBalance("testnet", accountId)) ?? -1);
      allEqual &&= actual === expected;
      say(`   ${mind.id} ${accountId}: ledger ${formatHbar(expected)}, network ${formatHbar(actual)} ${link("account", accountId)}`);
    }
    const houseNow = (await mirrorBalance("testnet", house.id.toString())) ?? 0;
    const fees = balanceOf(state.ledger, HOUSE) - houseNow;
    say(`   House: ledger ${formatHbar(balanceOf(state.ledger, HOUSE))}, network ${formatHbar(houseNow)}; the difference, ${formatHbar(fees)} HBAR, is the fees it paid`);

    for (const mind of state.minds) await chain.closeAccount(mind.id);
    say(`5. Tidied up: ${state.minds.length} spike accounts deleted and swept to the house. ${chain.transactions.length} transactions in all.`);
    if (!allEqual) throw new Error("a mind's network balance differs from the ledger");
    say("Result: every mind's balance on the network equals the engine's ledger.");
  } finally {
    house.client.close();
  }
});
