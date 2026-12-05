import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { BoxGeometry, Color, CylinderGeometry, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { useBus } from "../bus";
import { merge, paint, place } from "../geometry";
import { DESK, type Layout } from "../layout";
import { mix, PALETTE, PIT_TINT } from "../theme";

/**
 * Every desk on the floor, instanced: desks (wood top, white panels, name plate and keyboard in one
 * vertex-coloured mesh), chairs tinted by pit, monitors, and screens that light in the role colour of the
 * mind using its tool. Four draw calls however many desks the run needs.
 */

const [MX, , MZ] = DESK.monitor;
const SCREEN_Y = 1.03;

function deskGeometry(): BufferGeometry {
  const z = DESK.offsetZ;
  const top = DESK.height;
  return merge([
    paint(place(new RoundedBoxGeometry(DESK.width, 0.05, DESK.depth, 2, 0.018), [0, top - 0.025, z]), PALETTE.wood),
    paint(place(new BoxGeometry(0.04, top - 0.05, DESK.depth - 0.06), [-DESK.width / 2 + 0.06, (top - 0.05) / 2, z]), PALETTE.metal),
    paint(place(new BoxGeometry(0.04, top - 0.05, DESK.depth - 0.06), [DESK.width / 2 - 0.06, (top - 0.05) / 2, z]), PALETTE.metal),
    paint(place(new BoxGeometry(DESK.width - 0.16, 0.34, 0.02), [0, top - 0.24, z + DESK.depth / 2 - 0.05]), PALETTE.metal),
    paint(place(new RoundedBoxGeometry(0.6, 0.11, 0.03, 2, 0.01), [...DESK.plaque]), PALETTE.woodDark),
    paint(place(new BoxGeometry(0.38, 0.018, 0.13), [...DESK.keyboard]), "#d9dde2"),
    paint(place(new CylinderGeometry(0.045, 0.04, 0.09, 12), [0.5, top + 0.045, 0.32]), "#f4f1ea"),
  ]);
}

function chairGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(0.5, 0.09, 0.48, 2, 0.035), [0, 0.42, -0.02]), "#ffffff"),
    paint(place(new RoundedBoxGeometry(0.48, 0.5, 0.08, 2, 0.035), [0, 0.74, -0.29], [-0.1, 0, 0]), "#ffffff"),
    paint(place(new CylinderGeometry(0.03, 0.03, 0.32, 8), [0, 0.22, -0.02]), "#6f747c"),
    paint(place(new CylinderGeometry(0.24, 0.26, 0.035, 20), [0, 0.04, -0.02]), "#6f747c"),
  ]);
}

function monitorGeometry(): BufferGeometry {
  return merge([
    place(new BoxGeometry(0.16, 0.014, 0.14), [MX, DESK.height + 0.007, MZ]),
    place(new BoxGeometry(0.03, 0.18, 0.03), [MX - 0.03, DESK.height + 0.1, MZ]),
    place(new RoundedBoxGeometry(0.03, 0.31, 0.5, 2, 0.01), [MX - 0.02, SCREEN_Y, MZ]),
  ]);
}

const screenGeometry = (): BufferGeometry => place(new PlaneGeometry(0.46, 0.28), [MX - 0.003, SCREEN_Y, MZ], [0, Math.PI / 2, 0]);

function useAssets() {
  const assets = useMemo(
    () => ({
      desk: deskGeometry(),
      chair: chairGeometry(),
      monitor: monitorGeometry(),
      screen: screenGeometry(),
      deskMaterial: new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
      chairMaterial: new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
      monitorMaterial: new MeshStandardMaterial({ color: "#2c333b", roughness: 0.45, metalness: 0.2 }),
      screenMaterial: new MeshBasicMaterial({ toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  return assets;
}

const OFF = new Color(PALETTE.screenOff);
const scratch = new Color();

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

export function Desks({ layout }: { readonly layout: Layout }) {
  const assets = useAssets();
  const count = layout.slots.length;
  const desks = useRef<InstancedMesh>(null);
  const chairs = useRef<InstancedMesh>(null);
  const monitors = useRef<InstancedMesh>(null);
  const screens = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const dummy = new Object3D();
    const tint = new Color();
    for (const slot of layout.slots) {
      dummy.position.set(...slot.seat);
      dummy.updateMatrix();
      for (const mesh of [desks.current, chairs.current, monitors.current, screens.current]) mesh?.setMatrixAt(slot.index, dummy.matrix);
      chairs.current?.setColorAt(slot.index, tint.set(mix(PIT_TINT[slot.pit].chair, "#ffffff", 0.1)));
      screens.current?.setColorAt(slot.index, OFF);
    }
    for (const mesh of [desks.current, chairs.current, monitors.current, screens.current]) {
      if (mesh === null) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [layout]);
  useScreens(screens, count);
  if (count === 0) return null;
  return (
    <group>
      <instancedMesh key={`d${count}`} ref={desks} args={[assets.desk, assets.deskMaterial, count]} castShadow receiveShadow />
      <instancedMesh key={`c${count}`} ref={chairs} args={[assets.chair, assets.chairMaterial, count]} castShadow receiveShadow />
      <instancedMesh key={`m${count}`} ref={monitors} args={[assets.monitor, assets.monitorMaterial, count]} castShadow />
      <instancedMesh key={`s${count}`} ref={screens} args={[assets.screen, assets.screenMaterial, count]} />
    </group>
  );
}
