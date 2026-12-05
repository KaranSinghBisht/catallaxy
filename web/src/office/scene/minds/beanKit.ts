import { CapsuleGeometry, Color, CylinderGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { merge, paint, place } from "../geometry";
import { darken, lighten, PALETTE } from "../theme";

/**
 * The parts of a mind: a jelly-bean body, a big round head with two eyes and blush, little arms, the bid
 * paddle and the box it carries out. Geometry is shared by every mind; materials are each mind's own, so it
 * can fade out on its own as it leaves.
 */

/** Sizes, from the base of the body; a seated mind's base is on its chair. */
export const BEAN = {
  bodyRadius: 0.27,
  bodyHeight: 0.76,
  headRadius: 0.3,
  headY: 0.93,
  shoulderY: 0.55,
  /** The top of the head above the base. */
  top: 1.23,
  /** How high a chair lifts a seated mind. */
  seatHeight: 0.46,
} as const;

export interface BeanKit {
  readonly body: BufferGeometry;
  readonly head: BufferGeometry;
  readonly eyes: BufferGeometry;
  readonly blush: BufferGeometry;
  readonly arm: BufferGeometry;
  readonly paddle: BufferGeometry;
  readonly box: BufferGeometry;
}

function eyesGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(paint(place(new CapsuleGeometry(0.042, 0.05, 4, 10), [side * 0.1, 0.02, 0.262]), PALETTE.ink));
    parts.push(paint(place(new SphereGeometry(0.015, 8, 6), [side * 0.1 - 0.014, 0.058, 0.298]), "#ffffff"));
  }
  return merge(parts);
}

function blushGeometry(): BufferGeometry {
  return merge([-1, 1].map((side) => place(new SphereGeometry(0.05, 12, 8), [side * 0.175, -0.065, 0.236], [0, side * 0.55, 0], [1, 0.6, 0.35])));
}

/** Upright in the body's frame: the handle rises from the hand, the face looks forward. */
function paddleGeometry(): BufferGeometry {
  return merge([
    paint(place(new CylinderGeometry(0.016, 0.018, 0.26, 8), [0, 0.13, 0]), PALETTE.woodDark),
    paint(place(new CylinderGeometry(0.15, 0.15, 0.022, 28), [0, 0.38, 0], [Math.PI / 2, 0, 0]), "#fbf6ea"),
    paint(place(new TorusGeometry(0.15, 0.016, 8, 32), [0, 0.38, 0]), PALETTE.gold),
  ]);
}

function boxGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(0.46, 0.3, 0.34, 2, 0.02), [0, 0, 0]), PALETTE.kraft),
    paint(place(new RoundedBoxGeometry(0.47, 0.02, 0.08, 1, 0.005), [0, 0.15, 0]), darken(PALETTE.kraft, 0.18)),
    paint(place(new SphereGeometry(0.1, 10, 8), [0.1, 0.2, -0.04], [0, 0, 0], [1, 1.25, 1]), PALETTE.leaf),
    paint(place(new CylinderGeometry(0.012, 0.012, 0.16, 6), [-0.1, 0.22, 0.02], [0.2, 0, 0.3]), PALETTE.woodDark),
  ]);
}

let kit: BeanKit | null = null;

/** The shared parts, built the first time a mind needs them and kept for the page's life. */
export function beanKit(): BeanKit {
  kit ??= {
    body: place(new CapsuleGeometry(BEAN.bodyRadius, BEAN.bodyHeight - 2 * BEAN.bodyRadius, 8, 20), [0, BEAN.bodyHeight / 2, 0]),
    head: new SphereGeometry(BEAN.headRadius, 28, 20),
    eyes: eyesGeometry(),
    blush: blushGeometry(),
    arm: place(new CapsuleGeometry(0.068, 0.16, 4, 10), [0, -0.148, 0]),
    paddle: paddleGeometry(),
    box: boxGeometry(),
  };
  return kit;
}

export interface BeanMaterials {
  readonly body: MeshStandardMaterial;
  readonly head: MeshStandardMaterial;
  readonly arm: MeshStandardMaterial;
  readonly face: MeshStandardMaterial;
  readonly blush: MeshStandardMaterial;
  readonly props: MeshStandardMaterial;
  readonly all: readonly MeshStandardMaterial[];
}

const luminance = (hex: string): number => {
  const color = new Color(hex);
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
};

/** One mind's materials in its role colour; a dark role gets a lighter head so its eyes still show. */
export function beanMaterials(color: string): BeanMaterials {
  const make = (color: string, roughness: number, vertexColors = false): MeshStandardMaterial =>
    new MeshStandardMaterial({ color: vertexColors ? "#ffffff" : color, roughness, vertexColors, transparent: true });
  const headTone = luminance(color) < 0.08 ? 0.42 : 0.2;
  const body = make(color, 0.42);
  const head = make(lighten(color, headTone), 0.4);
  const arm = make(darken(color, 0.08), 0.45);
  const face = make("#ffffff", 0.3, true);
  const blush = make("#ff8f9a", 0.6);
  const props = make("#ffffff", 0.6, true);
  return { body, head, arm, face, blush, props, all: [body, head, arm, face, blush, props] };
}
