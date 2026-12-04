import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { RunProvider } from "../context/RunContext";
import { fixtureRun } from "../fixtures/economy";
import { applyPage, emptyLive } from "../mirror/live";
import indexHtml from "../../index.html?raw";
import { HomePage } from "./HomePage";
import { ReplayPage } from "./ReplayPage";
import { ResolvePage } from "./ResolvePage";
import { JobDetail } from "./floor/JobDetail";
import { LivePanel } from "./floor/LivePanel";

function render(page: ReactNode): string {
  return renderToStaticMarkup(<MemoryRouter><RunProvider run={fixtureRun}>{page}</RunProvider></MemoryRouter>);
}

it.each(["test", "train"] as const)("describes a %s bid in the published and live views", (mode) => {
  const file = fixtureRun.jobs[0];
  if (!file) throw new Error("missing fixture job");
  const job = render(<JobDetail file={{ ...file, record: { ...file.record, mode } }} />);
  const body = { v: 1, run: "r", t: "step", j: "t01", m: mode, s: 1, b: { m01: 11_000_000 }, w: "m01", p: "house", x: 11_000_000, h: "ab", f: false };
  const state = applyPage(emptyLive, "steps", { messages: [{ body, sequence: 1, timestamp: "1.0" }], undecodable: 0, complete: true }, "r");
  const live = render(<LivePanel feed={{ state, status: "live", error: null, checkedAt: null }} publishedIds={new Set()} />);
  for (const html of [job, live]) {
    const text = html.replace(/<[^>]+>/g, "");
    if (mode === "test") {
      expect(text).toContain("m01 powers bids 0.11 HBAR and acts once. Nothing is paid because held-out jobs are frozen.");
      expect(text).not.toContain(" pays ");
    } else {
      expect(text).toContain("m01 powers pays 0.11 HBAR to the house (first step), then acts once.");
    }
  }
});

it("describes settlement, replay and registry availability", () => {
  const settlement = "Each job's net payments are settled as Hedera transfers.";
  expect(indexHtml).toContain(settlement);
  expect(render(<HomePage />)).toContain(settlement.replace("'", "&#x27;"));
  expect(render(<ReplayPage />)).toContain("payments and balances from public records");
  expect(render(<ResolvePage />)).toContain("Once the ENS registry is connected");
});
