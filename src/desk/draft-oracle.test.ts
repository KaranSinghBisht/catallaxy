import { describe, expect, it } from "vitest";
import { seededRng } from "../engine/rng";
import { draftJobs, LEADS, type Candidate } from "./draft";
import { broken, population, SNAPSHOT } from "./draft-testing";
import type { TokenProfile } from "./scout";
import type { DeskJob, VetRule } from "./types";

/** The conditions vetting jobs are built around, across families A, F and G, the oracle's among them. */

const candidatesOf = (tokens: readonly TokenProfile[]): Candidate[] => tokens.map((token) => ({ network: "testnet" as const, snapshot: SNAPSHOT, profile: token }));
const ruleOf = (job: DeskJob): VetRule => {
  if (job.family !== "A" && job.family !== "F" && job.family !== "G") throw new Error(`${job.id} is not a vetting job`);
  return job.rule;
};

describe("vetting jobs across families", () => {
  const candidates = candidatesOf(population(90));
  const byToken = new Map(candidates.map((candidate) => [candidate.profile.token, candidate.profile]));
  const jobs = draftJobs(candidates, { prefix: "v", count: 24, live: true, pattern: ["A", "F", "G"] }, seededRng(4));
  const findings = (job: DeskJob): string[] => broken(byToken.get(job.token) as TokenProfile, ruleOf(job));

  it("share one turn of findings, so their rejections take every finding between them", () => {
    const rejected = jobs.map(findings).filter((found) => found.length > 0);
    expect(rejected.length).toBeGreaterThanOrEqual(LEADS.length);
    rejected.forEach((found, index) => expect(found).toContain(LEADS[index % LEADS.length]));
  });

  it("ask every third approval to hold the oracle's condition, and pass it", () => {
    const approved = jobs.filter((job) => findings(job).length === 0);
    expect(approved.length).toBeGreaterThanOrEqual(9);
    approved.forEach((job, index) => {
      const gap = ruleOf(job).maxGapBp ?? null;
      if (index % 3 === 1) expect(gap).not.toBeNull();
      if (gap !== null) expect(Math.abs(byToken.get(job.token)?.feed?.gapBp ?? Infinity)).toBeLessThan(gap);
    });
  });

  it("fall back to a plain approval when no token left has a feed to hold", () => {
    const featureless = candidatesOf(population(90).map((token) => ({ ...token, feed: null })));
    const drafted = draftJobs(featureless, { prefix: "v", count: 24, live: true, pattern: ["A", "F", "G"] }, seededRng(4));
    expect(drafted).toHaveLength(24);
    for (const job of drafted) expect(ruleOf(job).maxGapBp ?? null).toBeNull();
  });
});
