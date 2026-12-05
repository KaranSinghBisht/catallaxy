import { Link, useParams } from "react-router-dom";
import { Amount, EmptyState, ExternalLink, MindTag, TableScroll } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { methodText } from "../../data/jobView";
import { childrenOf, currentWealth, wealthHistory, type MindView } from "../../data/minds";
import type { Deployment } from "../../data/schemas";
import { accountUrl, formatHbar, formatScore, transactionUrl } from "../../lib/format";
import { ensAppUrl, mindName } from "../../names/ens";
import { WealthChart } from "./WealthChart";

type Agent = NonNullable<Deployment["identity"]>["agents"][string];

/** The mind's entry in ERC-8004's Identity Registry, which `npm run identity` gives a run's living minds. */
function Identity({ agent }: { readonly agent: Agent | undefined }) {
  if (agent === undefined) return <span className="muted">none: only minds alive when the run ended get one</span>;
  return (
    <>
      <span className="mono">agent {agent.agentId}</span> in ERC-8004&rsquo;s Identity Registry on Hedera testnet, owned by this mind (
      <ExternalLink href={transactionUrl("testnet", agent.transfer)}>handed over</ExternalLink>
      {agent.ensRecord === null ? null : (
        <>
          {", "}
          <ExternalLink href={`https://sepolia.etherscan.io/tx/${agent.ensRecord}`} site="Etherscan">
            ENSIP-25 record on its name
          </ExternalLink>
        </>
      )}
      )
    </>
  );
}

function Relatives({ view, kids }: { readonly view: MindView; readonly kids: readonly MindView[] }) {
  return (
    <>
      <div>
        <dt>Parent</dt>
        <dd>{view.mind.parent === null ? <span className="muted">none: a starting mind</span> : <MindTag id={view.mind.parent} />}</dd>
      </div>
      <div>
        <dt>Children</dt>
        <dd>
          {kids.length === 0 ? (
            <span className="muted">none yet</span>
          ) : (
            <ul className="inline-list">
              {kids.map((child) => (
                <li key={child.mind.id}>
                  <MindTag id={child.mind.id} role={child.mind.role} />
                </li>
              ))}
            </ul>
          )}
        </dd>
      </div>
    </>
  );
}

export function MindPage() {
  const { run, minds } = useRun();
  const { mindId = "" } = useParams();
  const view = minds.find((item) => item.mind.id === mindId);
  if (view === undefined) {
    return (
      <EmptyState>
        <p>This run has no mind &ldquo;{mindId}&rdquo;.</p>
        <p>
          <Link to={`/${run.name}/minds`}>Back to the minds</Link>
        </p>
      </EmptyState>
    );
  }
  const { mind } = view;
  const history = wealthHistory(run.jobs, mind.id);
  const wealth = view.alive ? currentWealth(run, mind.id) : null;
  const account = view.account;
  const parent = run.deployment?.ens?.parent;
  const ensName = parent === undefined ? null : mindName(mind.id, parent);
  return (
    <>
      <div className="page__head">
        <h1>
          <span className="mono">{mind.id}</span> {mind.role}
        </h1>
        <p>
          <Link to={`/${run.name}/minds`}>All minds</Link>
        </p>
      </div>

      <section className="card" aria-labelledby="mind-facts">
        <h2 id="mind-facts">Record</h2>
        <dl className="facts">
          <div>
            <dt>Status</dt>
            <dd>
              {view.alive ? (
                <span className="tag tag--good">alive</span>
              ) : (
                <>
                  <span className="tag tag--bad">bankrupt</span> <span className="muted">its account was deleted</span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Generation</dt>
            <dd className="mono">
              {mind.generation} <span className="muted">({methodText(mind.method)})</span>
            </dd>
          </div>
          <div>
            <dt>Bid</dt>
            <dd>{mind.bid === null ? <span className="muted">none yet</span> : <Amount tinybars={mind.bid} />}</dd>
          </div>
          <div>
            <dt>Wealth now</dt>
            <dd>{wealth === null ? <span className="muted">{view.alive ? "not in the state file yet" : "n/a"}</span> : <Amount tinybars={wealth} />}</dd>
          </div>
          <Relatives view={view} kids={childrenOf(minds, mind.id)} />
          <div>
            <dt>Hedera account</dt>
            <dd className="mono">{account === null ? <span className="muted">not in this run&rsquo;s registry file</span> : <ExternalLink href={accountUrl(run.network, account)}>{account}</ExternalLink>}</dd>
          </div>
          {run.deployment?.identity === undefined ? null : (
            <div className="facts__wide">
              <dt>ERC-8004 identity</dt>
              <dd>
                <Identity agent={run.deployment.identity.agents[mind.id]} />
              </dd>
            </div>
          )}
          <div className="facts__wide">
            <dt>ENS name</dt>
            <dd>
              {ensName === null ? (
                <span className="muted">none: this run was played without ENS</span>
              ) : (
                <>
                  <Link className="mono" to={`/${run.name}/resolve?name=${encodeURIComponent(ensName)}`}>
                    {ensName}
                  </Link>{" "}
                  <ExternalLink href={ensAppUrl(ensName)} site="the ENS app">
                    ENS app
                  </ExternalLink>
                </>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className="card" aria-labelledby="mind-strategy">
        <h2 id="mind-strategy">Strategy</h2>
        <p className="muted">The trainable part of this mind&rsquo;s prompt, in full. It is fixed for the mind&rsquo;s life.</p>
        <pre className="text-block text-block--tall">{mind.genome}</pre>
      </section>

      <section className="card" aria-labelledby="mind-wealth">
        <h2 id="mind-wealth">Wealth after each job</h2>
        {history.length === 0 ? (
          <p className="muted">No job record includes this mind yet.</p>
        ) : (
          <>
            <WealthChart points={history} />
            <TableScroll label="Wealth after each job">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col" className="num">
                      Score
                    </th>
                    <th scope="col" className="num">
                      Change (HBAR)
                    </th>
                    <th scope="col" className="num">
                      Wealth (HBAR)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((point) => (
                    <tr key={point.number}>
                      <th scope="row">
                        <Link to={`/${run.name}/floor/${encodeURIComponent(point.jobId)}`} className="mono">
                          {point.number} {point.jobId}
                        </Link>
                        {point.void ? <span className="tag tag--bad"> void</span> : null}
                      </th>
                      <td className="num">{formatScore(point.scoreBp)}</td>
                      <td className={`num ${point.change === null ? "" : point.change > 0 ? "gain" : point.change < 0 ? "lossy" : ""}`}>{point.change === null ? "first" : formatHbar(point.change, { sign: true })}</td>
                      <td className="num">{formatHbar(point.wealth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </>
        )}
      </section>
    </>
  );
}
