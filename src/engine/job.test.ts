import { describe, expect, it } from "vitest";
import { engineConfig } from "./config";
import { isTerminalStep } from "./job";

describe("the closing steps", () => {
  it("are the last `terminalSteps` steps of a job", () => {
    const config = engineConfig({ maxSteps: 8, terminalSteps: 2 });
    expect([1, 6, 7, 8].map((step) => isTerminalStep(step, config))).toEqual([false, false, true, true]);
    expect(isTerminalStep(8, engineConfig({ maxSteps: 8, terminalSteps: 0 }))).toBe(false);
  });
});
