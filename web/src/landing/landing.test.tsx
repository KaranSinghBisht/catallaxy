import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { jobFileSchema, type IndexEntry } from "../data/schemas";
import type { NameResult, ResolvedName } from "../names/resolveName";
import published from "../../public/data/run-3/train/037-t37.json?raw";
import { Hero } from "./Hero";
import { LandingPage } from "./LandingPage";
import { ARCHIVE_URL, FILM_URL, SECTIONS } from "./links";
import { Names } from "./Names";
import { RealJob } from "./RealJob";
import { Replay, replayCommand } from "./Replay";
import { storyOf } from "./story";

const entry = (name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({ name, network: "testnet", model: "claude", jobsRun: 63, minds: 24, dead: 127, heldout: [], ...over });

const render = (page: ReactNode): string => renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>);
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&rsquo;|’/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("the front page's hero", () => {
  const entries = [entry("run-5"), entry("run-3", { ens: "run-3.catallaxy.eth" }), entry("sample-3", { model: "scripted", jobsRun: 9 })];

  it("says what Catallaxy is and opens the office", () => {
    const html = render(<Hero entries={entries} office="/run-5/office" />);
    expect(text(html)).toContain("No manager. Just prices.");
    expect(text(html)).toContain("an investment desk on Hedera with nobody in charge");
    expect(html.match(/href="\/run-5\/office"/g)).toHaveLength(2);
    expect(html).toContain(`href="${FILM_URL}"`);
  });

  it("gives the economy's figures from the published runs, without the pipeline tests", () => {
    const figures = text(render(<Hero entries={entries} office="/run-5/office" />));
    for (const figure of ["302 minds born", "254 went bankrupt", "126 client jobs on Hedera testnet", "151 minds named on ENS"]) expect(figures).toContain(figure);
  });

  it("offers no office and no figures when the model has played no run", () => {
    const html = render(<Hero entries={[entry("sample-3", { model: "scripted" })]} office={null} />);
    expect(html).not.toContain("Enter the office");
    expect(html).not.toContain("minds born");
    expect(text(html)).toContain("No manager. Just prices.");
  });

  it("keeps the film silent and out of the way of a screen reader", () => {
    const html = render(<Hero entries={entries} office="/run-5/office" />);
    expect(html).toMatch(/<div class="landing-hero__film" aria-hidden="true"><video[^>]* muted=""[^>]* loop=""/);
    expect(html).not.toContain("autoplay");
  });
});

describe("the front page's real job", () => {
  const story = storyOf(jobFileSchema.parse(JSON.parse(published)));
  const html = render(<RealJob story={story} run="run-3" network="testnet" />);

  it("prints the brief, every step and the score from the record", () => {
    const words = text(html);
    expect(words).toContain("Swap 2 HBAR to DEMO (0.0.6248796) at the best price, with at most 0.5% slippage.");
    for (const row of ["10 minds bid m76 checks a token's admin keys 0.21 ℏ to the house", "12 minds bid m81 swaps on SaucerSwap", "0.22 ℏ to m81"]) expect(words).toContain(row);
    expect(words).toContain("1.00 received 10034994 against a best quote of 10034994");
    expect(words).toContain("m80 +0.53 ℏ");
  });

  it("links the swap and the settlement on HashScan, the replay in the office and the full record", () => {
    expect(html).toContain('href="https://hashscan.io/testnet/transaction/0.0.11719087-1796444408-477519132"');
    expect(html).toContain('href="https://hashscan.io/testnet/transaction/0.0.11719025-1796444421-411643888"');
    expect(html).toContain('href="/run-3/office?job=36&amp;play"');
    expect(html).toContain('href="/run-3/floor/t37"');
  });
});

describe("the front page's names", () => {
  const name = "m81.run-3.catallaxy.eth";
  const totals = { minds: 409, runs: 3, root: "catallaxy.eth" };
  const record: ResolvedName = {
    name,
    network: "testnet",
    account: "0.0.11739495",
    role: "swap",
    status: "bankrupt",
    serial: 81,
    generation: 3,
    bid: 22_000_000,
    parent: "m58.run-3.catallaxy.eth",
    method: "mutation",
    genomeHash: "0xabc",
    description: "",
    evmAddress: null,
  };
  const card = (result: NameResult | null): string => render(<Names totals={totals} run="run-3" name={name} result={result} />);

  it("counts the named minds and shows one mind's records as ENS returned them", () => {
    const html = card({ status: "resolved", record });
    const words = text(html);
    expect(words).toContain("409 minds across 3 runs are named under catallaxy.eth on ENSv2");
    for (const fact of ["Hedera account 0.0.11739495", "Role swap", "Status bankrupt", "Parent m58"]) expect(words).toContain(fact);
    expect(html).toContain('href="https://hashscan.io/testnet/account/0.0.11739495"');
    expect(html).toContain('href="/run-3/resolve?name=m81.run-3.catallaxy.eth"');
  });

  it("says it is still reading, and says why when Sepolia cannot be reached", () => {
    expect(text(card(null))).toContain("Reading its records from Sepolia");
    const failed = text(card({ status: "unreachable", name, reason: "Sepolia did not answer." }));
    expect(failed).toContain("Its records could not be read just now: Sepolia did not answer.");
    expect(failed).not.toContain("Status");
  });
});

describe("the front page's replay command", () => {
  it("names the job folders of a run that was played on files kept apart", () => {
    expect(replayCommand("run-1", [])).toBe("npm run replay -- --run run-1");
    expect(replayCommand("run-5", ["jobs/run-2/train", "jobs/run-2/heldout"])).toBe("npm run replay -- --run run-5 --jobs jobs/run-2/train --jobs jobs/run-2/heldout");
    const html = text(render(<Replay run="run-5" jobDirs={["jobs/run-2/train"]} />));
    expect(html).toContain("npm run replay -- --run run-5 --jobs jobs/run-2/train");
    expect(html).toContain("cd catallaxy && npm ci");
  });
});

describe("the front page before anything has been read", () => {
  const html = render(<LandingPage />);

  it("already tells the whole story: the headline, the mechanism, the desk and the replay", () => {
    const words = text(html);
    for (const claim of ["No manager. Just prices.", "It started as a paper.", "What the desk does on Hedera.", "Every run, on the record.", "You don't have to trust this page."]) {
      expect(words).toContain(claim);
    }
    expect(words).toContain("Each job's net payments are settled as Hedera transfers.");
    expect(html).toContain('href="/run-3/office"');
    expect(words).toContain("Loading the published runs");
  });

  it("gives every section the header points to a place to land", () => {
    for (const section of SECTIONS.filter((each) => each.id !== "job" && each.id !== "names")) expect(html).toContain(`id="${section.id}"`);
    expect(html).toContain('id="main"');
  });

  it("credits the film behind the headline", () => {
    expect(html).toContain(`href="${ARCHIVE_URL}"`);
    expect(text(html)).toContain("(about 1960, Prelinger Archives), in the public domain.");
  });
});
