import { EmptyState, MindTag } from "../../components/common";
import { useRun } from "../../context/RunContext";
import { layoutTree } from "../../data/tree";
import { FamilyTree } from "./FamilyTree";

export function TreePage() {
  const { run, minds } = useRun();
  const layout = layoutTree(minds);
  const withParent = minds.filter((view) => view.mind.parent !== null);
  return (
    <>
      <div className="page__head">
        <h1>Family tree</h1>
        <p className="lede">
          Starting minds are on the left. A child sits one column right of its parent: a mutation adds one general skill to a rich mind&rsquo;s strategy; an amendment rewrites a failed
          mind&rsquo;s strategy from its own record. Bankrupt minds stay in the tree.
        </p>
      </div>
      {minds.length === 0 ? (
        <EmptyState>This run has no minds yet.</EmptyState>
      ) : (
        <>
          <div className="card card--flush">
            <div className="scroll-x tree-scroll" role="region" aria-label="Family tree, scrolls sideways" tabIndex={0}>
              <FamilyTree layout={layout} run={run.name} />
            </div>
          </div>
          <section className="card" aria-labelledby="tree-list">
            <h2 id="tree-list">As a list</h2>
            {withParent.length === 0 ? (
              <p className="muted">Nobody has been born yet: every mind is a starting mind.</p>
            ) : (
              <ul>
                {withParent.map((view) => (
                  <li key={view.mind.id}>
                    <MindTag id={view.mind.id} role={view.mind.role} /> <span className="muted">({view.mind.method}, generation {view.mind.generation})</span> is a child of{" "}
                    {view.mind.parent === null ? null : <MindTag id={view.mind.parent} />}
                    {view.alive ? "" : "; bankrupt"}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
