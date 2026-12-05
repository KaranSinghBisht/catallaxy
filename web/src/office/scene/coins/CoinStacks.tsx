import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CylinderGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D } from "three";
import { useBus } from "../bus";
import { DESK, type Layout } from "../layout";
import { PALETTE } from "../theme";
import { MAX_STACK, stackHeight } from "./arcs";

/**
 * Each mind's wealth as a stack of gold coins on its desk, all in one instanced mesh. A desk's stack is
 * rewritten only when its height changes, as coins land.
 */

const COLUMN = MAX_STACK / 2;
const THICKNESS = 0.03;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** A coin's place in a stack: two columns, each coin a little off true, like a hand-made pile. */
function coinMatrix(dummy: Object3D, seat: readonly [number, number, number], k: number): Matrix4 {
  const column = Math.floor(k / COLUMN);
  const level = k % COLUMN;
  const wobble = Math.sin(k * 12.9898 + seat[0] * 3.1) * 0.008;
  dummy.position.set(seat[0] + DESK.stack[0] - column * 0.19 + wobble, DESK.stack[1] + THICKNESS / 2 + level * (THICKNESS + 0.002), seat[2] + DESK.stack[2] + wobble * 0.7);
  dummy.rotation.set(0, k * 0.7, 0);
  dummy.updateMatrix();
  return dummy.matrix;
}

export function CoinStacks({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const mesh = useRef<InstancedMesh>(null);
  const count = layout.slots.length * MAX_STACK;
  const assets = useMemo(
    () => ({ coin: new CylinderGeometry(0.085, 0.085, THICKNESS, 22), material: new MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.85, roughness: 0.3 }) }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  const heights = useMemo(() => new Int16Array(layout.slots.length).fill(-1), [layout]);
  const dummy = useMemo(() => new Object3D(), []);
  const wanted = useMemo(() => new Int16Array(layout.slots.length), [layout]);

  useFrame(() => {
    const coins = mesh.current;
    if (coins === null) return;
    wanted.fill(0);
    for (const mind of bus.floor.minds) {
      const slot = bus.seats.get(mind.id)?.slot;
      if (slot !== undefined && slot.index < wanted.length) wanted[slot.index] = stackHeight(mind.wealth, bus.source.coinUnit);
    }
    let changed = false;
    for (const slot of layout.slots) {
      const height = wanted[slot.index] ?? 0;
      if (heights[slot.index] === height) continue;
      heights[slot.index] = height;
      changed = true;
      for (let k = 0; k < MAX_STACK; k++) coins.setMatrixAt(slot.index * MAX_STACK + k, k < height ? coinMatrix(dummy, slot.seat, k) : HIDDEN);
    }
    if (changed) {
      coins.instanceMatrix.needsUpdate = true;
      coins.computeBoundingSphere();
    }
  }, -1);

  if (count === 0) return null;
  return <instancedMesh key={count} ref={mesh} args={[assets.coin, assets.material, count]} frustumCulled={false} />;
}
