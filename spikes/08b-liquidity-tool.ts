import { AccountId } from "@hiero-ledger/sdk";
import { readDeployment, writeDeployment } from "../src/chain/deployment";
import type { Hex } from "../src/chain/evm";
import { mirrorAccount } from "../src/chain/mirror";
import { LiveFacts } from "../src/desk/facts";
import { DEFAULT_LIMITS } from "../src/desk/guardrails";
import { LiveProvider } from "../src/desk/live-provider";
import { LiveTrader } from "../src/desk/live-trader";
import { dryScheduleOps, openMover } from "../src/desk/mover";
import { depth } from "../src/desk/tools/depth";
import { liquidity } from "../src/desk/tools/liquidity";
import { swap } from "../src/desk/tools/swap";
import type { DeskTool } from "../src/desk/tools/tool";
import { deskJobSchema } from "../src/desk/types";
import type { Evidence } from "../src/engine/ports";
import { funderClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike 08b: a liquidity job (family G) on testnet through the tools a live run uses: `depth` quotes,
 * `swap` buys SAUCE with 1 HBAR through the live trader, and `liquidity` shows the V1 pool and adds the
 * SAUCE with 1 HBAR through the live provider (an allowance, then `addLiquidityETH`). The funding
 * account stands in for the desk, which a run may be using.
 *
 *   npx tsx spikes/08b-liquidity-tool.ts
 */

const SAUCE = "0.0.1183558";
const RULE = { forbidKeys: [], maxFeeBp: null, minPoolHbar: 100, maxHolderPct: null };
const job = deskJobSchema.parse({ id: "spike08b", family: "G", brief: "Spike 08b: buy SAUCE with 1 HBAR and add it with 1 HBAR to its V1 pool.", token: SAUCE, tradeHbar: 1, network: "testnet", snapshot: null, rule: RULE });

run("spike 08b", async () => {
  const env = testnetEnv();
  const client = funderClient(env);
  try {
    const evm = (await mirrorAccount("testnet", env.HEDERA_OPERATOR_ID))?.evm_address;
    if (evm === null || evm === undefined) throw new Error("the funding account has no EVM address on the mirror node");
    const facts = new LiveFacts("testnet", null);
    const trader = new LiveTrader({ network: "testnet", client, trader: evm as Hex, facts });
    const provider = new LiveProvider({ network: "testnet", client, owner: AccountId.fromString(env.HEDERA_OPERATOR_ID), provider: evm as Hex });
    const evidence: Evidence[] = [];
    const call = async (tool: DeskTool, input: unknown): Promise<Record<string, unknown>> => {
      const context = { job, facts, trader, provider, mover: openMover(job, dryScheduleOps(job)), limits: { ...DEFAULT_LIMITS, allowTokens: [SAUCE] }, evidence };
      const result = await tool.run(input, context);
      const n = evidence.length + 1;
      evidence.push({ n, step: n, mind: "spike", role: tool.role, input, output: result.output, ok: result.ok, final: false });
      say(`${n}. ${tool.role} ${JSON.stringify(input)} → ${result.ok ? "" : "refused: "}${result.output}`);
      if (!result.ok) throw new Error(`the ${tool.role} tool refused`);
      return JSON.parse(result.output) as Record<string, unknown>;
    };

    const quote = await call(depth, { token: SAUCE, hbar: 1, venue: "v1" });
    const minOut = (BigInt(String(quote.tokens_out)) * 99n) / 100n;
    const bought = await call(swap, { token: SAUCE, hbar: 1, venue: "v1", min_tokens_out: String(minOut) });
    say(`   Swap: ${link("transaction", String(bought.transaction))}`);
    await call(liquidity, { op: "show", hbar: 1 });
    const added = await call(liquidity, { op: "add", hbar: 1 });
    say(`   Addition: ${link("transaction", String(added.transaction))}`);

    const deployment = readDeployment("testnet");
    writeDeployment({ ...deployment, spikes: { ...deployment.spikes, "08b-swap": String(bought.transaction), "08b-add": String(added.transaction) } });
  } finally {
    client.close();
  }
});
