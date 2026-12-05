import { readFile } from "node:fs/promises";
import type { Fetcher } from "../../data/fetchJson";
import { loadRun, type RunData } from "../../data/loadRun";

/**
 * For tests: loads a run published in web/public/data, read from disk the way the dev server would serve it,
 * so the timeline is tested against real records rather than hand-made ones.
 */

const PUBLIC = new URL("../../../public/", import.meta.url);

const isMissing = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT";

const fromDisk: Fetcher = async (url) => {
  try {
    const body = await readFile(new URL(url.replace(/^\//, ""), PUBLIC), "utf8");
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  } catch (error) {
    if (isMissing(error)) return new Response("not found", { status: 404 });
    throw error;
  }
};

export function loadPublished(name: string): Promise<RunData> {
  return loadRun(name, { base: "/data", fetcher: fromDisk });
}

/**
 * The same published run as if it had been played without names. Which runs are named on ENS changes after
 * they are played (run-3 was named a day later), so a test of what an unnamed run shows asks for this
 * instead of counting on one run staying unnamed.
 */
export async function loadUnnamed(name: string): Promise<RunData> {
  const run = await loadPublished(name);
  if (run.deployment === null) return run;
  const { ens: _names, ...deployment } = run.deployment;
  return { ...run, deployment };
}
