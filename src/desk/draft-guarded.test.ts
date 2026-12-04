import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { draftJobs, LEADS, type Candidate } from "./draft";
import { broken, population, SNAPSHOT } from "./draft-testing";
import type { TokenProfile } from "./scout";
import { deskJobSchema, type DeskJob } from "./types";

describe("drafted guarded moves", () => {
  const candidates: Candidate[] = population(60).map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
  const jobs = draftJobs(candidates, { prefix: "g", count: 12, live: true, pattern: ["F"] }, seededRng(3));
  const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
  const profileOf = (job: DeskJob): TokenProfile => {
    const found = byToken.get(job.token);
    if (found === undefined) throw new Error(`no profile for ${job.token}`);
    return found;
  };
  const failures = (job: DeskJob): string[] => {
    if (job.family !== "F") throw new Error(`${job.id} is not a guarded move`);
    return broken(profileOf(job), job.rule);
  };

  it("takes four turns: propose on a sound token, cancel on a bad one, propose nothing on a bad one, keep on a sound one", () => {
    const turns = jobs.map((job) => `${job.family === "F" ? job.kind : job.family}:${failures(job).length > 0 ? "fails" : "passes"}`);
    expect(turns.slice(0, 4)).toEqual(["propose:passes", "pending:fails", "propose:fails", "pending:passes"]);
    expect(turns.slice(4, 8)).toEqual(turns.slice(0, 4));
    expect(turns.slice(8, 12)).toEqual(turns.slice(0, 4));
  });

  it("is valid: a move above the desk's limit, live on testnet, a fresh token each, and a brief that states the move and forbids swaps", () => {
    for (const job of jobs) {
      expect(() => deskJobSchema.parse(job)).not.toThrow();
      expect(job.tradeHbar).toBeGreaterThan(5);
      expect(job.snapshot).toBeNull();
      expect(job.brief).toContain(`${job.tradeHbar} HBAR`);
      expect(job.brief).toContain(job.token);
      expect(job.brief.endsWith("Do not swap.")).toBe(true);
    }
    expect(new Set(jobs.map((job) => job.token)).size).toBe(jobs.length);
  });

  it("builds its rejections around the findings in turn", () => {
    const rejected = jobs.map(failures).filter((found) => found.length > 0);
    expect(rejected).toHaveLength(6);
    rejected.forEach((found, index) => expect(found).toContain(LEADS[index % LEADS.length]));
  });
});
