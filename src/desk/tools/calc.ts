import { z } from "zod";
import { CalcError, evaluate, showNumber } from "../calc";
import { answer, defineTool, refuse } from "./tool";

export const calc = defineTool({
  role: "calc",
  description:
    "A calculator. Evaluates one arithmetic expression: numbers, + - * / ^, parentheses, and the functions min, " +
    "max, sqrt, floor and abs. Results have 15 significant digits. It reads nothing from any chain.",
  input: z.object({
    expression: z.string().min(1).max(300).describe("For example floor(1000 * 200 * 4290404420370 / (997 * (10000 - 200)))"),
  }),
  async run(input) {
    try {
      return answer({ expression: input.expression, value: showNumber(evaluate(input.expression)) });
    } catch (error) {
      if (error instanceof CalcError) return refuse(error.message);
      throw error;
    }
  },
});
