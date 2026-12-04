import { Link } from "react-router-dom";
import { ExternalLink, Notice } from "../../components/common";
import { coinTypeOf, ensAppUrl } from "../../names/ens";
import type { NameResult, ResolvedName } from "../../names/resolveName";
import { accountUrl, formatHbar } from "../../lib/format";

/** A link that resolves another name on this page. */
const Resolve = ({ name }: { readonly name: string }) => (
  <Link className="mono" to={`?name=${encodeURIComponent(name)}`}>
    {name}
  </Link>
);

function Fact({ term, children }: { readonly term: string; readonly children: React.ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function RecordFacts({ record, at }: { readonly record: ResolvedName; readonly at: Date }) {
  const alive = record.status === "alive";
  return (
    <div className="card">
      <dl className="facts">
        <Fact term="Name">
          <span className="mono">{record.name}</span> <ExternalLink href={ensAppUrl(record.name)} site="the ENS app">open in the ENS app</ExternalLink>
        </Fact>
        <Fact term="Status">{alive ? <span className="tag tag--good">alive</span> : <span className="tag tag--bad">bankrupt</span>}</Fact>
        <Fact term="Role">{record.role}</Fact>
        <Fact term={`Hedera ${record.network} account`}>
          <ExternalLink href={accountUrl(record.network, record.account)}>{record.account}</ExternalLink>
        </Fact>
        <Fact term={`Address record (coin type ${coinTypeOf(record.network).toString()})`}>
          {record.evmAddress === null ? <span className="muted">{alive ? "none" : "cleared: a bankrupt mind's account is deleted"}</span> : <span className="mono">{record.evmAddress}</span>}
        </Fact>
        <Fact term="Generation">
          {record.generation ?? <span className="muted">missing</span>} {record.method === null ? null : <span className="muted">({record.method})</span>}
        </Fact>
        <Fact term="Parent">{record.parent === null ? <span className="muted">none: a starting mind</span> : <Resolve name={record.parent} />}</Fact>
        <Fact term="Last bid">{record.bid === null ? <span className="muted">none yet</span> : formatHbar(record.bid)}</Fact>
        <Fact term="Strategy hash">{record.genomeHash === null ? <span className="muted">missing</span> : <span className="mono text-block">{record.genomeHash}</span>}</Fact>
        {record.description === null ? null : <Fact term="Description">{record.description}</Fact>}
      </dl>
      <p className="muted">
        Read live from ENS on Sepolia through the Universal Resolver at {at.toLocaleTimeString()}, the same records the ENS app shows.
      </p>
    </div>
  );
}

export function NameRecord({ result, at }: { readonly result: NameResult; readonly at: Date }) {
  if (result.status === "resolved") return <RecordFacts record={result.record} at={at} />;
  if (result.status === "unreachable") {
    return (
      <Notice kind="problem" title="ENS could not be reached">
        <p>{result.reason}</p>
        <p>This page reads Sepolia through a public endpoint. Try again in a moment.</p>
      </Notice>
    );
  }
  if (result.status === "not-a-mind") {
    return (
      <Notice kind="problem" title="Not a Catallaxy mind">
        <p>
          <span className="mono">{result.name}</span>: {result.reason}.
        </p>
      </Notice>
    );
  }
  return (
    <Notice title="No mind by that name">
      <p>
        <span className="mono">{result.name}</span> holds no mind record. Mind names look like <span className="mono">m01.&lt;run&gt;.catallaxy.eth</span>; a run&rsquo;s own name is the parent of its minds, not a mind.
      </p>
    </Notice>
  );
}
