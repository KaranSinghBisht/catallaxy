import { describe, expect, it } from "vitest";
import { jobFileSchema } from "../data/schemas";
import published from "../../public/data/run-3/train/037-t37.json?raw";
import { jobPath, leadOf, officeLink, SHOWCASE, storyOf } from "./story";

/** The job the front page and the film follow, as this site publishes it. */
const story = storyOf(jobFileSchema.parse(JSON.parse(published)));

describe("the front page's job", () => {
  it("is read from where the run publishes it, and replays at its place in the office", () => {
    expect(jobPath(SHOWCASE.number, SHOWCASE.job)).toBe("train/037-t37.json");
    expect(officeLink(SHOWCASE.run, SHOWCASE.number)).toBe("/run-3/office?job=36&play");
    expect(story.id).toBe(SHOWCASE.job);
    expect(story.number).toBe(SHOWCASE.number);
  });

  it("tells each step as its record has it: who bid, who won, what its tool does, and whom it paid", () => {
    expect(story.brief).toBe("Swap 2 HBAR to DEMO (0.0.6248796) at the best price, with at most 0.5% slippage.");
    expect(story.steps.map((step) => [step.bidders, step.winner, step.does, step.paid, step.paidTo])).toEqual([
      [10, "m76", "checks a token's admin keys", 21_000_000, "house"],
      [7, "m75", "reads a pool's depth", 21_000_000, "m76"],
      [12, "m81", "swaps on SaucerSwap", 22_000_000, "m75"],
      [6, "m80", "writes the client's memo", 22_000_000, "m81"],
    ]);
  });

  it("links the swap's own transaction, and only the step that made one", () => {
    expect(story.steps.map((step) => step.transaction)).toEqual([null, null, "0.0.11719087@1796444408.477519132", null]);
    expect(leadOf(story)).toBe("m81");
  });

  it("gives the checker's score, what each mind earned and the transfer that settled it", () => {
    expect(story.scoreBp).toBe(10_000);
    expect(story.finding).toBe("received 10034994 against a best quote of 10034994");
    expect(story.earned).toEqual([
      { account: "m80", amount: 53_000_000 },
      { account: "m75", amount: 26_000_000 },
      { account: "m76", amount: 25_000_000 },
      { account: "m81", amount: 25_000_000 },
    ]);
    expect(story.settlement).toBe("0.0.11719025@1796444421.411643888");
  });
});
