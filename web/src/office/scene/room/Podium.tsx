import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, type BufferGeometry, type Group } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { useBus } from "../bus";
import { merge, paint, place } from "../geometry";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";

/** The auctioneer's podium in front of the board; its gavel strikes when a step's winner is called. */

function podiumGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(1.1, 1.0, 0.7, 3, 0.06), [0, 0.5, 0]), PALETTE.woodDark),
    paint(place(new RoundedBoxGeometry(1.3, 0.07, 0.86, 2, 0.03), [0, 1.03, 0], [-0.12, 0, 0]), PALETTE.wood),
    paint(place(new BoxGeometry(0.9, 0.06, 0.02), [0, 0.72, 0.36]), PALETTE.gold),
    paint(place(new CylinderGeometry(0.13, 0.15, 0.06, 20), [0.32, 1.09, 0.1]), PALETTE.woodDark),
  ]);
}

function gavelGeometry(): BufferGeometry {
  return merge([
    paint(place(new CylinderGeometry(0.06, 0.06, 0.24, 14), [0, 0, 0], [0, 0, Math.PI / 2]), PALETTE.woodDark),
    paint(place(new CylinderGeometry(0.018, 0.022, 0.42, 8), [0, 0, 0.21], [Math.PI / 2, 0, 0]), PALETTE.wood),
  ]);
}

const STRIKE_SECONDS = 0.45;

export function Podium({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const gavel = useRef<Group>(null);
  const struck = useRef({ key: "", at: -10 });
  const assets = useMemo(
    () => ({ podium: podiumGeometry(), gavel: gavelGeometry(), painted: new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }) }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  useFrame(() => {
    const { winner, jobIndex, step } = bus.floor.board;
    const key = winner === null ? "" : `${jobIndex}:${step ?? ""}:${winner}`;
    if (key !== struck.current.key) {
      if (key !== "") struck.current.at = bus.clock;
      struck.current.key = key;
    }
    const k = (bus.clock - struck.current.at) / STRIKE_SECONDS;
    const swing = k >= 0 && k < 1 ? Math.sin(k * Math.PI) : 0;
    if (gavel.current !== null) gavel.current.rotation.x = -0.9 * swing;
  });
  const [x, , z] = layout.anchors.podium;
  return (
    <group position={[x, 0, z]}>
      <mesh geometry={assets.podium} material={assets.painted} castShadow receiveShadow />
      <group ref={gavel} position={[0.32, 1.2, -0.12]}>
        <mesh geometry={assets.gavel} material={assets.painted} />
      </group>
    </group>
  );
}
