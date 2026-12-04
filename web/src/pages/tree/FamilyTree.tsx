import { Link } from "react-router-dom";
import type { TreeLayout } from "../../data/tree";

/** The family tree as SVG: one column per generation of descent, parent links as curves. */

const NODE_W = 168;
const NODE_H = 46;
const COL_GAP = 64;
const ROW_GAP = 14;
const MARGIN = 12;

const left = (depth: number): number => MARGIN + depth * (NODE_W + COL_GAP);
const top = (row: number): number => MARGIN + row * (NODE_H + ROW_GAP);

export function FamilyTree({ layout, run }: { readonly layout: TreeLayout; readonly run: string }) {
  const width = left(layout.depth) + NODE_W + MARGIN;
  const height = top(Math.max(0, layout.rows - 1)) + NODE_H + MARGIN;
  const byId = new Map(layout.nodes.map((node) => [node.view.mind.id, node]));
  return (
    <svg className="tree" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Family tree of the minds">
      {layout.edges.map((edge) => {
        const from = byId.get(edge.from);
        const to = byId.get(edge.to);
        if (from === undefined || to === undefined) return null;
        const x1 = left(from.depth) + NODE_W;
        const y1 = top(from.row) + NODE_H / 2;
        const x2 = left(to.depth);
        const y2 = top(to.row) + NODE_H / 2;
        const mid = (x1 + x2) / 2;
        return <path key={`${edge.from}-${edge.to}`} d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`} className="tree__edge" fill="none" />;
      })}
      {layout.nodes.map(({ view, depth, row }) => {
        const { mind } = view;
        const label = `${mind.id}, ${mind.role}, generation ${mind.generation}, ${view.alive ? "alive" : "bankrupt"}${mind.parent === null ? ", starting mind" : `, child of ${mind.parent}`}`;
        return (
          <Link key={mind.id} to={`/${run}/minds/${encodeURIComponent(mind.id)}`} aria-label={label}>
            <g className={`tree__node${view.alive ? "" : " tree__node--dead"}`} transform={`translate(${left(depth)},${top(row)})`}>
              <rect width={NODE_W} height={NODE_H} rx={8} />
              <text x={12} y={19} className="tree__id">
                {mind.id} {mind.role}
              </text>
              <text x={12} y={36} className="tree__meta">
                {view.alive ? "alive" : "bankrupt"} {"·"} gen {mind.generation}
                {mind.method === "seed" ? "" : ` · ${mind.method}`}
              </text>
            </g>
          </Link>
        );
      })}
    </svg>
  );
}
