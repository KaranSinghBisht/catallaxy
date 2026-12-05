import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import { compileTimeline } from "../timeline/compile";
import { loadPublished, loadUnnamed } from "../timeline/testing";
import type { JobTimeline, Timeline } from "../timeline/types";
import { EnsBlock } from "./DossierParts";
import { buildFeed } from "./feed";
import { MindFeed } from "./MindFeed";
import { mindsById, momentAt } from "./moment";

let run2: Timeline;
let unnamed: Timeline;
const ignore = (): void => undefined;
const load = async (name: string): Promise<Timeline> => compileTimeline(await loadPublished(name));

beforeAll(async () => {
  [run2, unnamed] = await Promise.all([load("run-2"), loadUnnamed("run-3").then(compileTimeline)]);
});

/** The feed as drawn once a job's bankrupt have left and its newborn arrived. */
function feedAfter(timeline: Timeline, job: JobTimeline): string {
  const moment = momentAt(timeline, job.phases.end - 0.05);
  return renderToStaticMarkup(
    <MindFeed
      entries={buildFeed(timeline.jobs, moment)}
      minds={mindsById(timeline)}
      network="testnet"
      selected={null}
      collapsed={false}
      onToggle={ignore}
      onSelect={ignore}
    />,
  );
}

const withBirthsAndDeaths = (timeline: Timeline): JobTimeline => timeline.jobs.find((job) => job.births.length > 0 && job.deaths.length > 0)!;

describe("ENS names in the feed", () => {
  it("names each newborn of a named run, and says a bankrupt mind's record now reads bankrupt", () => {
    const job = withBirthsAndDeaths(run2);
    const minds = mindsById(run2);
    const html = feedAfter(run2, job);
    for (const birth of job.births) {
      const name = minds.get(birth.mind)?.ensName;
      expect(name, `${birth.mind} has a name`).toMatch(/\.run-2\.catallaxy\.eth$/);
      expect(html).toContain(` · named <button type="button" class="hud-feed__ens">${name}</button>`);
    }
    expect(html).toContain("goes bankrupt · its ENS record now reads bankrupt");
  });

  it("adds nothing for a run played without names", () => {
    const html = feedAfter(unnamed, withBirthsAndDeaths(unnamed));
    expect(html).not.toContain("named");
    expect(html).not.toContain("ENS record");
  });
});

describe("a dossier for a mind without a name", () => {
  const state = { status: "none" } as const;
  const render = (namedRun: string | null): string =>
    renderToStaticMarkup(
      <MemoryRouter>
        <EnsBlock name={null} state={state} onRetry={ignore} namedRun={namedRun} />
      </MemoryRouter>,
    );

  it("points to the latest named run's office", () => {
    const html = render("run-2");
    expect(html).toContain("Not named on ENS: this run was played without names.");
    expect(html).toMatch(/<a href="\/run-2\/office"[^>]*>run-2’s minds are\.<\/a>/);
  });

  it("says only that when no run is named", () => {
    expect(render(null)).not.toContain("<a");
  });
});
