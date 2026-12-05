import { describe, expect, it } from "vitest";
import type { BoardNow } from "../../timeline/now";
import { stampView } from "./ScoreStamp";

const board = (extra: Partial<BoardNow>): BoardNow => ({
  jobIndex: 4,
  jobId: "t05",
  family: "A",
  brief: "",
  phase: "score",
  step: null,
  bids: [],
  winner: null,
  evidence: [],
  scoreBp: null,
  void: false,
  ...extra,
});

describe("the score's stamp", () => {
  it("shows the score while the job is scored and settled, green from a half up", () => {
    expect(stampView(board({ scoreBp: 8_700 }))).toMatchObject({ tone: "good" });
    expect(stampView(board({ phase: "settle", scoreBp: 2_000 }))).toMatchObject({ tone: "poor" });
    expect(stampView(board({ scoreBp: 5_000 }))?.tone).toBe("good");
  });

  it("says VOID for a job that didn't stand, and is down at other times", () => {
    expect(stampView(board({ void: true }))).toMatchObject({ score: "VOID", tone: "void" });
    expect(stampView(board({ phase: "bid", scoreBp: 9_000 }))).toBeNull();
    expect(stampView(board({ scoreBp: null }))).toBeNull();
  });
});
