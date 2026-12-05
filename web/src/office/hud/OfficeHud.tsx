import { HudLayout } from "./HudLayout";
import { useRunTimeline } from "./useHud";
import "./hud.css";
import "./bar.css";
import "./panels.css";
import "./bids.css";
import "./side.css";
import "./dossier.css";
import "./stage.css";
import "./overlays.css";

/** The panels over the floor: they wait for the run's timeline, then follow the office's clock. */
export function OfficeHud() {
  const timeline = useRunTimeline();
  if (timeline === null) return <div className="office-hud" aria-label="Office panels" aria-busy="true" />;
  if (timeline.jobs.length === 0) {
    return (
      <div className="office-hud hud" aria-label="Office panels">
        <p className="hud-panel hud-empty">This run has no jobs to replay yet.</p>
      </div>
    );
  }
  // A new run starts the panels afresh: folds, the job being watched and the open overlays.
  return <HudLayout key={timeline.run} timeline={timeline} />;
}
