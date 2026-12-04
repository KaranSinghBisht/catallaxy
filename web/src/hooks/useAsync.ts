import { useEffect, useState } from "react";

export type AsyncState<T> = { readonly status: "loading" } | { readonly status: "ready"; readonly value: T } | { readonly status: "error"; readonly message: string };

/** Runs `load` when `key` changes and reports loading, ready or error. A stale answer is dropped. */
export function useAsync<T>(key: string, load: () => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });
  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    load().then(
      (value) => {
        if (current) setState({ status: "ready", value });
      },
      (error: unknown) => {
        if (current) setState({ status: "error", message: error instanceof Error ? error.message : "Something went wrong while loading." });
      },
    );
    return () => {
      current = false;
    };
    // `load` is rebuilt on every render; the key says when the work really changes.
  }, [key]);
  return state;
}
