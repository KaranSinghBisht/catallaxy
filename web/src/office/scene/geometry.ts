import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Shape, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Small helpers for building the scene's procedural geometry: placing parts before merging them into one
 * mesh, painting parts for a vertex-coloured material, and rounded rectangles for rugs and signs.
 */

const scratch = { m: new Matrix4(), q: new Quaternion(), s: new Vector3(), p: new Vector3() };

/** Moves, turns (Euler XYZ, radians) and scales a geometry in place, and returns it. */
export function place(
  geometry: BufferGeometry,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
  scale: readonly [number, number, number] = [1, 1, 1],
): BufferGeometry {
  const { m, q, s, p } = scratch;
  const half = rotation.map((angle) => angle / 2);
  const [cx, cy, cz] = half.map(Math.cos) as [number, number, number];
  const [sx, sy, sz] = half.map(Math.sin) as [number, number, number];
  q.set(sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz);
  m.compose(p.set(...position), q, s.set(...scale));
  geometry.applyMatrix4(m);
  return geometry;
}

/** Gives every vertex of a geometry one colour, for a material with vertexColors. */
export function paint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const color = new Color(hex);
  const count = geometry.getAttribute("position").count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute("color", new BufferAttribute(data, 3));
  return geometry;
}

/** Merges parts into one geometry; non-indexed so parts of different kinds always merge. */
export function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const flat = parts.map((part) => (part.index === null ? part : part.toNonIndexed()));
  const merged = mergeGeometries(flat, false);
  if (merged === null) throw new Error("The scene's geometry parts could not be merged");
  for (const part of [...parts, ...flat]) part.dispose();
  return merged;
}

/** A rectangle with rounded corners, centred on the origin, in the XY plane. */
export function roundedRect(width: number, height: number, radius: number): Shape {
  const r = Math.min(radius, width / 2, height / 2);
  const x = -width / 2;
  const y = -height / 2;
  const shape = new Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}
