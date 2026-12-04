import { describe, expect, it } from "vitest";
import { fixtureRun } from "../fixtures/economy";
import { endText, evidenceForStep, transfersOf } from "./jobView";
import { childrenOf, currentWealth, mindViews, rolePrices, wealthHistory } from "./minds";
import { heldoutRows, isScripted, trainingScores } from "./results";
import type { HeldoutSummary } from "./schemas";
import { layoutTree } from "./tree";

describe("minds", () => {
  const views = mindViews(fixtureRun);

  it("lists living and dead minds in serial order, with accounts where the registry has them", () => {
    expect(views.map((view) => view.mind.id)).toEqual(["m01", "m02", "m03", "m04", "m05", "m06"]);
    expect(views.find((view) => view.mind.id === "m03")).toMatchObject({ alive: false, account: "0.0.5003" });
    expect(views.find((view) => view.mind.id === "m02")).toMatchObject({ alive: true, account: null });
  });

  it("finds a mind born in a job record even if the state file does not list it yet", () => {
    const behind = { ...fixtureRun, state: { ...fixtureRun.state, minds: fixtureRun.state.minds.filter((m) => m.id !== "m06") } };
    expect(mindViews(behind).find((view) => view.mind.id === "m06")?.alive).toBe(true);
  });

  it("finds children by parent", () => {
    expect(childrenOf(views, "m03").map((view) => view.mind.id)).toEqual(["m05"]);
    expect(childrenOf(views, "m02")).toEqual([]);
  });

  it("follows a mind's wealth job by job, restarting after a gap", () => {
    const points = wealthHistory(fixtureRun.jobs, "m01");
    expect(points.map((point) => point.wealth)).toEqual([70_000_000, 70_000_000, 60_000_000]);
    expect(points.map((point) => point.change)).toEqual([null, 0, -10_000_000]);
    expect(wealthHistory(fixtureRun.jobs, "m05").map((point) => point.number)).toEqual([2, 3]);
    expect(wealthHistory(fixtureRun.jobs, "nobody")).toEqual([]);
  });

  it("prices each kind of work by the highest living bid and keeps the dead apart", () => {
    const prices = rolePrices(views);
    expect(prices.map((price) => price.role)).toEqual(["powers", "depth", "swap", "reporter"]);
    expect(prices.find((price) => price.role === "depth")?.goingPrice).toBe(12_000_000);
    const swap = prices.find((price) => price.role === "swap");
    expect(swap?.alive.map((view) => view.mind.id)).toEqual(["m05"]);
    expect(swap?.goingPrice).toBeNull();
    expect(swap?.dead.map((view) => view.mind.id)).toEqual(["m03"]);
  });

  it("reads current wealth from the ledger", () => {
    expect(currentWealth(fixtureRun, "m01")).toBe(60_000_000);
    expect(currentWealth(fixtureRun, "__proto__")).toBeNull();
    expect(wealthHistory(fixtureRun.jobs, "__proto__")).toEqual([]);
    expect(currentWealth(fixtureRun, "m03")).toBeNull();
  });
});

describe("family tree", () => {
  it("places children one column right of their parent, one mind per row", () => {
    const layout = layoutTree(mindViews(fixtureRun));
    const at = (id: string) => layout.nodes.find((node) => node.view.mind.id === id);
    expect(at("m05")?.depth).toBe(1);
    expect(at("m06")?.depth).toBe(1);
    expect(layout.rows).toBe(6);
    expect(new Set(layout.nodes.map((node) => node.row)).size).toBe(6);
    expect(layout.edges).toContainEqual({ from: "m03", to: "m05" });
    expect(layout.depth).toBe(1);
  });

  it("treats a mind whose parent is missing as a root instead of dropping it", () => {
    const orphan = mindViews(fixtureRun).filter((view) => view.mind.id !== "m03");
    const layout = layoutTree(orphan);
    expect(layout.nodes).toHaveLength(5);
    expect(layout.nodes.find((node) => node.view.mind.id === "m05")?.depth).toBe(0);
  });
});

describe("a job as it is shown", () => {
  const [first, second, third] = fixtureRun.jobs;

  it("matches evidence to steps", () => {
    const record = first?.record;
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(evidenceForStep(record.evidence, 1)?.role).toBe("powers");
    expect(evidenceForStep(record.evidence, 9)).toBeNull();
  });

  it("pairs transaction IDs with transfers only when the counts agree", () => {
    expect(transfersOf(first!.record).map((transfer) => transfer.transaction)).toEqual(["0.0.11719025@1796348124.517458963"]);
    expect(transfersOf(third!.record).map((transfer) => [transfer.kind, transfer.transaction !== null])).toEqual([["settlement", true], ["rent", true]]);
    const replayed = { ...first!.record, transactions: ["a@1.1", "b@2.2"] };
    expect(transfersOf(replayed).map((transfer) => transfer.transaction)).toEqual([null]);
  });

  it("says why a void job ended and what died", () => {
    expect(second?.record.void).toBe(true);
    expect(second?.record.deaths).toEqual([{ mind: "m03", cause: "job" }]);
    expect(endText("step_limit")).toMatch(/step limit/);
  });
});

describe("results", () => {
  it("lists a score per training job, marking void ones", () => {
    expect(trainingScores(fixtureRun.jobs).map((score) => [score.number, score.scoreBp, score.void])).toEqual([[1, 10_000, false], [2, 0, true], [3, 6_000, false]]);
  });

  const summary = (label: string, afterTrainingJobs: number, mean: number): HeldoutSummary => ({ run: "r", label, afterTrainingJobs, jobs: 20, completePasses: 3, meanOfPasses: mean, lowestPass: mean - 0.05, highestPass: mean + 0.05 });

  it("orders held-out rows generation 0, final, baseline and names the final one by training jobs", () => {
    const rows = heldoutRows([summary("baseline", 0, 0.5), summary("gen1", 30, 0.7), summary("gen0", 0, 0.3), summary("mid", 15, 0.4)]);
    expect(rows.map((row) => [row.kind, row.summary.label])).toEqual([["gen0", "gen0"], ["other", "mid"], ["final", "gen1"], ["baseline", "baseline"]]);
    expect(rows[1]?.title).toBe('Held-out pass "mid"');
  });

  it("returns nothing when there are no held-out summaries", () => {
    expect(heldoutRows([])).toEqual([]);
  });

  it("marks a run as scripted only when its summary says so", () => {
    expect(isScripted({ summary: null })).toBe(false);
    const base = { run: "r", network: "testnet" as const, jobsPlayed: 1, jobsRunInAll: 1, meanScore: 1, passed: 1, voided: 0, minds: 4, dead: 0 };
    expect(isScripted({ summary: { ...base, model: "scripted" } })).toBe(true);
    expect(isScripted({ summary: { ...base, model: "claude" } })).toBe(false);
  });
});
