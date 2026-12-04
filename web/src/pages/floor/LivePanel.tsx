import { MindTag, Notice } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { fromMessage, highestBid } from "../../data/stepView";
import type { LiveFeed } from "../../hooks/useLiveFeed";
import type { LiveJob } from "../../mirror/live";
import { formatScore } from "../../lib/format";
import { StepCard } from "./StepCard";

/**
 * Live mode: jobs the topics show that no published file has yet. A live job has bids, winners and
 * payments from the steps topic; the evidence and memo come with its trace file.
 */

const STATUS_TEXT: Record<LiveFeed["status"], string> = {
  off: "Live mode is off.",
  unavailable: "Live mode is not available for this run.",
  connecting: "Connecting to the mirror node…",
  live: "Following the topics on the mirror node.",
  "backing-off": "The mirror node did not answer. Waiting before the next try.",
};

function LiveJobView({ job }: { readonly job: LiveJob }) {
  const { roleOf } = useRun();
  const last = job.attempts.at(-1) ?? [];
  const views = last.map(fromMessage);
  const scale = highestBid(views);
  return (
    <article className="card" aria-label={`Live job ${job.id}`}>
      <div className="card__head">
        <h3>
          <span className="mono">{job.id}</span> {job.mode === "test" ? <span className="tag">held-out test</span> : null}
        </h3>
        {job.result === null ? <span className="tag tag--win">in progress</span> : <span className="tag">score {formatScore(job.result.s)}</span>}
      </div>
      {job.brief === null ? null : <p className="brief">{job.brief}</p>}
      {job.attempts.length > 1 ? <p className="muted">Replayed after a void attempt; the last attempt is shown.</p> : null}
      <ol className="steps">
        {views.map((view) => (
          <StepCard key={view.step} view={view} mode={job.mode} scale={scale} roleOf={(id) => roleOf(id)} evidence={null} />
        ))}
      </ol>
      {job.result === null ? null : (
        <p>
          {job.result.void ? "Void. " : ""}
          Result posted: score <span className="mono">{formatScore(job.result.s)}</span>, ended {job.result.e.replaceAll("_", " ")}.
        </p>
      )}
      {job.deaths.map((death) => (
        <p key={death.id}>
          <MindTag id={death.id} /> went bankrupt ({death.why === "job" ? "after the job" : "at rent"}).
        </p>
      ))}
      {job.births.map((birth) => (
        <p key={birth.id}>
          <MindTag id={birth.id} role={birth.r} /> was born, generation {birth.g}.
        </p>
      ))}
    </article>
  );
}

export function LivePanel({ feed, publishedIds }: { readonly feed: LiveFeed; readonly publishedIds: ReadonlySet<string> }) {
  const fresh = feed.state.order.map((id) => Object.hasOwn(feed.state.jobs, id) ? feed.state.jobs[id] : undefined).flatMap((job) => (job === undefined || publishedIds.has(job.id) ? [] : [job]));
  return (
    <section className="live" aria-labelledby="live-heading">
      <h2 id="live-heading">Live from the topics</h2>
      <p role="status" className="muted">
        {STATUS_TEXT[feed.status]}
        {feed.checkedAt === null ? "" : ` Last read ${feed.checkedAt.toLocaleTimeString()}.`}
      </p>
      {feed.error === null ? null : <Notice kind="problem">{feed.error}</Notice>}
      {feed.status === "live" && fresh.length === 0 ? <p className="empty">Every job on the topics is already in the published files below. New steps appear here as they arrive.</p> : null}
      {fresh.map((job) => (
        <LiveJobView key={job.id} job={job} />
      ))}
      {feed.state.ignored + feed.state.undecodable > 0 ? (
        <p className="muted">
          {feed.state.ignored + feed.state.undecodable} messages on the topics were not understood and are left out.
        </p>
      ) : null}
    </section>
  );
}
