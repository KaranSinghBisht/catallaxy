import type { WealthPoint } from "../../data/minds";
import { formatHbar } from "../../lib/format";

/** Wealth after each job as a step line. A table with the same figures follows it on the mind's page. */

const W = 640;
const H = 200;
const PAD = { left: 56, right: 16, top: 14, bottom: 28 };

export function WealthChart({ points }: { readonly points: readonly WealthPoint[] }) {
  if (points.length < 2) return null;
  const values = points.map((point) => point.wealth);
  const low = Math.min(...values, 0);
  const high = Math.max(...values);
  const span = Math.max(1, high - low);
  const first = points[0]?.number ?? 0;
  const lastNumber = points.at(-1)?.number ?? 1;
  const x = (n: number): number => PAD.left + ((n - first) / Math.max(1, lastNumber - first)) * (W - PAD.left - PAD.right);
  const y = (value: number): number => PAD.top + (1 - (value - low) / span) * (H - PAD.top - PAD.bottom);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.number)},${y(point.wealth)}`).join(" ");
  const ticks = [low, low + span / 2, high];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Wealth after each of ${points.length} jobs, from ${formatHbar(points[0]?.wealth ?? 0)} to ${formatHbar(points.at(-1)?.wealth ?? 0)} HBAR`}>
        {ticks.map((tick, index) => (
          <g key={`${tick}-${index}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="chart__grid" />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="chart__label">
              {formatHbar(tick)}
            </text>
          </g>
        ))}
        <path d={path} className="chart__line" fill="none" />
        {points.map((point) => (
          <circle key={point.number} cx={x(point.number)} cy={y(point.wealth)} r={4} className={point.void ? "chart__dot chart__dot--void" : "chart__dot"}>
            <title>{`After job ${point.number}: ${formatHbar(point.wealth)} HBAR`}</title>
          </circle>
        ))}
        <text x={PAD.left} y={H - 8} className="chart__label">
          job {first}
        </text>
        <text x={W - PAD.right} y={H - 8} textAnchor="end" className="chart__label">
          job {lastNumber}
        </text>
      </svg>
      <figcaption className="muted">Wealth in HBAR after each job and the rent that followed it.</figcaption>
    </figure>
  );
}
