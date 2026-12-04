import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { draftJobs, LEADS, type Candidate } from "./draft";
import { MIN_POOL_HBAR } from "./draft-vet";
import { broken, population, SNAPSHOT } from "./draft-testing";
import type { TokenProfile } from "./scout";
import { deskJobSchema, type DeskJob } from "./types";

describe("drafted liquidity jobs", () => {
  const candidates: Candidate[] = population(60).map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
  const jobs = draftJobs(candidates, { prefix: "p", count: 10, live: true, pattern: ["G"] }, seededRng(5));
  const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
  const profileOf = (job: DeskJob): TokenProfile => {
    const found = byToken.get(job.token);
    if (found === undefined) throw new Error(`no profile for ${job.token}`);
    return found;
  };
  const failures = (job: DeskJob): string[] => {
    if (job.family !== "G") throw new Error(`${job.id} is not a liquidity job`);
    return broken(profileOf(job), job.rule);
  };

  it("alternates between a token that passes and one that fails", () => {
    const turns = jobs.map((job) => (failures(job).length > 0 ? "fails" : "passes"));
    expect(turns).toEqual(["passes", "fails", "passes", "fails", "passes", "fails", "passes", "fails", "passes", "fails"]);
  });

  it("is valid: live, a fresh token each, a side within the desk's limit, and a brief that states both steps", () => {
    for (const job of jobs) {
      expect(() => deskJobSchema.parse(job)).not.toThrow();
      expect(job.snapshot).toBeNull();
      expect([1, 2]).toContain(job.tradeHbar);
      expect(job.brief).toContain(job.token);
      expect(job.brief).toContain(`${job.tradeHbar} HBAR`);
      expect(job.brief).toMatch(/V1 pool/);
    }
    expect(new Set(jobs.map((job) => job.token)).size).toBe(jobs.length);
  });

  it("only approves a token with a V1 pool to add to, and builds its rejections around the findings in turn", () => {
    for (const job of jobs.filter((candidate) => failures(candidate).length === 0)) {
      const profile = profileOf(job);
      expect(profile.pool).not.toBeNull();
      expect(profile.poolHbar).toBeGreaterThanOrEqual(MIN_POOL_HBAR);
      expect(profile.quoteV1).not.toBeNull();
    }
    const rejected = jobs.map(failures).filter((found) => found.length > 0);
    rejected.forEach((found, index) => expect(found).toContain(LEADS[index % LEADS.length]));
  });
});
