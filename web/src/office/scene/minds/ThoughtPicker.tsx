import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Vector3 } from "three";
import { useOffice } from "../../store";
import { useBus } from "../bus";
import { pickThoughts, type ThoughtCandidate } from "./thoughts";

/**
 * Chooses, a few times a second, which thinking minds write their thought out (see thoughts.ts) and puts
 * the choice on the bus for the minds' bubbles. Not every frame, so the choice holds still as the camera
 * eases between shots.
 */

const EVERY = 0.4;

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
      const onScreen = Math.abs(point.x) < 0.92 && Math.abs(point.y) < 0.92 && point.z < 1;
      candidates.push({ id: mind.id, forced: mind.spotlight || mind.id === selected, distance, onScreen });
    }
    bus.thoughts = pickThoughts(candidates, bus.thoughts);
  }, -1);
  return null;
}
