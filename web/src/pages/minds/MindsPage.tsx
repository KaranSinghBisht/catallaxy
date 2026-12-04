import { Link } from "react-router-dom";
import { Amount, EmptyState, TableScroll } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { currentWealth, rolePrices, type MindView, type RolePrice } from "../../data/minds";
import { formatHbar } from "../../lib/format";

/** The going price for each kind of work: for every role, its minds ranked by bid. */

function MindRow({ view, run, wealth }: { readonly view: MindView; readonly run: string; readonly wealth: number | null }) {
  const { mind } = view;
  return (
    <tr className={view.alive ? undefined : "row--dead"}>
      <th scope="row">
        <Link to={`/${run}/minds/${encodeURIComponent(mind.id)}`} className="mono">
          {mind.id}
        </Link>
      </th>
      <td className="num">{mind.bid === null ? <span className="muted">no bid yet</span> : formatHbar(mind.bid)}</td>
      <td className="num">{wealth === null ? <span className="muted">n/a</span> : formatHbar(wealth)}</td>
      <td className="num">{mind.generation}</td>
      <td>{view.alive ? <span className="tag tag--good">alive</span> : <span className="tag tag--bad">bankrupt</span>}</td>
      <td className="mono">{mind.parent ?? <span className="muted">starting mind</span>}</td>
    </tr>
  );
}

function RoleSection({ price, run, wealthOf }: { readonly price: RolePrice; readonly run: string; readonly wealthOf: (id: string) => number | null }) {
  const rows = [...price.alive, ...price.dead];
  return (
    <section className="card card--flush" aria-labelledby={`role-${price.role}`}>
      <div className="card__head role__head">
        <h2 id={`role-${price.role}`}>{price.role}</h2>
        <p className="muted">
          Going price: {price.goingPrice === null ? "no bid yet" : <Amount tinybars={price.goingPrice} />}
          {" · "}
          {price.alive.length} alive{price.dead.length > 0 ? `, ${price.dead.length} bankrupt` : ""}
        </p>
      </div>
      <TableScroll label={`Minds of the ${price.role} role`}>
        <table>
          <thead>
            <tr>
              <th scope="col">Mind</th>
              <th scope="col" className="num">
                Bid (HBAR)
              </th>
              <th scope="col" className="num">
                Wealth (HBAR)
              </th>
              <th scope="col" className="num">
                Gen
              </th>
              <th scope="col">Status</th>
              <th scope="col">Parent</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((view) => (
              <MindRow key={view.mind.id} view={view} run={run} wealth={view.alive ? wealthOf(view.mind.id) : null} />
            ))}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
}

export function MindsPage() {
  const { run, minds } = useRun();
  const prices = rolePrices(minds);
  const wealthOf = (id: string): number | null => currentWealth(run, id);
  return (
    <>
      <div className="page__head">
        <h1>Minds</h1>
        <p className="lede">
          A bid is what a mind pays to act next, fixed for life from its first wake-up. The highest living bid in a role is the going price for that kind of work. Wealth is each mind&rsquo;s account
          balance after the latest job.
        </p>
      </div>
      {prices.length === 0 ? <EmptyState>This run has no minds yet.</EmptyState> : prices.map((price) => <RoleSection key={price.role} price={price} run={run.name} wealthOf={wealthOf} />)}
    </>
  );
}
