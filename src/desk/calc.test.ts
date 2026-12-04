import { describe, expect, it } from "vitest";
import { CalcError, evaluate, showNumber } from "./calc";

describe("the calculator", () => {
  it("follows the usual order of operations", () => {
    expect(evaluate("1 + 2 * 3")).toBe(7);
    expect(evaluate("(1 + 2) * 3")).toBe(9);
    expect(evaluate("2 ^ 3 ^ 2")).toBe(512);
    expect(evaluate("-2^2")).toBe(-4);
    expect(evaluate("2^-1")).toBe(0.5);
    expect(evaluate("10 - 4 - 3")).toBe(3);
    expect(evaluate("8 / 4 / 2")).toBe(1);
    expect(evaluate("1.5e3 + .5")).toBe(1500.5);
  });

  it("has min, max, sqrt, floor and abs", () => {
    expect(evaluate("min(3, 1, 2) + max(4, 5)")).toBe(6);
    expect(evaluate("sqrt(16) * floor(2.9) + abs(-1)")).toBe(9);
  });

  it("works out a sell capacity the way a mind would", () => {
    expect(evaluate("floor(1000 * 200 * 4290404420370 / (997 * (10000 - 200)))")).toBe(87822742111);
  });

  it("says what is wrong with an expression", () => {
    expect(() => evaluate("1 / 0")).toThrow(/division by zero/);
    expect(() => evaluate("2 +")).toThrow(/ends too early/);
    expect(() => evaluate("(1 + 2")).toThrow(/never closed/);
    expect(() => evaluate("1 + x")).toThrow(/unknown function "x"/);
    expect(() => evaluate("sqrt(1, 2)")).toThrow(/takes 1 argument/);
    expect(() => evaluate("process.exit()")).toThrow(CalcError);
    expect(() => evaluate("1 2")).toThrow(/after the end/);
    expect(() => evaluate("sqrt(-1)")).toThrow(/not a finite number/);
    expect(() => evaluate("10^400")).toThrow(/not a finite number/);
  });

  it("shows results as plain digits", () => {
    expect(showNumber(0.1 + 0.2)).toBe("0.3");
    expect(showNumber(87822742111.6)).toBe("87822742111.6");
    expect(showNumber(1e-7)).toBe("0.0000001");
    expect(showNumber(123456789012345678)).toBe("123456789012346000");
    expect(showNumber(2e21)).toBe("2e+21");
  });
});
