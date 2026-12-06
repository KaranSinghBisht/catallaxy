import { Link } from "react-router-dom";
import { ExternalLink } from "../components/common";
import { formatHbar, formatScore, plural, shortTransaction, transactionUrl } from "../lib/format";
import { officeLink, type JobStory, type StoryStep } from "./story";

const who = (account: string): string => (account === "house" ? "the house" : account);

function StepRow({ step, network }: { readonly step: StoryStep; readonly network: string }) {
  return (
    <tr>
      <td className="mono">{step.step}</td>
      <td>{plural(step.bidders, "mind")} bid</td>
      <th scope="row">
        <span className="mono">{step.winner}</span>
        {step.does === null ? null : <span className="landing-job__does">{step.does}</span>}
        {step.transaction === null ? null : (
          <span className="landing-job__does">
            <ExternalLink href={transactionUrl(network, step.transaction)}>its transaction on HashScan</ExternalLink>
          </span>
        )}
      </th>
      <td className="mono">
        <span className="landing-job__money">{formatHbar(step.paid)} ℏ</span>
        <span className="landing-job__does">to {who(step.paidTo)}</span>
      </td>
    </tr>
  );
}

/** One published job from brief to settlement, exactly as its record has it. */
export function RealJob({ story, run, network }: { readonly story: JobStory; readonly run: string; readonly network: string }) {
  return (
    <section id="job" className="landing-band" aria-labelledby="job-title" tabIndex={-1}>
      <div className="landing-band__inner">
        <h2 className="landing-claim" id="job-title">One real job, start to finish.</h2>
        <p className="landing-band__say">
          This is job {story.number} of <span className="mono">{run}</span>, played on Hedera {network}. Nothing below is written for this page: it is read from the job&rsquo;s
          published record.
        </p>
        <div className="landing-job">
          <blockquote className="landing-job__brief">
            <p>{story.brief}</p>
            <footer>The client&rsquo;s brief</footer>
          </blockquote>
          <div className="landing-job__ledger" role="region" aria-label="The job's steps" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">Auction</th>
                  <th scope="col">Won by</th>
                  <th scope="col">Paid</th>
                </tr>
              </thead>
              <tbody>
                {story.steps.map((step) => (
                  <StepRow key={step.step} step={step} network={network} />
                ))}
              </tbody>
            </table>
          </div>
          <dl className="landing-job__end">
            <div>
              <dt>The checker&rsquo;s score</dt>
              <dd className="landing-job__score">{formatScore(story.scoreBp)}</dd>
              {story.finding === null ? null : <dd>{story.finding}</dd>}
            </div>
            <div>
              <dt>{story.settlement === null ? "What each mind earned" : "Settled in one Hedera transfer"}</dt>
              <dd className="mono">
                {story.earned.map((leg) => (
                  <span key={leg.account} className="landing-job__leg">
                    {who(leg.account)} {formatHbar(leg.amount, { sign: true })} ℏ
                  </span>
                ))}
              </dd>
              {story.settlement === null ? null : (
                <dd>
                  <ExternalLink href={transactionUrl(network, story.settlement)}>Transfer {shortTransaction(story.settlement)} on HashScan</ExternalLink>
                </dd>
              )}
            </div>
          </dl>
        </div>
        <p className="landing-ways">
          <Link className="button button--primary" to={officeLink(run, story.number)}>
            Replay this job in the office
          </Link>
          <Link className="button" to={`/${run}/floor/${story.id}`}>
            Read its full record
          </Link>
        </p>
      </div>
    </section>
  );
}
