import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, ShapeGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { merge, paint, place } from "../geometry";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";

/**
 * The CFO's balcony: a deck whose corner over the floor is rounded, so its rail curves round it and, seen
 * from the balcony's camera, runs level along the bottom of the frame; stairs up the left wall; a lectern.
 */

export const RAIL = 0.95;
/** The rounded corner's radius. */
export const CORNER = 1.7;
/** Where the stairs come up: no rail on the first stretch of the deck's back edge. */
const STAIR_GAP = 1.2;

type Balcony = Layout["anchors"]["balcony"];
type Point = readonly [number, number];

/** The deck's outline in plan (x, z), the rounded corner included. */
function outline(b: Balcony, inset: number, arcSteps = 12): Point[] {
  const [minX, minZ] = b.min;
  const [maxX, maxZ] = b.max;
  const cx = maxX - CORNER;
  const cz = minZ + CORNER;
  const r = CORNER - inset;
  const points: Point[] = [[minX + STAIR_GAP, minZ + inset]];
  for (let i = 0; i <= arcSteps; i++) {
    const a = -Math.PI / 2 + (i / arcSteps) * (Math.PI / 2);
    points.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  points.push([maxX - inset, maxZ - inset], [minX, maxZ - inset]);
  return points;
}

function deckShape(b: Balcony): Shape {
  const [minX, minZ] = b.min;
  const [, maxZ] = b.max;
  const shape = new Shape();
  shape.moveTo(minX, -minZ);
  for (const [x, z] of outline(b, 0)) shape.lineTo(x, -z);
  shape.lineTo(minX, -maxZ);
  shape.closePath();
  return shape;
}

/** Copies of a shape's plan, lying flat (shape y is −z). */
const flat = (geometry: BufferGeometry, y: number): BufferGeometry => place(geometry, [0, y, 0], [-Math.PI / 2, 0, 0]);

/** Boxes along the rail's path, one per stretch: the rail's cap or its glass. */
function alongRail(b: Balcony, width: number, height: number, y: number, hex: string | null): BufferGeometry {
  const path = outline(b, 0.03);
  const parts: BufferGeometry[] = [];
  for (let i = 1; i < path.length; i++) {
    const [x0, z0] = path[i - 1] ?? [0, 0];
    const [x1, z1] = path[i] ?? [0, 0];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const box = place(new BoxGeometry(length + width, height, width), [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, -Math.atan2(z1 - z0, x1 - x0), 0]);
    parts.push(hex === null ? box : paint(box, hex));
  }
  return merge(parts);
}

export function deckGeometry(b: Balcony): BufferGeometry {
  const [minX] = b.min;
  const [maxX, maxZ] = b.max;
  const pillar = (x: number, z: number) => paint(place(new CylinderGeometry(0.12, 0.12, b.floorY - 0.24, 16), [x, (b.floorY - 0.24) / 2, z]), PALETTE.metal);
  const diagonal = (CORNER - 0.3) * Math.SQRT1_2;
  return merge([
    paint(flat(new ExtrudeGeometry(deckShape(b), { depth: 0.24, bevelEnabled: false }), b.floorY - 0.24), PALETTE.wall),
    paint(flat(new ShapeGeometry(deckShape(b), 12), b.floorY + 0.004), PALETTE.wood),
    pillar(maxX - CORNER + diagonal, b.min[1] + CORNER - diagonal),
    pillar(maxX - 0.22, maxZ - 0.22),
    pillar(minX + 0.4, maxZ - 0.22),
    alongRail(b, 0.07, 0.06, b.floorY + RAIL, PALETTE.woodDark),
  ]);
}

export const glassGeometry = (b: Balcony): BufferGeometry => alongRail(b, 0.02, RAIL - 0.05, b.floorY + RAIL / 2, null);

/** The CFO's lectern, a little in front of where the CFO stands, facing the floor. */
export function lecternGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(0.62, 1.0, 0.42, 2, 0.04), [0, 0.5, 0]), PALETTE.woodDark),
    paint(place(new RoundedBoxGeometry(0.72, 0.05, 0.5, 2, 0.02), [0, 1.03, -0.02], [-0.18, 0, 0]), PALETTE.wood),
  ]);
}

/** Stairs up the left wall from the floor to the deck. */
export function stairsGeometry(b: Balcony): BufferGeometry {
  const steps = 10;
  const rise = b.floorY / steps;
  const run = 0.38;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < steps; i++) {
    const z = b.min[1] - (steps - i) * run + run / 2;
    parts.push(paint(place(new BoxGeometry(1.0, rise * (i + 1), run), [b.min[0] + 0.65, (rise * (i + 1)) / 2, z]), i % 2 === 0 ? PALETTE.wood : PALETTE.woodDark));
  }
  return merge(parts);
}
