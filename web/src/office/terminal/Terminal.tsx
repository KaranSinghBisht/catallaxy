import { useMemo } from "react";
import { useCaption } from "../hud/CaptionBar";
import { controlsFor, type Controls } from "../hud/controls";
import type { Moment } from "../hud/moment";
import { useBoard, useMoment, useRunTimeline } from "../hud/useHud";
import { useOffice } from "../store";
import type { JobTimeline, Seconds, Timeline } from "../timeline/types";
import { ViewSwitch } from "../ViewSwitch";
import { Auction, WirePane } from "./Auction";
import { Blotter } from "./Blotter";
import { ChartStrip } from "./ChartStrip";
import { CommandLine, HelpCard, RunSelect, StatusRow } from "./CommandLine";
import { JobPanel } from "./JobPanel";
import { MindPage } from "./MindPage";
import { Tape, Ticker } from "./Tape";
import { useAuctionView, useDeskView, useJobView, useMindView, type MindView } from "./useDesk";
import { deskTotals } from "./blotterRows";
import type { TapeRow } from "./tapeLines";
import { useSession, type Session } from "./useSession";
import "./terminal.css";
import "./panes.css";
import "./chart.css";

/**
 * The office as a trading desk's screen: the same replay as the 3D floor, on the same clock, drawn as a
 * blotter, a job ticket, an auction book, a wire, a tape and a chart, with a command line on top. Nothing
 * here imports the scene, so choosing the terminal never loads three.js. It has no canvas to move the clock:
 * the page's frame clock does (../useFrameClock.ts).
 */

interface Shared {
  readonly timeline: Timeline;
  readonly job: JobTimeline;
  readonly moment: Moment;
}

/** The status row and the command line. */
function Head({ timeline, job, moment, session }: Shared & { readonly session: Session }) {
  const playing = useOffice((state) => state.playing);
  const speed = useOffice((state) => state.speed);
  const mode = useOffice((state) => state.mode);
  return (
    <>
      <StatusRow
        run={<RunSelect current={timeline.run} choices={session.runs} onOpen={session.openRun} />}
        network={timeline.network}
        jobIndex={job.index}
        jobCount={timeline.jobs.length}
        jobId={job.id}
        family={job.family}
        phase={moment.phase}
        step={moment.stepIndex === null ? null : (job.steps[moment.stepIndex]?.step ?? null)}
        playing={playing}
        speed={speed}
        mode={mode}
        duration={timeline.duration}
        tour={session.tour}
        view={<ViewSwitch tone="terminal" />}
      />
      <CommandLine input={session.input} answer={session.answer} onSubmit={session.submit} />
    </>
  );
}

/** The centre column: the job on top, its auction and the wire under it. */
function Centre({ timeline, job, moment, onSelect }: Shared & { readonly onSelect: Controls["select"] }) {
  const board = useBoard(timeline, moment);
  const view = useJobView(timeline, job, moment, board);
  const auction = useAuctionView(timeline, job, moment, view.stages.length);
  return (
    <div className="term-centre">
      <JobPanel job={job} jobCount={timeline.jobs.length} moment={moment} network={timeline.network} {...view} onSelect={onSelect} />
      <div className="term-lower">
        <Auction book={auction.book} begun={auction.begun} shown={auction.shown} picked={auction.picked} onPick={auction.pick} onSelect={onSelect} />
        <WirePane wire={auction.wire} step={auction.shown === null ? null : auction.shown + 1} onSelect={onSelect} />
      </div>
    </div>
  );
}

interface SideProps {
  readonly timeline: Timeline;
  readonly jobIndex: number;
  readonly tape: readonly TapeRow[];
  readonly page: MindView | null;
  readonly controls: Controls;
  readonly onJump: (t: Seconds) => void;
}

/** The right column: the tape, or a mind's page while one is selected. */
function Side({ timeline, jobIndex, tape, page, controls, onJump }: SideProps) {
  if (page === null) return <Tape rows={tape} network={timeline.network} onSelect={controls.select} />;
  return (
    <MindPage
      timeline={timeline}
      mind={page.mind}
      jobIndex={jobIndex}
      wealth={page.wealth}
      record={page.record}
      onSelect={controls.select}
      onClose={() => controls.select(null)}
      onJump={onJump}
    />
  );
}

function Desk({ timeline, first }: { readonly timeline: Timeline; readonly first: JobTimeline }) {
  const moment = useMoment(timeline);
  const job = timeline.jobs[moment.jobIndex] ?? first;
  const controls = useMemo(() => controlsFor(timeline), [timeline]);
  const session = useSession(timeline, moment, controls);
  const playing = useOffice((state) => state.playing);
  const speed = useOffice((state) => state.speed);
  const selected = useOffice((state) => state.selected);
  const desk = useDeskView(timeline, moment);
  const page = useMindView(timeline, selected, moment, desk.rows);
  const caption = useCaption(timeline, moment);
  const { manual } = session;
  const seek = (t: Seconds): void => manual(() => controls.seek(t))();
  return (
    <div className="term" data-playing={playing}>
      <Head timeline={timeline} job={job} moment={moment} session={session} />
      <Ticker ticks={desk.ticks} playing={playing} />
      <div className="term-main">
        <Blotter rows={desk.rows} jobId={job.id} selected={selected} onSelect={controls.select} />
        <Centre timeline={timeline} job={job} moment={moment} onSelect={controls.select} />
        <Side timeline={timeline} jobIndex={job.index} tape={desk.tape} page={page} controls={controls} onJump={seek} />
      </div>
      <ChartStrip
        timeline={timeline}
        deskNow={deskTotals(desk.rows).wealth}
        leaders={desk.leaders}
        selected={page?.mind.id ?? null}
        jobIndex={job.index}
        onSeek={seek}
        playing={playing}
        speed={speed}
        captions={session.captions}
        caption={caption}
        onToggle={controls.toggle}
        onPrevious={manual(controls.previous)}
        onNext={manual(controls.next)}
        onSpeed={controls.speed}
        onCaptions={session.toggleCaptions}
      />
      {session.help ? <HelpCard onClose={session.closeHelp} /> : null}
    </div>
  );
}

function Waiting({ busy, children }: { readonly busy: boolean; readonly children: string }) {
  return (
    <div className="term term--waiting" aria-busy={busy}>
      <p>{children}</p>
      <ViewSwitch tone="terminal" />
    </div>
  );
}

export function Terminal() {
  const timeline = useRunTimeline();
  if (timeline === null) return <Waiting busy>OPENING THE RUN…</Waiting>;
  const first = timeline.jobs[0];
  if (first === undefined) return <Waiting busy={false}>THIS RUN HAS NO JOBS TO REPLAY YET.</Waiting>;
  // A new run starts the terminal afresh: the command line's answer, the help, the picked step.
  return <Desk key={timeline.run} timeline={timeline} first={first} />;
}
