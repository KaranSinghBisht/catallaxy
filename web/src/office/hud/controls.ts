import { useOffice, type Speed } from "../store";
import { jobIndexAt } from "../timeline/locate";
import type { MindId, Seconds, Timeline } from "../timeline/types";
import { nextJob, previousJob } from "./moment";

/** What the panels can do to the clock. Each reads the store when called, so the callbacks stay stable. */

export interface Controls {
  readonly toggle: () => void;
  readonly seek: (t: Seconds) => void;
  readonly previous: () => void;
  readonly next: () => void;
  readonly speed: (speed: Speed) => void;
  readonly select: (mind: MindId | null) => void;
  /** Plays a job from its brief at 1× with the director's camera. */
  readonly playJob: (job: number) => void;
  /** Plays the whole run from the start at 16×. */
  readonly watchRun: () => void;
  readonly explore: () => void;
}

export function controlsFor(timeline: Timeline): Controls {
  const office = () => useOffice.getState();
  return {
    toggle: () => office().toggle(),
    seek: (t) => office().seek(t),
    previous: () => {
      const { t } = office();
      office().jumpToJob(previousJob(timeline, t, jobIndexAt(timeline, t)));
    },
    next: () => office().jumpToJob(nextJob(timeline, jobIndexAt(timeline, office().t))),
    speed: (speed) => office().setSpeed(speed),
    select: (mind) => office().select(mind),
    playJob: (job) => {
      office().setMode("director");
      office().setSpeed(1);
      office().jumpToJob(job);
      office().play();
    },
    watchRun: () => {
      office().setMode("replay");
      office().seek(0);
      office().setSpeed(16);
      office().play();
    },
    explore: () => office().setMode("replay"),
  };
}

/** Once a watch is over, rests on its last job's last instant and hands back control. */
export function finishWatching(timeline: Timeline, watched: number): void {
  const job = timeline.jobs[watched];
  const state = useOffice.getState();
  state.pause();
  if (job !== undefined) state.seek(job.phases.end - 0.05);
  state.setMode("replay");
}
