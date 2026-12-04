import { describe, expect, it } from "vitest";
import { vetJob } from "../desk/testing";
import { canonical, openMessage, revealMessage, ruleCommitment, ruleSalt } from "./commit";

const SEED = "11".repeat(32);

describe("rule commitments", () => {
  it("hashes the same rule the same whatever the key order", () => {
    expect(canonical({ b: 1, a: [2, { d: null, c: "x" }] })).toBe('{"a":[2,{"c":"x","d":null}],"b":1}');
    expect(ruleCommitment({ b: 1, a: 2 }, "s")).toBe(ruleCommitment({ a: 2, b: 1 }, "s"));
  });

  it("changes with the rule, the salt and the job", () => {
    const base = ruleCommitment({ maxFeeBp: 100 }, "salt");
    expect(ruleCommitment({ maxFeeBp: 101 }, "salt")).not.toBe(base);
    expect(ruleCommitment({ maxFeeBp: 100 }, "pepper")).not.toBe(base);
    expect(ruleSalt(SEED, "job-1")).not.toBe(ruleSalt(SEED, "job-2"));
    expect(ruleSalt(SEED, "job-1")).toBe(ruleSalt(SEED, "job-1"));
    expect(ruleSalt(SEED, "job-1")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("opens a job without the rule and reveals what was committed", () => {
    const job = vetJob({ forbidKeys: ["wipe"], maxHolderPct: 37 });
    const salt = ruleSalt(SEED, job.id);
    const opened = openMessage(job, salt);
    expect(JSON.stringify(opened)).not.toContain("37");
    expect(opened).toMatchObject({ t: "job", j: "job-a", f: "A", brief: job.brief });
    const revealed = revealMessage(job, salt) as { rule: unknown; salt: string };
    expect(ruleCommitment(revealed.rule, revealed.salt)).toBe(opened.c);
    expect(Buffer.byteLength(JSON.stringify(opened))).toBeLessThan(1_024);
  });
});
