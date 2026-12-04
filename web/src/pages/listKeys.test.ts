import { Children, isValidElement, type ReactNode } from "react";
import { expect, it } from "vitest";
import { fixtureRun } from "../fixtures/economy";
import { ScorePanel } from "./floor/ScorePanel";
import { TransferTable } from "./floor/SettlementPanel";
import { WealthChart } from "./minds/WealthChart";

/** Keys are on the React elements, before they become DOM nodes. */
function keysFor(node: ReactNode, tag: string): string[] {
  const keys: string[] = [];
  Children.forEach(node, (child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return;
    if (child.type === tag && child.key !== null) keys.push(child.key);
    keys.push(...keysFor(child.props.children, tag));
  });
  return keys;
}

it("keeps repeated tick values, notes and transfer accounts distinct", () => {
  const point = { number: 1, jobId: "a", wealth: 0, scoreBp: 0, void: false, change: null };
  const chart = WealthChart({ points: [point, { ...point, number: 2 }] });
  const record = fixtureRun.jobs[0]!.record;
  const score = ScorePanel({ record: { ...record, verdict: { scoreBp: 0, notes: ["same", "same"] } }, memo: null });
  const leg = { account: "m01", amount: 1 };
  const transfer = TransferTable({ network: "testnet", transfer: { kind: "rent", transaction: null, legs: [leg, leg] } });
  expect(new Set(keysFor(chart, "g")).size).toBe(3);
  expect(new Set(keysFor(score, "li")).size).toBe(2);
  expect(new Set(keysFor(transfer, "tr")).size).toBe(2);
});
