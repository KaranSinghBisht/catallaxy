import { useEffect, useMemo } from "react";
import { BoxGeometry, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, ShapeGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { merge, paint, place, roundedRect } from "../geometry";
import { DESK } from "../layout";
import { PALETTE } from "../theme";

/** The shapes and materials of a desk, its chair, monitor and screen, and the outline of an empty desk. */

const [MX, , MZ] = DESK.monitor;
const SCREEN_Y = 1.03;

/** The point a desk grows from and sinks into: under its middle, between chair and desk. */
export const DESK_PIVOT_Z = 0.3;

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

/** A thin rounded outline on the floor where a desk and its chair stand when someone sits there. */
function outlineGeometry(): BufferGeometry {
  const width = DESK.width + 0.14;
  const depth = 1.42;
  const shape = roundedRect(width, depth, 0.16);
  const inner = roundedRect(width - 0.05, depth - 0.05, 0.135);
  shape.holes.push(new Path(inner.getPoints(8)));
  return place(new ShapeGeometry(shape, 8), [0, 0.012, DESK.offsetZ + DESK.depth / 2 - depth / 2 + 0.06], [-Math.PI / 2, 0, 0]);
}

export function useDeskAssets() {
  const assets = useMemo(
    () => ({
      desk: deskGeometry(),
      chair: chairGeometry(),
      monitor: monitorGeometry(),
      screen: screenGeometry(),
      outline: outlineGeometry(),
      deskMaterial: new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
      chairMaterial: new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
      monitorMaterial: new MeshStandardMaterial({ color: "#2c333b", roughness: 0.45, metalness: 0.2 }),
      screenMaterial: new MeshBasicMaterial({ toneMapped: false }),
      outlineMaterial: new MeshBasicMaterial({ color: "#7d6f58", transparent: true, opacity: 0.5, depthWrite: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  return assets;
}
