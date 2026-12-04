import type { Evidence } from "../../data/schemas";
import { prettyText } from "../../lib/format";

/** A tool call's input and output, numbered so the memo can cite it. Both are shown as text. */
export function EvidenceItem({ evidence }: { readonly evidence: Evidence }) {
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
      </div>
    </details>
  );
}
