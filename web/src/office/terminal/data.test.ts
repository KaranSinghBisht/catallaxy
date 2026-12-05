import { beforeAll, describe, expect, it } from "vitest";
import { mindsById, momentAt } from "../hud/moment";
import { compileTimeline } from "../timeline/compile";
import { indexTimeline } from "../timeline/index";
import { stateAt } from "../timeline/stateAt";
import { loadPublished, loadUnnamed } from "../timeline/testing";
import type { Timeline } from "../timeline/types";
import { blotterRows, deskTotals, landedAt, sparkOf, sparkPoints } from "./blotterRows";
import { deskChart, leadersAt, linePoints, shareAt, timeAtShare, totalPoints } from "./chart";
import { amt, stamp } from "./format";
import { bookAt, liveStep, logLines, memoBegun, pipelineAt, settlementRows, wireOf } from "./job";
import { jobTape, tapeAt, ticksAt, type TapeKind } from "./tapeLines";

let run3: Timeline;
let run2: Timeline;
let pilot: Timeline;
const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));

beforeAll(async () => {
  [run3, run2, pilot] = await Promise.all([load("run-3"), load("run-2"), load("pilot-4")]);
});

/** A moment of run-3's job 37 (t37): four steps, a real swap, scored 1.00. */
const t37 = () => run3.jobs[36]!;
const gavel = (step: { phases: { bid: number; act: number } }): number => step.phases.bid + (step.phases.act - step.phases.bid) * 0.8;

describe("terminal figures", () => {
  it("writes amounts to four places with a true minus, and times as mm:ss", () => {
    expect(amt(21_000_000)).toBe("0.2100");
    expect(amt(-5_000_000, { sign: true })).toBe("−0.0500");
    expect(amt(103_000_000, { sign: true })).toBe("+1.0300");
    expect(amt(0, { sign: true })).toBe("0.0000");
    expect(stamp(0)).toBe("00:00");
    expect(stamp(754.9)).toBe("12:34");
  });
});

describe("the blotter", () => {
  it("has a row for every mind on the floor, richest first, agreeing with the floor's wealth", () => {
    const t = t37().phases.brief + 0.1;
    const rows = blotterRows(run3, t);
    const floor = stateAt(run3, t);
    expect(rows).toHaveLength(floor.minds.length);
    expect(rows.map((row) => row.wealth)).toEqual([...rows.map((row) => row.wealth)].sort((a, b) => b - a));
    for (const mind of floor.minds) expect(rows.find((row) => row.id === mind.id)?.wealth).toBe(mind.wealth);
    expect(rows.every((row) => row.change === 0 && row.bid === null && row.state === "idle")).toBe(true);
  });

  it("follows a step: asked, wants it, won, acting, with the bids up from the bidding on", () => {
    const step = t37().steps[0]!;
    const states = (t: number) => new Map(blotterRows(run3, t).map((row) => [row.id, row]));
    const asking = states(step.phases.wake + 0.2);
    expect([...asking.values()].filter((row) => row.state === "asked")).toHaveLength(step.asked.length);
    const bidding = states(step.phases.bid + 0.1);
    expect(
      [...bidding.values()]
        .filter((row) => row.state === "wants")
        .map((row) => row.id)
        .sort(),
    ).toEqual([...step.awake].sort());
    expect(bidding.get(step.winner)?.bid).toBe(step.bids[step.winner]);
    expect(states(gavel(step)).get(step.winner)?.state).toBe("won");
    const acting = states(step.phases.act + 0.1);
    expect(acting.get(step.winner)?.state).toBe("acting");
    expect(acting.get(step.awake.find((mind) => mind !== step.winner)!)?.state).toBe("idle");
  });

  it("moves wealth only when a coin lands, and shows the change since the job began", () => {
    const job = t37();
    const before = indexTimeline(run3).jobs[36]!.before;
    const coins = indexTimeline(run3).jobs[36]!.coins;
    const first = coins[0]!;
    expect(landedAt(run3, first.end - 0.01)).toBe(0);
    expect(landedAt(run3, first.end)).toBe(1);
    expect(landedAt(run3, job.phases.end - 0.01)).toBe(coins.length);
    const payer = first.lands.find((land) => land.amount < 0)!.mind;
    const row = blotterRows(run3, first.end).find((candidate) => candidate.id === payer)!;
    expect(row.change).toBe(-first.amount);
    expect(row.wealth).toBe(before[payer]! - first.amount);
    const done = blotterRows(run3, job.phases.end - 0.01);
    for (const settled of done) expect(settled.wealth, settled.id).toBe(job.wealthAfter[settled.id]);
    expect(done.some((settled) => settled.state === "idle")).toBe(true);
  });

  it("marks who is paid at settlement, and the bankrupt and the newborn at a lifecycle", () => {
    const job = t37();
    const paid = blotterRows(run3, job.phases.settle + 0.2).filter((row) => row.state === "paid" || row.state === "pays");
    expect(paid.length).toBeGreaterThan(0);
    const life = run3.jobs.find((candidate) => candidate.deaths.length > 0 && candidate.births.length > 0)!;
    const rows = blotterRows(run3, life.phases.lifecycle + 0.5);
    for (const death of life.deaths) expect(rows.find((row) => row.id === death.mind)?.state).toBe("bankrupt");
    for (const birth of life.births) expect(rows.find((row) => row.id === birth.mind)).toMatchObject({ state: "born", change: null });
  });

  it("totals the desk, and draws each row's last jobs as a sparkline", () => {
    const rows = blotterRows(run3, t37().phases.brief);
    const totals = deskTotals(rows);
    expect(totals.minds).toBe(rows.length);
    expect(totals.wealth).toBe(rows.reduce((sum, row) => sum + row.wealth, 0));
    const spark = sparkOf(run3, rows[0]!.id, 36, rows[0]!.wealth);
    expect(spark.length).toBeGreaterThan(2);
    expect(spark.at(-1)).toBe(rows[0]!.wealth);
    expect(sparkPoints([1, 3, 2], 40, 12)).toBe("0.0,11.0 20.0,1.0 40.0,6.0");
    expect(sparkPoints([5, 5], 40, 12)).toBe("0.0,6.0 40.0,6.0");
    expect(sparkPoints([], 40, 12)).toBe("");
  });
});

describe("the tape", () => {
  it("accounts for every coin of every job with a known kind, in the order they land", () => {
    const kinds = new Set<TapeKind>();
    for (const timeline of [run3, pilot]) {
      timeline.jobs.forEach((job, index) => {
        const lines = jobTape(timeline, index);
        const coins = indexTimeline(timeline).jobs[index]!.coins;
        expect(lines.filter((line) => line.amount !== null)).toHaveLength(coins.length);
        expect(lines.filter((line) => line.kind === "bankrupt")).toHaveLength(job.deaths.length);
        expect(lines.filter((line) => line.kind === "born")).toHaveLength(job.births.length);
        expect(lines.map((line) => line.at)).toEqual([...lines.map((line) => line.at)].sort((a, b) => a - b));
        // A birth's line and the coin that seeds the newborn must not share a key, or the list draws rows twice.
        expect(new Set(lines.map((line) => line.key)).size, job.id).toBe(lines.length);
        for (const line of lines) kinds.add(line.kind);
      });
    }
    expect([...kinds].sort()).toEqual(["bankrupt", "bid", "born", "penalty", "refund", "rent", "reward", "seed"]);
  });

  it("prints newest first, only what has landed, and adds up to each mind's wealth", () => {
    const job = t37();
    const t = job.phases.settle + 0.4;
    const rows = tapeAt(run3, t);
    expect(rows.every((row) => row.at <= t)).toBe(true);
    expect(rows.map((row) => row.at)).toEqual([...rows.map((row) => row.at)].sort((a, b) => b - a));
    const wealth = new Map(Object.entries(indexTimeline(run3).jobs[36]!.before));
    for (const row of tapeAt(run3, job.phases.end - 0.01).filter((candidate) => candidate.job === 36 && candidate.amount !== null)) {
      if (row.from !== "house" && row.from !== "client" && row.from !== null) wealth.set(row.from, (wealth.get(row.from) ?? 0) - row.amount!);
      if (row.to !== "house" && row.to !== "client" && row.to !== null) wealth.set(row.to, (wealth.get(row.to) ?? 0) + row.amount!);
    }
    for (const [mind, after] of Object.entries(job.wealthAfter)) expect(wealth.get(mind), mind).toBe(after);
  });

  it("gives a bid its settlement's transaction only once the job has settled", () => {
    const job = t37();
    const bid = (t: number) => tapeAt(run3, t).find((row) => row.kind === "bid" && row.job === 36)!;
    const early = bid(job.steps[0]!.phases.end);
    expect(early).toMatchObject({ from: job.steps[0]!.winner, to: "house", amount: job.steps[0]!.amount, status: "pending" });
    const late = bid(job.phases.settle + 0.1);
    expect(late.status).toBe("settled");
    expect(late.transaction).toBe(job.txOf!.settle[late.from as string]);
    const reward = tapeAt(run3, job.phases.rent).find((row) => row.kind === "reward")!;
    expect(reward).toMatchObject({ from: "client", status: "settled" });
  });

  it("refunds a void job's bids off-chain and prints the bankruptcy", () => {
    const voided = run3.jobs.find((job) => job.void && job.deaths.some((death) => death.cause === "job"))!;
    const rows = tapeAt(run3, voided.phases.end - 0.01).filter((row) => row.job === voided.index);
    expect(rows.filter((row) => row.kind === "refund").every((row) => row.status === "none")).toBe(true);
    expect(rows.filter((row) => row.kind === "bid").every((row) => row.status === "none")).toBe(true);
    const bankrupt = rows.find((row) => row.kind === "bankrupt")!;
    expect(bankrupt.note).toMatch(/^in the job, which is void( · its ENS record now reads bankrupt)?$/);
    expect(bankrupt.mind).toBe(voided.deaths[0]!.mind);
  });

  it("in a run named on ENS, a birth carries its name and a bankruptcy what its record now reads", async () => {
    const job = run2.jobs.find((candidate) => candidate.births.length > 0 && candidate.deaths.length > 0)!;
    const rows = tapeAt(run2, job.phases.end - 0.01).filter((row) => row.job === job.index);
    const born = rows.find((row) => row.kind === "born")!;
    expect(born.note).toContain(`· named ${born.mind}.run-2.catallaxy.eth`);
    expect(rows.find((row) => row.kind === "bankrupt")!.note).toContain("its ENS record now reads bankrupt");
    const plainRun = compileTimeline(await loadUnnamed("run-3"));
    const unnamed = plainRun.jobs.find((candidate) => candidate.births.length > 0)!;
    const plain = tapeAt(plainRun, unnamed.phases.end - 0.01).find((row) => row.kind === "born" && row.job === unnamed.index)!;
    expect(plain.note).not.toContain("named");
  });

  it("filters to one mind, and caps what it returns", () => {
    const end = run3.duration;
    const mind = t37().steps[0]!.winner;
    const own = tapeAt(run3, end, { mind, cap: 500 });
    expect(own.length).toBeGreaterThan(3);
    expect(own.every((row) => row.from === mind || row.to === mind || row.mind === mind)).toBe(true);
    expect(tapeAt(run3, end, { cap: 25 })).toHaveLength(25);
    expect(tapeAt(run3, 0)).toEqual([]);
  });

  it("feeds the ticker each mind's side of the latest payments", () => {
    const job = t37();
    const ticks = ticksAt(run3, job.phases.rent);
    expect(ticks.length).toBeGreaterThan(4);
    expect(ticks.length).toBeLessThanOrEqual(18);
    const latest = tapeAt(run3, job.phases.rent)[0]!;
    expect(ticks[0]).toMatchObject({ mind: latest.to, delta: latest.amount });
    expect(new Set(ticks.map((tick) => tick.key)).size).toBe(ticks.length);
    const life = run3.jobs.find((candidate) => candidate.deaths.length > 0)!;
    expect(ticksAt(run3, life.phases.lifecycle + 0.01).some((tick) => tick.kind === "bankrupt" && tick.delta === null)).toBe(true);
  });
});

describe("the chart strip", () => {
  it("sums the desk's wealth before the first job and after each one", () => {
    const chart = deskChart(run3);
    expect(chart.total).toHaveLength(run3.jobs.length + 1);
    expect(chart.total[0]).toBe(Object.values(run3.startingWealth).reduce((sum, value) => sum + value, 0));
    expect(chart.total[37]).toBe(Object.values(t37().wealthAfter).reduce((sum, value) => sum + value, 0));
    expect(chart.alive[37]).toBe(Object.keys(t37().wealthAfter).length);
    expect(chart.maxTotal).toBe(Math.max(...chart.total));
    expect(deskChart(run3)).toBe(chart);
  });

  it("has a bar per job (pass, fail or void) and a mark where minds died or were born", () => {
    const chart = deskChart(run3);
    expect(chart.scores).toHaveLength(63);
    expect(chart.scores[36]).toEqual({ index: 36, id: "t37", scoreBp: 10_000, outcome: "pass" });
    expect(chart.scores.filter((bar) => bar.outcome === "void")).toHaveLength(run3.jobs.filter((job) => job.void).length);
    expect(chart.scores.some((bar) => bar.outcome === "fail")).toBe(true);
    expect(chart.deaths.reduce((sum, mark) => sum + mark.count, 0)).toBe(run3.minds.filter((mind) => mind.diedInJob !== null).length);
    expect(chart.births.reduce((sum, mark) => sum + mark.count, 0)).toBe(run3.minds.filter((mind) => mind.bornAfterJob !== null).length);
  });

  it("names the richest minds at a point of the run", () => {
    const leaders = leadersAt(run3, 37);
    const wealth = t37().wealthAfter;
    expect(leaders).toHaveLength(3);
    expect(wealth[leaders[0]!]).toBe(Math.max(...Object.values(wealth)));
    expect(leadersAt(run3, 0, 2)).toHaveLength(2);
  });

  it("moves the cursor through each job's slot, and seeks back to the same instant", () => {
    const job = t37();
    expect(shareAt(run3, 0)).toBe(0);
    expect(shareAt(run3, job.phases.brief)).toBeCloseTo(36 / 63);
    expect(shareAt(run3, (job.phases.brief + job.phases.end) / 2)).toBeCloseTo(36.5 / 63);
    expect(shareAt(run3, run3.duration)).toBeCloseTo(1);
    for (const t of [0, 12.5, job.phases.settle, run3.duration - 3]) expect(timeAtShare(run3, shareAt(run3, t))).toBeCloseTo(t, 6);
    expect(timeAtShare(run3, -1)).toBe(0);
    expect(timeAtShare(run3, 2)).toBeCloseTo(run3.duration);
  });

  it("scales lines into the strip's box", () => {
    expect(
      linePoints(
        [
          { x: 0, y: 0 },
          { x: 5, y: 50 },
          { x: 10, y: 100 },
        ],
        10,
        100,
        { width: 200, height: 40 },
      ),
    ).toBe("0.0,40.0 100.0,20.0 200.0,0.0");
    expect(totalPoints(deskChart(run3), { width: 630, height: 100 }).split(" ")).toHaveLength(64);
  });
});

describe("the job, the auction and the wire", () => {
  it("builds the path as the steps are won, and never shows a winner before the gavel", () => {
    const job = t37();
    const minds = mindsById(run3);
    const at = (t: number) => pipelineAt(job, momentAt(run3, t), minds);
    expect(at(job.phases.brief + 0.1)).toEqual([]);
    const [first, second] = job.steps;
    expect(at(first!.phases.wake + 0.1)).toEqual([{ step: 1, state: "asking", role: null, winner: null, bid: null, paidTo: null, final: false }]);
    expect(at(first!.phases.bid + 0.1)[0]).toMatchObject({ state: "bidding", winner: null });
    expect(at(gavel(first!))[0]).toMatchObject({ state: "won", winner: first!.winner, bid: first!.amount, paidTo: "house", role: "powers" });
    const two = at(second!.phases.act + 0.1);
    expect(two.map((stage) => stage.state)).toEqual(["done", "acting"]);
    expect(two[1]).toMatchObject({ winner: second!.winner, paidTo: first!.winner });
    const done = at(job.phases.settle);
    expect(done.map((stage) => stage.role)).toEqual(["powers", "depth", "swap", "reporter"]);
    expect(done.every((stage) => stage.state === "done")).toBe(true);
    expect(done.at(-1)?.final).toBe(true);
  });

  it("logs each step's evidence once it is on the board, with the swap's transaction", () => {
    const job = t37();
    const lines = (t: number) => logLines(job, stateAt(run3, t).board);
    expect(lines(job.steps[0]!.phases.act + 0.1)).toEqual([]);
    expect(lines(job.steps[0]!.phases.end)).toHaveLength(1);
    const all = lines(job.phases.score);
    expect(all).toHaveLength(4);
    expect(all.find((line) => line.role === "swap")?.transaction).toBeTruthy();
    expect(all.at(-1)?.text).toBe(`filed the memo: ${job.memo!.decision}`);
    expect(memoBegun(job, momentAt(run3, job.steps[2]!.phases.act))).toBe(false);
    expect(memoBegun(job, momentAt(run3, job.steps[3]!.phases.act + 0.1))).toBe(true);
  });

  it("settles each mind's net as reward plus bids, with its transfer", () => {
    const job = t37();
    const rows = settlementRows(job);
    expect(rows.length).toBe(job.payouts.length);
    for (const row of rows) {
      expect(row.reward + row.bids).toBe(row.net);
      expect(row.net).toBe(job.payouts.find((payout) => payout.mind === row.mind)?.amount);
      expect(row.transaction).toBe(job.txOf!.settle[row.mind]);
    }
    expect(rows.map((row) => row.net)).toEqual([...rows.map((row) => row.net)].sort((a, b) => b - a));
    expect(settlementRows(run3.jobs.find((candidate) => candidate.void)!)).toEqual([]);
  });

  it("opens a step's book with the bids, and closes it with the winner first among equals", () => {
    const job = t37();
    const minds = mindsById(run3);
    const step = job.steps[0]!;
    expect(bookAt(job, 0, momentAt(run3, job.phases.brief), minds)).toBeNull();
    expect(bookAt(job, 0, momentAt(run3, step.phases.wake + 0.1), minds)).toMatchObject({ state: "open", rows: [], asked: 24, wanting: 10 });
    const bidding = bookAt(job, 0, momentAt(run3, step.phases.bid + 0.1), minds)!;
    expect(bidding.state).toBe("bidding");
    expect(bidding.rows).toHaveLength(10);
    expect(bidding.rows.some((row) => row.won)).toBe(false);
    const closed = bookAt(job, 0, momentAt(run3, gavel(step)), minds)!;
    expect(closed.rows[0]).toMatchObject({ mind: step.winner, won: true, depth: 1 });
    expect(closed.rows.at(-1)!.depth).toBeCloseTo(16 / 21);
    expect(bookAt(job, 1, momentAt(run3, gavel(step)), minds)).toBeNull();
    expect(bookAt(job, 0, momentAt(run3, job.phases.settle), minds)?.state).toBe("closed");
    expect(liveStep(job, momentAt(run3, job.phases.brief))).toBeNull();
    expect(liveStep(job, momentAt(run3, job.steps[2]!.phases.bid))).toBe(2);
    expect(liveStep(job, momentAt(run3, job.phases.settle))).toBe(3);
  });

  it("puts pilot-4's thoughts on the wire, the minds that said yes first", () => {
    const step = pilot.jobs[1]!.steps[0]!;
    const wire = wireOf(step, mindsById(pilot));
    expect(wire.recorded).toBe(true);
    expect(wire.lines).toHaveLength(Object.keys(step.thoughts).length);
    expect(wire.lines.slice(0, step.awake.length).every((line) => line.said === "yes")).toBe(true);
    expect(wire.lines[0]!.thought).toBe(step.thoughts[wire.lines[0]!.mind]);
    expect(wire.lines.some((line) => line.said === "no")).toBe(true);
  });

  it("shows what a run without thoughts does record: who was asked and who said yes", () => {
    const step = t37().steps[0]!;
    const wire = wireOf(step, mindsById(run3));
    expect(wire.recorded).toBe(false);
    expect(wire.lines.map((line) => line.mind)).toEqual(step.awake);
    expect(wire.lines.every((line) => line.said === "yes" && line.thought === null)).toBe(true);
    expect(wire.passed).toHaveLength(step.asked.length - step.awake.length);
    expect(wire.reportersOnly).toBe(false);
  });
});
