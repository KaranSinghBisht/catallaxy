import { Link } from "react-router-dom";
import { EmptyState, Notice } from "../components/common";
import { Shell } from "../components/Shell";
import { dataBase, loadIndex } from "../data/loadRun";
import { displayOrder } from "../data/runOrder";
import type { IndexEntry } from "../data/schemas";
import { useAsync } from "../hooks/useAsync";
import { loadScores, NO_SCORES, type RunScores } from "../data/scores";
import { plural } from "../lib/format";
import { HomeStrip } from "./home/HomeStrip";
import { RunBoard } from "./home/RunBoard";

/** The way in for a first visit: the latest run the model played, opened in the office. */
function Featured({ entry, named }: { readonly entry: IndexEntry; readonly named: IndexEntry | undefined }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__text">
        <h2 id="hero-title">Watch the desk at work</h2>
        <p>
          The latest run is <span className="mono">{entry.name}</span>, on Hedera {entry.network}. {plural(entry.minds + entry.dead, "mind")} lived through{" "}
          {plural(entry.jobsRun, "client job")}; {entry.dead} went bankrupt. Watch every mind decide, bid and act; each job&rsquo;s payments are a Hedera transfer you can open on
          HashScan.
        </p>
      </div>
      <p className="hero__ways">
        <Link className="button button--primary" to={`/${entry.name}/office`}>
          Enter the office
        </Link>
        <Link className="button" to={`/${entry.name}/floor`}>
          Read the records
        </Link>
      </p>
      {named === undefined ? null : (
        <p className="hero__ens">
          {named === entry ? "Every mind in this run" : `Every mind in ${named.name}`} has its own ENS name under <span className="mono">{named.ens}</span>, read live from Sepolia:{" "}
          <Link to={`/${named.name}/office`}>{named === entry ? "open a mind in the office" : `open ${named.name}'s office`}</Link> or{" "}
          <Link to={`/${named.name}/resolve`}>resolve a name</Link>.
        </p>
      )}
    </section>
  );
}

const NONE: ReadonlyMap<string, RunScores> = new Map();

/** The hero for the latest run the model played (none for scripted pipeline tests), then the board of every run. */
export function Runs({ entries, scores = NONE }: { readonly entries: readonly IndexEntry[]; readonly scores?: ReadonlyMap<string, RunScores> }) {
  const played = entries.filter((entry) => entry.model !== "scripted" && entry.jobsRun > 0);
  const featured = played[0];
  // The featured run if its minds are named on ENS, else the latest run whose minds are.
  const named = featured?.ens !== undefined ? featured : played.find((entry) => entry.ens !== undefined);
  return (
    <>
      {featured === undefined ? null : <Featured entry={featured} named={named} />}
      <RunBoard entries={entries} scores={scores} />
    </>
  );
}

/** The published runs in display order, with each run's held-out means once its summaries have been read. */
function Published({ entries }: { readonly entries: readonly IndexEntry[] }) {
  const ordered = displayOrder(entries);
  const key = `scores:${ordered.map((entry) => entry.name).join(",")}`;
  const loaded = useAsync(key, async () => {
    const all = await Promise.all(ordered.map((entry) => loadScores(entry, { base: dataBase() })));
    return new Map(ordered.map((entry, index) => [entry.name, all[index] ?? NO_SCORES] as const));
  });
  return <Runs entries={ordered} scores={loaded.status === "ready" ? loaded.value : NONE} />;
}

export function HomePage() {
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  return (
    <Shell run={null} strip={index.status === "ready" ? <HomeStrip entries={index.value} /> : undefined}>
      <div className="page__head">
        <h1>An investment desk with no manager</h1>
        <p className="lede">
          Narrow agents, each with one tool, bid for every step of a job. The winner pays the agent that set it up, acts once, and is paid by the score. Agents that waste money go
          bankrupt; new ones are born from their records. Each job's net payments are settled as Hedera transfers.
        </p>
      </div>
      {index.status === "loading" ? <p role="status">Loading the published runs&hellip;</p> : null}
      {index.status === "error" ? (
        <Notice kind="problem" title="The list of runs could not be read">
          <p>{index.message}</p>
          <p>
            Publish a run with <code>npm run publish:traces -- --run &lt;name&gt;</code> and reload.
          </p>
        </Notice>
      ) : null}
      {index.status === "ready" && index.value.length === 0 ? <EmptyState>No run has been published yet.</EmptyState> : null}
      {index.status === "ready" && index.value.length > 0 ? <Published entries={index.value} /> : null}
    </Shell>
  );
}
