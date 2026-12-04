import { ExternalLink } from "../../components/common";
import type { Evidence, Network } from "../../data/schemas";
import { prettyText, shortTransaction, transactionUrl } from "../../lib/format";

/**
 * The Hedera transaction a tool's answer names, if any: a swap's fill, or a guarded move scheduled or
 * cancelled. An answer that is not JSON names none; that is normal for text answers, not an error.
 */
export function transactionOf(output: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("transaction" in parsed)) return null;
  const { transaction } = parsed as { readonly transaction: unknown };
  return typeof transaction === "string" ? transaction : null;
}

/** A tool call's input and output, numbered so the memo can cite it. Both are shown as text, with the transaction it made, if any. */
export function EvidenceItem({ evidence, network = null }: { readonly evidence: Evidence; readonly network?: Network | null }) {
  const transaction = transactionOf(evidence.output);
  const url = network === null || transaction === null ? null : transactionUrl(network, transaction);
  return (
    <details className="evidence">
      <summary>
        <span className="mono">E{evidence.n}</span> {evidence.role}
        {evidence.final ? " (final answer)" : ""}
        {evidence.ok ? null : <span className="tag tag--bad">tool rejected the input</span>}
      </summary>
      <div className="evidence__body">
        <h4>Input</h4>
        <pre className="text-block">{prettyText(evidence.input)}</pre>
        <h4>Output</h4>
        <pre className="text-block">{prettyText(evidence.output)}</pre>
        {url === null || transaction === null ? null : (
          <p>
            Transaction: <ExternalLink href={url}>{shortTransaction(transaction)}</ExternalLink>
          </p>
        )}
      </div>
    </details>
  );
}
