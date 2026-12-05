import type { Pose } from "../../timeline/now";

/**
 * How a mind moves in each pose: pure functions of (pose, progress, t, seed) that return offsets from the
 * seated rest pose. `progress` (0..1) is how far into the pose the mind is; `t` is a free-running clock in
 * seconds for breathing and fidgets; `seed` (0..1) keeps neighbours from moving in step. The scene eases
 * toward these each frame, so switching pose never pops.
 */

export interface Motion {
  /** Lift of the whole body (hops, jumps, breathing). */
  readonly y: number;
  /** Vertical scale: below 1 squashes, above 1 stretches. */
  readonly squash: number;
  /** Lean forward (+) or back (−), radians. */
  readonly lean: number;
  /** Turn about the vertical, radians; negative turns to the monitor at the desk's −x end. */
  readonly turn: number;
  /** Head tilt to the side, radians. */
  readonly headTilt: number;
  /** Head nod: down (+) or up (−), radians. */
  readonly headNod: number;
  /** Arm raise, radians: 0 hangs by the side, about 2.8 is straight up. */
  readonly armL: number;
  readonly armR: number;
  /** The awake ring under the mind, 0..1. */
  readonly glow: number;
  /** The bid paddle, 0 lowered to 1 held up. */
  readonly paddle: number;
  /** The cardboard box of a mind leaving, 0..1. */
  readonly box: number;
  /** How brightly its monitor shows its role colour, 0..1. */
  readonly screen: number;
  /** The thinking dots, 0..1. */
  readonly dots: number;
  /** Where it is on its way between the lift (0) and its desk (1). */
  readonly travel: number;
  readonly opacity: number;
}

export const REST: Motion = {
  y: 0,
  squash: 1,
  lean: 0,
  turn: 0,
  headTilt: 0,
  headNod: 0,
  armL: 0.12,
  armR: 0.12,
  glow: 0,
  paddle: 0,
  box: 0,
  screen: 0.12,
  dots: 0,
  travel: 1,
  opacity: 1,
};

const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value);

/** Hermite ease from 0 at `from` to 1 at `to`. */
export function smooth(from: number, to: number, value: number): number {
  const k = clamp01((value - from) / (to - from));
  return k * k * (3 - 2 * k);
}

/** Rises over the first `edge` of the span and falls over the last, 1 in between. */
const hold = (p: number, edge: number): number => smooth(0, edge, p) * (1 - smooth(1 - edge, 1, p));

function breathing(t: number, seed: number): Pick<Motion, "y" | "squash"> {
  const wave = Math.sin((t + seed * 7.3) * 2.1);
  return { y: 0.012 * wave, squash: 1 + 0.02 * wave };
}

function idle(_p: number, t: number, seed: number): Motion {
  return {
    ...REST,
    ...breathing(t, seed),
    headTilt: 0.06 * Math.sin(t * 0.6 + seed * 9),
    turn: 0.1 * Math.sin(t * 0.33 + seed * 5),
  };
}

function thinking(p: number, t: number, seed: number): Motion {
  const tilt = smooth(0, 0.25, p);
  return {
    ...REST,
    ...breathing(t, seed),
    headTilt: (seed < 0.5 ? -0.3 : 0.3) * tilt,
    headNod: -0.08 * tilt,
    armR: 0.12 + 1.45 * tilt,
    dots: hold(p, 0.12),
  };
}

function awake(p: number, t: number, seed: number): Motion {
  const up = smooth(0, 0.2, p);
  return {
    ...REST,
    y: 0.06 * up + breathing(t, seed).y,
    squash: 1 + 0.05 * up,
    lean: -0.08 * up,
    headNod: -0.12 * up,
    armL: 0.12 + 0.25 * up,
    armR: 0.12 + 0.25 * up,
    glow: up,
  };
}

function bidding(p: number, t: number, seed: number): Motion {
  const raise = smooth(0, 0.22, p);
  const eager = Math.abs(Math.sin(t * 7 + seed * 4));
  return {
    ...REST,
    y: (0.04 + 0.03 * eager) * raise,
    squash: 1 + 0.03 * raise,
    lean: 0.06 * raise,
    headNod: -0.15 * raise,
    armR: 0.12 + 2.55 * raise,
    paddle: raise,
    glow: 0.55 * raise,
  };
}

function acting(p: number, t: number, seed: number): Motion {
  const k = smooth(0, 0.18, p);
  const tap = Math.sin(t * 24 + seed * 3);
  return {
    ...REST,
    y: 0.008 * tap * k,
    turn: -0.55 * k,
    lean: 0.16 * k,
    headNod: 0.12 * k,
    armL: 0.12 + (0.95 + 0.12 * tap) * k,
    armR: 0.12 + (0.95 - 0.12 * tap) * k,
    screen: 0.12 + 0.88 * k,
  };
}

function writing(p: number, t: number, seed: number): Motion {
  const k = smooth(0, 0.15, p);
  const tap = Math.sin(t * 28 + seed * 3);
  return {
    ...REST,
    lean: 0.22 * k,
    headNod: 0.3 * k,
    armL: 0.12 + (0.9 + 0.14 * tap) * k,
    armR: 0.12 + (0.9 - 0.14 * tap) * k,
    screen: 0.12 + 0.5 * k,
  };
}

function cheering(p: number, t: number, seed: number): Motion {
  const landed = 1 - smooth(0.86, 1, p);
  const jump = Math.sin(Math.PI * ((p * 2) % 1)) * landed;
  const arms = hold(p, 0.12);
  return {
    ...REST,
    y: 0.5 * jump + breathing(t, seed).y,
    squash: 1 + 0.12 * jump - 0.08 * (1 - jump) * landed,
    headNod: -0.25 * arms,
    armL: 0.12 + 2.6 * arms,
    armR: 0.12 + 2.6 * arms,
  };
}

function slumped(p: number, t: number, _seed: number): Motion {
  const k = smooth(0, 0.3, p);
  return {
    ...REST,
    y: -0.1 * k + 0.012 * Math.sin(t * 1.3) * k,
    squash: 1 - 0.13 * k,
    lean: 0.3 * k,
    headNod: 0.42 * k,
    armL: 0.05,
    armR: 0.05,
    screen: 0.12 - 0.08 * k,
  };
}

function leaving(p: number, _t: number, _seed: number): Motion {
  const box = smooth(0, 0.08, p);
  return {
    ...REST,
    box,
    armL: 0.12 + 1.15 * box,
    armR: 0.12 + 1.15 * box,
    headNod: 0.22 * box,
    travel: 1 - smooth(0.1, 0.85, p),
    opacity: 1 - smooth(0.84, 1, p),
    screen: 0.02,
  };
}

function arriving(p: number, t: number, _seed: number): Motion {
  const swing = Math.sin(t * 9);
  const moving = hold(p, 0.1);
  return {
    ...REST,
    armL: 0.35 + 0.35 * swing * moving,
    armR: 0.35 - 0.35 * swing * moving,
    headNod: -0.1 * moving,
    travel: smooth(0.06, 0.88, p),
    opacity: smooth(0, 0.1, p),
  };
}

const POSES: Readonly<Record<Pose, (p: number, t: number, seed: number) => Motion>> = {
  idle,
  thinking,
  awake,
  bidding,
  acting,
  writing,
  cheering,
  slumped,
  leaving,
  arriving,
};

/** The offsets for a pose at `progress`, on the free-running clock `t`. Unknown inputs fall back to rest. */
export function motionFor(pose: Pose, progress: number, t: number, seed: number): Motion {
  const move = POSES[pose] ?? idle;
  const p = Number.isFinite(progress) ? clamp01(progress) : 0;
  return move(p, Number.isFinite(t) ? t : 0, clamp01(seed));
}

/** A steady 0..1 seed for a mind, from its id, so its fidgets are its own. */
export function seedOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return ((hash >>> 0) % 10_000) / 10_000;
}
