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
    const hero = html.slice(html.indexOf('class="card hero'), html.indexOf("<ul"));
    expect(hero).toContain('href="/run-3/office"');
    expect(hero).toContain("Enter the office");
    expect(hero.replace(/<[^>]+>/g, "")).toContain("151 minds lived through 63 client jobs; 127 went bankrupt.");
    expect(html.match(/class="card hero/g)).toHaveLength(1);
  });

  it("gives every run a way to its office, records and results", () => {
    const html = render([entry("run-1"), entry("sample-3", { model: "scripted" })]);
    for (const name of ["run-1", "sample-3"]) for (const page of ["office", "floor", "results"]) expect(html).toContain(`href="/${name}/${page}"`);
    expect(html).toContain("baseline · final · gen0");
  });

  it("has no hero when only scripted pipeline tests are published", () => {
    expect(render([entry("sample-3", { model: "scripted" })])).not.toContain("Enter the office");
    expect(render([entry("run-9", { jobsRun: 0 })])).not.toContain("Enter the office");
  });
});
