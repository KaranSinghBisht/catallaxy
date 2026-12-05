import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Color, CylinderGeometry, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, SphereGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { merge, paint, place } from "../geometry";
import type { Vec3 } from "../layout";
import { mix, PALETTE } from "../theme";

/** The floor's charm: potted plants, warm floor lamps and a sofa for the lounge. None of it casts shadows. */

const PLANTS: readonly Vec3[] = [
  [-12.2, 0, -8.3], [-6.7, 0, -8.25], [-4.95, 0, -8.2], [4.95, 0, -8.2], [7.55, 0, -8.25],
  [12.35, 0, 8.35], [7.35, 0, 7.6], [-0.4, 0, 8.3], [-12.2, 0, -2.0], [7.4, 0, -3.6],
];
const LEAVES_PER_PLANT = 7;
const LAMPS: readonly Vec3[] = [[-8.9, 0, 8.2], [12.35, 0, 6.6], [-12.25, 0, -6.0]];

function potGeometry(): BufferGeometry {
  return merge([
    paint(place(new CylinderGeometry(0.27, 0.2, 0.46, 20), [0, 0.23, 0]), PALETTE.pot),
    paint(place(new CylinderGeometry(0.29, 0.29, 0.05, 20), [0, 0.45, 0]), mix(PALETTE.pot, PALETTE.woodDark, 0.25)),
    paint(place(new CylinderGeometry(0.24, 0.24, 0.02, 16), [0, 0.47, 0]), "#6b4f37"),
  ]);
}

function lampGeometry(): BufferGeometry {
  return merge([
    paint(place(new CylinderGeometry(0.2, 0.22, 0.04, 20), [0, 0.02, 0]), "#3d4450"),
    paint(place(new CylinderGeometry(0.018, 0.018, 1.7, 8), [0, 0.87, 0]), "#3d4450"),
    paint(place(new CylinderGeometry(0.2, 0.34, 0.36, 24, 1, true), [0, 1.85, 0]), PALETTE.lampShade),
  ]);
}

function sofaGeometry(): BufferGeometry {
  const fabric = "#9fc4b4";
  const deep = mix(fabric, "#2f5a4b", 0.18);
  return merge([
    paint(place(new RoundedBoxGeometry(2.3, 0.36, 0.9, 3, 0.1), [0, 0.3, 0]), fabric),
    paint(place(new RoundedBoxGeometry(2.3, 0.62, 0.26, 3, 0.1), [0, 0.6, 0.36]), deep),
    paint(place(new RoundedBoxGeometry(0.24, 0.5, 0.9, 3, 0.1), [-1.15, 0.45, 0]), deep),
    paint(place(new RoundedBoxGeometry(0.24, 0.5, 0.9, 3, 0.1), [1.15, 0.45, 0]), deep),
    paint(place(new CylinderGeometry(0.45, 0.45, 0.05, 28), [0, 0.42, -1.05]), PALETTE.wood),
    paint(place(new CylinderGeometry(0.05, 0.08, 0.4, 10), [0, 0.2, -1.05]), PALETTE.woodDark),
  ]);
}

/** Leaf clusters: a few soft blobs per plant, of two greens. */
function useLeaves(mesh: RefObject<InstancedMesh | null>) {
  useLayoutEffect(() => {
    const leaves = mesh.current;
    if (leaves === null) return;
    const dummy = new Object3D();
    const color = new Color();
    PLANTS.forEach(([x, , z], plant) => {
      for (let i = 0; i < LEAVES_PER_PLANT; i++) {
        const angle = (i / LEAVES_PER_PLANT) * Math.PI * 2 + plant;
        const ring = i === 0 ? 0 : 0.17;
        dummy.position.set(x + Math.cos(angle) * ring, 0.72 + (i === 0 ? 0.32 : 0.08 * (i % 3)), z + Math.sin(angle) * ring);
        dummy.scale.setScalar(i === 0 ? 0.3 : 0.22 + 0.03 * (i % 2));
        dummy.rotation.set(angle, angle * 0.5, 0);
        dummy.updateMatrix();
        leaves.setMatrixAt(plant * LEAVES_PER_PLANT + i, dummy.matrix);
        leaves.setColorAt(plant * LEAVES_PER_PLANT + i, color.set((i + plant) % 3 === 0 ? PALETTE.leafDark : PALETTE.leaf));
      }
    });
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor !== null) leaves.instanceColor.needsUpdate = true;
  }, [mesh]);
}

function usePlaced(mesh: RefObject<InstancedMesh | null>, spots: readonly Vec3[]) {
  useLayoutEffect(() => {
    const placed = mesh.current;
    if (placed === null) return;
    const dummy = new Object3D();
    spots.forEach((spot, i) => {
      dummy.position.set(...spot);
      dummy.updateMatrix();
      placed.setMatrixAt(i, dummy.matrix);
    });
    placed.instanceMatrix.needsUpdate = true;
  }, [mesh, spots]);
}

export function Props() {
  const pots = useRef<InstancedMesh>(null);
  const leaves = useRef<InstancedMesh>(null);
  const lamps = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);
  const assets = useMemo(
    () => ({
      pot: potGeometry(),
      leaf: new IcosahedronGeometry(1, 1),
      lamp: lampGeometry(),
      bulb: place(new SphereGeometry(0.1, 12, 8), [0, 1.8, 0]),
      sofa: sofaGeometry(),
      painted: new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
      leafMaterial: new MeshStandardMaterial({ roughness: 0.8, flatShading: true }),
      bulbMaterial: new MeshBasicMaterial({ color: new Color("#ffd9a0").multiplyScalar(2.6), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  usePlaced(pots, PLANTS);
  usePlaced(lamps, LAMPS);
  usePlaced(bulbs, LAMPS);
  useLeaves(leaves);
  return (
    <group>
      <instancedMesh ref={pots} args={[assets.pot, assets.painted, PLANTS.length]} receiveShadow />
      <instancedMesh ref={leaves} args={[assets.leaf, assets.leafMaterial, PLANTS.length * LEAVES_PER_PLANT]} />
      <instancedMesh ref={lamps} args={[assets.lamp, assets.painted, LAMPS.length]} />
      <instancedMesh ref={bulbs} args={[assets.bulb, assets.bulbMaterial, LAMPS.length]} />
      <mesh geometry={assets.sofa} material={assets.painted} position={[-4.9, 0, 7.6]} castShadow receiveShadow />
    </group>
  );
}
