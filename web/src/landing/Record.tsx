import type { ReactNode } from "react";
import { ExternalLink } from "../components/common";
import { REPO_URL } from "./links";

/**
 * The runs, said plainly, then the board of every run (`children`). The paragraph says what the board's
 * three columns show; the figures themselves are on the board, read from each run's own files.
 */
export function Record({ children }: { readonly children: ReactNode }) {
  return (
    <section id="runs" className="landing-band" aria-labelledby="runs-title" tabIndex={-1}>
      <div className="landing-band__inner">
        <h2 className="landing-claim" id="runs-title">Every run, on the record.</h2>
        <p className="landing-band__say">
          Does the market make the desk better at its job? By the bid rule in the paper&rsquo;s text, no: in four runs the trained desk never beat its founders, and the records
          show why. By the rule in the paper&rsquo;s own code it finished above them for the first time, by a margin one run cannot tell from no change. One agent holding every
          tool still scores higher, mostly on jobs the desk never finishes.{" "}
          <ExternalLink href={`${REPO_URL}#results-so-far`} site="GitHub">
            The full results and their limits
          </ExternalLink>
        </p>
        <div className="landing-runs">{children}</div>
      </div>
    </section>
  );
}
