import { EmptyState, ExternalLink, Notice } from "../components/common";
import { fetchJson } from "../data/fetchJson";
import { dataBase, loadIndex } from "../data/loadRun";
import { displayOrder } from "../data/runOrder";
import { jobFileSchema, manifestSchema, type IndexEntry } from "../data/schemas";
import { useAsync, type AsyncState } from "../hooks/useAsync";
import { mindName } from "../names/ens";
import { resolveName, type NameResult } from "../names/resolveName";
import { Published } from "../pages/home/Published";
import { Desk } from "./Desk";
import { Hero } from "./Hero";
import { Idea } from "./Idea";
import { ARCHIVE_URL } from "./links";
import { Names } from "./Names";
import { RealJob } from "./RealJob";
import { Record } from "./Record";
import { Replay } from "./Replay";
import { jobPath, leadOf, SHOWCASE, storyOf, type JobStory } from "./story";
import { namedTotals, played } from "./totals";
import { Views } from "./Views";
import "./landing.css";

/** The showcase job's record, or null when its run is not published here. */
function useStory(run: IndexEntry | undefined): AsyncState<JobStory | null> {
  return useAsync(`story:${run?.name ?? ""}`, async () => {
    if (run === undefined) return null;
    return storyOf(await fetchJson(`${dataBase()}/${run.name}/${jobPath(SHOWCASE.number, SHOWCASE.job)}`, jobFileSchema));
  });
}

/** The job folders a run was played on, for its replay command; none until its manifest has been read. */
function useJobDirs(run: string | null): readonly string[] {
  const manifest = useAsync(`manifest:${run ?? ""}`, async () => (run === null ? null : fetchJson(`${dataBase()}/${run}/manifest.json`, manifestSchema)));
  return manifest.status === "ready" ? (manifest.value?.jobs ?? []) : [];
}

/** The board of runs, or what is known about it so far. */
function Board({ index }: { readonly index: AsyncState<readonly IndexEntry[]> }) {
  if (index.status === "loading") return <p role="status">Loading the published runs&hellip;</p>;
  if (index.status === "error") {
    return (
      <Notice kind="problem" title="The list of runs could not be read">
        <p>{index.message}</p>
        <p>
          Publish a run with <code>npm run publish:traces -- --run &lt;name&gt;</code> and reload.
        </p>
      </Notice>
    );
  }
  return index.value.length === 0 ? <EmptyState>No run has been published yet.</EmptyState> : <Published entries={index.value} />;
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <p>An implementation of the paper &ldquo;Economy of Minds&rdquo; (NeurIPS 2026, arXiv 2606.02859) on Hedera: an investment desk with no manager.</p>
        <p>This page has no server, keeps no data and has no analytics. It reads the published trace files, the public Hedera mirror node and ENS on Sepolia.</p>
        <p>
          The film behind the headline is from{" "}
          <ExternalLink href={ARCHIVE_URL} site="the Internet Archive">
            &ldquo;The Big Board&rdquo;
          </ExternalLink>{" "}
          (about 1960, Prelinger Archives), in the public domain.
        </p>
      </div>
    </footer>
  );
}

/** The front page: what Catallaxy is, one real job, what the desk does, the minds' names, and every run. */
export function LandingPage() {
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  const entries = index.status === "ready" ? displayOrder(index.value) : [];
  const featured = entries.find(played) ?? null;
  const shown = entries.find((entry) => entry.name === SHOWCASE.run);
  const story = useStory(shown);
  const jobDirs = useJobDirs(featured?.name ?? null);

  const told = story.status === "ready" ? story.value : null;
  const lead = told === null ? null : leadOf(told);
  const name = shown?.ens !== undefined && lead !== null ? mindName(lead, shown.ens) : null;
  const resolved = useAsync(`name:${name ?? ""}`, async () => (name === null ? null : resolveName(name)));
  // A lookup that fails outright is shown as unreachable, like one the resolver reports itself.
  const result: NameResult | null =
    resolved.status === "ready" ? resolved.value : resolved.status === "error" && name !== null ? { status: "unreachable", name, reason: resolved.message } : null;

  // Until the list of runs is read, the way in is the showcase run; a site with no played run has none.
  const office = index.status === "ready" ? (featured === null ? null : `/${featured.name}/office`) : `/${SHOWCASE.run}/office`;
  const watch = shown?.name ?? featured?.name ?? null;

  return (
    <div className="landing">
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <main id="main" tabIndex={-1}>
        <Hero entries={entries} office={office} />
        <Idea />
        {told === null || shown === undefined ? null : <RealJob story={told} run={shown.name} network={shown.network} />}
        {story.status === "error" ? (
          <div className="landing-band__inner">
            <Notice kind="problem" title="The showcase job could not be read">
              <p>{story.message}</p>
            </Notice>
          </div>
        ) : null}
        <Desk />
        {name === null || shown === undefined ? null : (
          <Names totals={namedTotals(entries)} run={shown.name} name={name} result={result} />
        )}
        {watch === null ? null : <Views run={watch} />}
        <Record>
          <Board index={index} />
        </Record>
        <Replay run={featured?.name ?? null} jobDirs={jobDirs} />
      </main>
      <Footer />
    </div>
  );
}
