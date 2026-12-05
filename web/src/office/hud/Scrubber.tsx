import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { SPEEDS, useOffice, type Speed } from "../store";
import { jobIndexAt } from "../timeline/locate";
import type { Seconds, Timeline } from "../timeline/types";
import { formatScore } from "../../lib/format";
import { clock, familyName } from "./format";
import { Icon } from "./icons";
import { speedKey } from "./keys";
import { trackMarks } from "./marks";

/**
 * Play, pause, speed and a bar spanning the run: a mark per job (void ones hatched), bankruptcies above the
 * bar and births below. Click or drag to seek. The playhead follows the clock by writing one CSS variable,
 * so the panel itself re-renders only when the job changes.
 */

export interface ScrubberProps {
  readonly timeline: Timeline;
  readonly jobIndex: number;
  readonly playing: boolean;
  readonly speed: Speed;
  readonly onToggle: () => void;
  readonly onSeek: (t: Seconds) => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onSpeed: (speed: Speed) => void;
  /** Shown at the end of the bar: the office's sound switch. */
  readonly extra?: ReactNode;
}

/** Keeps the playhead and the time label on the clock without re-rendering. */
function useClockPaint(timeline: Timeline) {
  const track = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (t: Seconds): void => {
      const share = timeline.duration > 0 ? Math.min(1, Math.max(0, t / timeline.duration)) : 0;
      track.current?.style.setProperty("--p", share.toFixed(5));
      const label = clock(t);
      if (time.current !== null && time.current.textContent !== label) time.current.textContent = label;
    };
    paint(useOffice.getState().t);
    return useOffice.subscribe((state) => paint(state.t));
  }, [timeline]);
  return { track, time };
}

function Tip({ timeline, at }: { readonly timeline: Timeline; readonly at: number }) {
  const job = timeline.jobs[jobIndexAt(timeline, at * timeline.duration)];
  if (job === undefined) return null;
  return (
    <span className="hud-track__tip" style={{ left: `${(at * 100).toFixed(2)}%` }}>
      Job {job.index + 1} · {job.id} · {familyName(job.family)} · {formatScore(job.scoreBp)}
      {job.void ? " · void" : ""}
      {job.deaths.length > 0 ? ` · ${job.deaths.length} bankrupt` : ""}
      {job.births.length > 0 ? ` · ${job.births.length} born` : ""}
    </span>
  );
}

function Track({
  timeline,
  jobIndex,
  onSeek,
  trackRef,
}: Pick<ScrubberProps, "timeline" | "jobIndex" | "onSeek"> & { readonly trackRef: RefObject<HTMLDivElement | null> }) {
  const marks = trackMarks(timeline);
  const dragging = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const shareAt = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    return rect === undefined || rect.width <= 0 ? 0 : Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    onSeek(shareAt(event.clientX) * timeline.duration);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const share = shareAt(event.clientX);
    setHover(share);
    if (dragging.current) onSeek(share * timeline.duration);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    onSeek(event.key === "Home" ? 0 : timeline.duration);
  };
  const current = timeline.jobs[jobIndex];
  return (
    <div
      ref={trackRef}
      className="hud-track"
      role="slider"
      tabIndex={0}
      aria-label="Replay position, by job"
      aria-valuemin={1}
      aria-valuemax={timeline.jobs.length}
      aria-valuenow={jobIndex + 1}
      aria-valuetext={current === undefined ? undefined : `Job ${jobIndex + 1} of ${timeline.jobs.length}, ${current.id}, ${familyName(current.family)}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onKeyDown}
    >
      <div className="hud-track__rail" aria-hidden="true">
        {marks.jobs.map((job) => (
          <span
            key={job.id}
            className={`hud-track__job${job.void ? " is-void" : ""}${job.index === jobIndex ? " is-current" : ""}${job.index < jobIndex ? " is-past" : ""}`}
            style={{ left: `${(job.start * 100).toFixed(3)}%`, width: `${((job.end - job.start) * 100).toFixed(3)}%` }}
          />
        ))}
        <span className="hud-track__fill" />
      </div>
      <div className="hud-track__marks" aria-hidden="true">
        {marks.deaths.map((mark) => (
          <span
            key={`d${mark.job}`}
            className="hud-track__mark hud-track__mark--death"
            style={{ left: `${(mark.at * 100).toFixed(3)}%` }}
            data-count={mark.minds.length > 1 ? mark.minds.length : undefined}
          />
        ))}
        {marks.births.map((mark) => (
          <span key={`b${mark.job}`} className="hud-track__mark hud-track__mark--birth" style={{ left: `${(mark.at * 100).toFixed(3)}%` }} />
        ))}
      </div>
      <span className="hud-track__head" aria-hidden="true" />
      {hover === null ? null : <Tip timeline={timeline} at={hover} />}
    </div>
  );
}

/**
 * The clean view's only control: the bar alone, slim, along the bottom edge, with a switch to bring the
 * panels back that shows when pointed at or focused. The keys still work (Space, ←/→, H).
 */
export function SlimScrubber({
  timeline,
  jobIndex,
  onSeek,
  onShow,
}: Pick<ScrubberProps, "timeline" | "jobIndex" | "onSeek"> & { readonly onShow: () => void }) {
  const { track } = useClockPaint(timeline);
  return (
    <section className="hud-slim" aria-label="Replay position">
      <Track timeline={timeline} jobIndex={jobIndex} onSeek={onSeek} trackRef={track} />
      <button
        type="button"
        className="hud-iconbtn hud-slim__show"
        onClick={onShow}
        aria-label="Show the panels"
        aria-keyshortcuts="H"
        title="Show the panels (H)"
      >
        <Icon name="eye" />
      </button>
    </section>
  );
}

export function Scrubber({ timeline, jobIndex, playing, speed, onToggle, onSeek, onPrevious, onNext, onSpeed, extra }: ScrubberProps) {
  const { track, time } = useClockPaint(timeline);
  return (
    <section className="hud-panel hud-scrub" aria-label="Replay controls">
      <div className="hud-scrub__transport">
        <button type="button" className="hud-iconbtn" onClick={onPrevious} aria-label="Previous job" aria-keyshortcuts="ArrowLeft" title="Previous job (←)">
          <Icon name="previous" />
        </button>
        <button
          type="button"
          className="hud-play"
          onClick={onToggle}
          aria-label={playing ? "Pause" : "Play"}
          aria-keyshortcuts="Space"
          title={playing ? "Pause (Space)" : "Play (Space)"}
        >
          <Icon name={playing ? "pause" : "play"} size={18} />
        </button>
        <button type="button" className="hud-iconbtn" onClick={onNext} aria-label="Next job" aria-keyshortcuts="ArrowRight" title="Next job (→)">
          <Icon name="next" />
        </button>
        <span className="hud-scrub__time">
          <span ref={time} />
          <span className="hud-scrub__total"> / {clock(timeline.duration)}</span>
        </span>
      </div>
      <Track timeline={timeline} jobIndex={jobIndex} onSeek={onSeek} trackRef={track} />
      <div className="hud-speeds" role="group" aria-label="Playback speed">
        {SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            className="hud-speed"
            aria-pressed={speed === value}
            aria-keyshortcuts={speedKey(value)}
            title={`${value}× (key ${speedKey(value)})`}
            onClick={() => onSpeed(value)}
          >
            {value}×
          </button>
        ))}
      </div>
      {extra === undefined ? null : <div className="hud-scrub__extra">{extra}</div>}
    </section>
  );
}
