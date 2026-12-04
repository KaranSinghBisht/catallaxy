import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Evidence } from "../../data/schemas";
import { EvidenceItem, transactionOf } from "./EvidenceItem";

const item = (role: string, output: string): Evidence => ({ n: 4, step: 4, mind: "m05", role, input: { op: "cancel", hbar: null }, output, ok: true, final: false });
const cancelled = JSON.stringify({ op: "cancel", schedule: "0.0.11734925", hbar: 20, started_with_job: true, cancelled: true, transaction: "0.0.11719087@1796418960.968104182" });

describe("a tool call's evidence", () => {
  it("links the transaction a guarded move made to HashScan on the run's network", () => {
    const html = renderToStaticMarkup(<EvidenceItem evidence={item("schedule", cancelled)} network="testnet" />);
    expect(html).toContain('href="https://hashscan.io/testnet/transaction/0.0.11719087-1796418960-968104182"');
    expect(html).toContain("Transaction: ");
  });

  it("shows no link without a network, for a dry run's null transaction, or for an answer that is not JSON", () => {
    expect(renderToStaticMarkup(<EvidenceItem evidence={item("schedule", cancelled)} />)).not.toContain("hashscan");
    expect(transactionOf(JSON.stringify({ op: "propose", schedule: "dry-t07-1", transaction: null }))).toBeNull();
    expect(transactionOf("the pool is empty")).toBeNull();
  });
});
