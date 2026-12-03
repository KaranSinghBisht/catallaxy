import { evmAddressOf } from "../src/chain/keys";
import { mirrorTokenBalance, waitForMirror } from "../src/chain/mirror";
import { allowRouter, buyWithHbar, hbarPath, minimumOut, quoteV1, sellForHbar, swapGas, type SwapRequest } from "../src/desk/saucerswap";
import { formatHbar, hbar } from "../src/engine/money";
import type { Hex } from "../src/chain/evm";
import { deskClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike: can the desk account swap on SaucerSwap V1 from code, in both directions, with a
 * minimum output set from a fresh quote?
 *
 * Usage: npx tsx spikes/03-swap.ts
 */

const SAUCE = "0.0.1183558"; // testnet SAUCE, 6 decimals
const SLIPPAGE_BP = 200;
const sauce = (units: bigint): string => (Number(units) / 1e6).toFixed(6);

run("spike 03", async () => {
  const env = testnetEnv();
  const { client, id, key } = await deskClient(env);
  try {
    const trader = evmAddressOf(key) as Hex;
    say(`Desk: ${id.toString()} ${link("account", id.toString())}`);
    const deadline = (): number => Math.floor(Date.now() / 1000) + 120;

    const spend = BigInt(hbar(1));
    const buyQuote = await quoteV1("testnet", spend, hbarPath("testnet", SAUCE, "buy"));
    const buy: SwapRequest = { network: "testnet", tokenId: SAUCE, amountIn: spend, minOut: minimumOut(buyQuote, SLIPPAGE_BP), trader, deadline: deadline() };
    const buyGas = await swapGas(buy, "buy");
    say(`1. Quote: 1 HBAR buys ${sauce(buyQuote)} SAUCE. Minimum accepted ${sauce(buy.minOut)}. Gas limit ${buyGas}`);
    const bought = await buyWithHbar(client, buy, buyGas);
    say(`2. Bought ${sauce(bought.amountOut)} SAUCE, gas used ${bought.gasUsed}: ${link("transaction", bought.transactionId)}`);

    const held = await waitForMirror(async () => {
      const balance = await mirrorTokenBalance("testnet", id.toString(), SAUCE);
      return balance >= Number(bought.amountOut) ? balance : null;
    });
    say(`   The mirror node shows the desk holding ${sauce(BigInt(held))} SAUCE (no association step was needed)`);

    const sellAmount = bought.amountOut / 2n;
    const approved = await allowRouter(client, "testnet", SAUCE, id, sellAmount);
    say(`3. Allowed the router to move ${sauce(sellAmount)} SAUCE: ${link("transaction", approved)}`);
    const sellQuote = await quoteV1("testnet", sellAmount, hbarPath("testnet", SAUCE, "sell"));
    const sell: SwapRequest = { network: "testnet", tokenId: SAUCE, amountIn: sellAmount, minOut: minimumOut(sellQuote, SLIPPAGE_BP), trader, deadline: deadline() };
    const sellGas = await swapGas(sell, "sell");
    const sold = await sellForHbar(client, sell, sellGas);
    say(`4. Sold ${sauce(sellAmount)} SAUCE for ${formatHbar(Number(sold.amountOut))} HBAR (quote ${formatHbar(Number(sellQuote))}), gas used ${sold.gasUsed}: ${link("transaction", sold.transactionId)}`);

    let refused = "no: the swap went through";
    try {
      const greedy: SwapRequest = { ...buy, minOut: buyQuote * 2n, deadline: deadline() };
      await buyWithHbar(client, greedy, buyGas);
    } catch (error) {
      refused = error instanceof Error ? error.message.slice(0, 160) : "yes";
    }
    say(`5. A swap demanding twice the quoted output is refused on-chain: ${refused}`);
  } finally {
    client.close();
  }
});
