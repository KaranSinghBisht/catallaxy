import { Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { MeshStandardMaterial } from "three";
import { requestShot, useBus } from "../bus";
import { FONTS } from "../fonts";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";
import { deckGeometry, glassGeometry, lecternGeometry, stairsGeometry } from "./balconyKit";
import { Figurine } from "./Figurine";

/**
 * The CFO's balcony over the floor's front-left corner: a raised deck with a curved glass rail, stairs up
 * the left wall, and the house's CFO at a lectern watching the floor. Clicking the CFO takes the camera up
 * to the balcony.
 */
export function Balcony({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const balcony = layout.anchors.balcony;
  const { min, max, floorY, cfo, cfoYaw } = balcony;
  const assets = useMemo(
    () => ({
      deck: deckGeometry(balcony),
      stairs: stairsGeometry(balcony),
      glass: glassGeometry(balcony),
      lectern: lecternGeometry(),
      painted: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      glassMaterial: new MeshStandardMaterial({ color: PALETTE.glass, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    }),
    [balcony],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  const handlers = useMemo(
    () => ({
      onClick: (event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        requestShot(bus, { kind: "balcony" });
      },
      onPointerOver: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      },
      onPointerOut: () => {
        document.body.style.cursor = "";
      },
    }),
    [bus],
  );
  return (
    <group>
      <mesh geometry={assets.deck} material={assets.painted} castShadow receiveShadow />
      <mesh geometry={assets.stairs} material={assets.painted} castShadow receiveShadow />
      <mesh geometry={assets.glass} material={assets.glassMaterial} renderOrder={2} />
      <group position={[...cfo]} rotation-y={cfoYaw}>
        <mesh geometry={assets.lectern} material={assets.painted} position={[0, 0, 0.62]} castShadow />
        <group {...handlers}>
          <Figurine color={PALETTE.hbar} accent={PALETTE.gold} glasses />
        </group>
      </group>
      <Text font={FONTS.mono} fontSize={0.16} letterSpacing={0.24} color="#3f5a4f" anchorX="center" anchorY="middle" position={[max[0] + 0.005, floorY - 0.12, (min[1] + max[1]) / 2 + 0.9]} rotation={[0, Math.PI / 2, 0]}>
        CFO · THE HOUSE
      </Text>
    </group>
  );
}
