import { useCallback, useEffect, useState } from "react";
import { resolveName, type NameResult } from "../../names/resolveName";

/**
 * A mind's ENS records, read live from Sepolia (../../names/resolveName.ts). Each name is looked up once per
 * page; a lookup that could not reach ENS is forgotten, so "Try again" asks again.
 */

export type EnsState =
  | { readonly status: "none" }
  | { readonly status: "loading"; readonly name: string }
  | { readonly status: "done"; readonly result: NameResult; readonly at: Date };

const lookups = new Map<string, Promise<NameResult>>();

function lookUp(name: string): Promise<NameResult> {
  const known = lookups.get(name);
  if (known !== undefined) return known;
  const pending = resolveName(name).then(
    (result) => {
      if (result.status === "unreachable") lookups.delete(name);
      return result;
    },
    (error: unknown): NameResult => {
      lookups.delete(name);
      return { status: "unreachable", name, reason: error instanceof Error ? error.message.split("\n")[0] ?? "the lookup failed" : "the lookup failed" };
    },
  );
  lookups.set(name, pending);
  return pending;
}

export function useEnsName(name: string | null): { readonly state: EnsState; readonly retry: () => void } {
  const [state, setState] = useState<EnsState>({ status: "none" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (name === null) {
      setState({ status: "none" });
      return undefined;
    }
    let live = true;
    setState({ status: "loading", name });
    void lookUp(name).then((result) => {
      if (live) setState({ status: "done", result, at: new Date() });
    });
    return () => {
      live = false;
    };
  }, [name, attempt]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { state, retry };
}

const INTRO_KEY = "catallaxy.office.intro";

/** Whether the landing card was dismissed before, in this browser. Storage that is blocked counts as no. */
export function introSeen(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(INTRO_KEY) === "seen";
  } catch {
    return false;
  }
}

/** Remembers that the landing card was dismissed; if storage is blocked it simply shows again next visit. */
export function rememberIntro(): void {
  try {
    window.localStorage.setItem(INTRO_KEY, "seen");
  } catch {
    // Storage is blocked or full: the card shows again on the next visit, which is harmless.
  }
}
