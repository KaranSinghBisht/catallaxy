import { FakeChain } from "../chain/fake";
import { engineConfig, type EngineConfig } from "../engine/config";
import { foundEconomy, testJob, trainJob, type EconomyState, type JobRecord, type SeedMind } from "../engine/economy";
import type { EngineLog, Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { standinGenome, StandinModel } from "../model/standin";
import { FakeRegistry } from "../registry/fake";
import { SimChecker, simJobs, SimTools } from "./world";

/** Runs the whole economy on stand-in minds and in-memory fakes. The same seed gives the same run. */

export interface SimSetup {
  readonly seed: number;
  readonly jobs: number;
  /** Tinybars the house starts with. */
  readonly houseFloat: number;
  readonly analystRoles: readonly string[];
  /** Each analyst role gets one mind per skill listed here. */
  readonly analystSkills: readonly number[];
  readonly reporterSkills: readonly number[];
  readonly config: Partial<EngineConfig>;
  /** Held-out jobs played frozen before and after training. Default 0. */
  readonly testJobs?: number;
}

export interface SimResult {
  readonly state: EconomyState;
  readonly records: readonly JobRecord[];
  readonly chain: FakeChain;
  readonly registry: FakeRegistry;
  readonly config: EngineConfig;
  /** Frozen held-out records for the starting population, and for the trained one. */
  readonly testsBefore: readonly JobRecord[];
  readonly testsAfter: readonly JobRecord[];
}

export function simSeeds(setup: SimSetup): SeedMind[] {
  const analysts = setup.analystRoles.flatMap((role) =>
    setup.analystSkills.map((skill) => ({ role, genome: standinGenome(skill), terminal: false })),
  );
  const reporters = setup.reporterSkills.map((skill) => ({
    role: "reporter",
    genome: standinGenome(skill),
    terminal: true,
  }));
  return [...analysts, ...reporters];
}

const quietLog: EngineLog = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

export async function simulate(setup: SimSetup, log: EngineLog = quietLog): Promise<SimResult> {
  const config = engineConfig(setup.config);
  const chain = new FakeChain(setup.houseFloat);
  const registry = new FakeRegistry();
  // Separate random streams, so changing how one part draws does not shift the others.
  const ports: Ports = {
    model: new StandinModel(seededRng(setup.seed + 1)),
    tools: new SimTools(),
    checker: new SimChecker(seededRng(setup.seed + 2)),
    chain,
    registry,
    log,
  };
  const births = seededRng(setup.seed + 3);
  const jobs = simJobs(setup.jobs, setup.analystRoles, seededRng(setup.seed + 4));

  const heldOut = simJobs(setup.testJobs ?? 0, setup.analystRoles, seededRng(setup.seed + 5), "held-out");
  const playTests = async (at: EconomyState): Promise<JobRecord[]> => {
    const played: JobRecord[] = [];
    for (const job of heldOut) played.push(await testJob(at, job, ports, config));
    return played;
  };

  let state = await foundEconomy(simSeeds(setup), setup.houseFloat, config, ports);
  const testsBefore = await playTests(state);
  const records: JobRecord[] = [];
  for (const job of jobs) {
    const played = await trainJob(state, job, ports, config, births);
    state = played.state;
    records.push(played.record);
  }
  const testsAfter = await playTests(state);
  return { state, records, chain, registry, config, testsBefore, testsAfter };
}
