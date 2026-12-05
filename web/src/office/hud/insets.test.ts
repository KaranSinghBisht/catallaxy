import { describe, expect, it } from "vitest";
import { NO_INSETS } from "../safeArea";
import { settleText } from "./feed";
import { insetsFor, type CoverState, type Parts, type Rect } from "./useReportInsets";

const box = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

/** The 1280 × 720 layout as drawn: 12-px margins, a 48-px top bar, 280- and 310-px columns, a 52-px scrubber. */
const office = box(0, 60, 1280, 780);
const parts: Parts = {
  topBar: box(12, 72, 1268, 120),
  left: box(12, 130, 292, 706),
  right: box(958, 130, 1268, 706),
  scrubber: box(12, 716, 1268, 768),
  caption: box(330, 632, 950, 706),
  slim: null,
};
const open: CoverState = { landing: false, hidden: false, leftOpen: true, rightOpen: true };

describe("what the panels cover", () => {
  it("measures each edge from the office's own corner, with the gap to the middle", () => {
    // Top: 120 − 60 + 10. Left: 292 + 10. Right: 1280 − 958 + 10. Bottom: the caption's top, 780 − 632 + 10.
    expect(insetsFor(office, parts, open, 10)).toEqual({ top: 70, right: 332, bottom: 158, left: 302 });
  });

  it("leaves out a column whose panels are all folded, and the captions when they are off", () => {
    expect(insetsFor(office, { ...parts, caption: null }, { ...open, leftOpen: false }, 10)).toEqual({ top: 70, right: 332, bottom: 74, left: 0 });
  });

  it("in the clean view counts only the slim scrubber and the captions", () => {
    const clean = { ...parts, slim: box(16, 750, 1264, 772), caption: box(280, 670, 1000, 740) };
    expect(insetsFor(office, clean, { ...open, hidden: true }, 10)).toEqual({ top: 0, right: 0, bottom: 120, left: 0 });
    expect(insetsFor(office, { ...clean, caption: null }, { ...open, hidden: true }, 10)).toEqual({ top: 0, right: 0, bottom: 40, left: 0 });
  });

  it("on a phone counts only the bars, with the captions under the top bar", () => {
    const phone = box(0, 0, 390, 800);
    const sheets: Parts = { topBar: box(8, 8, 382, 60), left: box(0, 0, 0, 0), right: box(0, 0, 0, 0), scrubber: box(8, 700, 382, 792), caption: box(8, 70, 382, 140), slim: null };
    expect(insetsFor(phone, sheets, open, 8)).toEqual({ top: 148, right: 0, bottom: 108, left: 0 });
  });

  it("reports nothing while the landing card is open", () => {
    expect(insetsFor(office, parts, { ...open, landing: true }, 10)).toBe(NO_INSETS);
  });
});

describe("a mind's line at settlement", () => {
  it("gives the reward and the bids when the transfer nets them together", () => {
    expect(settleText(53_000_000, 75_000_000)).toBe("nets +0.53 HBAR (reward 0.75, bids −0.22)");
    expect(settleText(0, 22_000_000)).toBe("nets 0.00 HBAR (reward 0.22, bids −0.22)");
  });

  it("says paid or pays when the net is the reward", () => {
    expect(settleText(25_000_000, 25_000_000)).toBe("is paid 0.25 HBAR");
    expect(settleText(-31_000_000, -31_000_000)).toBe("pays 0.31 HBAR");
  });
});
