import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, Color, MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Group, type Mesh } from "three";
import { useBus } from "../bus";
import { FONTS } from "../fonts";
import { merge, place } from "../geometry";
import { ROOM } from "../layout";
import { PALETTE } from "../theme";
import { LIFT_OPENING } from "./Room";

/**
 * The lift in the back wall, where newborn minds arrive and the bankrupt leave. Its doors slide open while
 * someone steps through, the lamp over it shows green for an arrival and brick for a departure, and a warm
 * light waits inside.
 */

const FACE = ROOM.minZ + ROOM.wallThickness / 2;
const WIDTH = LIFT_OPENING.maxX - LIFT_OPENING.minX;
const CENTER = (LIFT_OPENING.minX + LIFT_OPENING.maxX) / 2;
const HEIGHT = LIFT_OPENING.height;
const ARRIVAL = new Color("#5fd39a").multiplyScalar(2.2);
const DEPARTURE = new Color("#ef6f55").multiplyScalar(2.2);
const IDLE = new Color("#3a3f45");

function frameGeometry(): BufferGeometry {
  return merge([
    place(new BoxGeometry(0.14, HEIGHT + 0.16, 0.14), [CENTER - WIDTH / 2 - 0.07, (HEIGHT + 0.16) / 2, FACE + 0.05]),
    place(new BoxGeometry(0.14, HEIGHT + 0.16, 0.14), [CENTER + WIDTH / 2 + 0.07, (HEIGHT + 0.16) / 2, FACE + 0.05]),
    place(new BoxGeometry(WIDTH + 0.42, 0.18, 0.16), [CENTER, HEIGHT + 0.09, FACE + 0.06]),
    place(new BoxGeometry(0.62, 0.3, 0.06), [CENTER, HEIGHT + 0.42, FACE + 0.03]),
  ]);
}

/** Who is stepping through the doors right now: +1 arriving, −1 leaving, 0 nobody. */
function traffic(minds: readonly { readonly pose: string; readonly progress: number }[]): number {
  for (const mind of minds) {
    if (mind.pose === "arriving" && mind.progress < 0.32) return 1;
    if (mind.pose === "leaving" && mind.progress > 0.55) return -1;
  }
  return 0;
}

export function Lift() {
  const bus = useBus();
  const left = useRef<Mesh>(null);
  const right = useRef<Mesh>(null);
  const lamp = useRef<Mesh>(null);
  const inside = useRef<Group>(null);
  const open = useRef(0);
  const assets = useMemo(
    () => ({
      frame: frameGeometry(),
      door: new BoxGeometry(WIDTH / 2, HEIGHT, 0.05),
      steel: new MeshStandardMaterial({ color: PALETTE.steel, metalness: 0.75, roughness: 0.32 }),
      doorMaterial: new MeshStandardMaterial({ color: "#d7dbe0", metalness: 0.6, roughness: 0.25 }),
      lampMaterial: new MeshBasicMaterial({ color: IDLE, toneMapped: false }),
      glow: new MeshBasicMaterial({ color: new Color("#ffe2b0").multiplyScalar(1.3), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  useFrame((_, delta) => {
    const who = traffic(bus.floor.minds);
    open.current += ((who === 0 ? 0 : 1) - open.current) * (1 - Math.exp(-delta * 7));
    const slide = open.current * (WIDTH / 2 - 0.04);
    if (left.current !== null) left.current.position.x = CENTER - WIDTH / 4 - slide;
    if (right.current !== null) right.current.position.x = CENTER + WIDTH / 4 + slide;
    if (inside.current !== null) inside.current.visible = open.current > 0.02;
    assets.lampMaterial.color.copy(who > 0 ? ARRIVAL : who < 0 ? DEPARTURE : IDLE);
  });
  return (
    <group>
      <mesh geometry={assets.frame} material={assets.steel} castShadow receiveShadow />
      <mesh ref={left} geometry={assets.door} material={assets.doorMaterial} position={[CENTER - WIDTH / 4, HEIGHT / 2, FACE - 0.06]} />
      <mesh ref={right} geometry={assets.door} material={assets.doorMaterial} position={[CENTER + WIDTH / 4, HEIGHT / 2, FACE - 0.06]} />
      <group ref={inside} visible={false}>
        <mesh position={[CENTER, HEIGHT / 2, FACE - 0.62]} material={assets.glow}>
          <planeGeometry args={[WIDTH, HEIGHT]} />
        </mesh>
      </group>
      <mesh ref={lamp} position={[CENTER, HEIGHT + 0.42, FACE + 0.065]} material={assets.lampMaterial}>
        <circleGeometry args={[0.07, 20]} />
      </mesh>
      <Text font={FONTS.mono} fontSize={0.13} letterSpacing={0.2} color="#4c5560" anchorX="center" anchorY="middle" position={[CENTER, HEIGHT + 0.72, FACE + 0.01]}>
        LIFT
      </Text>
    </group>
  );
}
