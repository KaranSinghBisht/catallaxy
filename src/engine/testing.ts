import type { Mind } from "./types";

/** Builders for tests and simulations. */

export function mindId(serial: number): string {
  return `m${String(serial).padStart(2, "0")}`;
}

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
