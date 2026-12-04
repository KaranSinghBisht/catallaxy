import { parseArgs } from "node:util";
import { readDeployment } from "../chain/deployment";
import { mirrorGet } from "../chain/mirror";
import { connectChain } from "../chain/setup";
import type { DeskJob } from "../desk/types";
import { hbar } from "../engine/money";
import { collectRun } from "../replay/messages";
import { MirrorTopics } from "../replay/mirror";
import { revealMessage, ruleSalt } from "./commit";
import { hederaEnvSchema, loadEnv } from "./env";
import { loadJobs } from "./jobs";
import { say } from "./report";
import { planReveals } from "./reveals";

/**
 * Reveals the held-out jobs' hidden rules, once the last held-out pass has been played. Each pass
 * posted a commitment before its job; the rule and salt posted here let anyone check them all
 * (`npm run replay` then shows "kept" for those jobs).
 *
 *   npm run reveal -- --run main            lists what would be revealed and sends nothing
 *   npm run reveal -- --run main --send     posts the reveals to the jobs topic
 *
 * Which jobs are owed a reveal is read from the jobs topic itself, so running it twice sends
 * nothing twice. Do not send while another held-out pass is still to come.
 */

function parseOptions() {
  const { values } = parseArgs({
    options: { run: { type: "string" }, jobs: { type: "string", default: "jobs/heldout" }, send: { type: "boolean", default: false } },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  return { run: values.run, jobs: values.jobs, send: values.send };
}

async function main(): Promise<void> {
  const options = parseOptions();
  const env = loadEnv(hederaEnvSchema);
  const network = env.HEDERA_NETWORK;
  if (network !== "testnet") throw new Error("this command runs on testnet; a mainnet run is revealed by the builder with its own command");
  const { jobs, steps, lineage } = readDeployment(network).topics;
  if (jobs === undefined || steps === undefined || lineage === undefined) throw new Error(`deployments/${network}.json does not name all three topics`);
  const reader = new MirrorTopics({ jobs, steps, lineage }, (path) => mirrorGet(network, path));
  const messages = collectRun({ jobs: await reader.read("jobs"), steps: [], lineage: [] }, options.run).jobs;
  const heldout = new Map<string, DeskJob>(loadJobs(options.jobs).map((job) => [job.id, job]));
  const saltOf = (jobId: string): string => ruleSalt(env.MIND_SEED, jobId);
  const plan = planReveals(messages, heldout, saltOf);

  say(`Run ${options.run} on ${network}: ${plan.reveals.length} held-out jobs opened and not yet revealed.`);
  for (const playedId of plan.refused) say(`  NOT revealed: ${playedId}. Its job file or the seed no longer gives the commitment that was posted.`);
  if (!options.send) {
    for (const reveal of plan.reveals) say(`  would reveal ${reveal.playedId}`);
    say("Nothing was sent. Add --send after the last held-out pass.");
    return;
  }
  if (plan.reveals.length === 0) return;
  const { chain, house } = await connectChain(env, options.run, hbar(200));
  try {
    let sent = 0;
    for (const reveal of plan.reveals) {
      await chain.publish("jobs", revealMessage({ ...reveal.job, id: reveal.playedId }, saltOf(reveal.job.id)));
      sent += 1;
    }
    say(`Revealed ${sent} rules on the jobs topic ${jobs}.`);
  } finally {
    house.client.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`reveal failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});
