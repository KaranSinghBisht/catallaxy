import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ensAppUrl } from "../../names/ens";
import type { ResolvedName } from "../../names/resolveName";
import { accountUrl, formatHbar } from "../../lib/format";
import type { MindId, Seconds } from "../timeline/types";
import { hashscanTxUrl, hbar, middle } from "./format";
import { Icon } from "./icons";
import { OutLink } from "./Panel";
import type { RacePoint } from "./race";
import type { MindAction } from "./stats";
import type { EnsState } from "./useEns";

/** Parts of a mind's dossier: its live ENS records, its wealth sparkline, and its actions in the run. */

function Records({ state, onRetry }: { readonly state: EnsState; readonly onRetry: () => void }) {
  if (state.status === "none") return null;
  if (state.status === "loading") {
    return (
      <p className="hud-ens__status" role="status">
        <span className="hud-spinner" aria-hidden="true" /> Reading its records live from ENS on Sepolia…
      </p>
    );
  }
  const { result, at } = state;
  if (result.status === "unreachable") {
    return (
      <div className="hud-ens__status hud-ens__status--problem" role="alert">
        <p>ENS could not be reached: {result.reason}</p>
        <button type="button" className="hud-textbtn" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  if (result.status === "not-found") return <p className="hud-ens__status">No records under this name yet.</p>;
  if (result.status === "not-a-mind") return <p className="hud-ens__status">Its records do not describe a mind: {result.reason}.</p>;
  return (
    <>
      <RecordList record={result.record} />
      <p className="hud-ens__when">Read live through the Universal Resolver at {at.toLocaleTimeString()}.</p>
    </>
  );
}

function Row({
  term,
  title,
  className,
  children,
}: {
  readonly term: string;
  readonly title?: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <dt>{term}</dt>
      <dd title={title} className={className}>
        {children}
      </dd>
    </div>
  );
}

function RecordList({ record }: { readonly record: ResolvedName }) {
  return (
    <dl className="hud-ens__records">
      <Row term="status" className={record.status === "alive" ? "hud-tone--good" : "hud-tone--bad"}>
        {record.status}
      </Row>
      <Row term="account">
        <OutLink href={accountUrl(record.network, record.account)}>{record.account}</OutLink>
      </Row>
      <Row term="generation">{record.generation ?? "–"}</Row>
      <Row term="last bid">{record.bid === null ? "none" : `${formatHbar(record.bid)} HBAR`}</Row>
      <Row term="parent">{record.parent ?? "none"}</Row>
      <Row term="strategy hash" {...(record.genomeHash === null ? {} : { title: record.genomeHash })}>
        {record.genomeHash === null ? "–" : middle(record.genomeHash, 8, 6)}
      </Row>
      {record.evmAddress === null ? null : (
        <Row term="address" title={record.evmAddress}>
          {middle(record.evmAddress)}
        </Row>
      )}
    </dl>
  );
}

/** For a run without names: says so, and points to the latest run whose minds are named. */
function Unnamed({ namedRun }: { readonly namedRun: string | null }) {
  return (
    <p className="hud-empty-line">
      Not named on ENS: this run was played without names.
      {namedRun === null ? null : (
        <>
          {" "}
          <Link to={`/${encodeURIComponent(namedRun)}/office`}>{namedRun}&rsquo;s minds are.</Link>
        </>
      )}
    </p>
  );
}

export interface EnsBlockProps {
  readonly name: string | null;
  readonly state: EnsState;
  readonly onRetry: () => void;
  /** The latest other run whose minds are named, for a mind without a name. */
  readonly namedRun: string | null;
}

export function EnsBlock({ name, state, onRetry, namedRun }: EnsBlockProps) {
  if (name === null) return <Unnamed namedRun={namedRun} />;
  return (
    <div className="hud-ens">
      <p className="hud-ens__name">
        <span>{name}</span>
        <OutLink href={ensAppUrl(name)} site="the ENS app">
          ENS app
        </OutLink>
      </p>
      <Records state={state} onRetry={onRetry} />
    </div>
  );
}

const SPARK = { width: 280, height: 56, pad: 4 };

/** The mind's wealth after each job it lived through, with the job being played marked. */
export function Sparkline({ points, now, role }: { readonly points: readonly RacePoint[]; readonly now: number; readonly role: string }) {
  if (points.length < 2) return <p className="hud-empty-line">Not enough jobs yet to draw its wealth.</p>;
  const first = points[0]?.x ?? 0;
  const last = points.at(-1)?.x ?? 1;
  const top = Math.max(1, ...points.map((point) => point.y));
  const x = (value: number): number => SPARK.pad + ((value - first) / Math.max(1, last - first)) * (SPARK.width - SPARK.pad * 2);
  const y = (value: number): number => SPARK.pad + (1 - value / top) * (SPARK.height - SPARK.pad * 2);
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`).join(" ");
  const area = `${line} L${x(last).toFixed(1)},${SPARK.height} L${x(first).toFixed(1)},${SPARK.height} Z`;
  const marker = Math.min(Math.max(now, first), last);
  return (
    <svg
      className="hud-spark"
      viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
      role="img"
      aria-label={`Wealth from ${hbar(points[0]?.y ?? 0)} to ${hbar(points.at(-1)?.y ?? 0)} HBAR`}
      data-role={role}
    >
      <path d={area} className="hud-spark__area" />
      <path d={line} className="hud-spark__line" vectorEffect="non-scaling-stroke" />
      <line x1={x(marker)} x2={x(marker)} y1={0} y2={SPARK.height} className="hud-spark__now" />
    </svg>
  );
}

interface ActionsProps {
  readonly actions: readonly MindAction[];
  readonly network: string;
  readonly onJump: (t: Seconds) => void;
}

export function ActionList({ actions, network, onJump }: ActionsProps) {
  if (actions.length === 0) return <p className="hud-empty-line">It never won a step.</p>;
  return (
    <ol className="hud-actions">
      {actions.map((action) => {
        const href = action.transaction === null ? null : hashscanTxUrl(network, action.transaction);
        return (
          <li key={`${action.jobId}-${action.step}`} className={action.ok ? "" : "is-failed"}>
            <button type="button" className="hud-actions__jump" onClick={() => onJump(action.at)} title="Watch this step">
              <span className="hud-actions__where">
                {action.jobId} · s{action.step}
              </span>
              <span className="hud-actions__what">{action.summary}</span>
              <Icon name={action.ok ? "check" : "cross"} size={12} />
            </button>
            {href === null ? null : <OutLink href={href}>tx</OutLink>}
          </li>
        );
      })}
    </ol>
  );
}

/** A mind's serial for its avatar: m07 shows 7, m100 shows 100. */
export const avatarLabel = (id: MindId): string => id.replace(/^m0*/, "") || id;
