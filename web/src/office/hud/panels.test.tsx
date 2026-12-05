import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import type { NameResult } from "../../names/resolveName";
import { compileTimeline } from "../timeline/compile";
import { stateAt } from "../timeline/stateAt";
import { loadPublished } from "../timeline/testing";
import { tourOf, tourSeconds } from "../timeline/tour";
import type { Timeline } from "../timeline/types";
import { BidLadder } from "./BidLadder";
import { Dossier } from "./Dossier";
import { buildFeed } from "./feed";
import { JobTicket } from "./JobTicket";
import { Landing, PITCH } from "./Landing";
import { MindFeed } from "./MindFeed";
import { mindsById, momentAt } from "./moment";
import { headlineStats } from "./stats";
import { TopBar } from "./TopBar";

let run3: Timeline;
let pilot: Timeline;
const ignore = (): void => undefined;

const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));

beforeAll(async () => {
  [run3, pilot] = await Promise.all([load("run-3"), load("pilot-4")]);
});

/** The panels' props at an instant of the replay, as HudLayout builds them. */
function at(timeline: Timeline, t: number) {
  const moment = momentAt(timeline, t);
  return { moment, board: stateAt(timeline, t).board, job: timeline.jobs[moment.jobIndex]!, minds: mindsById(timeline) };
}

describe("the panels", () => {
  it("top bar: the job of how many, its family, the score once shown and the mode", () => {
    const job = run3.jobs[36]!;
    const html = renderToStaticMarkup(
      <TopBar
        run="run-3"
        network="testnet"
        jobIndex={36}
        jobCount={63}
        jobId={job.id}
        family={job.family}
        phase="settle"
        step={null}
        scoreBp={10_000}
        isVoid={false}
        mode="director"
        panelsHidden={false}
        onIntro={ignore}
        onHide={ignore}
      />,
    );
    expect(html).toContain("<strong>37</strong>");
    expect(html).toContain(" of 63");
    expect(html).toContain("execution");
    expect(html).toContain("1.00");
    expect(html).toContain("Director");
  });

  it("bid ladder: highest bid first and the winner in gold after the gavel", () => {
    const step = run3.jobs[36]!.steps[0]!;
    const { moment, board, job, minds } = at(run3, step.phases.bid + (step.phases.act - step.phases.bid) * 0.9);
    const html = renderToStaticMarkup(
      <BidLadder
        job={job}
        moment={moment}
        bids={board.bids}
        winner={board.winner}
        minds={minds}
        selected={null}
        collapsed={false}
        onToggle={ignore}
        onSelect={ignore}
      />,
    );
    expect(board.winner).toBe(step.winner);
    expect(html).toMatch(new RegExp(`class="hud-bid is-winner"[^]*?>${step.winner}<`));
    expect(html).toContain("24 asked");
  });

  it("job ticket: the evidence so far with its HashScan link, and the checker's stamp", () => {
    const job = run3.jobs[36]!;
    const { moment, board, minds } = at(run3, job.phases.settle + 0.5);
    const html = renderToStaticMarkup(
      <JobTicket job={job} board={board} moment={moment} network="testnet" minds={minds} memo={null} collapsed={false} onToggle={ignore} onSelect={ignore} />,
    );
    expect(html).toContain("https://hashscan.io/testnet/transaction/");
    expect(html).toContain("Passed");
    expect(html).toContain(job.brief.slice(0, 40));
  });

  it("mind feed: pilot-4's thoughts in full with yes or no", () => {
    const step = pilot.jobs[1]!.steps[0]!;
    const moment = momentAt(pilot, step.phases.wake + 0.3);
    const html = renderToStaticMarkup(
      <MindFeed
        entries={buildFeed(pilot.jobs, moment)}
        minds={mindsById(pilot)}
        network="testnet"
        selected={null}
        collapsed={false}
        onToggle={ignore}
        onSelect={ignore}
      />,
    );
    const yes = step.awake[0]!;
    expect(html).toContain(step.thoughts[yes]!.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
    expect(html).toContain("yes, wants it");
    expect(html).toContain('class="hud-said hud-said--no"');
    expect(html).toContain(`Step 1 · ${step.asked.length} asked · ${step.awake.length} want it`);
  });

  it("landing: the pitch, the run in four figures and the ways in", () => {
    const stats = headlineStats(run3);
    const props = {
      run: "run-3",
      network: "testnet",
      stats,
      bankruptcy: 4,
      birth: 56,
      onTour: ignore,
      onWatchJob: ignore,
      onWatchRun: ignore,
      onExplore: ignore,
    };
    const html = renderToStaticMarkup(<Landing {...props} tourSeconds={tourSeconds(tourOf(run3))} />);
    expect(html).toContain(PITCH);
    expect(html).toContain(`>${stats.minds}<`);
    expect(html).toContain("Take the tour · 1½ min");
    expect(html).toContain("Watch the whole run");
    expect(html).toContain("Explore on my own");
    expect(html).toContain("a bankruptcy (job 5)");
    expect(renderToStaticMarkup(<Landing {...props} tourSeconds={null} />)).toContain("Watch a job");
  });

  it("dossier: the ENS records read live, the account on HashScan, family and strategy", () => {
    const mind = run3.minds.find((info) => info.parent !== null && info.account !== null)!;
    const record = {
      name: "m80.run-3.catallaxy.eth",
      network: "testnet",
      account: mind.account!,
      role: mind.role,
      status: "alive",
      serial: 80,
      generation: 3,
    } as const;
    const resolved: NameResult = {
      status: "resolved",
      record: { ...record, bid: 22_000_000, parent: mind.parent, method: "mutate", genomeHash: `0x${"cd".repeat(32)}`, description: null, evmAddress: null },
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Dossier
          timeline={run3}
          mind={{ ...mind, ensName: record.name }}
          reveal={40}
          jobIndex={40}
          ens={{ status: "done", result: resolved, at: new Date(0) }}
          onRetry={ignore}
          onSelect={ignore}
          onClose={ignore}
          onJump={ignore}
        />
      </MemoryRouter>,
    );
    expect(html).toContain(`https://hashscan.io/testnet/account/${mind.account}`);
    expect(html).toContain("m80.run-3.catallaxy.eth");
    expect(html).toContain("Read live through the Universal Resolver");
    expect(html).toContain(`>${mind.parent}<`);
    expect(html).toContain("Strategy");
  });
});
