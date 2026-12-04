import type { DeskJob } from "../desk/types";
import type { EngineConfig } from "../engine/config";
import { collectRun } from "./messages";
import { checkBalances, checkSettlements, type BalanceRow } from "./onchain";
import { replayRun, type Replay } from "./replay";
import { checkRules, type RuleRow } from "./rules";
import type { ChainReader, TopicReader } from "./source";

/** The whole check of one run from public data: read, replay, then compare with the chain and the job files. */

export interface VerifyInput {
  readonly run: string;
  readonly topics: TopicReader;
  readonly chain: ChainReader;
  /** Used only when the run has no founding message. */
  readonly defaults: EngineConfig;
  readonly jobFiles: ReadonlyMap<string, DeskJob>;
}

export interface Verification {
  readonly replay: Replay;
  readonly balances: readonly BalanceRow[];
  readonly rules: readonly RuleRow[];
  readonly mismatches: number;
}

export async function verifyRun(input: VerifyInput): Promise<Verification> {
  const topics = {
    jobs: await input.topics.read("jobs"),
    steps: await input.topics.read("steps"),
    lineage: await input.topics.read("lineage"),
  };
  const messages = collectRun(topics, input.run);
  const replay = replayRun(messages, input.defaults);
  const rules = checkRules(messages, input.jobFiles, replay.findings);
  await checkSettlements(replay, input.chain);
  const balances = await checkBalances(replay, input.chain);
  return { replay, balances, rules, mismatches: replay.findings.mismatches().length };
}
