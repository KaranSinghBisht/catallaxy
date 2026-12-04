import type { MindRecord } from "../engine/ports";
import type { LineageMsg } from "../replay/messages";
import type { Population } from "./ens/restore";

/**
 * The lineage topic's account of a run's minds, and what ENS must change to match it (spec §7: at a
 * restart ENS is checked against the topic; where they differ, the topic wins and ENS is
 * repaired). The topic carries everything in a mind's public record except its bid.
 */

export type TopicRecord = Omit<MindRecord, "bid">;

export interface TopicPopulation {
  /** In birth order. */
  readonly records: readonly TopicRecord[];
  /** Messages that do not fit: a second birth, a death of a mind never born, a second death. */
  readonly problems: readonly string[];
}

export function populationFromLineage(lineage: readonly LineageMsg[]): TopicPopulation {
  const records = new Map<string, TopicRecord>();
  const problems: string[] = [];
  for (const message of lineage) {
    const known = records.get(message.id);
    if (message.t === "birth") {
      if (known !== undefined) problems.push(`lineage #${message.seq}: ${message.id} is born a second time`);
      else records.set(message.id, birthRecord(message));
    } else if (known === undefined) {
      problems.push(`lineage #${message.seq}: ${message.id} dies but was never born`);
    } else if (known.status === "bankrupt") {
      problems.push(`lineage #${message.seq}: ${message.id} dies a second time`);
    } else {
      records.set(message.id, { ...known, status: "bankrupt" });
    }
  }
  return { records: [...records.values()], problems };
}

function birthRecord(message: Extract<LineageMsg, { t: "birth" }>): TopicRecord {
  return {
    id: message.id,
    account: message.a,
    serial: message.n,
    role: message.r,
    status: "alive",
    generation: message.g,
    parent: message.by,
    method: message.how,
    genomeHash: message.h,
  };
}

const FIELDS = ["account", "serial", "role", "status", "generation", "parent", "method", "genomeHash"] as const;

export interface Repair {
  readonly id: string;
  /** The fields ENS has wrong, or ["missing"] when ENS has no name for the mind. */
  readonly fields: readonly string[];
  /** What ENS should hold: the topic's fields, and the bid from the run's file or else from ENS. */
  readonly record: MindRecord;
}

export interface TopicComparison {
  readonly repairs: readonly Repair[];
  /** Minds ENS names that the topic never mentions. Names are never removed, so these are only reported. */
  readonly unknown: readonly string[];
}

export function compareWithTopic(topic: TopicPopulation, ens: Population, bidOf: (id: string) => number | null | undefined): TopicComparison {
  const onEns = new Map(ens.records.map((record) => [record.id, record]));
  const repairs: Repair[] = [];
  for (const wanted of topic.records) {
    const current = onEns.get(wanted.id);
    const fields = current === undefined ? ["missing"] : FIELDS.filter((key) => current[key] !== wanted[key]);
    if (fields.length === 0) continue;
    repairs.push({ id: wanted.id, fields, record: { ...wanted, bid: bidOf(wanted.id) ?? current?.bid ?? null } });
  }
  const born = new Set(topic.records.map((record) => record.id));
  return { repairs, unknown: ens.records.filter((record) => !born.has(record.id)).map((record) => record.id) };
}
