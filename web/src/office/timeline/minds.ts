import type { RunData } from "../../data/loadRun";
import type { Mind } from "../../data/schemas";
import { pitOf } from "../pits";
import type { MindId, MindInfo, Pit } from "./types";

/**
 * Every mind of the run, with when it was born and died and its desk. A founder takes the next desk of its
 * pit; a newborn takes the lowest desk freed by an earlier job (never one being vacated in its own job, so
 * the one leaving and the one arriving never share a desk), or else a new one.
 */

interface Lifecycle {
  readonly bornAfterJob: ReadonlyMap<MindId, number>;
  readonly died: ReadonlyMap<MindId, { readonly job: number; readonly cause: "job" | "rent" }>;
}

function lifecycle(run: RunData): Lifecycle {
  const bornAfterJob = new Map<MindId, number>();
  const died = new Map<MindId, { job: number; cause: "job" | "rent" }>();
  run.jobs.forEach(({ record }, index) => {
    for (const birth of record.births) bornAfterJob.set(birth.mind.id, index);
    for (const death of record.deaths) died.set(death.mind, { job: index, cause: death.cause });
  });
  return { bornAfterJob, died };
}

/** Every Mind record, from the final state and from the births (in case a state file is older). */
function allMinds(run: RunData): Mind[] {
  const byId = new Map<MindId, Mind>();
  for (const mind of [...run.state.minds, ...run.state.dead]) byId.set(mind.id, mind);
  for (const { record } of run.jobs) for (const birth of record.births) if (!byId.has(birth.mind.id)) byId.set(birth.mind.id, birth.mind);
  return [...byId.values()].sort((a, b) => a.serial - b.serial);
}

class Desks {
  private readonly free: Record<Pit, number[]> = { research: [], execution: [], math: [], memo: [] };
  readonly used: Record<Pit, number> = { research: 0, execution: 0, math: 0, memo: 0 };

  take(pit: Pit): number {
    const reused = this.free[pit].shift();
    if (reused !== undefined) return reused;
    this.used[pit] += 1;
    return this.used[pit] - 1;
  }

  release(pit: Pit, desk: number): void {
    this.free[pit].push(desk);
    this.free[pit].sort((a, b) => a - b);
  }
}

function assignDesks(run: RunData, minds: readonly Mind[], life: Lifecycle): { desk: Map<MindId, number>; used: Record<Pit, number> } {
  const desks = new Desks();
  const desk = new Map<MindId, number>();
  const pitOfMind = new Map(minds.map((mind) => [mind.id, pitOf(mind.role)]));
  for (const mind of minds) if (!life.bornAfterJob.has(mind.id)) desk.set(mind.id, desks.take(pitOf(mind.role)));
  run.jobs.forEach(({ record }) => {
    for (const birth of record.births) desk.set(birth.mind.id, desks.take(pitOf(birth.mind.role)));
    for (const death of record.deaths) {
      const pit = pitOfMind.get(death.mind);
      const seat = desk.get(death.mind);
      if (pit !== undefined && seat !== undefined) desks.release(pit, seat);
    }
  });
  return { desk, used: desks.used };
}

export function mindInfos(run: RunData): { readonly minds: readonly MindInfo[]; readonly desks: Readonly<Record<Pit, number>> } {
  const life = lifecycle(run);
  const minds = allMinds(run);
  const { desk, used } = assignDesks(run, minds, life);
  const accounts = new Map(run.registry.map((record) => [record.id, record.account]));
  const parent = run.deployment?.ens?.parent ?? null;
  const agents = run.deployment?.identity?.agents ?? {};
  const founders = minds.filter((mind) => !life.bornAfterJob.has(mind.id));
  const newborns = minds.filter((mind) => life.bornAfterJob.has(mind.id));
  const infos = [...founders, ...newborns].map((mind): MindInfo => {
    const death = life.died.get(mind.id);
    return {
      id: mind.id,
      role: mind.role,
      pit: pitOf(mind.role),
      ensName: parent === null ? null : `${mind.id}.${parent}`,
      account: accounts.get(mind.id) ?? null,
      agentId: agents[mind.id]?.agentId ?? null,
      generation: mind.generation,
      parent: mind.parent,
      method: mind.method,
      genome: mind.genome,
      bornAfterJob: life.bornAfterJob.get(mind.id) ?? null,
      diedInJob: death?.job ?? null,
      deathCause: death?.cause ?? null,
      desk: desk.get(mind.id) ?? 0,
    };
  });
  return { minds: infos, desks: used };
}
