import { createContext, useContext, useMemo, type ReactNode } from "react";
import { mindViews, type MindView } from "../data/minds";
import type { RunData } from "../data/loadRun";

/** The loaded run and the things every page derives from it. */

export interface RunContextValue {
  readonly run: RunData;
  readonly minds: readonly MindView[];
  /** A mind's role from its ID, or null if the run does not know the mind. */
  readonly roleOf: (id: string) => string | null;
}

const RunContext = createContext<RunContextValue | null>(null);

export function RunProvider({ run, children }: { readonly run: RunData; readonly children: ReactNode }) {
  const value = useMemo<RunContextValue>(() => {
    const minds = mindViews(run);
    const roles = new Map(minds.map((view) => [view.mind.id, view.mind.role]));
    return { run, minds, roleOf: (id) => roles.get(id) ?? null };
  }, [run]);
  return <RunContext.Provider value={value}>{children}</RunContext.Provider>;
}

export function useRun(): RunContextValue {
  const value = useContext(RunContext);
  if (value === null) throw new Error("useRun is used outside a run page");
  return value;
}
