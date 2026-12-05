import { describe, expect, it } from "vitest";
import { pickThoughts, SHOWN, type ThoughtCandidate } from "./thoughts";

const mind = (id: string, distance: number, extra: Partial<ThoughtCandidate> = {}): ThoughtCandidate => ({
  id,
  distance,
  forced: false,
  onScreen: true,
  ...extra,
});

describe("pickThoughts", () => {
  const crowd = Array.from({ length: 20 }, (_, i) => mind(`m${String(i).padStart(2, "0")}`, 10 + i));

  it("writes out only a few thoughts when twenty minds think at once", () => {
    const picked = pickThoughts(crowd, new Set());
    expect(picked.size).toBe(SHOWN);
    expect([...picked]).toEqual(["m00", "m01", "m02"]);
  });

  it("always includes the selected or spotlit mind, however far away", () => {
    const far = mind("m19", 99, { forced: true, onScreen: false });
    const picked = pickThoughts([...crowd.slice(0, 19), far], new Set());
    expect(picked.has("m19")).toBe(true);
    expect(picked.size).toBe(SHOWN);
  });

  it("skips minds off screen", () => {
    const picked = pickThoughts([mind("a", 1, { onScreen: false }), mind("b", 5), mind("c", 6)], new Set());
    expect([...picked]).toEqual(["b", "c"]);
  });

  it("keeps a shown thought against a slightly nearer mind, so the choice doesn't flicker", () => {
    const candidates = [mind("a", 10), mind("b", 10.5), mind("c", 11), mind("d", 11.4)];
    expect(pickThoughts(candidates, new Set(["d"])).has("d")).toBe(true);
    expect(pickThoughts(candidates, new Set()).has("d")).toBe(false);
  });

  it("shows nothing when nobody is thinking", () => {
    expect(pickThoughts([], new Set(["a"])).size).toBe(0);
  });
});
