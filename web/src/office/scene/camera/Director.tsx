import { CameraControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type CameraControlsImpl from "camera-controls";
import { useEffect, useRef } from "react";
import { Box3, Vector3 } from "three";
import { useOffice } from "../../store";
import { mindPosition, useBus, type FloorBus } from "../bus";
import {
  CFO_VIEW,
  framingFor,
  LIMITS,
  poseOf,
  shotKey,
  type Shot,
} from "./shots";

/**
 * The camera. It opens on the CFO's balcony; while the replay plays it eases between the shots the timeline
 * calls (or always, in director mode), holding each long enough to read; the viewer can orbit and zoom at
 * any time, and the director waits until they have let go for a while. Selecting a mind flies to it.
 */

/** Seconds without a touch before the director takes the camera back: in replay, and in director mode. */
const IDLE = { replay: 6, director: 2.5 } as const;
/** The least time a shot is held, in real seconds, so the camera never twitches between quick phases. */
const HOLD = 2.4;
/** From this speed on, the director stays wide: close shots would flash by. */
const WIDE_FROM_SPEED = 4;

const BOUNDARY = new Box3(
  new Vector3(-13.5, 0, -9.5),
  new Vector3(13.5, 5.5, 9.5),
);

interface DirectorState {
  lastInput: number;
  lastMove: number;
  shotKey: string;
  selected: string | null;
}

const now = (): number => performance.now() / 1000;

function goTo(controls: CameraControlsImpl, bus: FloorBus, shot: Shot): void {
  const framing = framingFor(shot, {
    layout: bus.layout,
    aspect: bus.aspect,
    mindAt: (id) => mindPosition(bus, id),
  });
  const { position, target } = poseOf(framing);
  void controls.setLookAt(
    position[0],
    position[1],
    position[2],
    target[0],
    target[1],
    target[2],
    true,
  );
}

/** The shot the director wants now, or null to leave the camera where it is. */
function wantedShot(bus: FloorBus, state: DirectorState): Shot | null {
  const office = useOffice.getState();
  const idle = now() - state.lastInput;
  const playing = bus.source.ownClock || office.playing;
  const directing =
    office.mode === "director"
      ? idle > IDLE.director
      : playing && idle > IDLE.replay && office.selected === null;
  if (!directing) return null;
  return office.speed >= WIDE_FROM_SPEED ? { kind: "wide" } : bus.floor.shot;
}

export function Director() {
  const bus = useBus();
  const controls = useRef<CameraControlsImpl>(null);
  const state = useRef<DirectorState>({
    lastInput: now(),
    lastMove: 0,
    shotKey: "",
    selected: null,
  }).current;

  const size = useThree((three) => three.size);
  useEffect(() => {
    const camera = controls.current;
    if (camera === null) return;
    camera.setBoundary(BOUNDARY);
    camera.smoothTime = 0.85;
    camera.draggingSmoothTime = 0.12;
    const aspect = size.width / Math.max(1, size.height);
    const { position, target } = poseOf(
      framingFor(
        { kind: "cfo" },
        { layout: bus.layout, aspect, mindAt: () => null },
      ),
    );
    void camera.setLookAt(...position, ...target, false);
    // Only on opening: later resizes leave the camera where the viewer or the director put it.
  }, []);

  useFrame(() => {
    const camera = controls.current;
    if (camera === null) return;
    const office = useOffice.getState();
    if (office.selected !== state.selected) {
      state.selected = office.selected;
      if (office.selected !== null && bus.byId.has(office.selected)) {
        goTo(camera, bus, { kind: "mind", mind: office.selected });
        state.lastInput = now();
        state.shotKey = "";
      }
    }
    const shot = wantedShot(bus, state);
    if (shot === null) {
      state.shotKey = "";
      return;
    }
    const key = `${shotKey(shot)}@${bus.aspect.toFixed(2)}`;
    if (key === state.shotKey || now() - state.lastMove < HOLD) return;
    state.shotKey = key;
    state.lastMove = now();
    goTo(camera, bus, shot);
  });

  const touched = () => {
    state.lastInput = now();
  };
  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={LIMITS.minDistance}
      maxDistance={LIMITS.maxDistance}
      minPolarAngle={LIMITS.minPolar}
      maxPolarAngle={LIMITS.maxPolar}
      minAzimuthAngle={LIMITS.minAzimuth}
      maxAzimuthAngle={LIMITS.maxAzimuth}
      dollyToCursor
      onControlStart={touched}
      onControl={touched}
    />
  );
}
