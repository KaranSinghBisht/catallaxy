import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { EmptyState } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { useLiveFeed } from "../../hooks/useLiveFeed";
import { JobDetail } from "./JobDetail";
import { JobRail } from "./JobRail";
import { LivePanel } from "./LivePanel";

/** The records: jobs in order, and for the selected one every auction. Live mode adds jobs still in progress. */
export function FloorPage() {
  const { run } = useRun();
  const { jobId } = useParams();
  const [live, setLive] = useState(false);
  const feed = useLiveFeed(run, live);
  const publishedIds = useMemo(() => new Set(run.jobs.map((file) => file.record.jobId)), [run.jobs]);

  const last = run.jobs.at(-1);
  const selected = run.jobs.find((file) => file.record.jobId === jobId) ?? last ?? null;
  const missing = jobId !== undefined && !run.jobs.some((file) => file.record.jobId === jobId);

  return (
    <>
      <div className="page__head">
        <h1>Records</h1>
        <p className="lede">
          Every job in order. At each step the minds that woke bid; the highest bid wins, pays the mind that acted before it, and acts once. The score pays the minds on the path back.
        </p>
        <div className="toolbar">
          <button type="button" className="button" aria-pressed={live} onClick={() => setLive((value) => !value)}>
            {live ? "Stop following live" : "Follow live"}
          </button>
          <span className="muted">Live mode reads the run&rsquo;s topics on the Hedera {run.network} mirror node.</span>
        </div>
      </div>

      {live ? <LivePanel feed={feed} publishedIds={publishedIds} /> : null}

      {selected === null ? (
        <EmptyState>No job of this run has been published yet.</EmptyState>
      ) : (
        <div className="floor">
          <JobRail run={run.name} jobs={run.jobs} selected={selected.record.jobId} />
          <div className="floor__main">
            {missing ? <p className="empty">There is no job &ldquo;{jobId}&rdquo; in this run. Showing the latest instead.</p> : null}
            <JobDetail key={selected.record.jobId} file={selected} />
          </div>
        </div>
      )}
    </>
  );
}
