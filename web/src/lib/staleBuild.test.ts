import { describe, expect, it } from "vitest";
import { isMissingPart, reloadOnce, type Tab } from "./staleBuild";

function fakeTab(at: number, stored: string | null = null): Tab & { reloads: number; stored: string | null; at: number } {
  const tab = {
    reloads: 0,
    stored,
    at,
    read: () => tab.stored,
    write: (value: string) => void (tab.stored = value),
    now: () => tab.at,
    reload: () => void (tab.reloads += 1),
  };
  return tab;
}

describe("a page left open across a deployment", () => {
  it("knows each browser's error for a part that could not be fetched, and no other error", () => {
    expect(isMissingPart("Failed to fetch dynamically imported module: https://example.org/assets/Terminal-Ctaj_Qpx.js")).toBe(true);
    expect(isMissingPart("error loading dynamically imported module: https://example.org/assets/Terminal-Ctaj_Qpx.js")).toBe(true);
    expect(isMissingPart("Importing a module script failed.")).toBe(true);
    expect(isMissingPart("Unable to preload CSS for /assets/Terminal-BJJ.css")).toBe(true);
    expect(isMissingPart("Cannot read properties of undefined (reading 'steps')")).toBe(false);
  });

  it("loads the page again, once", () => {
    const tab = fakeTab(1_000_000);
    expect(reloadOnce(tab)).toBe(true);
    expect(tab.reloads).toBe(1);
    tab.at += 5_000;
    expect(reloadOnce(tab)).toBe(false);
    expect(tab.reloads).toBe(1);
  });

  it("reloads again for a later deployment in the same tab", () => {
    const tab = fakeTab(1_000_000, String(1_000_000 - 61_000));
    expect(reloadOnce(tab)).toBe(true);
    expect(tab.reloads).toBe(1);
  });

  it("does not reload when the tab cannot remember that it did", () => {
    const tab = fakeTab(1_000_000);
    const blocked: Tab = { ...tab, read: () => { throw new Error("storage is blocked"); }, reload: () => void (tab.reloads += 1) };
    expect(reloadOnce(blocked)).toBe(false);
    expect(tab.reloads).toBe(0);
  });
});
