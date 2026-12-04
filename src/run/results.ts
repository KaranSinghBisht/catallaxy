import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { say } from "./report";
import { byFamily, paired, perJob, trainingBlocks, type Pass, type TrainingJob } from "./results-stats";

/**
 * Prints a run's results from its own files, read-only: the held-out evaluations of generation 0,
 * the final population and the one-agent baseline, per family and job by job, and training in blocks.
 *
 *   npm run results -- --run run-1 [--block 10]
 */

const passFileSchema = z.object({
  label: z.string(),
  agent: z.string(),
  model: z.string(),
  jobs: z.number().int(),
  completePasses: z.number().int(),
  meanOfPasses: z.number(),
  lowestPass: z.number(),
  highestPass: z.number(),
  spend: z.object({ calls: z.number().int(), nano: z.number().int() }).nullable(),
  passes: z.array(z.object({ repeat: z.number().int(), scores: z.array(z.object({ id: z.string(), family: z.string(), scoreBp: z.number().int() })) })),
});
type PassFile = z.infer<typeof passFileSchema>;

const trainingFileSchema = z.object({
  job: z.object({ id: z.string(), family: z.string() }),
  record: z.object({
    number: z.number().int(),
    verdict: z.object({ scoreBp: z.number().int() }),
    void: z.boolean(),
    deaths: z.array(z.unknown()),
    births: z.array(z.unknown()),
  }),
});

function readPassFile(dir: string, name: string): PassFile | null {
  const path = join(dir, `${name}.json`);
  if (!existsSync(path)) return null;
  return passFileSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

function readTraining(dir: string): TrainingJob[] {
  const folder = join(dir, "train");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const { job, record } = trainingFileSchema.parse(JSON.parse(readFileSync(join(folder, name), "utf8")));
      return { number: record.number, id: job.id, family: job.family, scoreBp: record.verdict.scoreBp, void: record.void, deaths: record.deaths.length, births: record.births.length };
    });
}

const fixed = (value: number, digits = 3): string => (Number.isNaN(value) ? "–" : value.toFixed(digits));
const signed = (value: number): string => (Number.isNaN(value) ? "–" : `${value >= 0 ? "+" : ""}${value.toFixed(3)}`);
const usd = (nano: number): string => `$${(nano / 1e9).toFixed(2)}`;

function evaluationsTable(files: readonly (readonly [string, PassFile])[]): void {
  say("| Evaluation | Agent | Model | Jobs × passes | Mean of passes | Lowest pass | Highest pass | Model spend |");
  say("|---|---|---|---|---:|---:|---:|---:|");
  for (const [name, file] of files) {
    const spend = file.spend === null ? "–" : `${usd(file.spend.nano)} (${file.spend.calls} calls)`;
    say(`| ${name} | ${file.agent} | ${file.model} | ${file.jobs} × ${file.completePasses} | ${fixed(file.meanOfPasses)} | ${fixed(file.lowestPass)} | ${fixed(file.highestPass)} | ${spend} |`);
  }
}

function familyTable(files: readonly (readonly [string, PassFile])[]): void {
  const tables = files.map(([name, file]) => [name, byFamily(perJob(file.passes as readonly Pass[]))] as const);
  const families = [...new Set(tables.flatMap(([, table]) => [...table.keys()]))].sort((a, b) => (a === "all" ? 1 : b === "all" ? -1 : a.localeCompare(b)));
  say(`| Family | Jobs | ${tables.map(([name]) => name).join(" | ")} |`);
  say(`|---|---:|${tables.map(() => "---:").join("|")}|`);
  for (const family of families) {
    const jobs = tables.find(([, table]) => table.has(family))?.[1].get(family)?.jobs ?? 0;
    say(`| ${family} | ${jobs} | ${tables.map(([, table]) => fixed(table.get(family)?.mean ?? Number.NaN)).join(" | ")} |`);
  }
}

function comparison(label: string, before: PassFile, after: PassFile): void {
  const result = paired(perJob(before.passes as readonly Pass[]), perJob(after.passes as readonly Pass[]));
  say(`| ${label} | ${result.jobs} | ${signed(result.meanDiff)} | ${signed(result.low)} to ${signed(result.high)} | ${result.better} / ${result.worse} / ${result.same} |`);
}

function trainingTable(jobs: readonly TrainingJob[], size: number): void {
  say("| Jobs | Mean score | Mean of the jobs that stood | Void | Deaths | Births |");
  say("|---|---:|---:|---:|---:|---:|");
  for (const block of trainingBlocks(jobs, size)) {
    say(`| ${block.first}–${block.last} | ${fixed(block.mean)} | ${fixed(block.meanStanding)} | ${block.voids} | ${block.deaths} | ${block.births} |`);
  }
}

function main(): void {
  const { values } = parseArgs({ options: { run: { type: "string" }, block: { type: "string", default: "10" } } });
  if (values.run === undefined || !/^[a-z0-9-]{1,30}$/.test(values.run)) throw new Error("--run is required: lowercase letters, digits and hyphens");
  const dir = join("runs", values.run);
  if (!existsSync(dir)) throw new Error(`there is no run folder ${dir}`);
  const named = [["generation 0", "heldout-gen0"], ["final population", "heldout-final"], ["one agent (baseline)", "baseline"]] as const;
  const files = named.flatMap(([label, name]) => {
    const file = readPassFile(dir, name);
    return file === null ? [] : [[label, file] as const];
  });
  say(`# Results of ${values.run}\n`);
  say("## Held-out evaluations\n");
  evaluationsTable(files);
  say("\n## Mean score per family (each job averaged over its passes)\n");
  familyTable(files);
  const find = (label: string) => files.find(([name]) => name === label)?.[1];
  const [gen0, final, single] = [find("generation 0"), find("final population"), find("one agent (baseline)")];
  say("\n## Job by job (95% interval from 10,000 resamples of the jobs)\n");
  say("| Comparison | Jobs | Mean difference | 95% interval | Better / worse / same |");
  say("|---|---:|---:|---|---|");
  if (gen0 !== undefined && final !== undefined) comparison("final − generation 0", gen0, final);
  if (single !== undefined && final !== undefined) comparison("final − one agent", single, final);
  if (single !== undefined && gen0 !== undefined) comparison("generation 0 − one agent", single, gen0);
  const training = readTraining(dir);
  say(`\n## Training: ${training.length} jobs, in blocks of ${values.block}\n`);
  trainingTable(training, Number(values.block));
}

try {
  main();
} catch (error) {
  process.stderr.write(`results failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}
