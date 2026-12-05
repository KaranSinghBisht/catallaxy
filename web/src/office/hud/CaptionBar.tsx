import { useCallback, useMemo, useState } from "react";
import { useOffice } from "../store";
import { captionAt, type Caption } from "../timeline/narrate";
import type { MindId, Timeline } from "../timeline/types";
import { EMPTY_TRACK, nextTrack, settled, splitMinds, type ShownCaption } from "./captions";
import { momentKey, type Moment } from "./moment";
import { useReducedMotion } from "./useHud";

/**
 * The subtitle bar above the replay controls: one plain sentence for what the floor shows (`captionAt`).
 * It stays in the clean view, because it is the video's subtitles.
 */

/** The sentence for the current moment, worked out only when the moment changes, never every frame. */
export function useCaption(timeline: Timeline, moment: Moment): Caption | null {
  const key = momentKey(moment);
  // The caption is the same everywhere inside one moment (tested), so the key is all it depends on.
  return useMemo(() => captionAt(timeline, useOffice.getState().t), [timeline, key]);
}

function Sentence({ shown, onSelect }: { readonly shown: ShownCaption; readonly onSelect: (id: MindId) => void }) {
  const parts = splitMinds(shown.caption.text, shown.caption.minds);
  return (
    <>
      {parts.map((part, index) =>
        part.mind === null ? (
          <span key={index}>{part.text}</span>
        ) : (
          <button key={index} type="button" className="hud-caption__mind" onClick={() => onSelect(part.mind ?? "")} aria-label={`Show ${part.mind}`}>
            {part.text}
          </button>
        ),
      )}
    </>
  );
}

export interface CaptionBarProps {
  readonly caption: Caption | null;
  /** Screen readers hear each sentence only when the replay is slow enough to follow. */
  readonly announce: boolean;
  readonly onSelect: (id: MindId) => void;
}

export function CaptionBar({ caption, announce, onSelect }: CaptionBarProps) {
  const instant = useReducedMotion();
  const [track, setTrack] = useState(EMPTY_TRACK);
  const next = nextTrack(track, caption);
  if (next !== track) setTrack(next);
  const onFaded = useCallback(() => setTrack(settled), []);
  const { current, leaving } = next;
  if (current === null) return null;
  const resting = caption === null;
  return (
    <div className={`hud-caption hud-caption--${current.caption.tone}${resting ? " is-resting" : ""}`} role="status" aria-live={announce ? "polite" : "off"}>
      {leaving !== null && !instant ? (
        <p key={leaving.id} className="hud-caption__line is-leaving" aria-hidden="true" onAnimationEnd={onFaded}>
          <Sentence shown={leaving} onSelect={onSelect} />
        </p>
      ) : null}
      <p key={current.id} className="hud-caption__line is-entering">
        <Sentence shown={current} onSelect={onSelect} />
      </p>
    </div>
  );
}

/** The bar wired to the office's clock. */
export function Captions({ timeline, moment, onSelect }: { readonly timeline: Timeline; readonly moment: Moment; readonly onSelect: (id: MindId) => void }) {
  const caption = useCaption(timeline, moment);
  const announce = useOffice((state) => state.speed <= 2);
  return <CaptionBar caption={caption} announce={announce} onSelect={onSelect} />;
}
