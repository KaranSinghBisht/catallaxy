import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Vector3 } from "three";
import { useOffice } from "../../store";
import { useBus, type FloorBus } from "../bus";
import { pickThoughts, type ThoughtCandidate } from "./thoughts";

/**
 * Chooses, a few times a second, which thinking minds write their thought out (see thoughts.ts) and puts
 * the choice on the bus for the minds' bubbles. Not every frame, so the choice holds still as the camera
 * eases between shots. Only minds inside the rectangle the panels leave clear count as near the camera.
 */

const EVERY = 0.4;
/** How far inside the clear rectangle's edge a head must be to count as in view, as a share of its size. */
const MARGIN = 0.06;

function inClear(clear: FloorBus["clear"], point: Vector3): boolean {
  const x = (clear.right - clear.left) * MARGIN;
  const y = (clear.top - clear.bottom) * MARGIN;
  return point.z < 1 && point.x > clear.left + x && point.x < clear.right - x && point.y > clear.bottom + y && point.y < clear.top - y;
}

export function ThoughtPicker() {
  const bus = useBus();
  const last = useRef(-Infinity);
  const point = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (bus.clock - last.current < EVERY) return;
    last.current = bus.clock;
    const selected = useOffice.getState().selected;
    const candidates: ThoughtCandidate[] = [];
    for (const mind of bus.floor.minds) {
      const figure = bus.figures.get(mind.id);
      if (mind.bubble?.kind !== "thought" || figure === undefined) continue;
      const distance = camera.position.distanceTo(figure.position);
      point.set(figure.position.x, figure.headY, figure.position.z).project(camera);
      candidates.push({ id: mind.id, forced: mind.spotlight || mind.id === selected, distance, onScreen: inClear(bus.clear, point) });
    }
    bus.thoughts = pickThoughts(candidates, bus.thoughts);
  }, -1);
  return null;
}
