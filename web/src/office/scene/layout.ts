import type { Pit } from "../timeline/types";

/**
 * The floor plan, in world units (a mind is about 1.4 tall). Pure: the scene, the camera director and the
 * tests all read it. The room is a cutaway diorama: walls on the back (−z) and left (−x) only, so a camera in
 * front and to the right sees inside. Every mind faces +z, towards that camera.
 */

export type Vec3 = readonly [number, number, number];

export const PITS: readonly Pit[] = ["research", "execution", "math", "memo"];

/** Desks until the timeline says how many each pit needs. */
export const DEFAULT_DESKS: Readonly<Record<Pit, number>> = {
  research: 10,
  execution: 5,
  math: 3,
  memo: 6,
};

export const ROOM = {
  minX: -13,
  maxX: 13,
  minZ: -9,
  maxZ: 9,
  wallHeight: 5,
  wallThickness: 0.3,
} as const;

/** Space between neighbouring desks: x along a row (desks nearly touch, like a trading floor), z between rows. */
export const SPACING = { x: 1.5, z: 2.05 } as const;

/** A desk, relative to the seat of the mind working at it (the floor under its chair). */
export const DESK = {
  width: 1.36,
  depth: 0.66,
  height: 0.74,
  /** The desk's centre sits this far in front of the seat. */
  offsetZ: 0.52,
  chairSeatY: 0.46,
  /** The monitor stands at the desk's −x end, its screen turned to face the mind (+x). */
  monitor: [-0.5, 0.74, 0.46] as Vec3,
  keyboard: [0.02, 0.745, 0.36] as Vec3,
  /** The mind's coins, stacked at the desk's +x end. */
  stack: [0.44, 0.745, 0.6] as Vec3,
  /** The name plate on the desk's front edge, facing +z. */
  plaque: [0.12, 0.6, 0.87] as Vec3,
} as const;

export interface DeskSlot {
  readonly pit: Pit;
  readonly desk: number;
  /** Where the mind sits: the floor under its chair. */
  readonly seat: Vec3;
  /** Index across every desk on the floor, for instanced furniture. */
  readonly index: number;
}

export interface Rug {
  readonly pit: Pit;
  readonly center: Vec3;
  readonly size: readonly [number, number];
  /** Where the pit's name is printed on the floor. */
  readonly label: Vec3;
}

export interface Anchors {
  readonly board: {
    readonly center: Vec3;
    readonly width: number;
    readonly height: number;
  };
  readonly podium: Vec3;
  readonly lift: {
    readonly inside: Vec3;
    readonly door: Vec3;
    readonly front: Vec3;
  };
  readonly vault: { readonly door: Vec3; readonly coins: Vec3 };
  readonly client: {
    readonly min: readonly [number, number];
    readonly max: readonly [number, number];
    readonly desk: Vec3;
    readonly person: Vec3;
    readonly coins: Vec3;
    readonly inbox: Vec3;
  };
  readonly balcony: {
    readonly min: readonly [number, number];
    readonly max: readonly [number, number];
    readonly floorY: number;
    readonly cfo: Vec3;
    readonly cfoYaw: number;
  };
}

export interface Layout {
  readonly slots: readonly DeskSlot[];
  readonly byPit: Readonly<Record<Pit, readonly DeskSlot[]>>;
  readonly rugs: readonly Rug[];
  readonly anchors: Anchors;
}

const facing = (from: Vec3, to: readonly [number, number]): number =>
  Math.atan2(to[0] - from[0], to[1] - from[2]);

const CFO: Vec3 = [-12.25, 2.9, 8.05];

export const ANCHORS: Anchors = {
  board: { center: [0, 3.05, -8.78], width: 8.4, height: 2.9 },
  podium: [0, 0, -6.3],
  lift: {
    inside: [-8.6, 0, -9.7],
    door: [-8.6, 0, -8.6],
    front: [-8.6, 0, -7.2],
  },
  vault: { door: [-12.79, 1.55, -4.2], coins: [-12.1, 1.35, -4.2] },
  client: {
    min: [8.3, -9],
    max: [13, -4.7],
    desk: [10.9, 0, -7.2],
    person: [10.9, 0, -7.9],
    coins: [10.9, 1.05, -6.85],
    inbox: [10.25, 0.85, -6.95],
  },
  balcony: {
    min: [-13, 4.7],
    max: [-9.3, 9],
    floorY: 2.9,
    cfo: CFO,
    cfoYaw: facing(CFO, [2, -1.5]),
  },
};

interface Region {
  readonly centerX: number;
  readonly z0: number;
  readonly maxCols: number;
  /**
   * For a pit that would run past the room's front: the most rows it may have, and where to centre it
   * when it takes one more column instead. Desks past even that wrap onto the first ones.
   */
  readonly wide?: { readonly maxRows: number; readonly centerX: number };
}

const REGIONS: Readonly<Record<Exclude<Pit, "math">, Region>> = {
  research: { centerX: -4.9, z0: -1.3, maxCols: 6 },
  execution: { centerX: 3.25, z0: -1.3, maxCols: 4 },
  memo: {
    centerX: 10.6,
    z0: -2.6,
    maxCols: 3,
    wide: { maxRows: 6, centerX: 10 },
  },
};

/** The columns, centre and number of desks a pit is laid out with. */
function shape(
  region: Region,
  count: number,
): { cols: number; centerX: number; count: number } {
  const { wide } = region;
  if (wide === undefined || count <= region.maxCols * wide.maxRows)
    return {
      cols: Math.max(1, Math.min(region.maxCols, count)),
      centerX: region.centerX,
      count,
    };
  const cols = region.maxCols + 1;
  return {
    cols,
    centerX: wide.centerX,
    count: Math.min(count, cols * wide.maxRows),
  };
}

/** Math sits in front of execution, behind its last row. */
const MATH_MIN_Z0 = 3.9;
const MATH_GAP = 0.45;
const MAX_DESKS_PER_PIT = 30;

const deskCount = (value: number | undefined): number =>
  Number.isFinite(value)
    ? Math.min(Math.max(Math.floor(value ?? 0), 0), MAX_DESKS_PER_PIT)
    : 0;

/** Desks in rows from the back (nearest the board) to the front; a short last row is centred. */
function grid(
  pit: Pit,
  wanted: number,
  region: Region,
  startIndex: number,
): DeskSlot[] {
  const { cols, centerX, count: laid } = shape(region, wanted);
  const rows = Math.ceil(laid / cols);
  const slots: DeskSlot[] = [];
  for (let desk = 0; desk < laid; desk++) {
    const row = Math.floor(desk / cols);
    const inRow = row === rows - 1 ? laid - row * cols : cols;
    const x =
      centerX - ((inRow - 1) * SPACING.x) / 2 + (desk % cols) * SPACING.x;
    slots.push({
      pit,
      desk,
      seat: [round(x), 0, round(region.z0 + row * SPACING.z)],
      index: startIndex + desk,
    });
  }
  return slots;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

function rugFor(pit: Pit, slots: readonly DeskSlot[]): Rug | null {
  if (slots.length === 0) return null;
  const xs = slots.map((slot) => slot.seat[0]);
  const zs = slots.map((slot) => slot.seat[2]);
  const minX = Math.min(...xs) - 0.95;
  const maxX = Math.max(...xs) + 0.95;
  const minZ = Math.min(...zs) - 0.8;
  const maxZ = Math.max(...zs) + 1.3;
  return {
    pit,
    center: [round((minX + maxX) / 2), 0, round((minZ + maxZ) / 2)],
    size: [round(maxX - minX), round(maxZ - minZ)],
    label: [round(minX + 0.25), 0, round(maxZ - 0.22)],
  };
}

/** The floor plan for a run whose pits need these many desks. */
export function buildLayout(desks: Readonly<Record<Pit, number>>): Layout {
  const research = grid(
    "research",
    deskCount(desks.research),
    REGIONS.research,
    0,
  );
  const execution = grid(
    "execution",
    deskCount(desks.execution),
    REGIONS.execution,
    research.length,
  );
  const lastExecutionZ = Math.max(
    REGIONS.execution.z0,
    ...execution.map((slot) => slot.seat[2]),
  );
  const mathRegion: Region = {
    centerX: 3.25,
    z0: Math.max(MATH_MIN_Z0, lastExecutionZ + SPACING.z + MATH_GAP),
    maxCols: 4,
  };
  const math = grid(
    "math",
    deskCount(desks.math),
    mathRegion,
    research.length + execution.length,
  );
  const memo = grid(
    "memo",
    deskCount(desks.memo),
    REGIONS.memo,
    research.length + execution.length + math.length,
  );
  const byPit: Record<Pit, readonly DeskSlot[]> = {
    research,
    execution,
    math,
    memo,
  };
  const rugs = PITS.map((pit) => rugFor(pit, byPit[pit])).filter(
    (rug): rug is Rug => rug !== null,
  );
  return {
    slots: [...research, ...execution, ...math, ...memo],
    byPit,
    rugs,
    anchors: ANCHORS,
  };
}

/** The slot for a mind's desk; a desk number past the pit's last desk wraps rather than failing. */
export function slotFor(
  layout: Layout,
  pit: Pit,
  desk: number,
): DeskSlot | null {
  const slots = layout.byPit[pit];
  if (slots.length === 0) return null;
  const index =
    ((Math.floor(desk) % slots.length) + slots.length) % slots.length;
  return slots[index] ?? null;
}

/** A point on a desk, given relative to the seat. */
export function onDesk(seat: Vec3, offset: Vec3): Vec3 {
  return [seat[0] + offset[0], seat[1] + offset[1], seat[2] + offset[2]];
}
