import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { deskKey } from "../src/chain/keys";
import { waitForMirror } from "../src/chain/mirror";
import { mirrorSchedule } from "../src/chain/schedules";
import { LiveFacts } from "../src/desk/facts";
import { DEFAULT_LIMITS } from "../src/desk/guardrails";
import { liveScheduleOps } from "../src/desk/live-mover";
import { openMover, type Mover } from "../src/desk/mover";
import { schedule } from "../src/desk/tools/schedule";
import { DryProvider } from "../src/desk/provider";
import { DryTrader } from "../src/desk/trader";
import { deskJobSchema, type DeskJob } from "../src/desk/types";
import type { Evidence } from "../src/engine/ports";
import { funderClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike 07b: the `schedule` tool on testnet through the code a live run uses (`live-mover.ts`), with
 * the funding account paying and receiving in place of the desk, which a run may be using; the desk's
 * key is the admin key, as in a run. A pending-move job opens with a real schedule, which the tool
 * shows and cancels; a propose job proposes a move and cancels it. The mirror node confirms each.
 *
 *   npx tsx spikes/07b-schedule-tool.ts
 */

const SAUCE = "0.0.1183558";
const RULE = { forbidKeys: [], maxFeeBp: null, minPoolHbar: 100, maxHolderPct: null };

const jobOf = (kind: "propose" | "pending"): DeskJob =>
  deskJobSchema.parse({ id: `spike07b-${kind}`, family: "F", kind, brief: "Spike 07b: a guarded move through the schedule tool.", token: SAUCE, tradeHbar: 20, network: "testnet", snapshot: null, rule: RULE });

/** Plays one call of the tool as a mind would, and adds its answer to the job's evidence. */
async function call(job: DeskJob, mover: Mover, evidence: Evidence[], input: { op: "propose" | "show" | "cancel"; hbar: number | null }): Promise<Record<string, unknown>> {
  const facts = new LiveFacts("testnet", null);
  const context = { job, facts, trader: new DryTrader(facts), mover, provider: new DryProvider(facts), limits: { ...DEFAULT_LIMITS, allowTokens: [SAUCE] }, evidence };
  const result = await schedule.run(input, context);
  const n = evidence.length + 1;
  evidence.push({ n, step: n, mind: "spike", role: "schedule", input, output: result.output, ok: result.ok, final: false });
  say(`   ${input.op}${input.hbar === null ? "" : ` ${input.hbar} HBAR`} → ${result.ok ? "" : "refused: "}${result.output}`);
  if (!result.ok) throw new Error(`the tool refused ${input.op}`);
  return JSON.parse(result.output) as Record<string, unknown>;
}

async function deleted(id: string): Promise<void> {
  const seen = await waitForMirror(async () => {
    const found = await mirrorSchedule("testnet", id);
    return found !== null && found.deleted ? found : null;
  });
  say(`   Mirror node: ${id} deleted=${seen.deleted}, executed=${seen.executed_timestamp ?? "no"}, memo "${seen.memo}"`);
}

async function main(): Promise<void> {
  const env = testnetEnv();
  const clientAccount = readDeployment("testnet").client;
  if (clientAccount === undefined) throw new Error("no client account: run spikes/07-schedule.ts first");
  const funder = funderClient(env);
  try {
    const ops = liveScheduleOps({ client: funder, adminKey: deskKey(env.MIND_SEED), clientAccount, deskAccount: env.HEDERA_OPERATOR_ID });

    say("1. A pending-move job: the move is scheduled as the job opens; the tool shows it and cancels it.");
    const pendingJob = jobOf("pending");
    const pendingMover = openMover(pendingJob, ops);
    const opened = await pendingMover.pending();
    if (opened === null) throw new Error("a pending-move job opened with no move");
    say(`   Opened with ${opened.schedule}: ${link("transaction", opened.transaction ?? "")}`);
    const pendingEvidence: Evidence[] = [];
    await call(pendingJob, pendingMover, pendingEvidence, { op: "show", hbar: null });
    const cancelled = await call(pendingJob, pendingMover, pendingEvidence, { op: "cancel", hbar: null });
    say(`   Cancel: ${link("transaction", String(cancelled.transaction))}`);
    await deleted(opened.schedule);

    say("2. A propose job: the tool proposes a 20 HBAR move, then cancels its own proposal.");
    const proposeJob = jobOf("propose");
    const proposeMover = openMover(proposeJob, ops);
    const proposeEvidence: Evidence[] = [];
    const proposed = await call(proposeJob, proposeMover, proposeEvidence, { op: "propose", hbar: 20 });
    say(`   Proposal: ${link("transaction", String(proposed.transaction))}`);
    await call(proposeJob, proposeMover, proposeEvidence, { op: "show", hbar: null });
    await call(proposeJob, proposeMover, proposeEvidence, { op: "cancel", hbar: null });
    await deleted(String(proposed.schedule));

    const deployment = readDeployment("testnet");
    writeDeployment({ ...deployment, spikes: { ...deployment.spikes, "07b-pending": opened.schedule, "07b-proposed": String(proposed.schedule) } });
  } finally {
    funder.close();
  }
}

run("spike 07b", main);
