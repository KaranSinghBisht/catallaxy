import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import { captionNear } from "../hud/captions";
import { mindsById, momentAt } from "../hud/moment";
import { compileTimeline } from "../timeline/compile";
import { stateAt } from "../timeline/stateAt";
import { loadPublished, loadUnnamed } from "../timeline/testing";
import type { JobTimeline, Timeline } from "../timeline/types";
import { ViewChoice } from "../ViewSwitch";
import { Auction, WirePane } from "./Auction";
import { Blotter } from "./Blotter";
import { blotterRows, deskTotals } from "./blotterRows";
import { leadersAt } from "./chart";
import { ChartStrip } from "./ChartStrip";
import { CommandLine, HelpCard, RunSelect, StatusRow } from "./CommandLine";
import { bookAt, liveStep, logLines, memoBegun, pipelineAt, settled, settlementRows, wireOf } from "./job";
import { JobPanel } from "./JobPanel";
import { ledgerOf, mindRecord } from "./mind";
import { MindPage } from "./MindPage";
import { Tape, Ticker } from "./Tape";
import { jobTape, tapeAt, ticksAt, type TapeKind } from "./tapeLines";

let run3: Timeline;
let run2: Timeline;
let pilot: Timeline;
const ignore = (): void => undefined;
const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));
const render = (element: ReactElement): string => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);
/** The markup's text alone, to read sentences that tags split. */
const text = (html: string): string => html.replace(/<[^>]+>/g, "");

beforeAll(async () => {
  [run3, run2, pilot] = await Promise.all([load("run-3"), load("run-2"), load("pilot-4")]);
});

const t37 = (): JobTimeline => run3.jobs[36]!;

/** The job panel as the terminal builds it at an instant. */
function jobPanel(timeline: Timeline, t: number): string {
  const moment = momentAt(timeline, t);
  const job = timeline.jobs[moment.jobIndex]!;
  return render(
    <JobPanel
      job={job}
      jobCount={timeline.jobs.length}
      moment={moment}
      network={timeline.network}
      stages={pipelineAt(job, moment, mindsById(timeline))}
      log={logLines(job, stateAt(timeline, t).board)}
      memo={memoBegun(job, moment)}
      settlement={settled(moment) ? settlementRows(job) : null}
      onSelect={ignore}
    />,
  );
}

describe("the terminal's head", () => {
  it("status row: the run, the job of how many, the phase and step, the speed and the view switch", () => {
    const job = t37();
    const html = render(
      <StatusRow
        run="run-3"
        network="testnet"
        jobIndex={36}
        jobCount={63}
        jobId={job.id}
        family={job.family}
        phase="bid"
        step={2}
        playing
        speed={4}
        mode="replay"
        duration={run3.duration}
        tour={null}
        view={<ViewChoice view="terminal" onChange={ignore} tone="terminal" />}
      />,
    );
    const words = text(html);
    expect(words).toContain("TERMINAL");
    expect(words).toContain("37/63 t37");
    expect(words).toContain("S2 ");
    expect(words).toContain("B EXECUTION");
    expect(words).toContain("4×");
    expect(words).toContain("PLAY");
    expect(words).not.toMatch(/bloomberg/i);
    expect(html).toMatch(/aria-pressed="true"[^>]*>\s*<span class="view-switch__label">Terminal/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>\s*<span class="view-switch__label">Floor/);
  });

  it("view switch: a labelled group of buttons, the current look pressed, each with its line on the landing card", () => {
    const html = render(<ViewChoice view="floor" onChange={ignore} tone="glass" detailed />);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="How to watch the office"');
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html.match(/aria-keyshortcuts="V"/g)).toHaveLength(2);
    expect(text(html)).toContain("A trading desk&#x27;s screen");
  });

  it("run picker: a list once the runs are known, the name alone until then", () => {
    const choices = [
      { name: "run-3", label: "run-3 · latest" },
      { name: "run-2", label: "run-2 · named on ENS" },
    ];
    const html = render(<RunSelect current="run-3" choices={choices} onOpen={ignore} />);
    expect(html).toContain("<select");
    expect(html).toContain("run-2 · named on ENS");
    expect(render(<RunSelect current="run-3" choices={[]} onOpen={ignore} />)).toBe("run-3");
  });

  it("command line: a labelled input, the answer beside it, a refusal marked as one", () => {
    const input = { current: null };
    const fine = render(<CommandLine input={input} answer={{ text: "SPEED 4×", ok: true }} onSubmit={ignore} />);
    expect(fine).toContain('aria-keyshortcuts="/"');
    expect(text(fine)).toContain("OK SPEED 4×");
    const refused = render(<CommandLine input={input} answer={{ text: "There is no job 64: this run has jobs 1 to 63.", ok: false }} onSubmit={ignore} />);
    expect(refused).toContain("is-refused");
    expect(text(refused)).toContain("ERR There is no job 64");
    const help = text(render(<HelpCard onClose={ignore} />));
    for (const word of ["job 37", "m76", "speed 4", "tour", "floor", "switch the view", "type a command"]) expect(help).toContain(word);
  });

  it("ticker: each mind's side of the latest payments with an up or down mark, drawn twice to loop", () => {
    const ticks = ticksAt(run3, t37().phases.rent);
    const html = render(<Ticker ticks={ticks} playing />);
    expect(html.match(/term-ticker__run/g)).toHaveLength(2);
    expect(html).toContain('aria-hidden="true"');
    expect(text(html)).toContain("▲");
    expect(text(html)).toContain("▼");
    expect(text(html)).toContain("REWARD");
    expect(render(<Ticker ticks={ticks} playing={false} />)).toContain("is-held");
    expect(text(render(<Ticker ticks={[]} playing />))).toContain("NO PAYMENTS YET");
  });
});

describe("the terminal's panes on run-3", () => {
  it("blotter: a numbered pane, a row per living mind with its wealth, change, bid and state", () => {
    const step = t37().steps[1]!;
    const rows = blotterRows(run3, step.phases.act + 0.2);
    const html = render(<Blotter rows={rows} jobId="t37" selected={step.winner} onSelect={ignore} />);
    const words = text(html);
    expect(words).toContain("1 BLOTTER");
    expect(words).toContain(`${rows.length} MINDS`);
    expect(html.match(/<tr class="term-row/g)).toHaveLength(rows.length);
    expect(html).toContain("term-row--acting");
    expect(html).toContain("is-selected");
    expect(words).toContain("acting");
    expect(words).toContain("−0.2100");
    expect(html.match(/<polyline/g)).toHaveLength(rows.length);
    expect(deskTotals(rows).minds).toBe(24);
  });

  it("job: the brief and the path with each winner, its bid and whom it paid; no score before the checker", () => {
    const job = t37();
    const html = jobPanel(run3, job.steps[2]!.phases.act + 0.1);
    const words = text(html);
    expect(words).toContain("2 JOB");
    expect(words).toContain("Swap 2 HBAR to DEMO");
    expect(words).toContain("S1 POWERS");
    expect(words).toContain("0.2100 → HOUSE");
    expect(words).toContain(`0.2100 → ${job.steps[0]!.winner}`);
    expect(words).toContain("S3 SWAP");
    expect(words).toContain("NOT SCORED YET");
    expect(words).not.toContain("1.00");
    expect(words).not.toContain("MEMO");
  });

  it("job: once settled, the log with the swap on HashScan, the memo, the score and each mind's net", () => {
    const job = t37();
    const html = jobPanel(run3, job.phases.settle + 0.3);
    const words = text(html);
    expect(html).toContain(`href="https://hashscan.io/testnet/transaction/`);
    expect(words).toContain("filed the memo");
    expect(words).toContain(`MEMO ${job.memo!.author}`);
    expect(html).toContain('<span class="term-score__figure">1.00</span>');
    expect(words).toContain("PASS");
    expect(words).toContain("SETTLED ON HEDERA");
    expect(html.match(/term-settle__rows/g)).toHaveLength(1);
    const hosts = [...html.matchAll(/href="(https?:\/\/[^/"]+)/g)].map((match) => match[1]);
    expect(new Set(hosts)).toEqual(new Set(["https://hashscan.io"]));
  });

  it("job: a void job says so in place of a score", () => {
    const voided = run3.jobs.find((job) => job.void)!;
    const words = text(jobPanel(run3, voided.phases.settle + 0.1));
    expect(words).toContain("VOID");
    expect(words).toContain("every bid is undone");
    expect(words).not.toContain("SETTLED ON HEDERA");
  });

  it("auction: the step's book in order with the winner marked, and tabs for the steps begun", () => {
    const job = t37();
    const moment = momentAt(run3, job.steps[0]!.phases.act + 0.1);
    const book = bookAt(job, 0, moment, mindsById(run3));
    const html = render(<Auction book={book} begun={1} shown={liveStep(job, moment)} picked={null} onPick={ignore} onSelect={ignore} />);
    const words = text(html);
    expect(words).toContain("3 AUCTION");
    expect(words).toContain("CLOSED");
    expect(words).toContain("24 ASKED · 10 WANT IT");
    expect(html.match(/<tr class="is-won"/g)).toHaveLength(1);
    expect(words).toContain("WON");
    expect(html.match(/class="term-bar"/g)).toHaveLength(10);
    expect(words).toContain("LIVE");
    const none = text(render(<Auction book={null} begun={0} shown={null} picked={null} onPick={ignore} onSelect={ignore} />));
    expect(none).toContain("NO STEP YET");
  });

  it("wire: without recorded thoughts, says so and shows who was asked and who said yes", () => {
    const step = t37().steps[0]!;
    const words = text(render(<WirePane wire={wireOf(step, mindsById(run3))} step={1} onSelect={ignore} />));
    expect(words).toContain("4 WIRE");
    expect(words).toContain("ANSWERS ONLY");
    expect(words).toContain("did not record the minds’ thoughts");
    expect(words).toContain(`${step.awake[0]} `);
    expect(words).toContain("YES");
    expect(words).toContain(`SAID NO (${step.asked.length - step.awake.length})`);
  });

  it("tape: payments newest first with their kind and transaction, lifecycle events as flagged lines", () => {
    // A rent day on which a mind went bankrupt and others were born.
    const has = (job: JobTimeline, kind: TapeKind): boolean => jobTape(run3, job.index).some((line) => line.kind === kind);
    const life = run3.jobs.find((job) => has(job, "rent") && has(job, "bankrupt") && has(job, "born"))!;
    const rows = tapeAt(run3, life.phases.end - 0.01, { cap: 60 });
    const html = render(<Tape rows={rows} network="testnet" onSelect={ignore} />);
    const words = text(html);
    expect(words).toContain("5 TAPE");
    expect(html.match(/<li/g)).toHaveLength(rows.length);
    expect(words).toContain("SEED");
    expect(words).toContain("RENT");
    expect(html).toContain("term-tape__event--bankrupt");
    expect(html).toContain("term-tape__event--born");
    expect(words).toContain("BANKRUPT");
    expect(words).toContain("on rent day");
    expect(html).toContain("https://hashscan.io/testnet/transaction/");
    const owed = render(<Tape rows={tapeAt(run3, t37().steps[0]!.phases.end)} network="testnet" onSelect={ignore} />);
    expect(text(owed)).toContain("owed");
    expect(text(render(<Tape rows={[]} network="testnet" onSelect={ignore} />))).toContain("Nothing has been paid yet.");
  });

  it("chart strip: the desk's line, the leaders' lines, a bar per job, life marks, the transport and the caption", () => {
    const job = t37();
    const t = job.phases.settle + 0.3;
    const html = render(
      <ChartStrip
        timeline={run3}
        deskNow={deskTotals(blotterRows(run3, t)).wealth}
        leaders={leadersAt(run3, 36)}
        selected="m76"
        jobIndex={36}
        onSeek={ignore}
        playing={false}
        speed={1}
        captions
        caption={captionNear(run3, t)}
        onToggle={ignore}
        onPrevious={ignore}
        onNext={ignore}
        onSpeed={ignore}
        onCaptions={ignore}
      />,
    );
    const words = text(html);
    expect(words).toContain("7 CHART");
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-valuenow="37"');
    expect(html).toContain('aria-valuemax="63"');
    expect(html.match(/<rect/g)).toHaveLength(63);
    expect(html.match(/class="term-plot__mind/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain("term-plot__mind is-selected");
    expect(html).toContain("term-mark--bankrupt");
    expect(html).toContain("term-mark--born");
    expect(words).toContain("▶ PLAY");
    expect(words).toContain("16×");
    expect(words).toContain(captionNear(run3, t).caption!.text);
    expect(html).not.toMatch(/<canvas/);
  });

  it("mind page: who it is, its Hedera account on HashScan, its record and its own tape; no ENS name in a run played without names", async () => {
    const plain = compileTimeline(await loadUnnamed("run-3"));
    const job = plain.jobs[36]!;
    const id = job.steps[0]!.winner;
    const t = job.phases.end - 0.01;
    const record = mindRecord(plain, id, t);
    const html = render(
      <MindPage
        timeline={plain}
        mind={mindsById(plain).get(id)!}
        jobIndex={36}
        wealth={job.wealthAfter[id]!}
        record={record}
        onSelect={ignore}
        onClose={ignore}
        onJump={ignore}
      />,
    );
    const words = text(html);
    expect(words).toContain(`6 MIND ${id} POWERS`);
    expect(html).toContain("https://hashscan.io/testnet/account/");
    expect(words).toContain("ERC-8004");
    expect(words).toContain("Not named on ENS");
    expect(words).toContain("STEPS WON");
    expect(words).toContain("ITS TAPE");
    expect(html).toContain(`href="/run-3/minds/${id}"`);
    expect(record.stepsWon).toBeGreaterThan(0);
    expect(record.ledger.net).toBe(job.wealthAfter[id]! - 0);
  });

  it("a mind's ledger adds up to its wealth, for every mind alive at the end of the run", () => {
    const last = run3.jobs.at(-1)!;
    for (const [id, wealth] of Object.entries(last.wealthAfter)) {
      const ledger = ledgerOf(tapeAt(run3, run3.duration, { mind: id, cap: Number.MAX_SAFE_INTEGER }), id);
      expect(ledger.net + (run3.startingWealth[id] ?? 0), id).toBe(wealth);
    }
  });

  it("draws strings from the run's data as text, never as markup", () => {
    const job: JobTimeline = {
      ...t37(),
      brief: '<img src=x onerror="alert(1)">',
      memo: { author: "m80", decision: "<b>approve</b>", text: "<script>alert(2)</script>" },
    };
    const moment = momentAt(run3, job.phases.settle + 0.3);
    const html = render(<JobPanel job={job} jobCount={63} moment={moment} network="testnet" stages={[]} log={[]} memo settlement={null} onSelect={ignore} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img src=x");
  });
});

describe("the terminal on the other runs", () => {
  it("wire on pilot-4: each asked mind's recorded thought, with its yes or no", () => {
    const step = pilot.jobs[1]!.steps[0]!;
    const wire = wireOf(step, mindsById(pilot));
    const html = render(<WirePane wire={wire} step={1} onSelect={ignore} />);
    const words = text(html);
    expect(words).toContain("THOUGHTS AS RECORDED");
    expect(words).not.toContain("did not record");
    expect(html.match(/term-wire__thought/g)).toHaveLength(Object.keys(step.thoughts).length);
    expect(html).toContain("term-wire__line--yes");
    expect(html).toContain("term-wire__line--no");
    const said = wire.lines[0]!;
    expect(renderToStaticMarkup(<>{said.thought}</>).length).toBeGreaterThan(10);
    expect(html).toContain(renderToStaticMarkup(<>{said.thought}</>));
  });

  it("job on pilot-4: the path and the score of a real job with thoughts", () => {
    const job = pilot.jobs[0]!;
    const words = text(jobPanel(pilot, job.phases.settle + 0.2));
    expect(words).toContain(job.id);
    expect(words).toContain("S1 ");
    expect(words).toMatch(/PASS|FAIL|VOID/);
  });

  it("tape on run-2: a birth carries its ENS name and a bankruptcy what its record now reads", () => {
    const job = run2.jobs.find((candidate) => candidate.births.length > 0 && candidate.deaths.length > 0)!;
    const words = text(render(<Tape rows={tapeAt(run2, job.phases.end - 0.01, { cap: 80 })} network="testnet" onSelect={ignore} />));
    expect(words).toMatch(/named m\d+\.run-2\.catallaxy\.eth/);
    expect(words).toContain("its ENS record now reads bankrupt");
  });

  it("mind page on run-2: its ENS name, a link to the app's Resolve page, and its ERC-8004 entry if it has one", () => {
    const survivor = run2.minds.find((mind) => mind.agentId !== null)!;
    const html = render(
      <MindPage
        timeline={run2}
        mind={survivor}
        jobIndex={run2.jobs.length - 1}
        wealth={run2.jobs.at(-1)!.wealthAfter[survivor.id] ?? null}
        record={mindRecord(run2, survivor.id, run2.duration)}
        onSelect={ignore}
        onClose={ignore}
        onJump={ignore}
      />,
    );
    const words = text(html);
    expect(words).toContain(`${survivor.id}.run-2.catallaxy.eth`);
    expect(html).toContain(`href="/run-2/resolve?name=${survivor.id}.run-2.catallaxy.eth"`);
    expect(words).toContain(`agent ${survivor.agentId}`);
    expect(words).toContain("ENS · SEPOLIA");
    const hosts = [...html.matchAll(/href="(https?:\/\/[^/"]+)/g)].map((match) => match[1]);
    expect(new Set(hosts)).toEqual(new Set(["https://hashscan.io"]));
  });
});
