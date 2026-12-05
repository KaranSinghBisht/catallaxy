import { useCallback, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { nextView, searchWithView, viewFrom, useViewChoice, type OfficeView } from "./view";

/**
 * The look the office shows now, and how to change it. The router's location is the address the look is
 * read from (the dashboard routes by hash, so its query is the hash's), which makes a new address show at
 * once. Choosing a look stores it and, when the address names one, rewrites that in place.
 */

export interface OfficeViewControls {
  readonly view: OfficeView;
  readonly setView: (view: OfficeView) => void;
  /** Switches to the next look in the list: the V key. */
  readonly cycle: () => void;
}

export function useOfficeView(): OfficeViewControls {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const choice = useViewChoice((state) => state.choice);
  const view = viewFrom(`#${pathname}${search}`, typeof window === "undefined" ? "" : window.location.search, choice);
  const setView = useCallback(
    (next: OfficeView) => {
      useViewChoice.getState().choose(next);
      const rewritten = searchWithView(search, next);
      if (rewritten !== search) navigate({ pathname, search: rewritten }, { replace: true });
    },
    [navigate, pathname, search],
  );
  const cycle = useCallback(() => setView(nextView(view)), [setView, view]);
  return useMemo(() => ({ view, setView, cycle }), [view, setView, cycle]);
}
