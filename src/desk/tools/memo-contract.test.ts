import { describe, expect, it } from "vitest";
import { capacityJob, evidenceItem, executionJob, reviewJob, vetJob } from "../testing";
import type { DeskJob, Memo } from "../types";
import { memoProblem } from "./memo-contract";

/** The memo each job family takes: run-1's trained population filed reviews as "report" and closed trades with none. */

const memo = (fields: Partial<Memo>): Memo => ({ decision: "approve", findings: [], venue: null, tokens_out: null, answer_units: null, allocation: null, text: "memo", ...fields });
const swapped = [evidenceItem(1, "depth", { tokens_out: "5" }), evidenceItem(2, "swap", { venue: "v1", tokens_out: "5" })];
const refusedSwap = [evidenceItem(1, "swap", "error: min_tokens_out is above the quote", false)];

describe("the memo a job takes", () => {
  it("lets a review decide keep, reduce or exit, and refuses report, which run-1's reporters filed", () => {
    const job = reviewJob();
    for (const decision of ["keep", "reduce", "exit"] as const) expect(memoProblem(job, memo({ decision }), [])).toBeNull();
    expect(memoProblem(job, memo({ decision: "report" }), [])).toBe("this is a position review: its decision is keep, reduce or exit, not report");
  });

  it("closes an execution job only with approve, after a swap went through", () => {
    const job = executionJob();
    expect(memoProblem(job, memo({ decision: "approve" }), swapped)).toBeNull();
    expect(memoProblem(job, memo({ decision: "approve" }), refusedSwap)).toBe("this is an execution job: its memo reports the trade, and no swap has been made yet");
    expect(memoProblem(job, memo({ decision: "reject" }), swapped)).toBe("this is an execution job: its decision is approve, not reject");
  });

  it("asks a depth question for its number", () => {
    const job = capacityJob();
    expect(memoProblem(job, memo({ decision: "report" }), [])).toBe("this is a depth question: answer_units must give the number of token units it asks for");
    expect(memoProblem(job, memo({ decision: "report", answer_units: "1200" }), [])).toBeNull();
    expect(memoProblem(job, memo({ decision: "reject" }), [])).toContain("its decision is report");
  });

  it("lets the vetting families approve or reject, and nothing else", () => {
    for (const family of ["A", "F", "G"] as const) {
      const job = { ...vetJob(), family } as DeskJob;
      expect(memoProblem(job, memo({ decision: "approve" }), [])).toBeNull();
      expect(memoProblem(job, memo({ decision: "reject" }), [])).toBeNull();
      expect(memoProblem(job, memo({ decision: "keep" }), [])).toContain("its decision is approve or reject");
    }
  });

  it("asks a placement for its split", () => {
    const job = { ...vetJob(), family: "C" } as unknown as DeskJob;
    expect(memoProblem(job, memo({ decision: "place" }), [])).toBe("this is a placement: allocation must give the split of the cash");
  });
});
