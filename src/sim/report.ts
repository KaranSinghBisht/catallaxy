import { balanceOf } from "../engine/ledger";
import { toHbar } from "../engine/money";
import { HOUSE } from "../engine/types";
import { skillOf } from "../model/standin";
import type { SimResult, SimSetup } from "./simulation";

/** Numbers that say whether the money rules select for skill in one simulated run. */
export interface SimSummary {
  /** Mean score (0–1) over the first and the last third of the jobs. */
  readonly scoreFirst: number;
  readonly scoreLast: number;
  /** Mean score on the frozen held-out jobs, before and after training. */
  readonly testBefore: number;
  readonly testAfter: number;
  readonly voidJobs: number;
  readonly deaths: number;
  readonly births: number;
  readonly population: number;
  /** How many of the starting roles still have a living mind. */
  readonly rolesAlive: number;
  /** Mean skill of the starting minds, of the living at the end, and of the dead. */
  readonly skillStart: number;
  readonly skillAlive: number;
  readonly skillDead: number;
  /** Skill of the richest living mind. */
  readonly skillRichest: number;
  /** The house's gain or loss in HBAR, not counting what it paid out as starting wealth still held by minds. */
  readonly houseChange: number;
}

const mean = (values: readonly number[]): number =>
  values.length === 0 ? Number.NaN : values.reduce((a, b) => a + b, 0) / values.length;

export function summarise(setup: SimSetup, result: SimResult): SimSummary {
  const { state, records } = result;
  const third = Math.max(1, Math.floor(records.length / 3));
  const scores = records.map((record) => record.verdict.scoreBp / 10_000);
  const startSkills = [...state.minds, ...state.dead].filter((mind) => mind.method === "seed").map(skillOf);
  const byWealth = [...state.minds].sort((a, b) => balanceOf(state.ledger, b.id) - balanceOf(state.ledger, a.id));
  const richest = byWealth[0];
  return {
    scoreFirst: mean(scores.slice(0, third)),
    scoreLast: mean(scores.slice(-third)),
    testBefore: mean(result.testsBefore.map((record) => record.verdict.scoreBp / 10_000)),
    testAfter: mean(result.testsAfter.map((record) => record.verdict.scoreBp / 10_000)),
    voidJobs: records.filter((record) => record.void).length,
    deaths: records.reduce((sum, record) => sum + record.deaths.length, 0),
    births: records.reduce((sum, record) => sum + record.births.length, 0),
    population: state.minds.length,
    rolesAlive: new Set(state.minds.map((mind) => mind.role)).size,
    skillStart: mean(startSkills),
    skillAlive: mean(state.minds.map(skillOf)),
    skillDead: mean(state.dead.map(skillOf)),
    skillRichest: richest === undefined ? Number.NaN : skillOf(richest),
    houseChange: toHbar(balanceOf(state.ledger, HOUSE) - setup.houseFloat),
  };
}

/** The mean of each number over several runs; a run where a value does not exist is left out of that mean. */
export function average(summaries: readonly SimSummary[]): SimSummary {
  const field = (key: keyof SimSummary): number => mean(summaries.map((s) => s[key]).filter(Number.isFinite));
  return {
    scoreFirst: field("scoreFirst"),
    scoreLast: field("scoreLast"),
    testBefore: field("testBefore"),
    testAfter: field("testAfter"),
    voidJobs: field("voidJobs"),
    deaths: field("deaths"),
    births: field("births"),
    population: field("population"),
    rolesAlive: field("rolesAlive"),
    skillStart: field("skillStart"),
    skillAlive: field("skillAlive"),
    skillDead: field("skillDead"),
    skillRichest: field("skillRichest"),
    houseChange: field("houseChange"),
  };
}
