import { parseArgs } from "node:util";
import type { EngineConfig } from "../engine/config";
import { hbar } from "../engine/money";
import { average, summarise, type SimSummary } from "../sim/report";
import { simulate, type SimSetup } from "../sim/simulation";
import { createLogger } from "./log";

/**
 * Compares money-rule settings on stand-in minds, before any paid model call.
 * Usage: npm run simulate -- [--jobs 30] [--seeds 20] [--start mixed|even]
 * Prints a Markdown table; the write-up is docs/notes/simulation.md.
 */

const VARIANTS: readonly { name: string; config: Partial<EngineConfig> }[] = [
  { name: "defaults (the paper's research configuration, trials 1)", config: {} },
  { name: "only Reporter and swap protected (spec, first draft)", config: { protectedRoles: ["reporter", "swap"] } },
  { name: "replay a void job once (trials 2)", config: { maxTrials: 2 } },
  { name: "no rent-free warm-up", config: { rentFreeJobs: 0 } },
  { name: "starting wealth 1.0", config: { initialWealth: hbar(1) } },
  { name: "rent 0.1", config: { rent: hbar(0.1) } },
  { name: "no rent", config: { rent: 0 } },
  { name: "bid rule: fixed", config: { bidScheme: "fixed" } },
  { name: "bankrupt at zero or below", config: { bankruptAt: "zero_or_below" } },
  { name: "reward to the final actor only", config: { rewardTarget: "final_actor" } },
  { name: "no rollback", config: { rollback: false } },
  { name: "at most 16 minds", config: { maxPopulation: 16 } },
  { name: "1 birth every 3 jobs", config: { birthsPerInterval: 1 } },
  { name: "step limit 12", config: { maxSteps: 12 } },
];

const COLUMNS: readonly [keyof SimSummary, string][] = [
  ["scoreFirst", "train, first third"],
  ["scoreLast", "train, last third"],
  ["testBefore", "held-out, before"],
  ["testAfter", "held-out, after"],
  ["voidJobs", "void jobs"],
  ["deaths", "deaths"],
  ["births", "births"],
  ["population", "alive at end"],
  ["rolesAlive", "roles alive (of 5)"],
  ["skillAlive", "skill, alive"],
  ["skillDead", "skill, dead"],
  ["skillRichest", "skill, richest"],
  ["houseChange", "house HBAR"],
];

const ANALYSTS = ["powers", "depth", "holders", "swap"] as const;

/** `mixed`: a good and a bad mind per role. `even`: the real start, one mind per role plus a second Reporter, all alike. */
const STARTS = {
  mixed: { analystSkills: [0.7, 0.35], reporterSkills: [0.7, 0.35], text: "Two minds per role, skill 0.7 and 0.35." },
  even: { analystSkills: [0.5], reporterSkills: [0.5, 0.5], text: "One mind per role and two Reporters, all skill 0.5." },
} as const;
type Start = keyof typeof STARTS;

function baseSetup(seed: number, jobs: number, start: Start, config: Partial<EngineConfig>): SimSetup {
  const { analystSkills, reporterSkills } = STARTS[start];
  return {
    seed,
    jobs,
    houseFloat: hbar(500),
    analystRoles: ANALYSTS,
    analystSkills,
    reporterSkills,
    config,
    testJobs: 30,
  };
}

function positiveInt(text: string | undefined, fallback: number, what: string): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`--${what} must be a positive whole number`);
  return value;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { jobs: { type: "string" }, seeds: { type: "string" }, start: { type: "string" } },
  });
  const start = values.start ?? "mixed";
  if (start !== "mixed" && start !== "even") throw new Error("--start must be mixed or even");
  const jobs = positiveInt(values.jobs, 30, "jobs");
  const seeds = positiveInt(values.seeds, 20, "seeds");

  const lines = [
    `Stand-in minds, ${jobs} training jobs, mean of ${seeds} seeds. ${STARTS[start].text}`,
    "",
    `| Setting | ${COLUMNS.map(([, title]) => title).join(" | ")} |`,
    `|---|${COLUMNS.map(() => "---:").join("|")}|`,
  ];
  for (const variant of VARIANTS) {
    const summaries: SimSummary[] = [];
    for (let seed = 1; seed <= seeds; seed += 1) {
      const setup = baseSetup(seed * 101, jobs, start, variant.config);
      summaries.push(summarise(setup, await simulate(setup)));
    }
    const mean = average(summaries);
    lines.push(`| ${variant.name} | ${COLUMNS.map(([key]) => mean[key].toFixed(2)).join(" | ")} |`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown error";
  createLogger("simulate").error("the simulation failed", { error: message });
  process.exitCode = 1;
});
