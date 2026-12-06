import { Link } from "react-router-dom";
import { ExternalLink } from "../components/common";
import { accountUrl } from "../lib/format";
import { ensAppUrl } from "../names/ens";
import type { NameResult } from "../names/resolveName";
import type { NamedTotals } from "./totals";

const whole = new Intl.NumberFormat("en-US");

/** The label before the first dot: a mind's ID. */
const labelOf = (name: string): string => name.split(".")[0] ?? name;

/** One mind's records, read from ENS while the page is open. */
function Card({ name, result }: { readonly name: string; readonly result: NameResult | null }) {
  if (result === null) {
    return (
      <div className="landing-name" role="status">
        <p className="landing-name__name mono">{name}</p>
        <p className="landing-name__note">Reading its records from Sepolia&hellip;</p>
      </div>
    );
  }
  if (result.status !== "resolved") {
    const why = result.status === "not-found" ? "ENS has no records for this name." : result.reason;
    return (
      <div className="landing-name">
        <p className="landing-name__name mono">{name}</p>
        <p className="landing-name__note">Its records could not be read just now: {why}</p>
      </div>
    );
  }
  const { record } = result;
  return (
    <div className="landing-name">
      <p className="landing-name__name mono">{record.name}</p>
      <dl>
        <div>
          <dt>Hedera account</dt>
          <dd className="mono">
            <ExternalLink href={accountUrl(record.network, record.account)}>{record.account}</ExternalLink>
          </dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd className="mono">{record.role}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd className={`mono landing-name__status landing-name__status--${record.status}`}>{record.status}</dd>
        </div>
        <div>
          <dt>Parent</dt>
          <dd className="mono">{record.parent === null ? "none: a founder" : labelOf(record.parent)}</dd>
        </div>
      </dl>
      <p className="landing-name__note">
        Read from ENS on Sepolia when this page opened.{" "}
        <ExternalLink href={ensAppUrl(record.name)} site="the ENS app">
          Open it in the ENS app
        </ExternalLink>
      </p>
    </div>
  );
}

/**
 * The minds' names on ENS, with one resolved live. `name` is the mind the job above followed; without one
 * (no named run is published) the section is left out.
 */
export function Names({ totals, run, name, result }: { readonly totals: NamedTotals; readonly run: string; readonly name: string; readonly result: NameResult | null }) {
  return (
    <section id="names" className="landing-band" aria-labelledby="names-title" tabIndex={-1}>
      <div className="landing-band__inner landing-names">
        <div>
          <h2 className="landing-claim" id="names-title">Every mind has a name.</h2>
          <p className="landing-band__say">
            {whole.format(totals.minds)} minds across {totals.runs} runs are named under <span className="mono">{totals.root}</span> on ENSv2. A name carries the mind&rsquo;s Hedera
            account, its role, its parent and whether it is still alive, so the whole family tree resolves from ENS. Since run-2 each name is registered to the mind&rsquo;s own
            address.
          </p>
          <p className="landing-band__say">
            The card shows <span className="mono">{labelOf(name)}</span>, a mind from the job above, as ENS has it now.
          </p>
          <p className="landing-ways">
            <Link className="button" to={`/${run}/resolve?name=${encodeURIComponent(name)}`}>
              Resolve any name
            </Link>
            <Link className="button" to={`/${run}/tree`}>
              See the family tree
            </Link>
          </p>
        </div>
        <Card name={name} result={result} />
      </div>
    </section>
  );
}
