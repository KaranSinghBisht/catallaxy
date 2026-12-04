import { FakeChain } from "../chain/fake";
import type { DeskJob } from "../desk/types";
import type { EngineConfig } from "../engine/config";
import { foundEconomy, testJob, trainJob, type EconomyState, type JobRecord, type SeedMind } from "../engine/economy";
import { foundingMessage } from "../engine/messages";
import { hbar } from "../engine/money";
import type { JobView, Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import type { Mind } from "../engine/types";
import { FakeRegistry } from "../registry/fake";
import { openMessage, revealMessage, ruleSalt } from "../run/commit";
import { loadJobs } from "../run/jobs";
import { silentLogger } from "../run/log";

/**
 * For the replay's tests: the real engine over the fake chain, played the way the train and
 * heldout commands play it (opening message, job, reveal), with the chain's balances noted after
 * every job.
 */

export const RUN = "proof";
export const FLOAT = hbar(100);
const SEED_HEX = "ab".repeat(32);

export interface Snapshot {
  readonly jobId: string;
  readonly balances: Record<string, number>;
}

export interface Scenario {
  readonly chain: FakeChain;
  /** The engine's state after the last job. */
  readonly state: EconomyState;
  readonly records: readonly JobRecord[];
  readonly snapshots: readonly Snapshot[];
  readonly jobFiles: ReadonlyMap<string, DeskJob>;
}

export interface ScenarioInput {
  readonly config: EngineConfig;
  readonly seeds: readonly SeedMind[];
  /** One training job per score, in basis points. */
  readonly scores: readonly number[];
  /** Play one held-out test job after this many training jobs. */
  readonly testAfter?: number;
  /** false: no founding message, as in runs from before it existed. */
  readonly founding: boolean;
}

/** Every founder acts early on; later minds wake now and then, by a fixed rule. */
const wake = (mind: Mind, view: JobView): boolean => mind.serial <= view.step || (mind.serial * 7 + view.step * 3 + view.job.id.length) % 4 === 0;

function scriptedPorts(chain: FakeChain, scores: ReadonlyMap<string, number>): Ports {
  return {
    model: {
      wake: async (mind, view) => wake(mind, view),
      act: async (_mind, view) => ({ step: view.step }),
      mutate: async (parent) => `${parent.genome}+skill`,
      amend: async (source) => `${source.genome}+fix`,
    },
    tools: { run: async (mind, _input, view) => ({ output: `${mind.role} at ${view.step}`, ok: true, final: mind.terminal }) },
    checker: { score: async (job) => ({ scoreBp: scores.get(job.id) ?? 0, notes: [] }) },
    chain,
    registry: new FakeRegistry(),
    log: silentLogger,
  };
}

const snapshot = (chain: FakeChain, jobId: string): Snapshot => ({ jobId, balances: Object.fromEntries(chain.balances) });

async function playTest(state: EconomyState, held: DeskJob, ports: Ports, input: ScenarioInput, chain: FakeChain): Promise<JobRecord> {
  const played = { ...held, id: `${held.id}-gen0-r1` };
  await chain.publish("jobs", openMessage(played, ruleSalt(SEED_HEX, held.id)));
  return testJob(state, { id: played.id, brief: played.brief }, ports, input.config);
}

export async function playScenario(input: ScenarioInput): Promise<Scenario> {
  const train = loadJobs("jobs/train").slice(0, input.scores.length);
  const held = loadJobs("jobs/heldout").slice(0, 1);
  const chain = new FakeChain(FLOAT);
  const ports = scriptedPorts(chain, new Map(train.map((job, index) => [job.id, input.scores[index] ?? 0])));
  if (input.founding) await chain.publish("jobs", foundingMessage(input.config, input.seeds, FLOAT));
  let state = await foundEconomy(input.seeds, FLOAT, input.config, ports);
  const records: JobRecord[] = [];
  const snapshots: Snapshot[] = [];
  for (const [index, job] of train.entries()) {
    const salt = ruleSalt(SEED_HEX, job.id);
    await chain.publish("jobs", openMessage(job, salt));
    const played = await trainJob(state, { id: job.id, brief: job.brief }, ports, input.config, seededRng(10_000 + index + 1));
    await chain.publish("jobs", revealMessage(job, salt));
    state = played.state;
    records.push(played.record);
    snapshots.push(snapshot(chain, job.id));
    const heldJob = held[0];
    if (index + 1 === input.testAfter && heldJob !== undefined) {
      const record = await playTest(state, heldJob, ports, input, chain);
      records.push(record);
      snapshots.push(snapshot(chain, record.jobId));
    }
  }
  return { chain, state, records, snapshots, jobFiles:new Map([...train, ...held].map((job) => [job.id, job])) };
}
