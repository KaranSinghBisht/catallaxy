import { useMemo, useRef, useState } from "react";
import { SoundToggle } from "../sound/SoundToggle";
import { ViewSwitch } from "../ViewSwitch";
import { useOffice } from "../store";
import { pickHighlights } from "../timeline/highlights";
import type { BoardNow } from "../timeline/now";
import { tourSeconds } from "../timeline/tour";
import type { JobTimeline, MindId, MindInfo, Timeline } from "../timeline/types";
import { BidLadder } from "./BidLadder";
import { Captions } from "./CaptionBar";
import { controlsFor, type Controls } from "./controls";
import { Dossier } from "./Dossier";
import { buildFeed } from "./feed";
import { JobTicket } from "./JobTicket";
import { Landing } from "./Landing";
import { MindFeed } from "./MindFeed";
import { mindsById, type Moment } from "./moment";
import { revealedTo } from "./race";
import { RaceChart, RaceExpanded } from "./RaceChart";
import { RunPicker } from "./RunPicker";
import { Scrubber, SlimScrubber } from "./Scrubber";
import { headlineStats } from "./stats";
import { MemoBlock } from "./TicketParts";
import { TopBar } from "./TopBar";
import { CaptionsToggle, TourCard } from "./TourCard";
import { useEnsName } from "./useEns";
import { useBoard, useHudKeys, useMoment, useReducedMotion, useTypedLength } from "./useHud";
import { useOverlays, type Overlays } from "./useOverlays";
import { useReportInsets } from "./useReportInsets";

/** The panels laid out over the floor: the top bar, the ticket and race on the left, bids and feed on the right. */

type PanelName = "ticket" | "race" | "bids" | "feed";

function useFolds(): [Readonly<Record<PanelName, boolean>>, (name: PanelName) => () => void] {
  const [folded, setFolded] = useState<Record<PanelName, boolean>>({ ticket: false, race: false, bids: false, feed: false });
  const toggle = (name: PanelName) => () => setFolded((state) => ({ ...state, [name]: !state[name] }));
  return [folded, toggle];
}

/** The memo as the reporter types it: the one leaf that follows the clock closely. */
function TypedMemo({
  job,
  minds,
  onSelect,
}: {
  readonly job: JobTimeline;
  readonly minds: ReadonlyMap<MindId, MindInfo>;
  readonly onSelect: (id: MindId) => void;
}) {
  const instant = useReducedMotion();
  const shown = useTypedLength(job, job.memo?.text.length ?? 0, instant);
  if (job.memo === null) return null;
  return <MemoBlock memo={job.memo} role={minds.get(job.memo.author)?.role ?? "reporter"} shown={shown} onSelect={onSelect} />;
}

interface ColumnProps {
  readonly timeline: Timeline;
  readonly job: JobTimeline;
  readonly moment: Moment;
  readonly board: BoardNow;
  readonly controls: Controls;
  readonly overlays: Overlays;
  readonly folded: Readonly<Record<PanelName, boolean>>;
  readonly fold: (name: PanelName) => () => void;
}

function LeftColumn({ timeline, job, moment, board, controls, overlays, folded, fold }: ColumnProps) {
  const minds = mindsById(timeline);
  const selected = useOffice((state) => state.selected);
  return (
    <div className="hud__left">
      <JobTicket
        job={job}
        board={board}
        moment={moment}
        network={timeline.network}
        minds={minds}
        memo={<TypedMemo job={job} minds={minds} onSelect={controls.select} />}
        collapsed={folded.ticket}
        onToggle={fold("ticket")}
        onSelect={controls.select}
      />
      <RaceChart
        timeline={timeline}
        reveal={revealedTo(moment.jobIndex, moment.phase === "gap")}
        selected={selected}
        collapsed={folded.race}
        onToggle={fold("race")}
        onExpand={() => overlays.setRaceOpen(true)}
      />
    </div>
  );
}

/** A selected mind's dossier in place of the bids and the feed. */
function DossierColumn({
  timeline,
  moment,
  controls,
  overlays,
  info,
}: Pick<ColumnProps, "timeline" | "moment" | "controls" | "overlays"> & { readonly info: MindInfo }) {
  const { state: ens, retry } = useEnsName(info.ensName);
  const reveal = revealedTo(moment.jobIndex, moment.phase === "gap");
  const onJump = (t: number): void => overlays.manual(() => controls.seek(t))();
  return (
    <div className="hud__right">
      <Dossier
        timeline={timeline}
        mind={info}
        reveal={reveal}
        jobIndex={moment.jobIndex}
        ens={ens}
        onRetry={retry}
        onSelect={controls.select}
        onClose={() => controls.select(null)}
        onJump={onJump}
      />
    </div>
  );
}

function RightColumn({ timeline, job, moment, board, controls, overlays, folded, fold }: ColumnProps) {
  const minds = mindsById(timeline);
  const selected = useOffice((state) => state.selected);
  const info = selected === null ? undefined : minds.get(selected);
  const feed = useMemo(() => buildFeed(timeline.jobs, moment), [timeline, moment]);
  if (info !== undefined) return <DossierColumn timeline={timeline} moment={moment} controls={controls} overlays={overlays} info={info} />;
  return (
    <div className="hud__right">
      <BidLadder
        job={job}
        moment={moment}
        bids={board.bids}
        winner={board.winner}
        minds={minds}
        selected={selected}
        collapsed={folded.bids}
        onToggle={fold("bids")}
        onSelect={controls.select}
      />
      <MindFeed
        entries={feed}
        minds={minds}
        network={timeline.network}
        selected={selected}
        collapsed={folded.feed}
        onToggle={fold("feed")}
        onSelect={controls.select}
      />
    </div>
  );
}

type BarProps = Pick<ColumnProps, "timeline" | "moment" | "controls" | "overlays">;

function ControlBar({ timeline, moment, controls, overlays }: BarProps) {
  const playing = useOffice((state) => state.playing);
  const speed = useOffice((state) => state.speed);
  return (
    <Scrubber
      timeline={timeline}
      jobIndex={moment.jobIndex}
      playing={playing}
      speed={speed}
      onToggle={controls.toggle}
      onSeek={(t) => overlays.manual(() => controls.seek(t))()}
      onPrevious={overlays.manual(controls.previous)}
      onNext={overlays.manual(controls.next)}
      onSpeed={controls.speed}
      extra={
        <>
          <CaptionsToggle on={overlays.captions} onToggle={overlays.toggleCaptions} />
          <SoundToggle />
        </>
      }
    />
  );
}

/** The middle of the floor: the tour's card at the top, the captions at the bottom. Both stay in the clean view. */
function Stage({ timeline, moment, controls, overlays }: BarProps) {
  return (
    <div className="hud__stage">
      {overlays.tour === null ? null : <TourCard tour={overlays.tour} onSkip={overlays.skip} />}
      {overlays.captions ? <Captions timeline={timeline} moment={moment} onSelect={controls.select} /> : null}
    </div>
  );
}

/** What opens over the panels: the clean view's slim bar, the full-screen race and the landing card. */
function OverlayLayer({ timeline, moment, controls, overlays }: BarProps) {
  const selected = useOffice((state) => state.selected);
  const highlights = useMemo(() => pickHighlights(timeline), [timeline]);
  const stats = useMemo(() => headlineStats(timeline), [timeline]);
  const reveal = revealedTo(moment.jobIndex, moment.phase === "gap");
  const length = overlays.stops.length === 0 ? null : tourSeconds(overlays.stops);
  return (
    <>
      {overlays.hidden ? (
        <SlimScrubber timeline={timeline} jobIndex={moment.jobIndex} onSeek={(t) => overlays.manual(() => controls.seek(t))()} onShow={overlays.toggleHidden} />
      ) : null}
      {overlays.raceOpen ? (
        <RaceExpanded timeline={timeline} reveal={reveal} selected={selected} onSelect={controls.select} onClose={() => overlays.setRaceOpen(false)} />
      ) : null}
      {overlays.landing ? (
        <Landing
          run={timeline.run}
          network={timeline.network}
          stats={stats}
          tourSeconds={length}
          bankruptcy={highlights.bankruptcy}
          birth={highlights.birth}
          views={<ViewSwitch tone="glass" detailed />}
          onTour={overlays.takeTour}
          onWatchJob={overlays.watchJob}
          onWatchRun={overlays.watchRun}
          onExplore={overlays.explore}
        />
      ) : null}
    </>
  );
}

export function HudLayout({ timeline }: { readonly timeline: Timeline }) {
  const moment = useMoment(timeline);
  const board = useBoard(timeline, moment);
  const mode = useOffice((state) => state.mode);
  const controls = useMemo(() => controlsFor(timeline), [timeline]);
  const overlays = useOverlays(timeline, moment, controls);
  const [folded, fold] = useFolds();
  const dossier = useOffice((state) => state.selected !== null);
  const root = useRef<HTMLDivElement>(null);
  useHudKeys(overlays.onKey);
  useReportInsets(root, {
    landing: overlays.landing,
    hidden: overlays.hidden,
    leftOpen: !(folded.ticket && folded.race),
    rightOpen: dossier || !(folded.bids && folded.feed),
  });
  const job = timeline.jobs[moment.jobIndex] ?? timeline.jobs[0];
  if (job === undefined) return null;
  const columns: ColumnProps = { timeline, job, moment, board, controls, overlays, folded, fold };
  return (
    <div ref={root} className={`office-hud hud${overlays.hidden ? " is-hidden" : ""}`} aria-label="Office panels">
      <div className="hud__chrome" inert={overlays.modal}>
        <TopBar
          run={<RunPicker current={timeline.run} />}
          network={timeline.network}
          jobIndex={moment.jobIndex}
          jobCount={timeline.jobs.length}
          jobId={job.id}
          family={job.family}
          phase={moment.phase}
          step={board.step}
          scoreBp={board.scoreBp}
          isVoid={board.void}
          mode={mode}
          panelsHidden={overlays.hidden}
          view={<ViewSwitch tone="glass" />}
          onIntro={overlays.openLanding}
          onHide={overlays.toggleHidden}
        />
        <div className="hud__body">
          <LeftColumn {...columns} />
          <RightColumn {...columns} />
        </div>
        <Stage timeline={timeline} moment={moment} controls={controls} overlays={overlays} />
        <ControlBar timeline={timeline} moment={moment} controls={controls} overlays={overlays} />
      </div>
      <OverlayLayer timeline={timeline} moment={moment} controls={controls} overlays={overlays} />
    </div>
  );
}
