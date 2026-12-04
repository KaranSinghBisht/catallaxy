import { Link } from "react-router-dom";
import type { TrainingScore } from "../../data/results";
import { formatScore, PASS_BP } from "../../lib/format";

/** One bar per training job, in order. Void jobs have an outlined bar. */

const H = 180;
const PAD = { left: 36, right: 8, top: 10, bottom: 26 };
const BAR = 18;
const GAP = 6;

export function TrainingChart({ scores, run }: { readonly scores: readonly TrainingScore[]; readonly run: string }) {
  const width = PAD.left + PAD.right + scores.length * (BAR + GAP);
  const plot = H - PAD.top - PAD.bottom;
  const yOf = (bp: number): number => PAD.top + (1 - bp / 10_000) * plot;
  return (
    <figure className="chart">
      <div className="scroll-x" role="region" aria-label="Score of each training job, scrolls sideways" tabIndex={0}>
        <svg width={Math.max(width, 240)} height={H} viewBox={`0 0 ${Math.max(width, 240)} ${H}`} role="img" aria-label={`Scores of ${scores.length} training jobs; a table follows`}>
          {[0, 5_000, 10_000].map((bp) => (
            <g key={bp}>
              <line x1={PAD.left} x2={width - PAD.right} y1={yOf(bp)} y2={yOf(bp)} className="chart__grid" />
              <text x={PAD.left - 6} y={yOf(bp) + 4} textAnchor="end" className="chart__label">
                {formatScore(bp)}
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={width - PAD.right} y1={yOf(PASS_BP)} y2={yOf(PASS_BP)} className="chart__pass" />
          {scores.map((score, index) => {
            const x = PAD.left + GAP / 2 + index * (BAR + GAP);
            const y = yOf(score.scoreBp);
            return (
              <g key={score.jobId}>
                <Link to={`/${run}/floor/${encodeURIComponent(score.jobId)}`} aria-label={`Job ${score.number}, score ${formatScore(score.scoreBp)}${score.void ? ", void" : ""}`}>
                  <rect x={x} y={y} width={BAR} height={Math.max(2, H - PAD.bottom - y)} className={score.void ? "chart__bar chart__bar--void" : "chart__bar"} />
                </Link>
                {scores.length <= 40 || index % 5 === 4 ? (
                  <text x={x + BAR / 2} y={H - 8} textAnchor="middle" className="chart__label">
                    {score.number}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="muted">Score by training job number. The dashed line is 0.60, the pass mark. Outlined bars are void jobs.</figcaption>
    </figure>
  );
}
