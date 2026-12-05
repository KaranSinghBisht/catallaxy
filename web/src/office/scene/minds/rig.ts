import type { Group, Mesh } from "three";
import type { Figure, Seat } from "../bus";
import { BEAN } from "./beanKit";
import { REST, smooth, type Motion } from "./motion";
import { pointOnRoute } from "./paths";

/**
 * Turns a mind's motion into its parts' transforms each frame. The motion is eased toward the pose's target
 * so a change of pose glides instead of popping; travel and fading follow closely, since they carry the mind
 * between the lift and its desk.
 */

export interface RigParts {
  readonly root: Group;
  readonly body: Group;
  readonly head: Group;
  readonly armL: Group;
  readonly armR: Group;
  readonly paddle: Group;
  readonly box: Mesh;
  readonly eyes: Mesh;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export interface RigState {
  readonly motion: Mutable<Motion>;
  heading: number;
  ready: boolean;
}

const KEYS = Object.keys(REST) as (keyof Motion)[];
const CLOSE: ReadonlySet<keyof Motion> = new Set(["travel", "opacity"]);

export function newRigState(): RigState {
  return { motion: { ...REST }, heading: 0, ready: false };
}

/** Eases the state's motion toward `target` over `delta` seconds. */
export function easeMotion(state: RigState, target: Motion, delta: number): void {
  if (!state.ready) {
    Object.assign(state.motion, target);
    state.ready = true;
    return;
  }
  const soft = 1 - Math.exp(-delta * 14);
  const close = 1 - Math.exp(-delta * 40);
  for (const key of KEYS) state.motion[key] += (target[key] - state.motion[key]) * (CLOSE.has(key) ? close : soft);
}

function turnToward(from: number, to: number, k: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * k;
}

/** A blink every few seconds, out of step between minds: the eyes' vertical scale. */
export function blink(clock: number, seed: number): number {
  const period = 3.1 + seed * 2.6;
  const phase = (clock + seed * 11) % period;
  return phase < 0.13 ? 0.12 : 1;
}

/** Places the mind on its route or at its desk and poses its parts; returns where its body's base is. */
export function poseRig(parts: RigParts, state: RigState, seat: Seat, delta: number, eyes: number): [number, number, number] {
  const m = state.motion;
  const seated = m.travel >= 0.999;
  const at = seated ? { position: seat.slot.seat, heading: 0 } : pointOnRoute(seat.route, m.travel);
  state.heading = turnToward(state.heading, at.heading, 1 - Math.exp(-delta * 12));
  const lift = BEAN.seatHeight * smooth(0.9, 1, m.travel);
  const [x, hop, z] = at.position;
  parts.root.position.set(x, hop + m.y, z);
  parts.root.rotation.y = state.heading + m.turn;
  const squash = m.squash;
  const thin = 1 / Math.sqrt(squash);
  parts.body.position.y = lift;
  parts.body.rotation.x = m.lean;
  parts.body.scale.set(thin, squash, thin);
  parts.head.rotation.set(m.headNod, 0, m.headTilt);
  parts.armL.rotation.x = -m.armL;
  parts.armR.rotation.x = -m.armR;
  parts.paddle.visible = m.paddle > 0.02;
  parts.paddle.scale.setScalar(Math.max(m.paddle, 0.001));
  parts.paddle.rotation.x = m.armR;
  parts.box.visible = m.box > 0.02;
  parts.box.scale.setScalar(Math.max(m.box, 0.001));
  parts.eyes.scale.y = eyes;
  parts.root.visible = m.opacity > 0.01;
  return [x, hop + m.y + lift, z];
}

/** Publishes the mind's look for the effects drawn for every mind at once. */
export function publish(figure: Figure, state: RigState, base: [number, number, number]): void {
  const m = state.motion;
  figure.position.set(base[0], base[1], base[2]);
  figure.headY = base[1] + BEAN.top * m.squash;
  figure.dots = m.dots * m.opacity;
  figure.glow = m.glow * m.opacity;
  figure.screen = m.screen;
  figure.opacity = m.opacity;
  figure.seated = m.travel >= 0.999;
}
