import { Link } from "react-router-dom";
import { EmptyState, Notice } from "../components/common";
import { Shell } from "../components/Shell";
import { dataBase, loadIndex } from "../data/loadRun";
import { displayOrder } from "../data/runOrder";
import type { IndexEntry } from "../data/schemas";
import { useAsync } from "../hooks/useAsync";
import { SCRIPTED_LABEL } from "../data/results";
import { plural } from "../lib/format";

function RunCard({ entry }: { readonly entry: IndexEntry }) {
  return (
    <li className="card rise">
      <div className="card__head">
        <h2>
          <Link to={`/${entry.name}/office`}>{entry.name}</Link>
        </h2>
        <span className="run-card__tags">
          {entry.ens === undefined ? null : <span className="tag tag--good">named on ENS</span>}
          <span className="tag">{entry.network}</span>
        </span>
      </div>
      {entry.model === "scripted" ? <Notice kind="scripted">{SCRIPTED_LABEL}</Notice> : null}
      <dl className="facts">
        <div>
          <dt>Training jobs</dt>
          <dd className="mono">{entry.jobsRun}</dd>
        </div>
        <div>
          <dt>Minds</dt>
          <dd className="mono">
            {entry.minds} alive, {entry.dead} bankrupt
          </dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd className="mono">{entry.model ?? "not recorded yet"}</dd>
        </div>
        <div>
          <dt>Held-out tests</dt>
          <dd className="mono">{entry.heldout.length === 0 ? "none yet" : entry.heldout.join(" · ")}</dd>
        </div>
      </dl>
      <p className="run-card__ways">
        <Link to={`/${entry.name}/office`}>Office</Link>
        <Link to={`/${entry.name}/floor`}>Records</Link>
        <Link to={`/${entry.name}/results`}>Results</Link>
      </p>
    </li>
  );
}

/** The way in for a first visit: the latest run the model played, opened in the office. */
function Featured({ entry, named }: { readonly entry: IndexEntry; readonly named: IndexEntry | undefined }) {
  return (
    <section className="card hero rise" aria-labelledby="hero-title">
      <div className="hero__text">
        <p className="hero__eyebrow">
          {entry.name} &middot; Hedera {entry.network}
        </p>
        <h2 id="hero-title">Watch the desk at work</h2>
        <p>
          Step onto the floor as the desk&rsquo;s CFO. {plural(entry.minds + entry.dead, "mind")} lived through {plural(entry.jobsRun, "client job")}; {entry.dead} went
          bankrupt. Watch every mind decide, bid and act; each job&rsquo;s payments are a Hedera transfer you can open on HashScan.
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

/** The hero for the latest run the model played (none for scripted pipeline tests), then every run's card. */
export function Runs({ entries }: { readonly entries: readonly IndexEntry[] }) {
  const played = entries.filter((entry) => entry.model !== "scripted" && entry.jobsRun > 0);
  const featured = played[0];
  // The featured run if its minds are named on ENS, else the latest run whose minds are.
  const named = featured?.ens !== undefined ? featured : played.find((entry) => entry.ens !== undefined);
  return (
    <>
      {featured === undefined ? null : <Featured entry={featured} named={named} />}
      <ul className="run-list" aria-label="Published runs">
        {entries.map((entry) => (
          <RunCard key={entry.name} entry={entry} />
        ))}
      </ul>
    </>
  );
}

export function HomePage() {
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  return (
    <Shell run={null}>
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
      {index.status === "ready" && index.value.length > 0 ? <Runs entries={displayOrder(index.value)} /> : null}
    </Shell>
  );
}
