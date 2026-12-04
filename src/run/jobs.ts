import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deskJobSchema, type DeskJob } from "../desk/types";

/** Reads a folder of job files (one JSON file per job), in file-name order. */
export function loadJobs(dir: string): DeskJob[] {
  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  if (files.length === 0) throw new Error(`no job files in ${dir}`);
  const jobs = files.map((name) => {
    const parsed = deskJobSchema.safeParse(JSON.parse(readFileSync(join(dir, name), "utf8")));
    if (!parsed.success) {
      const problems = parsed.error.issues.map((issue) => `${issue.path.join(".") || "job"}: ${issue.message}`).join("; ");
      throw new Error(`${join(dir, name)} is not a valid job: ${problems}`);
    }
    return parsed.data;
  });
  const ids = new Set(jobs.map((job) => job.id));
  if (ids.size !== jobs.length) throw new Error(`two jobs in ${dir} share an id`);
  return jobs;
}
