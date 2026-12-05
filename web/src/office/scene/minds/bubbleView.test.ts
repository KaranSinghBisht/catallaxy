import { describe, expect, it } from "vitest";
import { bubbleKey, bubbleView, clip, THOUGHT_CHARS } from "./bubbleView";

const name = (id: string): string => `${id}.run-2`;

describe("what the bubbles say", () => {
  it("shows a bid in HBAR, and marks the winning one", () => {
    expect(
      bubbleView({ kind: "bid", amount: 12_000_000, won: false }, name),
    ).toMatchObject({ tone: "plain", tag: "BID", text: "0.12 HBAR" });
    expect(
      bubbleView({ kind: "bid", amount: 12_000_000, won: true }, name),
    ).toMatchObject({ tone: "win", tag: "WON" });
  });

  it("signs payments: green when paid, brick when it lost money", () => {
    expect(
      bubbleView({ kind: "paid", amount: 33_333_332 }, name),
    ).toMatchObject({ tone: "gain", text: "+0.33333332 HBAR" });
    expect(
      bubbleView({ kind: "paid", amount: -4_000_000 }, name),
    ).toMatchObject({ tone: "loss", text: "−0.04 HBAR" });
  });

  it("tags a failed action and a memo's decision", () => {
    expect(
      bubbleView(
        { kind: "action", text: "pool holds 12,400 HBAR", ok: true },
        name,
      ),
    ).toMatchObject({ tone: "role", tag: null });
    expect(
      bubbleView(
        { kind: "action", text: "this job lists no yield pools", ok: false },
        name,
      ),
    ).toMatchObject({ tone: "loss", tag: "FAILED" });
    expect(
      bubbleView({ kind: "memo", decision: "approve", text: "Buy." }, name),
    ).toMatchObject({ tone: "paper", tag: "APPROVE", text: "Buy." });
  });

  it("names a newborn's parent, and says founder when there is none", () => {
    expect(
      bubbleView({ kind: "born", parent: "m03", method: "mutate" }, name).text,
    ).toBe("mutate of m03.run-2");
    expect(
      bubbleView({ kind: "born", parent: null, method: "seed" }, name).text,
    ).toBe("a founder");
    expect(bubbleView({ kind: "bankrupt" }, name)).toMatchObject({
      tone: "loss",
      text: "Bankrupt",
    });
  });

  it("keeps long text short, on a word, and changes its key only when what it shows changes", () => {
    const long = "word ".repeat(80);
    const view = bubbleView({ kind: "thought", text: long }, name);
    expect(view.text.length).toBeLessThanOrEqual(THOUGHT_CHARS);
    expect(view.text.length).toBeGreaterThan(THOUGHT_CHARS - 12);
    expect(view.text.endsWith("…")).toBe(true);
    expect(bubbleView({ kind: "thought", text: "   " }, name).text).toBe("…");
    expect(clip("a  b\n c", 10)).toBe("a b c");
    expect(
      bubbleView({ kind: "bid", amount: 1, won: false }, name).key,
    ).not.toBe(bubbleView({ kind: "bid", amount: 1, won: true }, name).key);
  });

  it("passes markup through as text, for the scene to write with textContent", () => {
    expect(
      bubbleView(
        { kind: "thought", text: "<img src=x onerror=alert(1)>" },
        name,
      ).text,
    ).toBe("<img src=x onerror=alert(1)>");
  });

  it("keys a bubble by its content, so a bubble is rewritten only when it changes", () => {
    expect(bubbleKey(null)).toBe("");
    expect(bubbleKey({ kind: "thought", text: "a" })).toBe(
      bubbleKey({ kind: "thought", text: "a" }),
    );
    expect(bubbleKey({ kind: "thought", text: "a" })).not.toBe(
      bubbleKey({ kind: "thought", text: "b" }),
    );
    expect(bubbleKey({ kind: "action", text: "a", ok: true })).not.toBe(
      bubbleKey({ kind: "action", text: "a", ok: false }),
    );
    expect(bubbleKey({ kind: "paid", amount: 5 })).not.toBe(
      bubbleKey({ kind: "paid", amount: -5 }),
    );
  });
});
