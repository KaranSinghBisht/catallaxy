import type { ReactNode } from "react";
import type { OfficeMode } from "../store";
import type { Phase } from "../timeline/now";
import { formatScore } from "../../lib/format";
import { familyName, passed, phaseLabel } from "./format";
import { Icon } from "./icons";

/** The strip across the top: the run, which job of how many, its family, the score once shown, the mode. */

export interface TopBarProps {
  /** The run's name, or a control that switches runs. */
  readonly run: ReactNode;
  readonly network: string;
  readonly jobIndex: number;
  readonly jobCount: number;
  readonly jobId: string;
  readonly family: string;
  readonly phase: Phase;
  /** The step being played, or null outside the steps. */
  readonly step: number | null;
  readonly scoreBp: number | null;
  readonly isVoid: boolean;
  readonly mode: OfficeMode;
  readonly panelsHidden: boolean;
  /** The switch between the office's looks (../ViewSwitch.tsx), when there is more than one to offer. */
  readonly view?: ReactNode;
  readonly onIntro: () => void;
  readonly onHide: () => void;
}

const MODE_LABEL: Readonly<Record<OfficeMode, string>> = { replay: "Replay", director: "Director", live: "Live" };

function Score({ scoreBp, isVoid }: { readonly scoreBp: number | null; readonly isVoid: boolean }) {
  if (scoreBp === null) return null;
  const tone = passed(scoreBp) ? "pass" : "fail";
  return (
    <span className={`hud-score-chip hud-score-chip--${tone}`} key={`${scoreBp}-${isVoid}`}>
      <span className="hud-score-chip__label">score</span>
      <span className="hud-score-chip__value">{formatScore(scoreBp)}</span>
      {isVoid ? <span className="hud-score-chip__void">void</span> : null}
    </span>
  );
}

export function TopBar(props: TopBarProps) {
  const { run, network, jobIndex, jobCount, jobId, family, phase, step, scoreBp, isVoid, mode, panelsHidden, view, onIntro, onHide } = props;
  const stage = step === null ? phaseLabel(phase) : `Step ${step} · ${phaseLabel(phase)}`;
  return (
    <header className="hud-top" aria-label="Replay status">
      <div className="hud-top__run">
        <span className="hud-top__brand">Catallaxy</span>
        {run}
        <span className="hud-net">
          <span className="hud-net__dot" aria-hidden="true" />
          {network}
        </span>
      </div>
      <div className="hud-top__job">
        <span className="hud-family" data-family={family} title={`Family ${family}: ${familyName(family)}`}>
          {family}
        </span>
        <span className="hud-top__count" key={jobIndex}>
          Job <strong>{jobIndex + 1}</strong>
          <span className="hud-top__of"> of {jobCount}</span>
        </span>
        <span className="hud-top__family">{familyName(family)}</span>
        <span className="hud-top__id">{jobId}</span>
        <span className="hud-top__stage" aria-live="off">
          {stage}
        </span>
      </div>
      <TopRight scoreBp={scoreBp} isVoid={isVoid} mode={mode} panelsHidden={panelsHidden} view={view} onIntro={onIntro} onHide={onHide} />
    </header>
  );
}

function TopRight({
  scoreBp,
  isVoid,
  mode,
  panelsHidden,
  view,
  onIntro,
  onHide,
}: Pick<TopBarProps, "scoreBp" | "isVoid" | "mode" | "panelsHidden" | "onIntro" | "onHide"> & { readonly view: ReactNode }) {
  return (
    <div className="hud-top__right">
      <Score scoreBp={scoreBp} isVoid={isVoid} />
      <span className={`hud-mode hud-mode--${mode}`}>
        {mode === "live" ? <span className="hud-mode__pulse" aria-hidden="true" /> : null}
        {MODE_LABEL[mode]}
      </span>
      {view}
      <button type="button" className="hud-iconbtn" onClick={onIntro} aria-label="Show the introduction" title="Introduction">
        <Icon name="info" />
      </button>
      <button
        type="button"
        className="hud-iconbtn"
        onClick={onHide}
        aria-pressed={panelsHidden}
        aria-keyshortcuts="H"
        title="Clean view: hide the panels (H)"
        aria-label="Clean view: hide the panels"
      >
        <Icon name={panelsHidden ? "eye" : "eyeOff"} />
      </button>
    </div>
  );
}
