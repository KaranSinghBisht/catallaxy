import { z } from "zod";
import { TableScroll } from "../../components/common";

/** A placement memo's plan (family C): the share of the cash each pool gets, and the evidence cited for it. */

export const allocationSchema = z.array(z.object({ pool: z.string(), pct: z.number(), evidence: z.array(z.number()) }));
export type Allocation = z.infer<typeof allocationSchema>;

/** DeFiLlama's pool IDs are UUIDs: the first part is enough to tell them apart on screen. */
const shortPool = (pool: string): string => (pool === "cash" ? "cash" : `${pool.slice(0, 8)}…`);

export function AllocationView({ allocation }: { readonly allocation: Allocation }) {
  const total = allocation.reduce((sum, part) => sum + part.pct, 0);
  return (
    <TableScroll label="Placement plan">
      <table>
        <caption className="muted">Placement plan, {total}% of the cash</caption>
        <thead>
          <tr>
            <th scope="col">Pool</th>
            <th scope="col" className="num">
              Share
            </th>
            <th scope="col">Evidence</th>
          </tr>
        </thead>
        <tbody>
          {allocation.map((part) => (
            <tr key={part.pool}>
              <td className="mono" title={part.pool}>
                {shortPool(part.pool)}
              </td>
              <td className="num mono">{part.pct}%</td>
              <td>{part.evidence.length === 0 ? <span className="muted">none</span> : part.evidence.map((n) => `E${n}`).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
