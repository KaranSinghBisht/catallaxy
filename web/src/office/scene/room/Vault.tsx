import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, TorusGeometry, type BufferGeometry, type Group } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { useBus } from "../bus";
import { FONTS } from "../fonts";
import { merge, paint, place } from "../geometry";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";

/**
 * The house's vault in the left wall: a round steel door with a ring of bolts and a wheel that spins while
 * the house's coins are moving (step-one bids in, rent in, a newborn's first coins out), and its gold.
 */

const DOOR_RADIUS = 1.2;

function doorGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    place(new RoundedBoxGeometry(0.22, 2.9, 2.9, 3, 0.08), [-0.05, 0, 0]),
    place(new CylinderGeometry(DOOR_RADIUS + 0.12, DOOR_RADIUS + 0.12, 0.12, 48), [0.08, 0, 0], [0, 0, Math.PI / 2]),
    place(new CylinderGeometry(DOOR_RADIUS, DOOR_RADIUS, 0.2, 48), [0.16, 0, 0], [0, 0, Math.PI / 2]),
  ];
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    parts.push(place(new CylinderGeometry(0.05, 0.05, 0.08, 10), [0.28, Math.sin(angle) * (DOOR_RADIUS - 0.14), Math.cos(angle) * (DOOR_RADIUS - 0.14)], [0, 0, Math.PI / 2]));
  }
  return merge(parts);
}

function wheelGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    place(new TorusGeometry(0.42, 0.035, 10, 40), [0, 0, 0], [0, Math.PI / 2, 0]),
    place(new CylinderGeometry(0.1, 0.1, 0.14, 20), [0, 0, 0], [0, 0, Math.PI / 2]),
  ];
  for (let i = 0; i < 4; i++) parts.push(place(new CylinderGeometry(0.025, 0.025, 0.84, 8), [0, 0, 0], [(i * Math.PI) / 4, 0, 0]));
  return merge(parts);
}

/** A pallet of gold bars beside the vault. */
function goldGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [paint(place(new BoxGeometry(1.0, 0.1, 0.8), [0, 0.05, 0]), PALETTE.woodDark)];
  const bar = (x: number, y: number, z: number, turn: number) => paint(place(new RoundedBoxGeometry(0.42, 0.12, 0.2, 2, 0.02), [x, y, z], [0, turn, 0]), PALETTE.gold);
  for (const [x, z] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.02], [0.24, 0.02], [-0.24, 0.26], [0.24, 0.26]] as const) parts.push(bar(x, 0.16, z, 0));
  for (const [x, z] of [[-0.12, -0.1], [0.12, 0.14], [-0.12, 0.14]] as const) parts.push(bar(x, 0.28, z, Math.PI / 2));
  parts.push(bar(0, 0.4, 0.02, 0.2));
  return merge(parts);
}

/** How many coins are leaving or landing at the house right now. */
const houseTraffic = (coins: readonly { readonly from: string; readonly to: string }[]): number =>
  coins.reduce((sum, coin) => sum + (coin.from === "house" || coin.to === "house" ? 1 : 0), 0);

export function Vault({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const wheel = useRef<Group>(null);
  const speed = useRef(0);
  const { door } = layout.anchors.vault;
  const assets = useMemo(
    () => ({
      door: doorGeometry(),
      wheel: wheelGeometry(),
      gold: goldGeometry(),
      steel: new MeshStandardMaterial({ color: "#aeb4bb", metalness: 0.8, roughness: 0.3 }),
      brass: new MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.9, roughness: 0.25 }),
      painted: new MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.35 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  useFrame((_, delta) => {
    const target = Math.min(houseTraffic(bus.floor.coins), 4) * 1.6;
    speed.current += (target - speed.current) * (1 - Math.exp(-delta * 3));
    if (wheel.current !== null) wheel.current.rotation.x += speed.current * delta;
  });
  return (
    <group>
      <group position={[...door]}>
        <mesh geometry={assets.door} material={assets.steel} castShadow receiveShadow />
        <group ref={wheel} position={[0.36, 0, 0]}>
          <mesh geometry={assets.wheel} material={assets.brass} />
        </group>
        <Text font={FONTS.mono} fontSize={0.2} letterSpacing={0.24} color="#4c5560" anchorX="center" anchorY="middle" position={[0.01, 1.78, 0]} rotation={[0, Math.PI / 2, 0]}>
          THE HOUSE
        </Text>
      </group>
      <mesh geometry={assets.gold} material={assets.painted} position={[door[0] + 0.85, 0, door[2] - 2.1]} castShadow />
    </group>
  );
}
