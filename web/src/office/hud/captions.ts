import { captionAt, type Caption } from "../timeline/narrate";
import type { MindId, Seconds, Timeline } from "../timeline/types";

/**
 * The subtitle bar's memory: the sentence on screen and the one fading out under it. Between jobs there is
 * no sentence, so the last one stays (faded) rather than the bar going blank. Pure, so it can be tested.
 */

export interface ShownCaption {
  readonly caption: Caption;
  /** Grows with every new sentence: React keys, so each one fades in afresh. */
  readonly id: number;
}

export interface CaptionTrack {
  readonly current: ShownCaption | null;
  readonly leaving: ShownCaption | null;
}

export const EMPTY_TRACK: CaptionTrack = { current: null, leaving: null };

export interface CaptionNow {
  readonly caption: Caption | null;
  /** No sentence belongs to this instant (between jobs, a job without rent or births): `caption` is the last one. */
  readonly resting: boolean;
}

const LOOK_BACK: Seconds = 0.2;
/** Longer than the longest stretch without a sentence: a gap, an empty lifecycle and an empty rent day. */
const LOOK_BACK_MOST: Seconds = 8;

/**
 * The sentence for an instant or, when it has none, the last one before it, so a pause between jobs keeps
 * the sentence the floor just played, even after a seek.
 */
export function captionNear(timeline: Timeline, t: Seconds): CaptionNow {
  const now = captionAt(timeline, t);
  if (now !== null) return { caption: now, resting: false };
  for (let back = LOOK_BACK; back <= LOOK_BACK_MOST && t - back >= 0; back += LOOK_BACK) {
    const earlier = captionAt(timeline, t - back);
    if (earlier !== null) return { caption: earlier, resting: true };
  }
  return { caption: null, resting: true };
}

const same = (a: Caption, b: Caption): boolean => a.text === b.text && a.tone === b.tone;

/** The track after the clock reaches a moment with this caption; the same object when nothing changes. */
export function nextTrack(track: CaptionTrack, caption: Caption | null): CaptionTrack {
  const { current } = track;
  if (caption === null || (current !== null && same(current.caption, caption))) return track;
  return { current: { caption, id: (current?.id ?? 0) + 1 }, leaving: current };
}

/** The track once the old sentence has faded out. */
export const settled = (track: CaptionTrack): CaptionTrack => (track.leaving === null ? track : { ...track, leaving: null });

export interface CaptionPart {
  readonly text: string;
  /** Set when this part is a mind's id the viewer can click. */
  readonly mind: MindId | null;
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Splits a sentence around the minds it names, so each id can be drawn as a button. */
export function splitMinds(text: string, minds: readonly MindId[]): readonly CaptionPart[] {
  const ids = [...new Set(minds)].filter((id) => id.length > 0).sort((a, b) => b.length - a.length);
  if (ids.length === 0) return [{ text, mind: null }];
  const pattern = new RegExp(`(?<![\\w.-])(${ids.map(escape).join("|")})(?![\\w-])`, "g");
  const parts: CaptionPart[] = [];
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index;
    if (at > from) parts.push({ text: text.slice(from, at), mind: null });
    parts.push({ text: match[0], mind: match[0] });
    from = at + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), mind: null });
  return parts;
}
