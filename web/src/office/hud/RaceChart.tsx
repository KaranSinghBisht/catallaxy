import { useRef, useState } from "react";
import { ROLE_COLOR } from "../pits";
import type { MindId, Timeline } from "../timeline/types";
import { hbar } from "./format";
import { Icon } from "./icons";
import { MindChip, Panel, roleStyle } from "./Panel";
import { raceOf, wealthAt, type Race } from "./race";
import { RaceLines, type RaceBox } from "./RaceLines";
import { useFocusWhileOpen } from "./useHud";

/** The wealth race: a compact chart in the corner, and the same lines full screen with the leaders named. */

const COMPACT: RaceBox = { width: 280, height: 92, pad: { top: 6, right: 4, bottom: 4, left: 4 } };
const FULL: RaceBox = { width: 960, height: 520, pad: { top: 16, right: 18, bottom: 30, left: 64 } };

export interface Standing {
  readonly mind: MindId;
  readonly role: string;
  readonly wealth: number;
}

/** Who is alive after `reveal` jobs and how rich, richest first; and how many have gone bankrupt by then. */
export function standings(timeline: Timeline, race: Race, reveal: number): { readonly alive: Standing[]; readonly bankrupt: number } {
  const alive: Standing[] = [];
  let bankrupt = 0;
  for (const line of race.series) {
    if (line.diedAt !== null && line.diedAt <= reveal) bankrupt += 1;
    const wealth = wealthAt(timeline, line.mind, reveal);
    if (wealth !== undefined) alive.push({ mind: line.mind, role: line.role, wealth });
  }
  alive.sort((a, b) => b.wealth - a.wealth || a.mind.localeCompare(b.mind));
  return { alive, bankrupt };
}

export interface RaceChartProps {
  readonly timeline: Timeline;
  readonly reveal: number;
  readonly selected: MindId | null;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onExpand: () => void;
}

export function RaceChart({ timeline, reveal, selected, collapsed, onToggle, onExpand }: RaceChartProps) {
  const race = raceOf(timeline);
  const { alive, bankrupt } = standings(timeline, race, reveal);
  const expand = (
    <button type="button" className="hud-iconbtn" onClick={onExpand} aria-label="Open the wealth race full screen" title="Full screen">
      <Icon name="expand" />
    </button>
  );
  return (
    <Panel id="hud-race" title="Wealth race" meta={expand} collapsed={collapsed} onToggle={onToggle} className="hud-race-panel">
      <button type="button" className="hud-race__open" onClick={onExpand} aria-label="Open the wealth race full screen">
        <RaceLines
          race={race}
          box={COMPACT}
          reveal={reveal}
          selected={selected}
          detailed={false}
          label={`Wealth of ${race.series.length} minds over ${race.maxX} jobs`}
        />
      </button>
      <p className="hud-race__caption">
        <span>
          <strong>{alive.length}</strong> alive
        </span>
        <span>
          <strong>{bankrupt}</strong> bankrupt
        </span>
        <span>
          lead <strong>{alive[0] === undefined ? "–" : `${hbar(alive[0].wealth)}`}</strong>
        </span>
      </p>
    </Panel>
  );
}

export interface RaceExpandedProps {
  readonly timeline: Timeline;
  readonly reveal: number;
  readonly selected: MindId | null;
  readonly onSelect: (id: MindId) => void;
  readonly onClose: () => void;
}

export function RaceExpanded({ timeline, reveal, selected, onSelect, onClose }: RaceExpandedProps) {
  const race = raceOf(timeline);
  const close = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState<MindId | null>(null);
  const { alive, bankrupt } = standings(timeline, race, reveal);
  useFocusWhileOpen(close);
  const pick = (id: MindId): void => {
    onSelect(id);
    onClose();
  };
  const roles = Object.keys(ROLE_COLOR).filter((role) => race.series.some((line) => line.role === role));
  return (
    <div className="hud-overlay" role="dialog" aria-modal="true" aria-labelledby="hud-race-title">
      <div className="hud-overlay__card hud-race-full">
        <header className="hud-race-full__head">
          <div>
            <h2 id="hud-race-title">The wealth race</h2>
            <p>
              Each line is one mind&rsquo;s wealth after each job. Children branch off their parent&rsquo;s line; a line that falls to zero ended in bankruptcy.{" "}
              {bankrupt} of {race.series.length} minds have gone bankrupt so far.
            </p>
          </div>
          <button ref={close} type="button" className="hud-iconbtn hud-iconbtn--large" onClick={onClose} aria-label="Close the wealth race">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="hud-race-full__body">
          <div className="hud-race-full__chart">
            <RaceLines
              race={race}
              box={FULL}
              reveal={reveal}
              selected={hovered ?? selected}
              detailed
              label="Every mind's wealth across the run"
              onSelect={pick}
              onHover={setHovered}
            />
            <p className="hud-race-full__hover" aria-live="polite">
              {hovered === null ? "Point at a line to name its mind; click to open its dossier." : `${hovered}: click to open its dossier`}
            </p>
          </div>
          <RaceSide alive={alive} roles={roles} selected={selected} onPick={pick} />
        </div>
      </div>
    </div>
  );
}

/** Beside the full-screen race: the richest minds now and the roles' colours. */
function RaceSide({
  alive,
  roles,
  selected,
  onPick,
}: {
  readonly alive: ReturnType<typeof standings>["alive"];
  readonly roles: readonly string[];
  readonly selected: MindId | null;
  readonly onPick: (id: MindId) => void;
}) {
  return (
    <aside className="hud-race-full__side" aria-label="The richest minds now">
      <h3 className="hud-label">Richest now</h3>
      <ol className="hud-leaders">
        {alive.slice(0, 8).map((standing) => (
          <li key={standing.mind} style={roleStyle(standing.role)}>
            <MindChip id={standing.mind} role={standing.role} onSelect={onPick} selected={standing.mind === selected} />
            <span className="hud-leaders__wealth">{hbar(standing.wealth)}</span>
          </li>
        ))}
      </ol>
      <h3 className="hud-label">Roles</h3>
      <ul className="hud-legend">
        {roles.map((role) => (
          <li key={role} style={roleStyle(role)}>
            <span className="hud-legend__swatch" aria-hidden="true" />
            {role}
          </li>
        ))}
      </ul>
    </aside>
  );
}
