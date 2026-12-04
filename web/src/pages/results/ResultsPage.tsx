import { Link } from "react-router-dom";
import { EmptyState, Notice, TableScroll } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { heldoutRows, isScripted, SCRIPTED_LABEL, trainingScores } from "../../data/results";
import { formatMean, formatScore, PASS_BP, plural } from "../../lib/format";
import { HeldoutTable } from "./HeldoutTable";
import { TrainingChart } from "./TrainingChart";

export function ResultsPage() {
  const { run } = useRun();
  const scores = trainingScores(run.jobs);
  const rows = heldoutRows(run.heldout);
  const mean = scores.length === 0 ? null : scores.reduce((sum, score) => sum + score.scoreBp, 0) / scores.length / 10_000;
  const passed = scores.filter((score) => score.scoreBp >= PASS_BP).length;
  const voided = scores.filter((score) => score.void).length;

  return (
    <>
      <div className="page__head">
        <h1>Results</h1>
        {isScripted(run) ? <Notice kind="scripted">{SCRIPTED_LABEL}</Notice> : null}
      </div>

      <section className="card" aria-labelledby="train-heading">
        <h2 id="train-heading">Training jobs</h2>
        {scores.length === 0 ? (
          <p className="muted">No training job has been published yet.</p>
        ) : (
          <>
            <dl className="facts">
              <div>
                <dt>Jobs</dt>
                <dd className="mono">{scores.length}</dd>
              </div>
              <div>
                <dt>Mean score</dt>
                <dd className="mono">{mean === null ? "n/a" : formatMean(mean)}</dd>
              </div>
              <div>
                <dt>Passed (0.60 or more)</dt>
                <dd className="mono">{passed}</dd>
              </div>
              <div>
                <dt>Void</dt>
                <dd className="mono">{voided}</dd>
              </div>
            </dl>
            <TrainingChart scores={scores} run={run.name} />
            <details>
              <summary>The same scores as a table</summary>
              <TableScroll label="Score of each training job">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Job</th>
                      <th scope="col">Family</th>
                      <th scope="col" className="num">
                        Score
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {scores.map((score) => (
                      <tr key={score.jobId}>
                        <th scope="row">
                          <Link to={`/${run.name}/floor/${encodeURIComponent(score.jobId)}`} className="mono">
                            {score.number} {score.jobId}
                          </Link>
                          {score.void ? <span className="tag tag--bad"> void</span> : null}
                        </th>
                        <td>{score.family}</td>
                        <td className="num">{formatScore(score.scoreBp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </details>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="heldout-heading">
        <h2 id="heldout-heading">Held-out jobs</h2>
        <p className="muted">
          Jobs the minds never trained on, played with everything frozen: nobody is paid, born or removed. Each figure is the mean score of complete passes; the bar spans the lowest to the
          highest pass. With few jobs one job moves the mean a lot, so a gap smaller than the range is not evidence of learning.
        </p>
        {rows.length === 0 ? <EmptyState>No held-out pass has been published for this run yet.</EmptyState> : <HeldoutTable rows={rows} />}
        {run.summary === null ? null : (
          <p className="muted">
            Latest training summary: {plural(run.summary.jobsRunInAll, "job")} in all, {run.summary.minds} minds alive, {run.summary.dead} bankrupt.
          </p>
        )}
      </section>
    </>
  );
}
