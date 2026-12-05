import { describe, expect, it } from "vitest";
import { floorOptions } from "./options";

describe("floorOptions", () => {
  it("reads the options from the hash's query", () => {
    expect(floorOptions("#/run-3/office?job=12&at=30.5&play&director", "")).toEqual({
      fixture: false,
      job: 12,
      at: 30.5,
      play: true,
      director: true,
      view: null,
    });
  });

  it("falls back to the real query string", () => {
    expect(floorOptions("#/run-3/office", "?fixture")).toMatchObject({ fixture: true, job: null, at: null, play: false });
  });

  it("ignores values that are not usable", () => {
    expect(floorOptions("#/x?job=-1&at=soon", "")).toMatchObject({ job: null, at: null });
    expect(floorOptions("#/x?job=2.7&at=", "")).toMatchObject({ job: 2, at: null });
  });

  it("has every option off for a plain address", () => {
    expect(floorOptions("#/run-3/office", "")).toEqual({ fixture: false, job: null, at: null, play: false, director: false, view: null });
    expect(floorOptions("#/run-3/office?view=balcony", "").view).toBe("balcony");
    expect(floorOptions("#/run-3/office?view=roof", "").view).toBeNull();
  });
});
