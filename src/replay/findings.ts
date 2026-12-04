/**
 * What the replay found. A mismatch means the public record and the replay disagree, or the
 * record is too incomplete to follow; the command exits non-zero on any. A note is worth knowing
 * but is something the engine may legitimately do (a birth skipped when the model failed, say).
 */

export type Level = "mismatch" | "note";

export interface Finding {
  readonly level: Level;
  /** The job it concerns, or null for the run as a whole. */
  readonly job: string | null;
  readonly text: string;
}

/** Findings about one job. */
export interface JobBook {
  mismatch(text: string): void;
  note(text: string): void;
}

export class Findings {
  readonly items: Finding[] = [];

  mismatch(job: string | null, text: string): void {
    this.items.push({ level: "mismatch", job, text });
  }

  note(job: string | null, text: string): void {
    this.items.push({ level: "note", job, text });
  }

  of(job: string): JobBook {
    return { mismatch: (text) => this.mismatch(job, text), note: (text) => this.note(job, text) };
  }

  mismatches(job?: string): Finding[] {
    return this.items.filter((item) => item.level === "mismatch" && (job === undefined || item.job === job));
  }
}
