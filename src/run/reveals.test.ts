import { describe, expect, it } from "vitest";
import { vetJob } from "../desk/testing";
import type { DeskJob } from "../desk/types";
import { collectRun, type JobsMsg } from "../replay/messages";
import { checkRules } from "../replay/rules";
import { Findings } from "../replay/findings";
import { openMessage, revealMessage } from "./commit";
import { planReveals } from "./reveals";

const saltOf = (jobId: string): string => `salt-of-${jobId}`;
const h01 = vetJob({}, { id: "h01", snapshot: { block: 1, timestamp: "1.000000001" } });
const h02 = vetJob({ maxHolderPct: 40 }, { id: "h02", snapshot: { block: 1, timestamp: "1.000000001" } });
const t01 = vetJob({}, { id: "t01" });
const heldout = new Map<string, DeskJob>([h01, h02].map((job) => [job.id, job]));

const played = (job: DeskJob, label: string): DeskJob => ({ ...job, id: `${job.id}-${label}-r1` });
const opened = (job: DeskJob, as: DeskJob = job) => openMessage(as, saltOf(job.id));

/** The jobs topic as the replay reads it: this run's messages among another run's. */
function topic(bodies: readonly Record<string, unknown>[], run = "r"): JobsMsg[] {
  const entries = bodies.map((body, index) => ({ topic: "jobs" as const, sequence: index + 1, timestamp: null, body: { run, ...body } }));
  return [...collectRun({ jobs: entries, steps: [], lineage: [] }, "r").jobs];
}

describe("which held-out rules are still to be revealed", () => {
  it("lists every opened held-out pass in order, and no training job", () => {
    const messages = topic([opened(h01, played(h01, "gen0")), opened(t01), revealMessage(t01, saltOf("t01")), opened(h02, played(h02, "gen0")), opened(h01, played(h01, "final"))]);
    const plan = planReveals(messages, heldout, saltOf);
    expect(plan.reveals.map((reveal) => [reveal.playedId, reveal.job.id])).toEqual([["h01-gen0-r1", "h01"], ["h02-gen0-r1", "h02"], ["h01-final-r1", "h01"]]);
    expect(plan.refused).toEqual([]);
  });

  it("leaves out what is already revealed and other runs' jobs", () => {
    const messages = topic([
      opened(h01, played(h01, "gen0")),
      revealMessage(played(h01, "gen0"), saltOf("h01")),
      opened(h02, played(h02, "gen0")),
      { ...opened(h01, played(h01, "final")), run: "another" },
    ]);
    expect(planReveals(messages, heldout, saltOf).reveals.map((reveal) => reveal.playedId)).toEqual(["h02-gen0-r1"]);
  });

  it("refuses a job whose file or seed no longer gives the posted commitment", () => {
    const messages = topic([opened(h01, played(h01, "gen0")), opened(h02, played(h02, "gen0"))]);
    const edited = new Map<string, DeskJob>([[h01.id, h01], [h02.id, vetJob({ maxHolderPct: 41 }, { id: "h02" })]]);
    const plan = planReveals(messages, edited, saltOf);
    expect(plan.reveals.map((reveal) => reveal.playedId)).toEqual(["h01-gen0-r1"]);
    expect(plan.refused).toEqual(["h02-gen0-r1"]);
    expect(planReveals(messages, heldout, () => "another seed's salt").refused).toEqual(["h01-gen0-r1", "h02-gen0-r1"]);
  });

  it("gives reveals that the replay accepts as kept commitments", () => {
    const before = [opened(h01, played(h01, "gen0")), opened(h02, played(h02, "final"))];
    const plan = planReveals(topic(before), heldout, saltOf);
    const after = topic([...before, ...plan.reveals.map((reveal) => revealMessage({ ...reveal.job, id: reveal.playedId }, saltOf(reveal.job.id)))]);
    const findings = new Findings();
    const rows = checkRules({ run: "r", jobs: after, steps: [], lineage: [], counts: { jobs: { total: 4, ours: 4 }, steps: { total: 0, ours: 0 }, lineage: { total: 0, ours: 0 } }, malformed: [] }, heldout, findings);
    expect(rows.map((row) => [row.jobId, row.commitment, row.file])).toEqual([["h01-gen0-r1", "kept", "same"], ["h02-final-r1", "kept", "same"]]);
    expect(planReveals(after, heldout, saltOf).reveals).toEqual([]);
  });
});
