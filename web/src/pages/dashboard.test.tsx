import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it } from "vitest";
import { RunProvider } from "../context/RunContext";
import { fixtureRun } from "../fixtures/economy";
import { applyPage, emptyLive } from "../mirror/live";
import indexHtml from "../../index.html?raw";
import { HomePage } from "./HomePage";
import { ReplayPage } from "./ReplayPage";
import { MindPage } from "./minds/MindPage";
import { ResolvePage } from "./resolve/ResolvePage";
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
  expect(render(<ReplayPage />)).toContain("npm run replay -- --run fixture</pre>");
  const resolve = render(<ResolvePage />);
  expect(resolve).toContain("Type one to read its account, role and status live from ENS (Sepolia).");
  expect(resolve).toContain("m02.spike06.catallaxy.eth");
  expect(resolve).toContain("this run was played without ENS");
});

it("names each mind under the run's ENS parent when the run was played with ENS", () => {
  const ens = { chain: "sepolia" as const, parent: "pilot.catallaxy.eth" };
  const run = { ...fixtureRun, deployment: { network: "testnet" as const, topics: { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" }, ens } };
  const id = fixtureRun.state.minds[0]?.id ?? "m01";
  const mindPage = renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/${run.name}/minds/${id}`]}>
      <RunProvider run={run}>
        <Routes>
          <Route path="/:run/minds/:mindId" element={<MindPage />} />
        </Routes>
      </RunProvider>
    </MemoryRouter>,
  );
  expect(mindPage).toContain(`${id}.pilot.catallaxy.eth`);
  expect(mindPage).toContain(`href="https://sepolia.app.ens.domains/${id}.pilot.catallaxy.eth"`);
  const resolve = renderToStaticMarkup(<MemoryRouter><RunProvider run={run}><ResolvePage /></RunProvider></MemoryRouter>);
  expect(resolve).toContain(`${id}.pilot.catallaxy.eth`);
  expect(resolve).not.toContain("this run was played without ENS");
});

it("shows a mind's ERC-8004 identity only for a run whose minds were given identities", () => {
  const deployment = { network: "testnet" as const, topics: { jobs: "0.0.1", steps: "0.0.2", lineage: "0.0.3" } };
  const id = fixtureRun.state.minds[0]?.id ?? "m01";
  const page = (run: typeof fixtureRun): string => renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/${run.name}/minds/${id}`]}>
      <RunProvider run={run}>
        <Routes>
          <Route path="/:run/minds/:mindId" element={<MindPage />} />
        </Routes>
      </RunProvider>
    </MemoryRouter>,
  );
  expect(page({ ...fixtureRun, deployment })).not.toContain("ERC-8004");
  const agent = { agentId: "301", owner: "0x88abff49b63934ac9814cf6daf300c4b1ff08de5", transfer: "0.0.5@1800000000.000000002", ensRecord: null };
  const identity = { registry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e", agents: { [id]: agent } };
  const shown = page({ ...fixtureRun, deployment: { ...deployment, identity } });
  expect(shown).toContain("ERC-8004 identity");
  expect(shown).toContain("agent 301");
});

it("names the job folders in the replay command when the run was played on kept ones", () => {
  const run = { ...fixtureRun, jobDirs: ["jobs/sample-3/train", "jobs/sample-3/heldout"] };
  const html = renderToStaticMarkup(<MemoryRouter><RunProvider run={run}><ReplayPage /></RunProvider></MemoryRouter>);
  expect(html).toContain("npm run replay -- --run fixture --jobs jobs/sample-3/train --jobs jobs/sample-3/heldout");
  expect(html).toContain("<code>jobs/sample-3/train</code> and <code>jobs/sample-3/heldout</code>");
});
