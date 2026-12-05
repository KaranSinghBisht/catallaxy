import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Color, InstancedMesh, Matrix4, Object3D } from "three";
import { useBus } from "../bus";
import type { DeskSlot, Layout } from "../layout";
import { mix, PALETTE, PIT_TINT } from "../theme";
import { DESK_PIVOT_Z, useDeskAssets } from "./deskKit";
import { newSpring, occupiedSlots, stepSpring, type DeskSpring } from "./deskPop";

/**
 * Every desk on the floor, instanced: desks, chairs tinted by pit, monitors, and screens that light in the
 * role colour of the mind using its tool. A desk stands only while a mind sits at it (it pops up when the
 * mind is born and sinks after it leaves); an empty place shows only its outline on the floor.
 */

const OFF = new Color(PALETTE.screenOff);
const scratch = new Color();
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** Lights each occupied desk's screen: dim in the role's colour, bright (into the bloom) while acting. */
function useScreens(screens: RefObject<InstancedMesh | null>, count: number) {
  const bus = useBus();
  useFrame(() => {
    const mesh = screens.current;
    if (mesh === null) return;
    for (let i = 0; i < count; i++) mesh.setColorAt(i, OFF);
    for (const figure of bus.figures.values()) {
      if (figure.slot >= count) continue;
      const level = figure.screen;
      scratch.copy(OFF).lerp(figure.color, Math.min(1, 0.22 + level)).multiplyScalar(0.55 + 2.4 * level * level);
      mesh.setColorAt(figure.slot, scratch);
    }
    if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
  }, -1);
}

function placeDesk(dummy: Object3D, slot: DeskSlot, scale: number): Matrix4 {
  if (scale <= 0.001) return HIDDEN;
  const [x, , z] = slot.seat;
  dummy.position.set(x, 0, z + DESK_PIVOT_Z * (1 - scale));
  dummy.scale.set(scale, scale, scale);
  dummy.updateMatrix();
  return dummy.matrix;
}

/** Grows and sinks the desks with their minds, rewriting only the desks whose spring moved. */
function usePopping(layout: Layout, meshes: readonly RefObject<InstancedMesh | null>[]) {
  const bus = useBus();
  const springs = useMemo<DeskSpring[]>(() => layout.slots.map(() => newSpring()), [layout]);
  const started = useRef(false);
  const dummy = useMemo(() => new Object3D(), []);
  useFrame((_, delta) => {
    const occupied = occupiedSlots(bus.byId.keys(), (id) => bus.seats.get(id)?.slot.index);
    let moved = false;
    for (const slot of layout.slots) {
      const spring = springs[slot.index];
      if (spring === undefined) continue;
      const standing = occupied.has(slot.index);
      if (!started.current) Object.assign(spring, newSpring(standing ? 1 : 0));
      if (!stepSpring(spring, standing, delta) && started.current) continue;
      moved = true;
      const matrix = placeDesk(dummy, slot, spring.value);
      for (const ref of meshes) ref.current?.setMatrixAt(slot.index, matrix);
    }
    started.current = true;
    if (!moved) return;
    for (const ref of meshes) if (ref.current !== null) ref.current.instanceMatrix.needsUpdate = true;
  }, -1);
}

export function Desks({ layout }: { readonly layout: Layout }) {
  const assets = useDeskAssets();
  const count = layout.slots.length;
  const desks = useRef<InstancedMesh>(null);
  const chairs = useRef<InstancedMesh>(null);
  const monitors = useRef<InstancedMesh>(null);
  const screens = useRef<InstancedMesh>(null);
  const outlines = useRef<InstancedMesh>(null);
  const standing = useMemo(() => [desks, chairs, monitors, screens], []);
  useLayoutEffect(() => {
    const dummy = new Object3D();
    const tint = new Color();
    for (const slot of layout.slots) {
      dummy.position.set(...slot.seat);
      dummy.updateMatrix();
      outlines.current?.setMatrixAt(slot.index, dummy.matrix);
      for (const ref of standing) ref.current?.setMatrixAt(slot.index, HIDDEN);
      chairs.current?.setColorAt(slot.index, tint.set(mix(PIT_TINT[slot.pit].chair, "#ffffff", 0.1)));
      screens.current?.setColorAt(slot.index, OFF);
    }
    for (const mesh of [...standing.map((ref) => ref.current), outlines.current]) {
      if (mesh === null) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
    }
  }, [layout, standing]);
  usePopping(layout, standing);
  useScreens(screens, count);
  if (count === 0) return null;
  return (
    <group>
      <instancedMesh key={`o${count}`} ref={outlines} args={[assets.outline, assets.outlineMaterial, count]} renderOrder={1} />
      <instancedMesh key={`d${count}`} ref={desks} args={[assets.desk, assets.deskMaterial, count]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh key={`c${count}`} ref={chairs} args={[assets.chair, assets.chairMaterial, count]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh key={`m${count}`} ref={monitors} args={[assets.monitor, assets.monitorMaterial, count]} castShadow frustumCulled={false} />
      <instancedMesh key={`s${count}`} ref={screens} args={[assets.screen, assets.screenMaterial, count]} frustumCulled={false} />
    </group>
  );
}
