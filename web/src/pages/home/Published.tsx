import { dataBase } from "../../data/loadRun";
import { displayOrder } from "../../data/runOrder";
import type { IndexEntry } from "../../data/schemas";
import { loadScores, NO_SCORES, type RunScores } from "../../data/scores";
import { useAsync } from "../../hooks/useAsync";
import { RunBoard } from "./RunBoard";

const NONE: ReadonlyMap<string, RunScores> = new Map();

/** The board of every published run. It is drawn at once; each run's held-out means are filled in when its files have been read. */
export function Published({ entries }: { readonly entries: readonly IndexEntry[] }) {
  const ordered = displayOrder(entries);
  const key = `scores:${ordered.map((entry) => entry.name).join(",")}`;
  const loaded = useAsync(key, async () => {
    const all = await Promise.all(ordered.map((entry) => loadScores(entry, { base: dataBase() })));
    return new Map(ordered.map((entry, index) => [entry.name, all[index] ?? NO_SCORES] as const));
  });
  return <RunBoard entries={ordered} scores={loaded.status === "ready" ? loaded.value : NONE} />;
}
