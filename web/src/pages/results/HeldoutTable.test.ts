import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { heldoutRows } from "../../data/results";
import { heldoutSummarySchema } from "../../data/schemas";
import { HeldoutTable } from "./HeldoutTable";

it.each([["scripted", "single"], ["scripted", "economy"], ["claude", "single"], [undefined, undefined]])(
  "labels a held-out row from its own model (%s, %s)", (model, agent) => {
    const summary = heldoutSummarySchema.parse({
      model, agent, run: "r", label: "baseline", afterTrainingJobs: 0, jobs: 1, completePasses: 1, meanOfPasses: 1, lowestPass: 1, highestPass: 1,
    });
    expect(summary.agent).toBe(agent);
    const html = renderToStaticMarkup(createElement(HeldoutTable, { rows: heldoutRows([summary]) }));
    expect(html.includes("scripted: a pipeline test, not a result")).toBe(model === "scripted");
  },
);
