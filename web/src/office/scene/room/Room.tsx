import { RoundedBox } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { BoxGeometry, CanvasTexture, Color, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type BufferGeometry } from "three";
import { merge, place } from "../geometry";
import { ROOM } from "../layout";
import { PALETTE } from "../theme";

/**
 * The room's shell: a plinth like a museum model's, the tiled floor, and the two cutaway walls (back and
 * left) with their cut tops in a darker tone, baseboards, the lift's opening and daylight windows.
 */

const T = ROOM.wallThickness;
const H = ROOM.wallHeight;
const FLOOR = { minX: ROOM.minX - T / 2, maxX: ROOM.maxX, minZ: ROOM.minZ - T / 2, maxZ: ROOM.maxZ };
/** The lift's opening in the back wall. */
export const LIFT_OPENING = { minX: -9.45, maxX: -7.75, height: 2.75 } as const;
const TILE = 1.5;

function tileTexture(): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  const cell = canvas.width / 4;
  const base = new Color(PALETTE.floor);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const shade = 1 + (((row * 7 + col * 13) % 5) - 2) * 0.006;
      context.fillStyle = `#${base.clone().multiplyScalar(shade).getHexString()}`;
      context.fillRect(col * cell, row * cell, cell, cell);
    }
  }
  context.strokeStyle = PALETTE.floorGrout;
  context.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    context.beginPath();
    context.moveTo(i * cell, 0);
    context.lineTo(i * cell, canvas.height);
    context.moveTo(0, i * cell);
    context.lineTo(canvas.width, i * cell);
    context.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  texture.repeat.set((FLOOR.maxX - FLOOR.minX) / (TILE * 4), (FLOOR.maxZ - FLOOR.minZ) / (TILE * 4));
  return texture;
}

function Floor() {
  const texture = useMemo(tileTexture, []);
  useEffect(() => () => texture?.dispose(), [texture]);
  const width = FLOOR.maxX - FLOOR.minX;
  const depth = FLOOR.maxZ - FLOOR.minZ;
  const cx = (FLOOR.maxX + FLOOR.minX) / 2;
  const cz = (FLOOR.maxZ + FLOOR.minZ) / 2;
  return (
    <group>
      <RoundedBox args={[width + 0.7, 0.6, depth + 0.7]} radius={0.14} smoothness={3} position={[cx, -0.34, cz]} receiveShadow>
        <meshStandardMaterial color={PALETTE.plinth} roughness={0.85} />
      </RoundedBox>
      <mesh position={[cx, -0.03, cz]} receiveShadow>
        <boxGeometry args={[width + 0.28, 0.08, depth + 0.28]} />
        <meshStandardMaterial color={PALETTE.plinthTrim} roughness={0.7} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[cx, 0.012, cz]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial map={texture} color="#ffffff" roughness={0.8} />
      </mesh>
    </group>
  );
}

interface WallPiece {
  readonly size: readonly [number, number, number];
  readonly center: readonly [number, number, number];
  /** Which faces show the cut (+x, −x, +y, −y, +z, −z). */
  readonly cut: readonly [boolean, boolean, boolean, boolean, boolean, boolean];
}

const backZ = ROOM.minZ;
const leftX = ROOM.minX;
const WALLS: readonly WallPiece[] = [
  { size: [LIFT_OPENING.minX - FLOOR.minX, H, T], center: [(LIFT_OPENING.minX + FLOOR.minX) / 2, H / 2, backZ], cut: [false, false, true, false, false, false] },
  { size: [ROOM.maxX - LIFT_OPENING.maxX, H, T], center: [(ROOM.maxX + LIFT_OPENING.maxX) / 2, H / 2, backZ], cut: [true, false, true, false, false, false] },
  { size: [LIFT_OPENING.maxX - LIFT_OPENING.minX, H - LIFT_OPENING.height, T], center: [(LIFT_OPENING.minX + LIFT_OPENING.maxX) / 2, (H + LIFT_OPENING.height) / 2, backZ], cut: [false, false, true, false, false, false] },
  { size: [T, H, ROOM.maxZ - (backZ + T / 2)], center: [leftX, H / 2, (ROOM.maxZ + backZ + T / 2) / 2], cut: [false, false, true, false, true, false] },
];

function Walls() {
  const materials = useMemo(() => {
    const wall = new MeshStandardMaterial({ color: PALETTE.wall, roughness: 0.92 });
    const cut = new MeshStandardMaterial({ color: PALETTE.wallCut, roughness: 0.9 });
    return { wall, cut };
  }, []);
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials]);
  return (
    <group>
      {WALLS.map((piece) => (
        <mesh key={piece.center.join(",")} position={[...piece.center]} material={piece.cut.map((cut) => (cut ? materials.cut : materials.wall))} castShadow receiveShadow>
          <boxGeometry args={[...piece.size]} />
        </mesh>
      ))}
    </group>
  );
}

/** Baseboards along the inner faces, and the frames of the windows, as one mesh. */
function trimGeometry(): BufferGeometry {
  const backFace = backZ + T / 2;
  const leftFace = leftX + T / 2;
  const parts: BufferGeometry[] = [
    place(new BoxGeometry(LIFT_OPENING.minX - leftFace, 0.16, 0.04), [(LIFT_OPENING.minX + leftFace) / 2, 0.08, backFace + 0.02]),
    place(new BoxGeometry(ROOM.maxX - LIFT_OPENING.maxX, 0.16, 0.04), [(ROOM.maxX + LIFT_OPENING.maxX) / 2, 0.08, backFace + 0.02]),
    place(new BoxGeometry(0.04, 0.16, ROOM.maxZ - backFace), [leftFace + 0.02, 0.08, (ROOM.maxZ + backFace) / 2]),
  ];
  for (const window of WINDOWS) parts.push(...windowFrame(window));
  return merge(parts);
}

interface WindowSpec {
  readonly center: readonly [number, number, number];
  readonly width: number;
  readonly height: number;
  /** True for a window in the left wall (facing +x), false for the back wall (facing +z). */
  readonly side: boolean;
}

const WINDOWS: readonly WindowSpec[] = [
  { center: [5.9, 2.65, backZ + T / 2 + 0.01], width: 1.7, height: 2.5, side: false },
  { center: [10.7, 2.65, backZ + T / 2 + 0.01], width: 2.2, height: 2.5, side: false },
  { center: [leftX + T / 2 + 0.01, 2.65, -7.0], width: 1.7, height: 2.5, side: true },
  { center: [leftX + T / 2 + 0.01, 2.65, -1.0], width: 1.7, height: 2.5, side: true },
];

function windowFrame({ center, width, height, side }: WindowSpec): BufferGeometry[] {
  const bar = 0.08;
  const rot: [number, number, number] = side ? [0, Math.PI / 2, 0] : [0, 0, 0];
  const at = (dx: number, dy: number): [number, number, number] =>
    side ? [center[0] + 0.03, center[1] + dy, center[2] - dx] : [center[0] + dx, center[1] + dy, center[2] + 0.03];
  return [
    place(new BoxGeometry(width + bar, bar, 0.08), at(0, height / 2), rot),
    place(new BoxGeometry(width + bar, bar * 1.6, 0.14), at(0, -height / 2), rot),
    place(new BoxGeometry(bar, height, 0.08), at(-width / 2, 0), rot),
    place(new BoxGeometry(bar, height, 0.08), at(width / 2, 0), rot),
    place(new BoxGeometry(bar * 0.6, height, 0.05), at(0, 0), rot),
    place(new BoxGeometry(width, bar * 0.6, 0.05), at(0, height * 0.12), rot),
  ];
}

function paneGeometry(): BufferGeometry {
  return merge(
    WINDOWS.map(({ center, width, height, side }) => place(new PlaneGeometry(width, height), [...center], side ? [0, Math.PI / 2, 0] : [0, 0, 0])),
  );
}

function Trim() {
  const [trim, panes] = useMemo(() => [trimGeometry(), paneGeometry()] as const, []);
  const materials = useMemo(
    () => ({
      trim: new MeshStandardMaterial({ color: PALETTE.baseboard, roughness: 0.7 }),
      pane: new MeshBasicMaterial({ color: new Color(PALETTE.windowSky).multiplyScalar(1.18), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => [trim, panes, materials.trim, materials.pane].forEach((item) => item.dispose()), [trim, panes, materials]);
  return (
    <group>
      <mesh geometry={trim} material={materials.trim} receiveShadow />
      <mesh geometry={panes} material={materials.pane} />
    </group>
  );
}

export function Room() {
  return (
    <group>
      <Floor />
      <Walls />
      <Trim />
    </group>
  );
}
