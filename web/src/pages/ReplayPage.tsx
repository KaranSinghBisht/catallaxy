import { ExternalLink, Notice } from "../components/common";
import { useRun } from "../context/RunContext";
import { topicUrl } from "../lib/format";

/** How anyone can recompute a run. The command is not written yet and is marked as such. */
export function ReplayPage() {
  const { run } = useRun();
  const topics = run.deployment?.topics ?? null;
  return (
    <>
      <div className="page__head">
        <h1>Replay</h1>
        <p className="lede">Nothing on this site has to be taken on trust. A run can be recomputed from public records.</p>
      </div>

      <section className="card" aria-labelledby="replay-steps">
        <h2 id="replay-steps">What a replay does</h2>
        <ol className="steps-list">
          <li>Read the run&rsquo;s trace files: every job&rsquo;s steps, the saved tool results, the memo and the checker&rsquo;s notes. They are the files this site shows.</li>
          <li>
            Feed the recorded steps through the same auction, payment, reward and credit-check code. Ties between equal bids are decided by a hash of the job, the step and the mind, so the same
            winners come out.
          </li>
          <li>Compare the payments and balances that come out with the settlement transfers on the ledger, and the steps with the messages on the topics.</li>
          <li>Check each hidden rule against the commitment posted to the jobs topic before the job. The rule and its salt are revealed afterwards.</li>
        </ol>
      </section>

      <section className="card" aria-labelledby="replay-where">
        <h2 id="replay-where">Where the records are</h2>
        <dl className="facts">
          <div>
            <dt>Network</dt>
            <dd>Hedera {run.network}</dd>
          </div>
          {topics === null ? (
            <div>
              <dt>Topics</dt>
              <dd className="muted">not published with this run</dd>
            </div>
          ) : (
            (["jobs", "steps", "lineage"] as const).map((name) => (
              <div key={name}>
                <dt>{name} topic</dt>
                <dd className="mono">
                  <ExternalLink href={topicUrl(run.network, topics[name])}>{topics[name]}</ExternalLink>
                </dd>
              </div>
            ))
          )}
        </dl>
        <p>
          The topics are shared by every run, so each message carries a <code>run</code> field. A replay keeps only the messages whose <code>run</code> is <span className="mono">{run.name}</span>.
        </p>
      </section>

      <Notice kind="todo" title="To be completed: the replay command">
        <p>The command that recomputes a run is not written yet. When it is, it goes here:</p>
        <pre className="text-block">{`<replay command: to be completed>`}</pre>
      </Notice>
    </>
  );
}
