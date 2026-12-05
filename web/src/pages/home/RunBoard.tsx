import { Link } from "react-router-dom";
import { TableScroll } from "../../components/common";
import { bidRule } from "../../data/bids";
import { SCRIPTED_LABEL } from "../../data/results";
import { NO_SCORES, type RunScores } from "../../data/scores";
import type { IndexEntry } from "../../data/schemas";

/** Every published run on one board: who lived, and how the desk scored on jobs it never trained on. */

type Tone = "plain" | "up" | "down";

/** A held-out mean with its length drawn under it. */
function Meter({ value, tone = "plain" }: { readonly value: number | null; readonly tone?: Tone }) {
  if (value === null) return <span className="muted">&ndash;</span>;
  const width = `${Math.min(100, Math.max(0, value * 100)).toFixed(1)}%`;
  return (
    <span className={`meter${tone === "plain" ? "" : ` meter--${tone}`}`}>
      <span className="meter__value">{value.toFixed(3)}</span>
      <span className="meter__track" aria-hidden="true">
        <span className="meter__fill" style={{ width }} />
      </span>
    </span>
  );
}

const trainedTone = ({ founders, trained }: RunScores): Tone => (founders === null || trained === null || trained === founders ? "plain" : trained > founders ? "up" : "down");

/** Which rule the run's minds bid by, when its replay has said. */
function Bids({ entry }: { readonly entry: IndexEntry }) {
  if (entry.bidScheme === undefined) return <span className="muted">&ndash;</span>;
  const rule = bidRule(entry.bidScheme);
  return (
    <span className="board__bids" title={`${rule.does} From ${rule.source}.`}>
      <span>{rule.name}</span> <small className="muted">{rule.source}</small>
    </span>
  );
}

function Row({ entry, scores }: { readonly entry: IndexEntry; readonly scores: RunScores }) {
  const scripted = entry.model === "scripted";
  return (
    <tr>
      <th scope="row">
        <Link className="board__run" to={`/${entry.name}/office`}>
          {entry.name}
        </Link>{" "}
        {scripted ? (
          <span className="tag tag--win" title={SCRIPTED_LABEL}>
            scripted pipeline test
          </span>
        ) : null}
        {entry.network === "mainnet" ? <span className="tag tag--good">mainnet</span> : null}
      </th>
      <td className="num">{entry.jobsRun}</td>
      <td className="num">{entry.minds}</td>
      <td className="num">{entry.dead}</td>
      <td>
        <Meter value={scores.founders} />
      </td>
      <td>
        <Meter value={scores.trained} tone={trainedTone(scores)} />
      </td>
      <td>
        <Meter value={scores.single} />
      </td>
      <td>
        <Bids entry={entry} />
      </td>
      <td>{entry.ens === undefined ? <span className="muted">&ndash;</span> : <span className="tag tag--good">named on ENS</span>}</td>
      <td>
        <span className="board__ways">
          <Link to={`/${entry.name}/office`}>Office</Link>
          <Link to={`/${entry.name}/floor`}>Records</Link>
          <Link to={`/${entry.name}/results`}>Results</Link>
        </span>
      </td>
    </tr>
  );
}

export function RunBoard({ entries, scores }: { readonly entries: readonly IndexEntry[]; readonly scores: ReadonlyMap<string, RunScores> }) {
  return (
    <section className="card card--flush" aria-labelledby="board-title">
      <div className="card__head">
        <h2 id="board-title">Runs</h2>
        <p>Held-out columns are mean scores, 0 to 1, on jobs the desk never trained on. The bid rule is read from each run&rsquo;s founding message.</p>
      </div>
      <TableScroll label="Published runs">
        <table className="board">
          <thead>
            <tr>
              <th scope="col">Run</th>
              <th scope="col" className="num">
                Training jobs
              </th>
              <th scope="col" className="num">
                Minds alive
              </th>
              <th scope="col" className="num">
                Bankrupt
              </th>
              <th scope="col">Founders</th>
              <th scope="col">Trained desk</th>
              <th scope="col">One agent, every tool</th>
              <th scope="col">Bid rule</th>
              <th scope="col">Names</th>
              <th scope="col">
                <span className="visually-hidden">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <Row key={entry.name} entry={entry} scores={scores.get(entry.name) ?? NO_SCORES} />
            ))}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
}
