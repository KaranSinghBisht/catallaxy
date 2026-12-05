import type { TourNow } from "./useOverlays";

/** The small card under the top bar while the tour plays: which stop, why it is worth watching, and Skip. */
export function TourCard({ tour, onSkip }: { readonly tour: TourNow; readonly onSkip: () => void }) {
  const last = tour.number === tour.count;
  return (
    <section key={tour.stop.job} className="hud-tour" aria-label="Tour">
      <div className="hud-tour__text">
        <p className="hud-tour__head">
          <span className="hud-tour__count">
            Tour {tour.number} of {tour.count}
          </span>
          <span aria-hidden="true"> · </span>
          <strong>{tour.stop.title}</strong>
        </p>
        <p className="hud-tour__line">{tour.stop.line}</p>
      </div>
      <button type="button" className="hud-tour__skip" onClick={onSkip} aria-keyshortcuts="N" title={last ? "End the tour (N)" : "Skip to the next stop (N)"}>
        {last ? "End tour" : "Skip"} <kbd>N</kbd>
      </button>
    </section>
  );
}

/** The captions switch beside the sound switch in the control bar. */
export function CaptionsToggle({ on, onToggle }: { readonly on: boolean; readonly onToggle: () => void }) {
  return (
    <button type="button" className="hud-cc" aria-pressed={on} aria-keyshortcuts="C" title={on ? "Hide the captions (C)" : "Show the captions (C)"} onClick={onToggle}>
      CC
    </button>
  );
}
