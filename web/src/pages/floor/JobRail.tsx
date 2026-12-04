import { Link } from "react-router-dom";
import type { JobFile } from "../../data/schemas";
import { formatScore, PASS_BP } from "../../lib/format";

/** The jobs in order, each with its score. On a narrow screen the rail scrolls sideways. */
export function JobRail({ run, jobs, selected }: { readonly run: string; readonly jobs: readonly JobFile[]; readonly selected: string | null }) {
  return (
    <nav className="rail" aria-label="Jobs in order">
      <ol>
        {jobs.map(({ job, record }) => {
          const here = record.jobId === selected;
          const passed = record.verdict.scoreBp >= PASS_BP;
          return (
            <li key={record.jobId}>
              <Link to={`/${run}/floor/${encodeURIComponent(record.jobId)}`} aria-current={here ? "page" : undefined} className={`rail__item${here ? " rail__item--here" : ""}`}>
                <span className="rail__no mono">{record.number}</span>
                <span className="rail__id mono">{record.jobId}</span>
                <span className="muted rail__family">{job.family}</span>
                <span className={`rail__score mono ${passed ? "gain" : "lossy"}`}>{formatScore(record.verdict.scoreBp)}</span>
                {record.void ? <span className="tag tag--bad">void</span> : null}
                {record.deaths.length > 0 ? <span className="tag">{record.deaths.length} died</span> : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
