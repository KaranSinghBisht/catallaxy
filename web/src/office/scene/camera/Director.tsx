import { CameraControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type CameraControlsImpl from "camera-controls";
import { useEffect, useRef } from "react";
import { Box3, Vector3 } from "three";
import { useOffice } from "../../store";
import { mindPosition, useBus, type FloorBus } from "../bus";
import { framingFor, LIMITS, poseOf, shotKey, type Shot } from "./shots";

/**
 * The camera. It opens on the wide shot of the whole diorama and drifts a few degrees to and fro while the
 * replay is paused; while it plays it eases between the shots the timeline calls (or always, in director
 * mode), holding each long enough to read. The viewer can orbit and zoom at any time, and the director
 * waits until they have let go for a while. Selecting a mind flies to it; clicking the CFO, to the balcony.
 */

/** Seconds without a touch before the director takes the camera back: in replay, and in director mode. */
const IDLE = { replay: 6, director: 2.5 } as const;
/**
 * The least time a wide or board shot is held, in real seconds, so the camera never twitches between quick
 * phases. The shots of what matters most (the acting mind, the client's score, the door) cut in at once.
 */
const HOLD = 1.8;
const URGENT: ReadonlySet<Shot["kind"]> = new Set(["mind", "client", "door"]);
/** How quickly the camera eases to a shot (camera-controls' smooth time): urgent shots arrive in about a second. */
const SMOOTH = { cut: 0.38, ease: 0.6 } as const;
/** From this speed on, the director stays wide: close shots would flash by. */
const WIDE_FROM_SPEED = 4;
/** The paused drift: this far each way (radians), over this many seconds, after this long untouched. */
const DRIFT = { amplitude: 0.055, period: 34, after: 2.5 } as const;

const BOUNDARY = new Box3(
  new Vector3(-13.5, 0, -9.5),
  new Vector3(13.5, 5.5, 9.5),
);

interface DirectorState {
  /** When the viewer last touched the camera (never, at first: the director steers from the first frame). */
  lastInput: number;
  lastMove: number;
  shotKey: string;
  selected: string | null;
  request: number;
  /** The drift's phase in seconds, or null while not drifting. */
  drift: number | null;
  /** The last shot the camera was sent to, and the canvas size it was framed for. */
  shot: Shot;
  framedFor: string;
}

const now = (): number => performance.now() / 1000;

const sizeKey = (bus: FloorBus): string =>
  `${bus.viewport.width}x${bus.viewport.height}`;

function goTo(
  controls: CameraControlsImpl,
  bus: FloorBus,
  shot: Shot,
  smooth = true,
): void {
  const framing = framingFor(shot, {
    layout: bus.layout,
    viewport: bus.viewport,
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
    smooth,
  );
}

/** Sends the camera to a shot and remembers it, so a resize can frame it again. */
function send(
  camera: CameraControlsImpl,
  bus: FloorBus,
  state: DirectorState,
  shot: Shot,
  smooth = true,
): void {
  camera.smoothTime = URGENT.has(shot.kind) ? SMOOTH.cut : SMOOTH.ease;
  goTo(camera, bus, shot, smooth);
  state.shot = shot;
  state.framedFor = sizeKey(bus);
  state.lastMove = now();
}

/** Frames the last shot again when the canvas changes size, unless the viewer has moved the camera since. */
function reframe(
  camera: CameraControlsImpl,
  bus: FloorBus,
  state: DirectorState,
): void {
  if (state.framedFor === sizeKey(bus) || state.lastInput > state.lastMove)
    return;
  send(camera, bus, state, state.shot, false);
  state.drift = null;
}

/** Whether the director is steering now: in director mode, or while the replay plays, once let go. */
function directing(bus: FloorBus, state: DirectorState): boolean {
  const office = useOffice.getState();
  const idle = now() - state.lastInput;
  if (office.mode === "director") return idle > IDLE.director;
  return (
    (bus.source.ownClock || office.playing) &&
    idle > IDLE.replay &&
    office.selected === null
  );
}

/**
 * The shot to be on now. Each step the timeline calls wide while every mind decides whether to bid (about
 * 1.4 s at 1x), then the board for the bids (1.3 s), then the acting mind (2.4 s): too quick to fly between.
 * So the director stays where it is through the deciding, and from step 2 on through the bidding as well
 * (the bids show as bubbles over the minds and in the panels): the board gets the brief and step 1, and
 * the camera then cuts from one acting mind to the next.
 */
function wanted(bus: FloorBus, state: DirectorState): Shot {
  if (useOffice.getState().speed >= WIDE_FROM_SPEED) return { kind: "wide" };
  const shot = bus.floor.shot;
  const { phase, step } = bus.floor.board;
  const deciding = shot.kind === "wide" && phase === "wake";
  const bidding =
    shot.kind === "board" &&
    phase === "bid" &&
    step !== null &&
    step > 1 &&
    state.shot.kind === "mind";
  return deciding || bidding ? state.shot : shot;
}

/** Flies to a newly selected mind, or to a shot the viewer asked for; returns whether it moved. */
function followViewer(
  camera: CameraControlsImpl,
  bus: FloorBus,
  state: DirectorState,
): boolean {
  const selected = useOffice.getState().selected;
  let shot: Shot | null = null;
  if (selected !== state.selected) {
    state.selected = selected;
    if (selected !== null && bus.byId.has(selected))
      shot = { kind: "mind", mind: selected };
  }
  if (bus.request !== null && bus.request.id !== state.request) {
    state.request = bus.request.id;
    shot = bus.request.shot;
  }
  if (shot === null) return false;
  send(camera, bus, state, shot);
  state.lastInput = now();
  state.lastMove = now();
  state.shotKey = "";
  state.drift = null;
  return true;
}

/** The paused drift: a slow swing of a few degrees about the target, from wherever the camera rests. */
function drift(
  camera: CameraControlsImpl,
  state: DirectorState,
  delta: number,
): void {
  const office = useOffice.getState();
  const resting =
    !office.playing &&
    office.selected === null &&
    now() - state.lastInput > DRIFT.after &&
    now() - state.lastMove > DRIFT.after;
  if (!resting) {
    state.drift = null;
    return;
  }
  const phase = state.drift ?? 0;
  const next = phase + Math.min(delta, 0.1);
  const omega = (2 * Math.PI) / DRIFT.period;
  void camera.rotate(
    DRIFT.amplitude * (Math.sin(next * omega) - Math.sin(phase * omega)),
    0,
    false,
  );
  state.drift = next;
}

export function Director() {
  const bus = useBus();
  const controls = useRef<CameraControlsImpl>(null);
  const state = useRef<DirectorState>({
    lastInput: -Infinity,
    lastMove: 0,
    shotKey: "",
    selected: null,
    request: 0,
    drift: null,
    shot: { kind: "wide" },
    framedFor: "",
  }).current;

  useEffect(() => {
    const camera = controls.current;
    if (camera === null) return;
    camera.setBoundary(BOUNDARY);
    camera.smoothTime = SMOOTH.ease;
    camera.draggingSmoothTime = 0.12;
    send(camera, bus, state, { kind: "wide" }, false);
    state.shotKey = `wide@${sizeKey(bus)}`;
    // Only on opening: later resizes are handled by the director's shot key.
  }, []);

  useFrame((_, delta) => {
    const camera = controls.current;
    if (camera === null || followViewer(camera, bus, state)) return;
    reframe(camera, bus, state);
    if (!directing(bus, state)) {
      drift(camera, state, delta);
      return;
    }
    state.drift = null;
    const shot = wanted(bus, state);
    const key = `${shotKey(shot)}@${sizeKey(bus)}`;
    if (
      key === state.shotKey ||
      (!URGENT.has(shot.kind) && now() - state.lastMove < HOLD)
    )
      return;
    state.shotKey = key;
    send(camera, bus, state, shot);
  });

  const touched = () => {
    state.lastInput = now();
    state.drift = null;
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
