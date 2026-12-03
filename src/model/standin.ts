import type { BirthContext, JobView, ModelPort } from "../engine/ports";
import type { Rng } from "../engine/rng";
import type { Mind } from "../engine/types";

/**
 * Scripted stand-in minds for the simulation: no model is called. A stand-in has one number, its
 * skill, which is the chance that its action is good and that it speaks up at the right time.
 *
 * The simulation answers questions about the money rules (do bad minds die and good ones get
 * rich?) before any paid model call. It says nothing about how well real minds will do the work.
 */

/** A simulated job: the roles whose evidence it needs before a sound final answer. */
export interface SimJobData {
  readonly needs: readonly string[];
}

export function standinGenome(skill: number): string {
  return `skill=${skill.toFixed(2)}`;
}

export function skillOf(mind: Mind): number {
  const match = /^skill=(\d(?:\.\d+)?)$/.exec(mind.genome);
  const skill = match?.[1] === undefined ? Number.NaN : Number(match[1]);
  if (!Number.isFinite(skill)) throw new Error(`${mind.id} is not a stand-in mind`);
  return skill;
}

export function simNeeds(view: JobView): readonly string[] {
  const data = view.job.data as SimJobData | undefined;
  if (data === undefined || !Array.isArray(data.needs)) throw new Error(`job ${view.job.id} is not a simulated job`);
  return data.needs;
}

const clamp = (value: number): number => Math.min(0.98, Math.max(0.02, value));

export interface StandinOptions {
  /** How often a mind speaks up when its work is needed. */
  readonly attention: number;
  /** How often an unskilled mind speaks up when it is not needed, at skill 0. */
  readonly noise: number;
}

export const DEFAULT_STANDIN: StandinOptions = { attention: 0.9, noise: 0.35 };

export class StandinModel implements ModelPort {
  constructor(
    private readonly rng: Rng,
    private readonly options: StandinOptions = DEFAULT_STANDIN,
  ) {}

  /** Wanted: its role's evidence is still missing; for a closing mind, everything needed is in. */
  private wanted(mind: Mind, view: JobView): boolean {
    const needs = simNeeds(view);
    const done = new Set(view.evidence.filter((item) => item.ok).map((item) => item.role));
    if (mind.terminal) return needs.every((role) => done.has(role));
    return needs.includes(mind.role) && !done.has(mind.role);
  }

  async wake(mind: Mind, view: JobView): Promise<boolean> {
    const chance = this.wanted(mind, view) ? this.options.attention : (1 - skillOf(mind)) * this.options.noise;
    return this.rng.next() < chance;
  }

  async act(mind: Mind, _view: JobView): Promise<unknown> {
    return { good: this.rng.next() < skillOf(mind) };
  }

  /** A child of a rich mind: usually a little better, sometimes worse. */
  async mutate(parent: Mind, _context: BirthContext): Promise<string> {
    return standinGenome(clamp(skillOf(parent) - 0.05 + this.rng.next() * 0.2));
  }

  /** A failed mind repaired: better than its source, by up to 0.3. */
  async amend(source: Mind, _context: BirthContext): Promise<string> {
    return standinGenome(clamp(skillOf(source) + this.rng.next() * 0.3));
  }
}
