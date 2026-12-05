/**
 * A desk stands only while a mind sits at it: it pops up with a little bounce when its mind is born and
 * sinks into the floor after its mind has left, so the floor grows and shrinks with the population. Pure,
 * one spring per desk; the desks' instanced meshes read the values.
 */

export interface DeskSpring {
  /** The desk's scale, 0 (gone) to 1, briefly past 1 as it bounces up. */
  value: number;
  velocity: number;
}

/** Stiff and a little underdamped on the way up (a bounce), critically damped on the way down. */
const STIFFNESS = 170;
const DAMPING_UP = 13;
const DAMPING_DOWN = 2 * Math.sqrt(STIFFNESS);
const STEP = 1 / 120;

export const newSpring = (value = 0): DeskSpring => ({ value, velocity: 0 });

/** Moves a desk's spring towards standing (1) or gone (0) by `dt` seconds; returns whether it moved. */
export function stepSpring(spring: DeskSpring, standing: boolean, dt: number): boolean {
  const target = standing ? 1 : 0;
  if (spring.value === target && spring.velocity === 0) return false;
  const damping = standing ? DAMPING_UP : DAMPING_DOWN;
  let left = Math.min(Math.max(dt, 0), 0.1);
  while (left > 1e-9) {
    const h = Math.min(STEP, left);
    spring.velocity += (STIFFNESS * (target - spring.value) - damping * spring.velocity) * h;
    spring.value += spring.velocity * h;
    left -= h;
  }
  if (!standing && spring.value <= 0) {
    spring.value = 0;
    spring.velocity = 0;
  }
  if (Math.abs(target - spring.value) < 1e-3 && Math.abs(spring.velocity) < 1e-2) {
    spring.value = target;
    spring.velocity = 0;
  }
  return true;
}

/** Which desks have a mind at them now, by the desk's index across the floor. */
export function occupiedSlots(present: Iterable<string>, slotOf: (id: string) => number | undefined): Set<number> {
  const occupied = new Set<number>();
  for (const id of present) {
    const slot = slotOf(id);
    if (slot !== undefined) occupied.add(slot);
  }
  return occupied;
}
