import { parseArgs } from "node:util";
import type { Network } from "../chain/client";
import { readDeployment } from "../chain/deployment";
import { mirrorGet } from "../chain/mirror";
import type { DeskJob } from "../desk/types";
import { engineConfig } from "../engine/config";
import type { Topic } from "../engine/ports";
import { crossCheck, readRunFolder } from "../replay/against";
import { MirrorChain, MirrorTopics } from "../replay/mirror";
import { renderVerification } from "../replay/report";
import { summariseReplay, writeReplaySummary } from "../replay/summary";
import { verifyRun } from "../replay/verify";
import { loadJobs } from "./jobs";
import { say } from "./report";

/**
 * Recomputes a run from public data only and says, job by job, whether it matches the chain.
 *
 *   npm run replay -- --run sample-1
 *   npm run replay -- --run sample-1 --against runs/sample-1
 *   npm run replay -- --run sample-1 --summary runs/sample-1/replay.json
 *
 * It reads the three topics, transactions and balances from the mirror node, and the job files in
 * jobs/. It needs no key and sends nothing. It never reads runs/<name>/ unless --against names it.
 * --summary writes what it found (the bid rule in the founding message, the jobs, the mismatches) to a
 * file; `publish:traces` reads the run's bid rule from runs/<name>/replay.json.
 * Exit code 0: everything matches; 1: a mismatch; 2: the replay could not run.
 */

function options() {
  const { values } = parseArgs({
    options: {
      run: { type: "string" },
      network: { type: "string", default: "testnet" },
      jobs: { type: "string", multiple: true, default: ["jobs/train", "jobs/heldout"] },
      against: { type: "string" },
      summary: { type: "string" },
    },
  });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  if (values.network !== "testnet" && values.network !== "mainnet") throw new Error("--network is testnet or mainnet");
  return { run: values.run, network: values.network as Network, jobs: values.jobs, against: values.against, summary: values.summary };
}

function topicIds(network: Network): Record<Topic, string> {
  const { topics } = readDeployment(network);
  const { jobs, steps, lineage } = topics;
  if (jobs === undefined || steps === undefined || lineage === undefined) throw new Error(`deployments/${network}.json does not name all three topics`);
  return { jobs, steps, lineage };
}

function jobFiles(dirs: readonly string[]): Map<string, DeskJob> {
  return new Map(dirs.flatMap((dir) => loadJobs(dir)).map((job) => [job.id, job]));
}

async function main(): Promise<void> {
  const args = options();
  const topics = topicIds(args.network);
  const get = (path: string): Promise<unknown> => mirrorGet(args.network, path);
  const verification = await verifyRun({
    run: args.run,
    topics: new MirrorTopics(topics, get),
    chain: new MirrorChain(get),
    defaults: engineConfig(),
    jobFiles: jobFiles(args.jobs),
  });
  if (args.against !== undefined) {
    const checked = crossCheck(verification.replay, readRunFolder(args.against));
    say(`--against ${args.against}: ${checked} private job records checked against the replay.`);
  }
  for (const line of renderVerification(verification, { where: `${args.network} mirror node`, topics })) say(line);
  if (args.summary !== undefined) {
    writeReplaySummary(args.summary, summariseReplay(verification, args.network));
    say(`Summary: ${args.summary}`);
  }
  process.exitCode = verification.replay.findings.mismatches().length > 0 ? 1 : 0;
}

main().catch((error: unknown) => {
  process.stderr.write(`replay failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 2;
});
