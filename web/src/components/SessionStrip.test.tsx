import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HeldoutSummary } from "../data/schemas";
import { fixtureRun } from "../fixtures/economy";
import { SessionStrip } from "./SessionStrip";

const heldout = (label: string, meanOfPasses: number): HeldoutSummary => ({
  run: fixtureRun.name,
  label,
  afterTrainingJobs: 0,
  jobs: 28,
  completePasses: 3,
  meanOfPasses,
  lowestPass: meanOfPasses,
  highestPass: meanOfPasses,
});

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("a run's strip of figures", () => {
  it("shows the three held-out means and marks a trained desk that fell below its founders", () => {
    const html = renderToStaticMarkup(<SessionStrip run={{ ...fixtureRun, heldout: [heldout("gen0", 0.514), heldout("final", 0.274), heldout("baseline", 0.667)] }} />);
    expect(text(html)).toContain("Founders, held-out 0.514");
    expect(text(html)).toContain("Trained desk, held-out 0.274 −0.240");
    expect(text(html)).toContain("One agent, every tool 0.667");
    expect(html).toContain('class="lossy"');
  });

  it("marks a gain, and leaves out tests the run does not have", () => {
    const html = renderToStaticMarkup(<SessionStrip run={{ ...fixtureRun, heldout: [heldout("gen0", 0.4), heldout("final", 0.45)] }} />);
    expect(text(html)).toContain("0.450 +0.050");
    expect(html).toContain('class="gain"');
    expect(text(html)).not.toContain("One agent");
  });

  it("names the bid rule the run was played by and where the rule comes from, when the replay has said", () => {
    const html = renderToStaticMarkup(<SessionStrip run={{ ...fixtureRun, bidScheme: "fixed" }} />);
    expect(text(html)).toContain("Bid rule fixed the paper's released code");
    expect(html).toContain("then the base bid like every other mind");
    expect(text(renderToStaticMarkup(<SessionStrip run={{ ...fixtureRun, bidScheme: "max_plus_eps" }} />))).toContain("Bid rule highest + ε the paper's text");
    expect(text(renderToStaticMarkup(<SessionStrip run={fixtureRun} />))).not.toContain("Bid rule");
  });
});
