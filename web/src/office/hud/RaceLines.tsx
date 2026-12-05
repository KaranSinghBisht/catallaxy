import { useId } from "react";
import type { MindId } from "../timeline/types";
import { hbar } from "./format";
import { roleStyle } from "./Panel";
import { linePath, type Race, type RaceSeries } from "./race";

/** The wealth race drawn as SVG lines, revealed up to the job being played. Shared by both sizes of chart. */

export interface RaceBox {
  readonly width: number;
  readonly height: number;
  readonly pad: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

export interface RaceLinesProps {
  readonly race: Race;
  readonly box: RaceBox;
  /** Lines show up to this many jobs done. */
  readonly reveal: number;
  readonly selected: MindId | null;
  /** Axes, labels, bankruptcy crosses and hover targets, for the full-screen chart. */
  readonly detailed: boolean;
  readonly label: string;
  readonly onSelect?: (id: MindId) => void;
  readonly onHover?: (id: MindId | null) => void;
}

function Axes({ race, box, x, y }: { readonly race: Race; readonly box: RaceBox; readonly x: (v: number) => number; readonly y: (v: number) => number }) {
  const ticks = [0, race.maxY / 2, race.maxY];
  const step = race.maxX > 40 ? 10 : 5;
  const jobs = Array.from({ length: Math.floor(race.maxX / step) + 1 }, (_, index) => index * step);
  return (
    <g className="hud-race__axes" aria-hidden="true">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={box.pad.left} x2={box.width - box.pad.right} y1={y(tick)} y2={y(tick)} className="hud-race__grid" />
          <text x={box.pad.left - 8} y={y(tick) + 4} textAnchor="end" className="hud-race__tick">
            {hbar(tick)}
          </text>
        </g>
      ))}
      {jobs.map((job) => (
        <text key={job} x={x(job)} y={box.height - box.pad.bottom + 18} textAnchor="middle" className="hud-race__tick">
          {job === 0 ? "start" : `job ${job}`}
        </text>
      ))}
    </g>
  );
}

function lineClass(line: RaceSeries, selected: MindId | null): string {
  const state = line.mind === selected ? " is-selected" : selected !== null ? " is-dimmed" : "";
  return `hud-race__line${line.diedAt === null ? " is-alive" : " is-dead"}${state}`;
}

export function RaceLines({ race, box, reveal, selected, detailed, label, onSelect, onHover }: RaceLinesProps) {
  const clip = `hud-race-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const innerWidth = box.width - box.pad.left - box.pad.right;
  const x = (value: number): number => box.pad.left + (value / race.maxX) * innerWidth;
  const y = (value: number): number => box.pad.top + (1 - value / race.maxY) * (box.height - box.pad.top - box.pad.bottom);
  const shown = Math.min(1, Math.max(0, x(Math.min(reveal, race.maxX)) / box.width));
  const ordered = selected === null ? race.series : [...race.series.filter((line) => line.mind !== selected), ...race.series.filter((line) => line.mind === selected)];
  return (
    <svg className={`hud-race${detailed ? " hud-race--detailed" : ""}`} viewBox={`0 0 ${box.width} ${box.height}`} role="img" aria-label={label} preserveAspectRatio={detailed ? "xMidYMid meet" : "none"}>
      <defs>
        <clipPath id={clip}>
          <rect x={0} y={0} width={box.width} height={box.height} className="hud-race__reveal" style={{ transform: `scaleX(${shown.toFixed(4)})` }} />
        </clipPath>
      </defs>
      {detailed ? <Axes race={race} box={box} x={x} y={y} /> : null}
      <g clipPath={`url(#${clip})`}>
        {ordered.map((line) => (
          <path key={line.mind} d={linePath(line.points, x, y)} className={lineClass(line, selected)} style={roleStyle(line.role)} vectorEffect="non-scaling-stroke" />
        ))}
        {ordered.map((line) => {
          const end = line.points.at(-1);
          if (line.diedAt === null || end === undefined) return null;
          return <circle key={`x-${line.mind}`} cx={x(end.x)} cy={y(end.y)} r={detailed ? 2.6 : 1.4} className="hud-race__death" />;
        })}
        {detailed && onSelect !== undefined
          ? ordered.map((line) => (
              <path
                key={`hit-${line.mind}`}
                d={linePath(line.points, x, y)}
                className="hud-race__hit"
                onPointerEnter={() => onHover?.(line.mind)}
                onPointerLeave={() => onHover?.(null)}
                onClick={() => onSelect(line.mind)}
              >
                <title>{`${line.mind} · ${line.role}`}</title>
              </path>
            ))
          : null}
      </g>
      <line x1={x(Math.min(reveal, race.maxX))} x2={x(Math.min(reveal, race.maxX))} y1={box.pad.top} y2={box.height - box.pad.bottom} className="hud-race__now" />
    </svg>
  );
}
