import { useNavigate } from "react-router-dom";
import { dataBase, loadIndex } from "../../data/loadRun";
import { displayOrder } from "../../data/runOrder";
import type { IndexEntry } from "../../data/schemas";
import { useAsync } from "../../hooks/useAsync";

/**
 * Which run the office plays. The full runs the model played come first, latest first, so the newest is the
 * default choice; short pilots follow, labelled as such; scripted pipeline tests are left out unless one is
 * open. Until the list loads, or if it cannot, the run's name stands alone.
 */

export interface RunChoice {
  readonly name: string;
  readonly label: string;
}

const isPilot = (entry: IndexEntry): boolean => entry.name.startsWith("pilot");

/** What the index cannot say about a run. pilot-4 is the first run published with the minds' thoughts. */
const NOTES: Readonly<Record<string, string>> = { "pilot-4": "with thoughts" };

function labelOf(entry: IndexEntry, latest: boolean): string {
  if (entry.model === "scripted") return `${entry.name} · scripted test`;
  const note = NOTES[entry.name];
  if (isPilot(entry)) return `${entry.name} · ${entry.jobsRun}-job pilot${note === undefined ? "" : ` ${note}`}`;
  const named = entry.ens === undefined ? null : "named on ENS";
  return [entry.name, latest ? "latest" : null, named, note ?? null].filter((part) => part !== null).join(" · ");
}

/** The latest run the model played whose minds are named on ENS, if any. */
export function latestNamed(entries: readonly IndexEntry[]): string | null {
  return displayOrder(entries).find((entry) => entry.model !== "scripted" && entry.ens !== undefined)?.name ?? null;
}

export function runChoices(entries: readonly IndexEntry[], current: string): RunChoice[] {
  const ordered = displayOrder(entries);
  const full = ordered.filter((entry) => entry.model !== "scripted" && !isPilot(entry));
  const pilots = ordered.filter((entry) => entry.model !== "scripted" && isPilot(entry));
  const choices = [...full, ...pilots].map((entry) => ({ name: entry.name, label: labelOf(entry, entry === full[0]) }));
  if (choices.some((choice) => choice.name === current)) return choices;
  const open = entries.find((entry) => entry.name === current);
  return [{ name: current, label: open === undefined ? current : labelOf(open, false) }, ...choices];
}

export function RunPicker({ current }: { readonly current: string }) {
  const navigate = useNavigate();
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  const choices = index.status === "ready" ? runChoices(index.value, current) : [];
  if (choices.length < 2) return <span className="hud-top__name">{current}</span>;
  return (
    <label className="hud-runpick" title="Replay another run">
      <span className="visually-hidden">Run to replay</span>
      <select value={current} onChange={(event) => navigate(`/${encodeURIComponent(event.target.value)}/office`)}>
        {choices.map((choice) => (
          <option key={choice.name} value={choice.name}>
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  );
}
