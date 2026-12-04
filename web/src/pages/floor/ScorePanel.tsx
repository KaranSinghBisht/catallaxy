import { z } from "zod";
import { Amount } from "../../components/common";
import type { Evidence, JobRecord } from "../../data/schemas";
import { formatScore, PASS_BP, prettyText } from "../../lib/format";
import { allocationSchema, AllocationView } from "./AllocationView";

/** The Reporter's memo and the checker's score. */

const memoSchema = z.object({
  decision: z.string(),
  findings: z.array(z.object({ code: z.string(), evidence: z.array(z.number()) })),
  venue: z.string().nullable(),
  tokens_out: z.string().nullable(),
  /** Only in memos that answer a question (family E); older traces have no such field. */
  answer_units: z.string().nullable().optional(),
  /** Only in memos that place cash (family C). */
  allocation: allocationSchema.nullable().optional(),
  text: z.string(),
});

/** A position review's verdict reads like a vetting decision: keep is good news, exit bad; reduce stays neutral. */
const DECISION_TAG: Readonly<Record<string, string>> = { approve: "tag tag--good", reject: "tag tag--bad", keep: "tag tag--good", exit: "tag tag--bad" };

export function MemoView({ evidence }: { readonly evidence: Evidence }) {
  const memo = memoSchema.safeParse(evidence.input);
  if (!memo.success) {
    return (
      <div>
        <h3>Memo (E{evidence.n})</h3>
        <pre className="text-block">{prettyText(evidence.input)}</pre>
      </div>
    );
  }
  const { decision, findings, venue, tokens_out: tokensOut, answer_units: answer, allocation, text } = memo.data;
  return (
    <div className="memo">
      <h3>Memo (E{evidence.n})</h3>
      <p>
        Decision: <span className={DECISION_TAG[decision] ?? "tag"}>{decision}</span>
        {answer === null || answer === undefined ? null : (
          <>
            {" "}
            Answer: <span className="mono">{answer}</span> token units.
          </>
        )}
        {venue === null ? null : (
          <>
            {" "}
            Traded on <span className="mono">{venue}</span>
            {tokensOut === null ? "" : `, ${tokensOut} token units received`}.
          </>
        )}
      </p>
      {allocation === null || allocation === undefined ? null : <AllocationView allocation={allocation} />}
      {findings.length === 0 ? (
        allocation === null || allocation === undefined ? <p className="muted">No broken conditions reported.</p> : null
      ) : (
        <ul className="memo__findings">
          {findings.map((finding) => (
            <li key={finding.code}>
              <span className="mono">{finding.code}</span>
              {finding.evidence.length === 0 ? "" : `, citing ${finding.evidence.map((n) => `E${n}`).join(", ")}`}
            </li>
          ))}
        </ul>
      )}
      <p className="memo__text">{text}</p>
    </div>
  );
}

export function ScorePanel({ record, memo }: { readonly record: JobRecord; readonly memo: Evidence | null }) {
  const { scoreBp, notes } = record.verdict;
  const passed = scoreBp >= PASS_BP;
  return (
    <section className="card" aria-labelledby="score-heading">
      <div className="card__head">
        <h2 id="score-heading">Score</h2>
        <span className={`tag ${passed ? "tag--good" : "tag--bad"}`}>{passed ? "pass (0.60 or more)" : "below 0.60"}</span>
      </div>
      <div className="score">
        <span className="score__figure mono">{formatScore(scoreBp)}</span>
        <span className="score__track" role="img" aria-label={`Score ${formatScore(scoreBp)} out of 1`}>
          <span style={{ width: `${scoreBp / 100}%` }} className={passed ? "" : "score__fill--low"} />
          <i style={{ left: `${PASS_BP / 100}%` }} />
        </span>
      </div>
      <p className="muted">
        Reward signal <Amount tinybars={record.signal} signed />, split over the winners on the path.
      </p>
      {notes.length === 0 ? null : (
        <div>
          <h3>Checker&rsquo;s notes</h3>
          <ul>
            {notes.map((note, index) => (
              <li key={`${note}-${index}`}>{note}</li>
            ))}
          </ul>
        </div>
      )}
      {memo === null ? <p className="muted">No memo was submitted.</p> : <MemoView evidence={memo} />}
    </section>
  );
}
