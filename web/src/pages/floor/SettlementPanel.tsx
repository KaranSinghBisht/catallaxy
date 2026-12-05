import { Amount, ExternalLink, MindTag, TableScroll } from "../../components/common";
import { transfersOf, type PaidTransfer } from "../../data/jobView";
import type { JobRecord } from "../../data/schemas";
import { shortTransaction, transactionUrl } from "../../lib/format";

/** The transfers that settled the job (and any rent charged after it), with HashScan links. */

export function TransferTable({ transfer, network }: { readonly transfer: PaidTransfer; readonly network: string }) {
  const label = transfer.kind === "settlement" ? "Settlement" : "Rent";
  return (
    <div className="transfer">
      <div className="card__head">
        <h3>{label}</h3>
        {transfer.transaction === null ? null : (
          <span className="mono">
            <ExternalLink href={transactionUrl(network, transfer.transaction)}>{shortTransaction(transfer.transaction)}</ExternalLink>
          </span>
        )}
      </div>
      <TableScroll label={`${label} transfer`}>
        <table>
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col" className="num">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {transfer.legs.map((leg, index) => (
              <tr key={`${leg.account}-${index}`}>
                <td>
                  <MindTag id={leg.account} />
                </td>
                <td className="num">
                  <Amount tinybars={leg.amount} signed />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
}

export function SettlementPanel({ record, network }: { readonly record: JobRecord; readonly network: string }) {
  const transfers = transfersOf(record);
  const unpaired = transfers.length !== record.transactions.length || transfers.every((transfer) => transfer.transaction === null);
  return (
    <section className="card" aria-labelledby="settlement-heading">
      <h2 id="settlement-heading">Settlement</h2>
      {transfers.length === 0 ? (
        <p>{record.void ? "No transfer was sent: the job was void, so the survivors stand as they were." : "No money moved for this job."}</p>
      ) : (
        <div className="transfers">
          {transfers.map((transfer, index) => (
            <TransferTable key={`${transfer.kind}-${index}`} transfer={transfer} network={network} />
          ))}
        </div>
      )}
      {unpaired && record.transactions.length > 0 ? (
        <div>
          <h3>Transactions</h3>
          <ul className="inline-list">
            {record.transactions.map((transaction) => (
              <li key={transaction} className="mono">
                <ExternalLink href={transactionUrl(network, transaction)}>{shortTransaction(transaction)}</ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
