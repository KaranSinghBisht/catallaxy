import { newbornId } from "./births";
import type { Mind } from "./types";

/** Builders for tests and simulations. */

export const mindId = newbornId;

export function testMind(serial: number, role: string, overrides: Partial<Mind> = {}): Mind {
  return {
    id: mindId(serial),
    serial,
    role,
    genome: "",
    bid: null,
    generation: 0,
    parent: null,
    method: "seed",
    terminal: role === "reporter",
    ...overrides,
  };
}
