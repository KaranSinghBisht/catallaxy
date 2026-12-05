import { describe, expect, it } from "vitest";
import { safeGlyphs, signText } from "./text";

describe("text for the 3D signs", () => {
  it("swaps the symbols the minds' summaries use for ones the self-hosted font has", () => {
    expect(safeGlyphs("3 HBAR → 42,806,952 units")).toBe("3 HBAR -> 42,806,952 units");
    expect(safeGlyphs("score ≥ 0.5 · −0.04")).toBe("score >= 0.5 · -0.04");
  });

  it("keeps Latin-1 and common punctuation, and drops what the font can't draw", () => {
    expect(safeGlyphs("café “quoted” — done…")).toBe("café “quoted” — done…");
    expect(safeGlyphs("emoji 🚀 and 漢字 gone")).toBe("emoji  and  gone");
  });

  it("cuts a sign to its limit on a word, with an ellipsis", () => {
    expect(signText("Swap 3 HBAR to KARATE at the best price, with at most 0.5% slippage.", 30)).toBe("Swap 3 HBAR to KARATE at the…");
    expect(signText("short", 30)).toBe("short");
  });
});
