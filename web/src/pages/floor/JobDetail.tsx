import { Notice } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { endText, evidenceForStep } from "../../data/jobView";
import type { JobFile } from "../../data/schemas";
import { fromRecord, highestBid } from "../../data/stepView";
import { plural } from "../../lib/format";
import { LifecyclePanel } from "./LifecyclePanel";
import { ScorePanel } from "./ScorePanel";
import { SettlementPanel } from "./SettlementPanel";
import { StepCard } from "./StepCard";

/** One published job, top to bottom: brief, the auction at every step, score and memo, settlement, deaths and births. */
export function JobDetail({ file }: { readonly file: JobFile }) {
  const { run, roleOf } = useRun();
  const { job, record } = file;
  const steps = record.steps.map(fromRecord);
  const scale = highestBid(steps);
  const memo = record.evidence.find((item) => item.final) ?? null;

  return (
    <article className="job" aria-labelledby="job-title">
      <header className="job__head">
        <h2 id="job-title">
          Job {record.number}: <span className="mono">{record.jobId}</span>
        </h2>
        <p className="muted">
          Family {job.family}. {endText(record.end)} after {plural(record.steps.length, "step")}.
        </p>
      </header>

      {record.void ? (
        <Notice kind="problem" title="This job is void">
          <p>
            A bankruptcy voided it, so the survivors&rsquo; wealth is as it was before the job.
            {record.replays > 0 ? ` It was replayed ${plural(record.replays, "time")}.` : ""} Any trade the desk made stays on the ledger.
          </p>
        </Notice>
      ) : null}

      <section className="card" aria-labelledby="brief-heading">
        <h3 id="brief-heading">The brief</h3>
        <p className="brief">{job.brief}</p>
      </section>

      <section aria-labelledby="steps-heading" className="stack">
        <h3 id="steps-heading">The auction, step by step</h3>
        {steps.length === 0 ? (
          <p className="empty">Nobody woke, so there was nothing to bid for.</p>
        ) : (
          <ol className="steps">
            {steps.map((view) => (
              <StepCard key={view.step} view={view} mode={record.mode} scale={scale} roleOf={roleOf} evidence={evidenceForStep(record.evidence, view.step)} network={run.network} />
            ))}
          </ol>
        )}
      </section>

      <ScorePanel record={record} memo={memo} />
      <SettlementPanel record={record} network={run.network} />
      <LifecyclePanel deaths={record.deaths} births={record.births} />
    </article>
  );
}
