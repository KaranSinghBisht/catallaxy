import { Text } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FONTS } from "../fonts";
import { merge, paint, place } from "../geometry";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";
import { Figurine } from "./Figurine";

/**
 * The CFO's balcony over the floor's front-left corner, where the camera opens: a raised deck on two pillars
 * with a glass rail, stairs up the left wall, and the house's CFO at a small desk, watching the floor.
 */

const RAIL = 0.95;

function deckGeometry(min: readonly [number, number], max: readonly [number, number], floorY: number): BufferGeometry {
  const w = max[0] - min[0];
  const d = max[1] - min[1];
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[1] + max[1]) / 2;
  const parts: BufferGeometry[] = [
    paint(place(new RoundedBoxGeometry(w, 0.24, d, 2, 0.05), [cx, floorY - 0.12, cz]), PALETTE.wall),
    paint(place(new BoxGeometry(w - 0.1, 0.02, d - 0.1), [cx, floorY + 0.01, cz]), PALETTE.wood),
    paint(place(new CylinderGeometry(0.12, 0.12, floorY - 0.24, 16), [max[0] - 0.22, (floorY - 0.24) / 2, min[1] + 0.22]), PALETTE.metal),
    paint(place(new CylinderGeometry(0.12, 0.12, floorY - 0.24, 16), [max[0] - 0.22, (floorY - 0.24) / 2, max[1] - 0.22]), PALETTE.metal),
    paint(place(new BoxGeometry(0.06, 0.06, d), [max[0] - 0.03, floorY + RAIL, cz]), PALETTE.woodDark),
    paint(place(new BoxGeometry(w, 0.06, 0.06), [cx, floorY + RAIL, min[1] + 0.03]), PALETTE.woodDark),
    paint(place(new BoxGeometry(w, 0.06, 0.06), [cx, floorY + RAIL, max[1] - 0.03]), PALETTE.woodDark),
    paint(place(new RoundedBoxGeometry(1.2, 0.06, 0.6, 2, 0.02), [min[0] + 1.0, floorY + 0.74, cz - 0.5]), PALETTE.woodDark),
    paint(place(new BoxGeometry(0.05, 0.72, 0.5), [min[0] + 0.45, floorY + 0.37, cz - 0.5]), PALETTE.metal),
    paint(place(new BoxGeometry(0.05, 0.72, 0.5), [min[0] + 1.55, floorY + 0.37, cz - 0.5]), PALETTE.metal),
  ];
  return merge(parts);
}

/** Stairs up the left wall from the floor to the deck. */
function stairsGeometry(min: readonly [number, number], floorY: number): BufferGeometry {
  const steps = 10;
  const rise = floorY / steps;
  const run = 0.38;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < steps; i++) {
    const z = min[1] - (steps - i) * run + run / 2;
    parts.push(paint(place(new BoxGeometry(1.0, rise * (i + 1), run), [min[0] + 0.65, (rise * (i + 1)) / 2, z]), i % 2 === 0 ? PALETTE.wood : PALETTE.woodDark));
  }
  return merge(parts);
}

function glassGeometry(min: readonly [number, number], max: readonly [number, number], floorY: number): BufferGeometry {
  const w = max[0] - min[0];
  const d = max[1] - min[1];
  return merge([
    place(new BoxGeometry(0.02, RAIL - 0.05, d), [max[0] - 0.03, floorY + RAIL / 2, (min[1] + max[1]) / 2]),
    place(new BoxGeometry(w - 1.2, RAIL - 0.05, 0.02), [min[0] + 1.2 + (w - 1.2) / 2, floorY + RAIL / 2, min[1] + 0.03]),
    place(new BoxGeometry(w, RAIL - 0.05, 0.02), [(min[0] + max[0]) / 2, floorY + RAIL / 2, max[1] - 0.03]),
  ]);
}

export function Balcony({ layout }: { readonly layout: Layout }) {
  const { min, max, floorY, cfo, cfoYaw } = layout.anchors.balcony;
  const assets = useMemo(
    () => ({
      deck: deckGeometry(min, max, floorY),
      stairs: stairsGeometry(min, floorY),
      glass: glassGeometry(min, max, floorY),
      painted: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      glassMaterial: new MeshStandardMaterial({ color: PALETTE.glass, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    }),
    [min, max, floorY],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  return (
    <group>
      <mesh geometry={assets.deck} material={assets.painted} castShadow receiveShadow />
      <mesh geometry={assets.stairs} material={assets.painted} castShadow receiveShadow />
      <mesh geometry={assets.glass} material={assets.glassMaterial} renderOrder={2} />
      <group position={[...cfo]} rotation-y={cfoYaw}>
        <Figurine color={PALETTE.hbar} accent={PALETTE.gold} glasses />
      </group>
      <Text font={FONTS.mono} fontSize={0.16} letterSpacing={0.24} color="#3f5a4f" anchorX="center" anchorY="middle" position={[max[0] - 0.02, floorY - 0.12, (min[1] + max[1]) / 2]} rotation={[0, Math.PI / 2, 0]}>
        CFO · THE HOUSE
      </Text>
    </group>
  );
}
