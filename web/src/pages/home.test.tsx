import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { displayOrder } from "../data/runOrder";
import type { IndexEntry } from "../data/schemas";
import { Runs } from "./HomePage";

const entry = (name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({ name, network: "testnet", model: "claude", jobsRun: 63, minds: 24, dead: 127, heldout: ["baseline", "final", "gen0"], ...over });

const render = (entries: readonly IndexEntry[]): string => renderToStaticMarkup(<MemoryRouter><Runs entries={displayOrder(entries)} /></MemoryRouter>);

describe("the home page's runs", () => {
  it("opens the latest run the model played in the office", () => {
    const html = render([entry("sample-3", { model: "scripted", jobsRun: 9, dead: 0, minds: 12 }), entry("run-2"), entry("run-3"), entry("pilot-4", { jobsRun: 3 })]);
    const hero = html.slice(html.indexOf('class="hero"'), html.indexOf("<table"));
    expect(hero).toContain('href="/run-3/office"');
    expect(hero).toContain("Enter the office");
    expect(hero.replace(/<[^>]+>/g, "")).toContain("151 minds lived through 63 client jobs; 127 went bankrupt.");
    expect(html.match(/class="hero"/g)).toHaveLength(1);
  });

  it("gives every run a way to its office, records and results", () => {
    const html = render([entry("run-1"), entry("sample-3", { model: "scripted" })]);
    for (const name of ["run-1", "sample-3"]) for (const page of ["office", "floor", "results"]) expect(html).toContain(`href="/${name}/${page}"`);
  });

  it("shows a run's held-out means on the board, and marks a trained desk that fell below its founders", () => {
    const scores = new Map([["run-3", { founders: 0.514, trained: 0.274, single: 0.667 }]]);
    const html = renderToStaticMarkup(<MemoryRouter><Runs entries={[entry("run-3"), entry("run-9")]} scores={scores} /></MemoryRouter>);
    for (const figure of ["0.514", "0.274", "0.667"]) expect(html).toContain(figure);
    expect(html.match(/meter--down/g)).toHaveLength(1);
    expect(html).not.toContain("meter--up");
  });

  it("says on the board which bid rule each run was played by, and leaves a run that has not said blank", () => {
    const html = render([entry("run-4", { bidScheme: "max_plus_eps" }), entry("run-5", { bidScheme: "fixed" }), entry("run-9")]);
    const rows = html.slice(html.indexOf("<tbody")).split("</tr>").map((row) => row.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " "));
    expect(rows.find((row) => row.includes("run-5"))).toContain("fixed the paper's released code");
    expect(rows.find((row) => row.includes("run-4"))).toContain("highest + ε the paper's text");
    expect(rows.find((row) => row.includes("run-9"))).not.toMatch(/paper/);
  });

  it("points to the run whose minds are named on ENS, when the featured run's are not", () => {
    const html = render([entry("run-3"), entry("run-2", { ens: "run-2.catallaxy.eth" }), entry("run-1", { ens: "run-1.catallaxy.eth" })]);
    const hero = html.slice(html.indexOf('class="hero"'), html.indexOf("<table"));
    expect(hero.replace(/<[^>]+>/g, "")).toContain("Every mind in run-2 has its own ENS name under run-2.catallaxy.eth, read live from Sepolia");
    expect(hero).toContain('href="/run-2/office"');
    expect(hero).toContain('href="/run-2/resolve"');
    expect(html.match(/named on ENS/g)).toHaveLength(2);
  });

  it("says so when the featured run's own minds are named", () => {
    const hero = render([entry("run-3", { ens: "run-3.catallaxy.eth" }), entry("run-2", { ens: "run-2.catallaxy.eth" })]);
    expect(hero.replace(/<[^>]+>/g, "")).toContain("Every mind in this run has its own ENS name under run-3.catallaxy.eth");
    expect(hero).toContain('href="/run-3/resolve"');
  });

  it("has no hero when only scripted pipeline tests are published", () => {
    expect(render([entry("sample-3", { model: "scripted" })])).not.toContain("Enter the office");
    expect(render([entry("run-9", { jobsRun: 0 })])).not.toContain("Enter the office");
  });
});
