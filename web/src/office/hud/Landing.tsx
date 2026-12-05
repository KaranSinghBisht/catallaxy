import { useRef, type ReactNode } from "react";
import { halfMinutes, hbar } from "./format";
import { Icon } from "./icons";
import type { HeadlineStats } from "./stats";
import { useFocusWhileOpen } from "./useHud";

/** The card a first visit opens on: what this is, the run in four figures, and the ways in. */

export const PITCH = "An investment desk run by AI minds that bid, get paid, go bankrupt and reproduce — on Hedera.";

export interface LandingProps {
  readonly run: string;
  readonly network: string;
  readonly stats: HeadlineStats;
  /** How long the tour plays, or null for a run with nothing to tour (then the main way in is one job). */
  readonly tourSeconds: number | null;
  /** Jobs worth a look besides the showcase: one a bankruptcy voided, one where a mind was born. */
  readonly bankruptcy: number | null;
  readonly birth: number | null;
  /** The choice between the office's looks (../ViewSwitch.tsx), so a first visit sees there is more than one. */
  readonly views?: ReactNode;
  readonly onTour: () => void;
  readonly onWatchJob: (job?: number) => void;
  readonly onWatchRun: () => void;
  readonly onExplore: () => void;
}

const wholeNumber = new Intl.NumberFormat("en-US");

function Highlights({ bankruptcy, birth, onWatchJob }: Pick<LandingProps, "bankruptcy" | "birth" | "onWatchJob">) {
  if (bankruptcy === null && birth === null) return null;
  return (
    <p className="hud-landing__more">
      Or watch
      {bankruptcy === null ? null : (
        <button type="button" className="hud-textbtn" onClick={() => onWatchJob(bankruptcy)}>
          a bankruptcy (job {bankruptcy + 1})
        </button>
      )}
      {bankruptcy !== null && birth !== null ? <span aria-hidden="true">·</span> : null}
      {birth === null ? null : (
        <button type="button" className="hud-textbtn" onClick={() => onWatchJob(birth)}>
          a birth (job {birth + 1})
        </button>
      )}
    </p>
  );
}

function Figures({ stats }: { readonly stats: HeadlineStats }) {
  const figures = [
    { value: wholeNumber.format(stats.minds), label: "minds lived" },
    { value: wholeNumber.format(stats.bankruptcies), label: "went bankrupt" },
    { value: wholeNumber.format(stats.jobs), label: "client jobs" },
    { value: hbar(stats.paidOut), label: "HBAR paid out" },
  ];
  return (
    <dl className="hud-landing__stats">
      {figures.map((figure, index) => (
        <div key={figure.label} className="hud-landing__stat" style={{ animationDelay: `${120 + index * 70}ms` }}>
          <dt>{figure.label}</dt>
          <dd>{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Landing({ run, network, stats, tourSeconds, bankruptcy, birth, views, onTour, onWatchJob, onWatchRun, onExplore }: LandingProps) {
  const primary = useRef<HTMLButtonElement>(null);
  useFocusWhileOpen(primary);
  return (
    <div className="hud-overlay hud-landing" role="dialog" aria-modal="true" aria-labelledby="hud-landing-title" aria-describedby="hud-landing-pitch">
      <div className="hud-overlay__card hud-landing__card">
        <p className="hud-landing__eyebrow">
          The office · <span>{run}</span> · Hedera {network}
        </p>
        <h2 id="hud-landing-title" className="hud-landing__title">
          Catallaxy
        </h2>
        <p id="hud-landing-pitch" className="hud-landing__pitch">
          {PITCH}
        </p>
        <Figures stats={stats} />
        <div className="hud-landing__actions">
          {tourSeconds === null ? (
            <button ref={primary} type="button" className="hud-button hud-button--primary" onClick={() => onWatchJob()}>
              <Icon name="play" /> Watch a job
            </button>
          ) : (
            <button ref={primary} type="button" className="hud-button hud-button--primary" onClick={onTour}>
              <Icon name="play" /> Take the tour · {halfMinutes(tourSeconds)} min
            </button>
          )}
          <button type="button" className="hud-button" onClick={onWatchRun}>
            <Icon name="next" /> Watch the whole run <span className="hud-button__hint">16×</span>
          </button>
          <button type="button" className="hud-button hud-button--quiet" onClick={onExplore}>
            Explore on my own
          </button>
        </div>
        <Highlights bankruptcy={bankruptcy} birth={birth} onWatchJob={onWatchJob} />
        {views === undefined ? null : (
          <div className="hud-landing__views">
            <p className="hud-landing__views-label">Two ways to watch</p>
            {views}
          </div>
        )}
        <p className="hud-landing__foot">Replayed from the run&rsquo;s published records, which anyone can check against Hedera {network}.</p>
      </div>
    </div>
  );
}
