import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { dataBase, loadIndex } from "../../data/loadRun";
import { useAsync } from "../../hooks/useAsync";
import { accountUrl } from "../../lib/format";
import { ROLE_TOOL } from "../pits";
import type { MindId, MindInfo, Seconds, Timeline } from "../timeline/types";
import { ActionList, avatarLabel, EnsBlock, Sparkline } from "./DossierParts";
import { birthReason, hbar, methodText } from "./format";
import { Icon } from "./icons";
import { MindChip, OutLink, roleStyle } from "./Panel";
import { raceOf, wealthAt } from "./race";
import { latestNamed } from "./RunPicker";
import { birthOf, childrenOf, mindActions } from "./stats";
import type { EnsState } from "./useEns";

/** Everything about one mind: its names and accounts, its family, its strategy, its wealth and its actions. */

export interface DossierProps {
  readonly timeline: Timeline;
  readonly mind: MindInfo;
  /** Jobs done at this point of the replay, for "wealth now". */
  readonly reveal: number;
  readonly jobIndex: number;
  readonly ens: EnsState;
  readonly onRetry: () => void;
  readonly onSelect: (id: MindId) => void;
  readonly onClose: () => void;
  readonly onJump: (t: Seconds) => void;
}

/** How the mind's life ended, and where it is at this point of the replay. */
export function lifeLines(timeline: Timeline, mind: MindInfo, jobIndex: number): { readonly fate: string; readonly lived: boolean; readonly now: string } {
  const died = mind.diedInJob === null ? undefined : timeline.jobs[mind.diedInJob];
  const fate = died === undefined ? "lived to the end" : `bankrupt in job ${died.index + 1} (${died.id})`;
  let now = "on the floor now";
  if (mind.bornAfterJob !== null && jobIndex <= mind.bornAfterJob) now = "not born yet at this point";
  else if (mind.diedInJob !== null && jobIndex > mind.diedInJob) now = "gone by this point";
  return { fate, lived: died === undefined, now };
}

function Fact({ term, children }: { readonly term: string; readonly children: ReactNode }) {
  return (
    <div className="hud-facts__row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Family({ timeline, mind, onSelect }: Pick<DossierProps, "timeline" | "mind" | "onSelect">) {
  const roleOf = (id: MindId): string => timeline.minds.find((info) => info.id === id)?.role ?? "unknown";
  const kids = childrenOf(timeline, mind.id);
  const birth = birthOf(timeline, mind.id);
  const bornJob = birth === null ? undefined : timeline.jobs[birth.jobIndex];
  return (
    <>
      <Fact term="Generation">
        {mind.generation} <span className="hud-muted">· {methodText(mind.method)}</span>
      </Fact>
      <Fact term="Born">
        {birth === null || bornJob === undefined ? (
          <span className="hud-muted">a founder, at the start of the run</span>
        ) : (
          <>
            after job {bornJob.index + 1} ({bornJob.id}), {birthReason(birth.reason)}
          </>
        )}
      </Fact>
      <Fact term="Parent">
        {mind.parent === null ? <span className="hud-muted">none</span> : <MindChip id={mind.parent} role={roleOf(mind.parent)} onSelect={onSelect} />}
      </Fact>
      <Fact term={`Children (${kids.length})`}>
        {kids.length === 0 ? (
          <span className="hud-muted">none</span>
        ) : (
          <span className="hud-chips">
            {kids.map((kid) => (
              <MindChip key={kid} id={kid} role={roleOf(kid)} onSelect={onSelect} bare />
            ))}
          </span>
        )}
      </Fact>
    </>
  );
}

function DossierHead({ timeline, mind, jobIndex, onClose }: Pick<DossierProps, "timeline" | "mind" | "jobIndex" | "onClose">) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), [mind.id]);
  const life = lifeLines(timeline, mind, jobIndex);
  return (
    <header className="hud-dossier__head">
      <span className="hud-avatar" aria-hidden="true">
        {avatarLabel(mind.id)}
      </span>
      <div className="hud-dossier__who">
        <h2 id="hud-dossier-title" className="hud-dossier__title">
          {mind.id} <span>{mind.role}</span>
        </h2>
        <p className="hud-dossier__life">
          <span className={life.lived ? "hud-tag hud-tag--good" : "hud-tag hud-tag--bad"}>{life.fate}</span>
          <span className="hud-muted">{life.now}</span>
        </p>
      </div>
      <button ref={close} type="button" className="hud-iconbtn" onClick={onClose} aria-label={`Close ${mind.id}'s dossier`} aria-keyshortcuts="Escape">
        <Icon name="close" />
      </button>
    </header>
  );
}

/** The mind's name on ENS, read live; for a run without names, a pointer to the latest run that has them. */
function EnsSection({ timeline, mind, ens, onRetry }: Pick<DossierProps, "timeline" | "mind" | "ens" | "onRetry">) {
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  const namedRun = index.status === "ready" ? latestNamed(index.value) : null;
  return (
    <section className="hud-section" aria-label="ENS name">
      <h3 className="hud-label">ENS name</h3>
      <EnsBlock name={mind.ensName} state={ens} onRetry={onRetry} namedRun={namedRun === timeline.run ? null : namedRun} />
    </section>
  );
}

function Strategy({ genome }: { readonly genome: string }) {
  return (
    <section className="hud-section" aria-label="Strategy">
      <h3 className="hud-label">Strategy</h3>
      <pre className="hud-genome" tabIndex={0}>
        {genome}
      </pre>
    </section>
  );
}

export function Dossier({ timeline, mind, reveal, jobIndex, ens, onRetry, onSelect, onClose, onJump }: DossierProps) {
  const line = raceOf(timeline).series.find((series) => series.mind === mind.id);
  const own = (line?.points ?? []).filter((point) => line?.branchFrom === null || point.x > (mind.bornAfterJob ?? -1));
  const wealth = wealthAt(timeline, mind.id, reveal);
  const actions = mindActions(timeline, mind.id);
  return (
    <section className="hud-panel hud-dossier" aria-labelledby="hud-dossier-title" style={roleStyle(mind.role)}>
      <DossierHead timeline={timeline} mind={mind} jobIndex={jobIndex} onClose={onClose} />
      <div className="hud-dossier__body">
        <EnsSection timeline={timeline} mind={mind} ens={ens} onRetry={onRetry} />
        <dl className="hud-facts">
          <Fact term="Hedera account">
            {mind.account === null ? (
              <span className="hud-muted">not in the run&rsquo;s registry</span>
            ) : (
              <OutLink href={accountUrl(timeline.network, mind.account)}>{mind.account}</OutLink>
            )}
          </Fact>
          <Fact term="ERC-8004">
            {mind.agentId === null ? <span className="hud-muted">none: only survivors get one</span> : <span className="hud-mono">agent {mind.agentId}</span>}
          </Fact>
          <Fact term="Role">
            {mind.role} <span className="hud-muted">· {ROLE_TOOL[mind.role] ?? "uses its tool"}</span>
          </Fact>
          <Family timeline={timeline} mind={mind} onSelect={onSelect} />
        </dl>
        <section className="hud-section" aria-label="Wealth">
          <h3 className="hud-label">
            Wealth <span className="hud-label__count">{wealth === undefined ? "–" : `${hbar(wealth)} HBAR now`}</span>
          </h3>
          <Sparkline points={own} now={reveal} role={mind.role} />
        </section>
        <Strategy genome={mind.genome} />
        <section className="hud-section" aria-label="Actions in this run">
          <h3 className="hud-label">
            Actions in this run <span className="hud-label__count">{actions.length}</span>
          </h3>
          <ActionList actions={actions} network={timeline.network} onJump={onJump} />
        </section>
        <Link className="hud-textbtn hud-dossier__more" to={`/${timeline.run}/minds/${encodeURIComponent(mind.id)}`}>
          Open its full record
        </Link>
      </div>
    </section>
  );
}
