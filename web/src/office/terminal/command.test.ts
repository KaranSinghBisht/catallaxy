import { describe, expect, it } from "vitest";
import { ALLOWED, HELP, parseCommand, type CommandContext } from "./command";

const context: CommandContext = {
  jobs: Array.from({ length: 63 }, (_, index) => `t${String(index + 1).padStart(2, "0")}`),
  minds: ["m01", "m07", "m76", "m100", "m151"],
  runs: ["run-3", "run-2", "pilot-4"],
};

const run = (input: string) => parseCommand(input, context);
const command = (input: string) => {
  const parsed = run(input);
  return parsed.ok ? parsed.command : null;
};
const refusal = (input: string): string => {
  const parsed = run(input);
  return parsed.ok ? "" : parsed.message;
};

describe("the terminal's command line", () => {
  it("goes to a job by its number, its id or a bare number, counting from 1", () => {
    expect(command("job 37")).toEqual({ kind: "job", index: 36 });
    expect(command("JOB t37")).toEqual({ kind: "job", index: 36 });
    expect(command("t01")).toEqual({ kind: "job", index: 0 });
    expect(command("63")).toEqual({ kind: "job", index: 62 });
    expect(command("j 2")).toEqual({ kind: "job", index: 1 });
  });

  it("refuses a job the run does not have, and says which it has", () => {
    expect(refusal("job 64")).toBe("There is no job 64: this run has jobs 1 to 63.");
    expect(refusal("job 0")).toContain("jobs 1 to 63");
    expect(refusal("job soon")).toContain("There is no job soon");
    expect(refusal("job")).toContain("Which job?");
  });

  it("selects a mind by its id, however its serial is padded", () => {
    expect(command("m76")).toEqual({ kind: "mind", id: "m76" });
    expect(command("m7")).toEqual({ kind: "mind", id: "m07" });
    expect(command("mind 100")).toEqual({ kind: "mind", id: "m100" });
    expect(command("mind m001")).toEqual({ kind: "mind", id: "m01" });
    expect(refusal("m999")).toBe("There is no mind m999 in this run.");
    expect(command("close")).toEqual({ kind: "close" });
  });

  it("plays, pauses, steps and sets one of the clock's speeds", () => {
    expect(command("play")).toEqual({ kind: "play" });
    expect(command("pause")).toEqual({ kind: "pause" });
    expect(command("next")).toEqual({ kind: "next" });
    expect(command("prev")).toEqual({ kind: "previous" });
    expect(command("speed 4")).toEqual({ kind: "speed", speed: 4 });
    expect(command("speed 0.5")).toEqual({ kind: "speed", speed: 0.5 });
    expect(command("16x")).toEqual({ kind: "speed", speed: 16 });
    expect(refusal("speed 3")).toBe("Speed is one of 0.5, 1, 2, 4, 8, 16, as in speed 4.");
    expect(refusal("speed")).toContain("Speed is one of");
  });

  it("starts the tour, skips a stop, switches the view and opens another run", () => {
    expect(command("tour")).toEqual({ kind: "tour" });
    expect(command("skip")).toEqual({ kind: "skip" });
    expect(command("floor")).toEqual({ kind: "view", view: "floor" });
    expect(command("view terminal")).toEqual({ kind: "view", view: "terminal" });
    expect(refusal("view hologram")).toBe("The views are floor and terminal.");
    expect(command("run run-2")).toEqual({ kind: "run", name: "run-2" });
    expect(refusal("run run-9")).toBe("There is no run run-9. The runs are run-3, run-2, pilot-4.");
    expect(parseCommand("run run-2", { ...context, runs: [] })).toEqual({ ok: false, message: "There is no run run-2. The list of runs has not loaded yet." });
  });

  it("takes the / that focused it, and extra spaces, in its stride", () => {
    expect(command("/job 37")).toEqual({ kind: "job", index: 36 });
    expect(command("  >  help ")).toEqual({ kind: "help" });
    expect(command("?")).toEqual({ kind: "help" });
  });

  it("says what is allowed when it does not understand", () => {
    expect(refusal("buy 100 hbar")).toBe(`"buy" is not a command. Allowed: ${ALLOWED}`);
    expect(refusal("job 37 now please")).toBe(`Too many words after job. Allowed: ${ALLOWED}`);
    expect(refusal("sell")).toBe(`"sell" is not a command. Allowed: ${ALLOWED}`);
    expect(refusal("play now")).toBe(`play takes nothing after it. Allowed: ${ALLOWED}`);
    expect(refusal("")).toBe(`Type a command: ${ALLOWED}`);
    expect(refusal("   ")).toContain("Type a command");
  });

  it("lists every command in its help, and every example in the help parses", () => {
    for (const word of ["job", "play", "pause", "speed", "next", "prev", "tour", "skip", "floor", "terminal", "run", "help"]) {
      expect(
        HELP.some((line) => line.usage.includes(word)),
        word,
      ).toBe(true);
      expect(ALLOWED).toContain(word);
    }
    for (const line of HELP) for (const example of line.usage.split(" · ")) expect(run(example).ok, example).toBe(true);
  });
});
