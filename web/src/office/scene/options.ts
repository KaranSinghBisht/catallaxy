/**
 * Options for demos and screenshots, read from the page's address. The dashboard routes by hash, so they
 * sit in the hash's query (`#/run-3/office?job=12&play`), or in the real query string.
 *
 * - `fixture`: draw the built-in fixture instead of the run.
 * - `job=<n>`: open on the n-th training job (0-based), as the HUD's jump does.
 * - `at=<seconds>`: open at this moment of the replay.
 * - `play`: start playing at once.
 * - `director`: let the camera direct itself even while the replay is paused.
 * - `view=balcony`: open on the view from the CFO's balcony.
 */
export interface FloorOptions {
  readonly fixture: boolean;
  readonly job: number | null;
  readonly at: number | null;
  readonly play: boolean;
  readonly director: boolean;
  readonly view: "balcony" | null;
}

function number(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function floorOptions(hash: string, search: string): FloorOptions {
  const inHash = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const params = new URLSearchParams(inHash !== "" ? inHash : search.replace(/^\?/, ""));
  const job = number(params, "job");
  return {
    fixture: params.has("fixture"),
    job: job === null ? null : Math.floor(job),
    at: number(params, "at"),
    play: params.has("play"),
    director: params.has("director"),
    view: params.get("view") === "balcony" ? "balcony" : null,
  };
}

/** A link to a moment (`job`, `at` or `play`) is its own way in: a welcome card would cover what it points at. */
export const linksToMoment = (options: FloorOptions): boolean => options.job !== null || options.at !== null || options.play;
