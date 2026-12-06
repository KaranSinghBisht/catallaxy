import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { displayOrder } from "../../data/runOrder";
import type { IndexEntry } from "../../data/schemas";
import type { RunScores } from "../../data/scores";
import { RunBoard } from "./RunBoard";

const entry = (name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({ name, network: "testnet", model: "claude", jobsRun: 63, minds: 24, dead: 127, heldout: ["baseline", "final", "gen0"], ...over });

const render = (entries: readonly IndexEntry[], scores: ReadonlyMap<string, RunScores> = new Map()): string =>
  renderToStaticMarkup(<MemoryRouter><RunBoard entries={displayOrder(entries)} scores={scores} /></MemoryRouter>);

describe("the board of runs", () => {
  it("gives every run a way to its office, records and results", () => {
    const html = render([entry("run-1"), entry("sample-3", { model: "scripted" })]);
    for (const name of ["run-1", "sample-3"]) for (const page of ["office", "floor", "results"]) expect(html).toContain(`href="/${name}/${page}"`);
  });

  it("shows a run's held-out means, and marks a trained desk that fell below its founders", () => {
    const html = render([entry("run-3"), entry("run-9")], new Map([["run-3", { founders: 0.514, trained: 0.274, single: 0.667 }]]));
    for (const figure of ["0.514", "0.274", "0.667"]) expect(html).toContain(figure);
    expect(html.match(/meter--down/g)).toHaveLength(1);
    expect(html).not.toContain("meter--up");
  });

  it("says which bid rule each run was played by, and leaves a run that has not said blank", () => {
    const html = render([entry("run-4", { bidScheme: "max_plus_eps" }), entry("run-5", { bidScheme: "fixed" }), entry("run-9")]);
    const rows = html.slice(html.indexOf("<tbody")).split("</tr>").map((row) => row.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " "));
    expect(rows.find((row) => row.includes("run-5"))).toContain("fixed the paper's released code");
    expect(rows.find((row) => row.includes("run-4"))).toContain("highest + ε the paper's text");
    expect(rows.find((row) => row.includes("run-9"))).not.toMatch(/paper/);
  });

  it("marks the runs whose minds are named on ENS", () => {
    const html = render([entry("run-3"), entry("run-2", { ens: "run-2.catallaxy.eth" }), entry("run-1", { ens: "run-1.catallaxy.eth" })]);
    expect(html.match(/named on ENS/g)).toHaveLength(2);
  });
});
