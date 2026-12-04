import { describe, expect, it } from "vitest";
import { hbar } from "../engine/money";
import { dryScheduleOps, movesOf, openMover, type ScheduleOps } from "./mover";
import { evidenceItem, fakeWorlds, sauceToken, SAUCE, TEST_LIMITS, vetJob } from "./testing";
import { schedule } from "./tools/schedule";
import type { DeskJob } from "./types";

const guarded = (kind: "propose" | "pending", id = "job-f"): DeskJob => ({ ...vetJob({ forbidKeys: ["wipe"] }), id, family: "F", kind, tradeHbar: 20 }) as DeskJob;

function contextFor(job: DeskJob, evidence = [] as ReturnType<typeof evidenceItem>[]) {
  const { worlds } = fakeWorlds({ [SAUCE]: sauceToken });
  return { job, ...worlds.forJob(job), limits: TEST_LIMITS, evidence };
}

const output = (result: { output: string }) => JSON.parse(result.output) as Record<string, unknown>;

describe("a job's mover", () => {
  it("sends the move a pending-move job starts with as soon as it opens, and nothing for other jobs", async () => {
    const sent: string[] = [];
    const ops: ScheduleOps = {
      async create(tinybars, memo) {
        sent.push(`${tinybars} ${memo}`);
        return { schedule: "0.0.900", transaction: "0.0.2@1.1" };
      },
      async remove(id) {
        return { schedule: id, transaction: null };
      },
    };
    const mover = openMover(guarded("pending"), ops);
    expect(sent).toEqual([`${hbar(20)} catallaxy job-f: 20 HBAR from the client into ${SAUCE}`]);
    await expect(mover.pending()).resolves.toEqual({ schedule: "0.0.900", transaction: "0.0.2@1.1", tinybars: BigInt(hbar(20)) });
    expect(await openMover(guarded("propose"), ops).pending()).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("reports a failed opening to whoever asks for the pending move", async () => {
    const failing: ScheduleOps = {
      create: async () => {
        throw new Error("network down");
      },
      remove: async (id) => ({ schedule: id, transaction: null }),
    };
    await expect(openMover(guarded("pending"), failing).pending()).rejects.toThrow("network down");
  });

  it("reads proposals and cancels from the evidence, after the move the job started with, whatever its live ID was", async () => {
    const mover = openMover(guarded("pending"), dryScheduleOps(guarded("pending")));
    const moves = await movesOf(mover, [
      evidenceItem(1, "powers", { token: SAUCE }),
      evidenceItem(2, "schedule", { op: "cancel", schedule: "0.0.900", started_with_job: true }),
      evidenceItem(3, "schedule", { error: "refused" }, false),
    ]);
    expect(moves).toEqual([{ schedule: "dry-job-f-1", hbar: 20, origin: "pending", cancelled: true }]);
  });
});

describe("the schedule tool", () => {
  it("proposes a move above the desk's limit, and only one at a time", async () => {
    const job = guarded("propose");
    const first = await schedule.run({ op: "propose", hbar: 20 }, contextFor(job));
    expect(first.ok).toBe(true);
    expect(output(first)).toMatchObject({ op: "propose", schedule: "dry-job-f-1", hbar: 20, runs_when: "the client signs", transaction: null });
    const again = await schedule.run({ op: "propose", hbar: 20 }, contextFor(job, [evidenceItem(1, "schedule", output(first))]));
    expect(output(again)).toEqual({ error: "a move already waits for the client: dry-job-f-1" });
  });

  it("refuses a move within the limit, a proposal in a pending-move job and any move outside family F", async () => {
    expect(output(await schedule.run({ op: "propose", hbar: 5 }, contextFor(guarded("propose"))))).toEqual({ error: "a move of at most 5 HBAR needs no signature from the client; that is a swap" });
    expect(output(await schedule.run({ op: "propose", hbar: 20 }, contextFor(guarded("pending"))))).toEqual({ error: "this job's move already waits for the client: keep it or cancel it" });
    expect(output(await schedule.run({ op: "show", hbar: null }, contextFor(vetJob())))).toEqual({ error: "this job has no move above the desk's limit" });
  });

  it("shows and cancels the move a job started with, and has nothing left to cancel after", async () => {
    const job = guarded("pending");
    expect(output(await schedule.run({ op: "show", hbar: null }, contextFor(job)))).toEqual({
      op: "show",
      moves: [{ schedule: "dry-job-f-1", hbar: 20, started_with_job: true, status: "waiting for the client" }],
    });
    const cancelled = await schedule.run({ op: "cancel", hbar: null }, contextFor(job));
    expect(output(cancelled)).toMatchObject({ op: "cancel", schedule: "dry-job-f-1", cancelled: true });
    const after = await schedule.run({ op: "cancel", hbar: null }, contextFor(job, [evidenceItem(1, "schedule", output(cancelled))]));
    expect(output(after)).toEqual({ error: "no move of this job waits for the client" });
  });
});
