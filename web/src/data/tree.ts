import type { MindView } from "./minds";

/** Layout for the family tree: columns by depth, rows by a walk down each family. */

export interface TreeNode {
  readonly view: MindView;
  readonly depth: number;
  readonly row: number;
}

export interface TreeEdge {
  readonly from: string;
  readonly to: string;
}

export interface TreeLayout {
  readonly nodes: readonly TreeNode[];
  readonly edges: readonly TreeEdge[];
  readonly depth: number;
  readonly rows: number;
}

/** A mind whose parent is not in the set is a root, so a broken link cannot hide a mind. */
export function layoutTree(views: readonly MindView[]): TreeLayout {
  const ids = new Set(views.map((view) => view.mind.id));
  const children = new Map<string, MindView[]>();
  const roots: MindView[] = [];
  for (const view of views) {
    const parent = view.mind.parent;
    if (parent === null || !ids.has(parent) || parent === view.mind.id) {
      roots.push(view);
    } else {
      children.set(parent, [...(children.get(parent) ?? []), view]);
    }
  }
  const nodes: TreeNode[] = [];
  const edges: TreeEdge[] = [];
  const placed = new Set<string>();
  let row = 0;
  const walk = (view: MindView, depth: number): void => {
    if (placed.has(view.mind.id)) return;
    placed.add(view.mind.id);
    nodes.push({ view, depth, row: row++ });
    for (const child of children.get(view.mind.id) ?? []) {
      edges.push({ from: view.mind.id, to: child.mind.id });
      walk(child, depth + 1);
    }
  };
  for (const root of roots) walk(root, 0);
  // A cycle of parents (not possible in a real run) would leave minds unplaced; show them as roots.
  for (const view of views) walk(view, 0);
  return { nodes, edges, depth: Math.max(0, ...nodes.map((node) => node.depth)), rows: row };
}
