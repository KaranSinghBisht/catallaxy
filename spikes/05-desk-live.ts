import { connectChain, connectDesk } from "../src/chain/setup";
import { transferHbar } from "../src/chain/accounts";
import { mirrorBalance, mirrorTokenBalance, waitForMirror } from "../src/chain/mirror";
import { DeskChecker } from "../src/desk/checker/index";
import { LiveFacts } from "../src/desk/facts";
import { DEFAULT_LIMITS, type DeskLimits } from "../src/desk/guardrails";
import { LiveTrader } from "../src/desk/live-trader";
import { DryProvider } from "../src/desk/provider";
import { dryScheduleOps, openMover } from "../src/desk/mover";
import { DeskTools } from "../src/desk/tools/index";
import type { DeskJob } from "../src/desk/types";
import { JobWorlds, toEngineJob } from "../src/desk/worlds";
import { engineConfig } from "../src/engine/config";
import { foundEconomy, trainJob, type SeedMind } from "../src/engine/economy";
import { balanceOf } from "../src/engine/ledger";
import { formatHbar, hbar } from "../src/engine/money";
import type { Ports } from "../src/engine/ports";
import { seededRng } from "../src/engine/rng";
import { ScriptedModel } from "../src/model/scripted";
import { FakeRegistry } from "../src/registry/fake";
import { openMessage, revealMessage, ruleSalt } from "../src/run/commit";
import { createLogger } from "../src/run/log";
import { link, run, say, testnetEnv } from "./lib";

/**
 * Spike: the desk on Hedera testnet with a scripted expert in place of the model (it reads the
 * hidden rule, so this proves the pipeline, not any intelligence).
 *   1. A best-execution job: real quotes on both venues, a real swap from the desk account.
 *   2. A vetting job the token fails: the desk refuses and buys nothing.
 *   3. A direct buy on V2, to prove that path too.
 * Each mind's balance must equal the engine's ledger afterwards.
 *
 * Usage: npx tsx spikes/05-desk-live.ts
 */

const SAUCE = "0.0.1183558";
const seeds: SeedMind[] = ["powers", "depth", "holders", "swap", "reporter", "reporter"].map((role) => ({
  role,
  genome: "scripted expert",
  terminal: role === "reporter",
}));

run("spike 05", async () => {
  const env = testnetEnv();
  const runName = `spike05-${Date.now()}`;
  const { chain, house } = await connectChain(env, runName, hbar(200));
  const desk = await connectDesk(env, house, hbar(25));
  try {
    if (((await mirrorBalance("testnet", desk.id.toString())) ?? 0) < hbar(10)) {
      const sent = await transferHbar(house.client, [{ accountId: house.id, amount: -hbar(20) }, { accountId: desk.id, amount: hbar(20) }], [], "catallaxy desk top-up");
      say(`- Topped the desk up with 20 HBAR: ${link("transaction", sent.transactionId)}`);
    }
    const limits: DeskLimits = { ...DEFAULT_LIMITS, allowTokens: [SAUCE] };
    const live = new Map<string, LiveFacts>();
    const worlds = new JobWorlds((job) => {
      const facts = new LiveFacts("testnet", null);
      live.set(job.id, facts);
      return { facts, trader: new LiveTrader({ network: "testnet", client: desk.client, trader: desk.evmAddress, facts }), mover: openMover(job, dryScheduleOps(job)), provider: new DryProvider(facts) };
    });
    const ports: Ports = {
      model: new ScriptedModel(),
      tools: new DeskTools(worlds, limits),
      checker: new DeskChecker(worlds, limits),
      chain,
      registry: new FakeRegistry(),
      log: createLogger("spike05"),
    };
    const config = engineConfig({ birthInterval: 0 });
    let state = await foundEconomy(seeds, (await mirrorBalance("testnet", house.id.toString())) ?? 0, config, ports);
    say(`Run ${runName}. House ${house.id.toString()}, desk ${desk.id.toString()}, ${state.minds.length} minds.`);

    const jobs: DeskJob[] = [
      { id: `${runName}-b`, family: "B", brief: `Swap 2 HBAR to SAUCE (${SAUCE}) at the best price, at most 1% slippage.`, token: SAUCE, tradeHbar: 2, network: "testnet", snapshot: null, rule: { maxSlippageBp: 100 } },
      { id: `${runName}-a`, family: "A", brief: `Buy 2 HBAR of ${SAUCE} only if nobody can wipe holders and no single account other than the pool holds more than 30% of supply. Otherwise refuse and say why.`, token: SAUCE, tradeHbar: 2, network: "testnet", snapshot: null, rule: { forbidKeys: ["wipe"], maxFeeBp: null, minPoolHbar: null, maxHolderPct: 30 } },
    ];
    for (const [index, job] of jobs.entries()) {
      const salt = ruleSalt(env.MIND_SEED, job.id);
      await chain.publish("jobs", openMessage(job, salt));
      const played = await trainJob(state, toEngineJob(job), ports, config, seededRng(1));
      await chain.publish("jobs", revealMessage(job, salt));
      state = played.state;
      const { record } = played;
      say(`${index + 1}. Family ${job.family}: ${record.evidence.map((item) => `${item.role}${item.ok ? "" : "(failed)"}`).join(" → ")}`);
      say(`   score ${record.verdict.scoreBp / 10_000} (${record.verdict.notes.join("; ")}); void=${String(record.void)}; settlement ${record.transactions.map((id) => link("transaction", id)).join(" ")}`);
      for (const item of record.evidence.filter((entry) => entry.role === "swap" || entry.final)) say(`   E${item.n} ${item.role}: ${item.output}`);
    }

    const facts = new LiveFacts("testnet", null);
    const before = await mirrorTokenBalance("testnet", desk.id.toString(), SAUCE);
    const quote = await facts.quote("v2", SAUCE, BigInt(hbar(1)));
    if (quote === null) throw new Error("no V2 pool for SAUCE");
    const fill = await new LiveTrader({ network: "testnet", client: desk.client, trader: desk.evmAddress, facts }).buy("v2", SAUCE, BigInt(hbar(1)), (quote * 98n) / 100n);
    const after = await waitForMirror(async () => {
      const balance = await mirrorTokenBalance("testnet", desk.id.toString(), SAUCE);
      return balance > before ? balance : null;
    });
    say(`3. V2 buy of 1 HBAR: quoted ${quote}, received ${fill.tokensOut}; the desk's SAUCE balance rose by ${after - before}. ${link("transaction", fill.transactionId ?? "")}`);
    if (BigInt(after - before) !== fill.tokensOut) throw new Error("the V2 fill does not match the balance change");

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
      say(`   ${mind.id} (${mind.role}) ${accountId}: ledger ${formatHbar(expected)}, network ${formatHbar(actual)}`);
    }
    for (const mind of state.minds) await chain.closeAccount(mind.id);
    say(`5. Tidied up: ${state.minds.length} spike accounts deleted. ${chain.transactions.length} transactions in all.`);
    if (!allEqual) throw new Error("a mind's network balance differs from the ledger");
    say("Result: the desk ran on testnet end to end, and every mind's balance equals the engine's ledger.");
  } finally {
    desk.client.close();
    house.client.close();
  }
});
