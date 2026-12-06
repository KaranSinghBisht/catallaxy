import { Link } from "react-router-dom";
import { ExternalLink } from "../components/common";
import { FILM_URL, PAPER_URL, REPO_URL } from "./links";

/** The same command the run's Replay page prints: a run played on job files kept apart names their folders. */
export const replayCommand = (run: string, jobDirs: readonly string[]): string => `npm run replay -- --run ${run}${jobDirs.map((dir) => ` --jobs ${dir}`).join("")}`;

/** The claim behind every number on the page, and the command that checks it. */
export function Replay({ run, jobDirs }: { readonly run: string | null; readonly jobDirs: readonly string[] }) {
  return (
    <section className="landing-band landing-band--close" aria-labelledby="replay-title">
      <div className="landing-band__inner landing-replay">
        <div>
          <h2 className="landing-claim" id="replay-title">You don&rsquo;t have to trust this page.</h2>
          <p className="landing-band__say">
            One command recomputes a whole run from Hedera&rsquo;s public data, with the engine&rsquo;s own code, and compares every payment and balance with the chain. It needs no
            keys and sends nothing.
          </p>
          <p className="landing-links">
            {run === null ? null : <Link to={`/${run}/replay`}>What a replay checks, and what it cannot</Link>}
            <ExternalLink href={REPO_URL} site="GitHub">
              The code on GitHub
            </ExternalLink>
            <ExternalLink href={FILM_URL} site="ETHGlobal">
              The three-minute film
            </ExternalLink>
            <ExternalLink href={PAPER_URL} site="arXiv">
              The paper
            </ExternalLink>
          </p>
        </div>
        <pre className="landing-replay__command" tabIndex={0}>
          <code>{`git clone ${REPO_URL}\ncd catallaxy && npm ci\n${replayCommand(run ?? "<name>", jobDirs)}`}</code>
        </pre>
      </div>
    </section>
  );
}
