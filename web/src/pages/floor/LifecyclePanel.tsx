import { MindTag } from "../../components/common";
import { causeText, methodText } from "../../data/jobView";
import type { Birth, Death } from "../../data/schemas";
import { plural } from "../../lib/format";

/** What a job did to the population: deaths, then births with the strategy each newborn starts with. */

export function LifecyclePanel({ deaths, births }: { readonly deaths: readonly Death[]; readonly births: readonly Birth[] }) {
  if (deaths.length === 0 && births.length === 0) return null;
  return (
    <section className="card" aria-labelledby="lifecycle-heading">
      <h2 id="lifecycle-heading">Deaths and births</h2>
      {deaths.length === 0 ? null : (
        <div>
          <h3>{plural(deaths.length, "bankruptcy", "bankruptcies")}</h3>
          <ul>
            {deaths.map((death) => (
              <li key={death.mind}>
                <MindTag id={death.mind} /> was removed: {causeText(death.cause)}. Its account was deleted and its balance swept to the house.
              </li>
            ))}
          </ul>
        </div>
      )}
      {births.length === 0 ? null : (
        <div>
          <h3>{plural(births.length, "birth")}</h3>
          <ul className="births">
            {births.map(({ mind, reason }) => (
              <li key={mind.id}>
                <p>
                  <MindTag id={mind.id} role={mind.role} /> <span className="muted">generation {mind.generation}</span>, {methodText(mind.method)}
                  {mind.parent === null ? "" : <>
                    {" "}of <MindTag id={mind.parent} />
                  </>}
                  . Reason: {reason.replaceAll("_", " ")}.
                </p>
                <details>
                  <summary>Its strategy</summary>
                  <pre className="text-block">{mind.genome}</pre>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
