import { z } from "zod";
import { readDeployment, writeDeployment } from "../src/chain/deployment";
import type { Hex } from "../src/chain/evm";
import { mirrorAccount, mirrorGet, mirrorTokenBalance, waitForMirror } from "../src/chain/mirror";
import { addLiquidityHbar, liquidityGas, liquidityPool, matchingTokenUnits, removeLiquidityHbar, shareOf, type AddRequest, type RemoveRequest } from "../src/desk/liquidity";
import { allowRouter, buyWithHbar, hbarPath, minimumOut, quoteV1, swapGas } from "../src/desk/saucerswap";
import { formatHbar, hbar } from "../src/engine/money";
import { funderClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike 08: liquidity on SaucerSwap V1 from code. The funding account (it accepts any token) buys a
 * little SAUCE, lets the router take it, adds 2 HBAR with the matching SAUCE to the HBAR/SAUCE pool,
 * reads its LP tokens on the mirror node, lets the router take them, and takes all of it out again.
 * Every network fee is read back from the mirror node. The desk and house are not used, so this can
 * run while a run is playing.
 *
 *   npx tsx spikes/08-liquidity.ts
 */

const SAUCE = "0.0.1183558"; // testnet SAUCE, 6 decimals
const SLIPPAGE_BP = 100;
const ADD = BigInt(hbar(2));
const sauce = (units: bigint): string => (Number(units) / 1e6).toFixed(6);
const deadline = (): number => Math.floor(Date.now() / 1000) + 120;

const feeSchema = z.object({ transactions: z.array(z.object({ charged_tx_fee: z.number(), result: z.string() })) });

/** The fee the network charged for a transaction, read from the mirror node once it has it. */
async function feeOf(transactionId: string): Promise<string> {
  const [account, time] = transactionId.split("@");
  const path = `/api/v1/transactions/${account}-${(time ?? "").replace(".", "-")}`;
  const found = await waitForMirror(async () => {
    const body = await mirrorGet("testnet", path);
    return body === null ? null : feeSchema.parse(body).transactions[0] ?? null;
  });
  return `${formatHbar(found.charged_tx_fee)} HBAR (${found.result})`;
}

async function heldOf(accountId: string, tokenId: string, atLeast: bigint): Promise<bigint> {
  return BigInt(
    await waitForMirror(async () => {
      const balance = await mirrorTokenBalance("testnet", accountId, tokenId);
      return BigInt(balance) >= atLeast ? balance : null;
    }),
  );
}

run("spike 08", async () => {
  const env = testnetEnv();
  const client = funderClient(env);
  try {
    const account = env.HEDERA_OPERATOR_ID;
    const evm = (await mirrorAccount("testnet", account))?.evm_address;
    if (evm === null || evm === undefined) throw new Error("the funding account has no EVM address on the mirror node");
    const provider = evm as Hex;
    const pool = await liquidityPool("testnet", SAUCE);
    if (pool === null) throw new Error("no V1 pool for SAUCE");
    say(`1. Pool ${pool.pair}: ${formatHbar(Number(pool.hbarTinybars))} HBAR and ${sauce(pool.tokenUnits)} SAUCE; LP token ${pool.lpToken}, ${pool.lpSupply} units issued ${link("account", account)}`);

    const need = (matchingTokenUnits(pool, ADD) * 102n) / 100n;
    const quote = await quoteV1("testnet", BigInt(hbar(2.2)), hbarPath("testnet", SAUCE, "buy"));
    const buy = { network: "testnet" as const, tokenId: SAUCE, amountIn: BigInt(hbar(2.2)), minOut: minimumOut(quote, 200), trader: provider, deadline: deadline() };
    const bought = await buyWithHbar(client, buy, await swapGas(buy, "buy"));
    say(`2. Bought ${sauce(bought.amountOut)} SAUCE for 2.2 HBAR (${sauce(need)} needed): ${link("transaction", bought.transactionId)}, fee ${await feeOf(bought.transactionId)}`);
    await heldOf(account, SAUCE, bought.amountOut);

    const tokenUnits = matchingTokenUnits(pool, ADD);
    const allowSauce = await allowRouter(client, "testnet", SAUCE, client.operatorAccountId!, tokenUnits);
    say(`3. Router may take ${sauce(tokenUnits)} SAUCE: ${link("transaction", allowSauce)}, fee ${await feeOf(allowSauce)}`);

    const add: AddRequest = { network: "testnet", tokenId: SAUCE, tinybars: ADD, tokenUnits, minTinybars: BigInt(minimumOut(ADD, SLIPPAGE_BP)), minTokenUnits: minimumOut(tokenUnits, SLIPPAGE_BP), provider, deadline: deadline() };
    const added = await addLiquidityHbar(client, add, await liquidityGas(add));
    say(`4. Added ${formatHbar(Number(added.tinybars))} HBAR and ${sauce(added.tokenUnits)} SAUCE for ${added.lpUnits} LP units: ${link("transaction", added.transactionId)}, fee ${await feeOf(added.transactionId)}`);
    const lpHeld = await heldOf(account, pool.lpToken, added.lpUnits);
    say(`   The mirror node shows ${lpHeld} LP units held (no association step was needed)`);

    const allowLp = await allowRouter(client, "testnet", pool.lpToken, client.operatorAccountId!, added.lpUnits);
    say(`5. Router may take ${added.lpUnits} LP units: ${link("transaction", allowLp)}, fee ${await feeOf(allowLp)}`);

    const now = await liquidityPool("testnet", SAUCE);
    if (now === null) throw new Error("the pool disappeared");
    const share = shareOf(now, added.lpUnits);
    say(`   The share is worth ${formatHbar(Number(share.tinybars))} HBAR and ${sauce(share.tokenUnits)} SAUCE now`);
    const remove: RemoveRequest = { network: "testnet", tokenId: SAUCE, lpUnits: added.lpUnits, minTinybars: minimumOut(share.tinybars, SLIPPAGE_BP), minTokenUnits: minimumOut(share.tokenUnits, SLIPPAGE_BP), provider, deadline: deadline() };
    const removed = await removeLiquidityHbar(client, remove, await liquidityGas(remove));
    say(`6. Took out ${formatHbar(Number(removed.tinybars))} HBAR and ${sauce(removed.tokenUnits)} SAUCE: ${link("transaction", removed.transactionId)}, fee ${await feeOf(removed.transactionId)}`);

    const deployment = readDeployment("testnet");
    writeDeployment({ ...deployment, spikes: { ...deployment.spikes, "08-add": added.transactionId, "08-remove": removed.transactionId } });
  } finally {
    client.close();
  }
});
