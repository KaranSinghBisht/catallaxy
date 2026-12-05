import type { KeyboardEvent, PointerEvent } from "react";
import { formatScore } from "../../lib/format";
import type { CaptionNow } from "../hud/captions";
import { speedKey } from "../hud/keys";
import { raceOf } from "../hud/race";
import { SoundToggle } from "../sound/SoundToggle";
import { SPEEDS, type Speed } from "../store";
import type { MindId, Seconds, Timeline } from "../timeline/types";
import { deskChart, linePoints, mindLine, timeAtShare, totalPoints, type DeskChart, type LifeMark } from "./chart";
import { amt } from "./format";
import { Pane } from "./parts";
import { useCursor } from "./useTerminal";

/**
 * Pane 7, the chart strip: the desk's wealth over the whole run with the leading minds' lines, a bar per
 * job for its score, marks where minds went bankrupt or were born, and a cursor at the current moment.
 * Clicking or dragging the strip seeks. Under it, the transport and the status line. The lines are drawn
 * once per job; only the cursor moves per frame, as a CSS variable (./useTerminal.ts).
 */

const BOX = { width: 1000, height: 100 };

interface LinesProps {
  readonly timeline: Timeline;
  readonly chart: DeskChart;
  readonly leaders: readonly MindId[];
  readonly selected: MindId | null;
}

/** The desk's total on its own scale, and the minds' lines on the richest mind's. */
function Lines({ timeline, chart, leaders, selected }: LinesProps) {
  const top = raceOf(timeline).maxY;
  const minds = [...leaders.filter((id) => id !== selected), ...(selected === null ? [] : [selected])];
  return (
    <svg className="term-plot__svg" viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none" aria-hidden="true">
      {[25, 50, 75].map((y) => (
        <line key={y} className="term-plot__grid" x1={0} x2={BOX.width} y1={y} y2={y} />
      ))}
      <polyline className="term-plot__total" points={totalPoints(chart, BOX)} />
      {minds.map((id) => (
        <polyline
          key={id}
          className={`term-plot__mind${id === selected ? " is-selected" : ""}`}
          points={linePoints(mindLine(timeline, id), chart.jobs, top, BOX)}
        />
      ))}
    </svg>
  );
}

/** The same total again, bright and filled: CSS clips it to the part of the run already played. */
function Played({ chart }: { readonly chart: DeskChart }) {
  const line = totalPoints(chart, BOX);
  return (
    <svg className="term-plot__svg term-plot__played" viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon className="term-plot__area" points={`0,${BOX.height} ${line} ${BOX.width},${BOX.height}`} />
      <polyline className="term-plot__total" points={line} />
    </svg>
  );
}

function Bars({ chart }: { readonly chart: DeskChart }) {
  return (
    <svg className="term-bars" viewBox={`0 0 ${Math.max(1, chart.jobs)} 100`} preserveAspectRatio="none" aria-hidden="true">
      {chart.scores.map((bar) => {
        const height = bar.outcome === "void" ? 100 : Math.max(10, bar.scoreBp / 100);
        return <rect key={bar.index} className={`term-bar--${bar.outcome}`} x={bar.index + 0.12} width={0.76} y={100 - height} height={height} />;
      })}
    </svg>
  );
}

function Marks({ marks, jobs, kind }: { readonly marks: readonly LifeMark[]; readonly jobs: number; readonly kind: "born" | "bankrupt" }) {
  return (
    <>
      {marks.map((mark) => (
        <span
          key={`${kind}-${mark.job}`}
          className={`term-mark term-mark--${kind}`}
          style={{ left: `${((mark.job + 1) / Math.max(1, jobs)) * 100}%` }}
          aria-hidden="true"
        >
          {kind === "born" ? "+" : "×"}
        </span>
      ))}
    </>
  );
}

export interface PlotProps extends LinesProps {
  readonly jobIndex: number;
  readonly onSeek: (t: Seconds) => void;
}

/** The strip itself: a slider over the run. Click or drag to seek; Home and End go to the first and the last job. */
function Plot({ timeline, chart, leaders, selected, jobIndex, onSeek }: PlotProps) {
  const cursor = useCursor(timeline);
  const job = timeline.jobs[jobIndex];
  const seekTo = (event: PointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) onSeek(timeAtShare(timeline, (event.clientX - box.left) / box.width));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    seekTo(event);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    onSeek(event.key === "Home" ? 0 : timeAtShare(timeline, (timeline.jobs.length - 1) / Math.max(1, timeline.jobs.length)));
  };
  return (
    <div
      ref={cursor}
      className="term-plot"
      role="slider"
      tabIndex={0}
      aria-label="Position in the run"
      aria-valuemin={1}
      aria-valuemax={Math.max(1, timeline.jobs.length)}
      aria-valuenow={jobIndex + 1}
      aria-valuetext={
        job === undefined ? "" : `job ${jobIndex + 1} of ${timeline.jobs.length}, ${job.id}, scored ${job.void ? "void" : formatScore(job.scoreBp)}`
      }
      onPointerDown={onPointerDown}
      onPointerMove={(event) => (event.buttons === 1 ? seekTo(event) : undefined)}
      onKeyDown={onKeyDown}
    >
      <div className="term-plot__lines">
        <Lines timeline={timeline} chart={chart} leaders={leaders} selected={selected} />
        <Played chart={chart} />
        {/* The two scales' tops: the desk's line and the minds' lines are drawn to different heights. */}
        <span className="term-plot__scale term-plot__scale--total">DESK HIGH {amt(chart.maxTotal)}</span>
        <span className="term-plot__scale term-plot__scale--mind">MIND HIGH {amt(raceOf(timeline).maxY)}</span>
      </div>
      <div className="term-plot__marks">
        <Marks marks={chart.deaths} jobs={chart.jobs} kind="bankrupt" />
        <Marks marks={chart.births} jobs={chart.jobs} kind="born" />
      </div>
      <Bars chart={chart} />
      <div className="term-plot__cursor" />
    </div>
  );
}

export interface TransportProps {
  readonly playing: boolean;
  readonly speed: Speed;
  readonly captions: boolean;
  readonly caption: CaptionNow;
  readonly onToggle: () => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onSpeed: (speed: Speed) => void;
  readonly onCaptions: () => void;
}

/** Play, hold, the speeds, and the status line: one plain sentence for what is happening (`captionAt`). */
function Transport({ playing, speed, captions, caption, onToggle, onPrevious, onNext, onSpeed, onCaptions }: TransportProps) {
  const sentence = caption.caption;
  return (
    <div className="term-transport">
      <button type="button" className="term-btn" onClick={onPrevious} aria-keyshortcuts="ArrowLeft" title="Previous job (←)">
        ◀ PREV
      </button>
      <button
        type="button"
        className="term-btn term-btn--main"
        onClick={onToggle}
        aria-keyshortcuts="Space"
        aria-pressed={playing}
        title="Play or hold (Space)"
      >
        {playing ? "❚❚ HOLD" : "▶ PLAY"}
      </button>
      <button type="button" className="term-btn" onClick={onNext} aria-keyshortcuts="ArrowRight" title="Next job (→)">
        NEXT ▶
      </button>
      <span className="term-tabs" role="group" aria-label="Speed">
        {SPEEDS.map((option) => (
          <button
            key={option}
            type="button"
            className="term-tab"
            aria-pressed={option === speed}
            aria-keyshortcuts={speedKey(option)}
            onClick={() => onSpeed(option)}
          >
            {option}×
          </button>
        ))}
      </span>
      <button type="button" className="term-btn" aria-pressed={captions} aria-keyshortcuts="C" onClick={onCaptions} title="The status line's sentences (C)">
        CC
      </button>
      <SoundToggle />
      <p
        className={`term-statusline${caption.resting ? " is-resting" : ""}${sentence === null ? "" : ` term-statusline--${sentence.tone}`}`}
        role="status"
        aria-live={speed <= 1 ? "polite" : "off"}
      >
        {captions && sentence !== null ? sentence.text : ""}
      </p>
    </div>
  );
}

export interface ChartStripProps extends Omit<PlotProps, "chart">, TransportProps {
  /** The desk's wealth at this instant, as the blotter totals it. */
  readonly deskNow: number;
}

export function ChartStrip(props: ChartStripProps) {
  const { timeline, leaders, selected, jobIndex, onSeek, deskNow } = props;
  const chart = deskChart(timeline);
  return (
    <Pane
      n={7}
      title="CHART"
      className="term-chart"
      meta={
        <>
          <span className="term-key term-key--total">DESK {amt(deskNow)}</span>
          <span className="term-key term-key--mind">TOP {leaders.join(" ")}</span>
          {selected === null ? null : <span className="term-key term-key--selected">{selected}</span>}
          <span className="term-key term-key--pass">PASS</span>
          <span className="term-key term-key--fail">FAIL</span>
          <span className="term-key term-key--void">VOID</span>
          <span className="term-key term-key--born">+ BORN</span>
          <span className="term-key term-key--bankrupt">× BANKRUPT</span>
        </>
      }
    >
      <Plot timeline={timeline} chart={chart} leaders={leaders} selected={selected} jobIndex={jobIndex} onSeek={onSeek} />
      <Transport {...props} />
    </Pane>
  );
}
