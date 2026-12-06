/**
 * After a new deployment the files of the build a visitor already has open are gone. The next part the page
 * loads on demand (the office's floor or terminal, the ENS reader) then fails to arrive, and the visitor sees
 * an error for a page that works. The remedy is to load the page again, which fetches the new build.
 *
 * It is done at most once a minute in a tab, so a file that is truly missing shows its notice instead of
 * reloading for ever.
 */

const KEY = "catallaxy:reloaded-at";
const QUIET_MS = 60_000;

/** True for the errors browsers raise when a part of the page that is loaded on demand could not be fetched. */
export function isMissingPart(message: string): boolean {
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message);
}

/** What reloading needs from the tab; tests pass their own. */
export interface Tab {
  readonly read: () => string | null;
  readonly write: (value: string) => void;
  readonly now: () => number;
  readonly reload: () => void;
}

const browserTab: Tab = {
  read: () => window.sessionStorage.getItem(KEY),
  write: (value) => window.sessionStorage.setItem(KEY, value),
  now: () => Date.now(),
  reload: () => window.location.reload(),
};

/**
 * Loads the page again unless that was just done. Returns whether it did. Without storage to remember the
 * last reload (a browser that blocks it) nothing is reloaded: the notice's own link is the way forward then.
 */
export function reloadOnce(tab: Tab = browserTab): boolean {
  try {
    const last = Number(tab.read() ?? "");
    if (Number.isFinite(last) && last > 0 && tab.now() - last < QUIET_MS) return false;
    tab.write(String(tab.now()));
  } catch {
    // Storage is blocked, so a reload could not be told from the one before it.
    return false;
  }
  tab.reload();
  return true;
}
