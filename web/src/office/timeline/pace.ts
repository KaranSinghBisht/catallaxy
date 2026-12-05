/**
 * How long each part of a job lasts in the replay, in seconds at 1× speed. A job of four steps takes about
 * 25 s; a run of 63 jobs about 25 minutes, or under two minutes at 16×.
 */
export const PACE = {
  /** The client's brief lands on the board. */
  brief: 2.5,
  /** Every living mind is asked whether to act; thought bubbles. */
  wake: 1.4,
  /** The minds that want the step raise their paddles; the gavel falls. */
  bid: 1.3,
  /** The winner uses its tool (or writes the memo) and pays its bid. */
  act: 2.4,
  /** The checker stamps the score. */
  score: 1.6,
  /** Coins flow from the client and the house along the path of minds. */
  settle: 2.6,
  /** Every third job: the house collects rent from every desk. */
  rent: 1.8,
  /** The bankrupt walk out; the newborn walk in. */
  lifecycle: 3.2,
  /** A breath before the next job. */
  gap: 0.6,
} as const;
