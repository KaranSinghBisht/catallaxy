import { renameSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { connectChain } from "../chain/setup";
import { hbar } from "../engine/money";
import { hederaEnvSchema, loadEnv } from "./env";
import { RunFiles } from "./files";
import { say } from "./report";

/**
 * Ends a run for good: deletes its minds' accounts, which sweeps what they hold back to the
 * house. Use it for test runs, so their accounts do not linger.
 *
 *   npm run retire -- --run dry-1
 */

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { run: { type: "string" } } });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required");
  const env = loadEnv(hederaEnvSchema);
  if (env.HEDERA_NETWORK !== "testnet") throw new Error("retire runs on testnet only");
  const files = new RunFiles(`runs/${values.run}`);
  const state = files.loadState();
  if (state === null) throw new Error(`run ${values.run} has no state file`);
  const { chain, house } = await connectChain(env, values.run, hbar(200));
  try {
    let closed = 0;
    for (const mind of state.minds) {
      await chain.restore(mind);
      await chain.closeAccount(mind.id);
      closed += 1;
    }
    renameSync(join(files.dir, "state.json"), join(files.dir, "state.retired.json"));
    say(`Run ${values.run} retired: ${closed} accounts deleted and swept to the house ${house.id.toString()}.`);
  } finally {
    house.client.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`retire failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});
