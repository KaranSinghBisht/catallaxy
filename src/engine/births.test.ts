import { describe, expect, it } from "vitest";
import {
  bankruptcyBirth,
  canAddMind,
  minPopulationBirth,
  newborn,
  periodicBirth,
  periodicBirthsDue,
  poorest,
  richest,
  roleRefills,
} from "./births";
import { engineConfig } from "./config";
import { newLedger, openAccount } from "./ledger";
import { hbar } from "./money";
import type { Rng } from "./rng";
import { testMind } from "./testing";

const config = engineConfig();
const fixed = (...values: number[]): Rng => {
  let i = 0;
  return { next: () => values[i++ % values.length] ?? 0 };
};

const rich = testMind(1, "depth", { generation: 2 });
const middle = testMind(2, "powers");
const poor = testMind(3, "reporter");
const living = [rich, middle, poor];
const ledger = openAccount(
  openAccount(openAccount(newLedger(hbar(10)), rich.id, hbar(2)), middle.id, hbar(0.5)),
  poor.id,
  hbar(0.1),
);

describe("who is richest and poorest", () => {
  it("finds them by wealth", () => {
    expect(richest(living, ledger)?.id).toBe("m01");
    expect(poorest(living, ledger)?.id).toBe("m03");
  });

  it("gives a tie to the oldest mind, and null for nobody", () => {
    const level = openAccount(openAccount(newLedger(hbar(5)), "m05", hbar(1)), "m04", hbar(1));
    const pair = [testMind(5, "depth"), testMind(4, "powers")];
    expect(richest(pair, level)?.id).toBe("m04");
    expect(poorest(pair, level)?.id).toBe("m04");
    expect(richest([], level)).toBeNull();
  });
});

describe("births after a bankruptcy", () => {
  const dead = testMind(9, "holders");

  it("mutates the richest on a low draw", () => {
    expect(bankruptcyBirth(dead, living, ledger, config, fixed(0.1))).toEqual({
      method: "mutate",
      source: rich,
      reason: "bankruptcy",
    });
  });

  it("amends the bankrupt mind on a middle draw", () => {
    expect(bankruptcyBirth(dead, living, ledger, config, fixed(0.5))).toEqual({
      method: "amend",
      source: dead,
      reason: "bankruptcy",
    });
  });

  it("does nothing on a high draw", () => {
    expect(bankruptcyBirth(dead, living, ledger, config, fixed(0.9))).toBeNull();
  });
});

describe("periodic births", () => {
  it("are due on every third job", () => {
    const due = [1, 2, 3, 4, 5, 6].filter((job) => periodicBirthsDue(job, config));
    expect(due).toEqual([3, 6]);
    expect(periodicBirthsDue(3, engineConfig({ birthInterval: 0 }))).toBe(false);
  });

  it("mutate the richest or amend the poorest", () => {
    expect(periodicBirth(living, ledger, config, fixed(0.2))).toMatchObject({ method: "mutate", source: rich });
    expect(periodicBirth(living, ledger, config, fixed(0.7))).toMatchObject({ method: "amend", source: poor });
    expect(periodicBirth([], ledger, config, fixed(0.2))).toBeNull();
  });
});

describe("protected roles", () => {
  const deadReporter = testMind(3, "reporter");
  const deadDepth = testMind(1, "depth");

  it("re-creates a protected role that died out, from the bankrupt mind", () => {
    const desk = engineConfig({ protectedRoles: ["reporter", "swap"] });
    const orders = roleRefills([deadReporter, deadDepth], [middle], ["depth", "powers", "reporter"], desk, fixed(0));
    expect(orders).toEqual([{ method: "amend", source: deadReporter, reason: "role_refill" }]);
  });

  it("protects every starting role under the paper's rule", () => {
    const orders = roleRefills([deadReporter, deadDepth], [middle], ["depth", "powers", "reporter"], config, fixed(0));
    expect(orders.map((o) => o.source.role)).toEqual(["depth", "reporter"]);
  });

  it("does nothing while another mind of the role is alive", () => {
    const second = testMind(4, "reporter");
    expect(roleRefills([deadReporter], [middle, second], ["reporter"], config, fixed(0))).toEqual([]);
  });
});

describe("population limits", () => {
  it("stops births at the cap; 0 means no cap", () => {
    expect(canAddMind(23, config)).toBe(true);
    expect(canAddMind(24, config)).toBe(false);
    expect(canAddMind(500, engineConfig({ maxPopulation: 0 }))).toBe(true);
  });

  it("mutates the richest while the population is under the minimum", () => {
    expect(minPopulationBirth(living, ledger, config)).toMatchObject({ method: "mutate", reason: "min_population" });
    expect(minPopulationBirth(living, ledger, engineConfig({ minPopulation: 3 }))).toBeNull();
  });
});

describe("a newborn", () => {
  it("keeps its parent's role, has no bid and is one generation on", () => {
    const child = newborn({ method: "mutate", source: rich, reason: "periodic" }, "new prompt", 14);
    expect(child).toEqual({
      id: "m14",
      serial: 14,
      role: "depth",
      genome: "new prompt",
      bid: null,
      generation: 3,
      parent: "m01",
      method: "mutate",
      terminal: false,
    });
  });

  it("inherits the right to close a job", () => {
    const child = newborn({ method: "amend", source: poor, reason: "role_refill" }, "p", 15);
    expect(child.terminal).toBe(true);
  });
});
