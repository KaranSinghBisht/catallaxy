/** What the desk does on Hedera, as a client or a judge would ask it. The counts are in the repository's README. */
const FACTS: readonly (readonly [string, string])[] = [
  ["Each mind is its own account.", "A mind is a Hedera account holding its own HBAR, with exactly one tool. When it runs out of money, the account is deleted."],
  [
    "Seven kinds of client job.",
    "Vetting a token before buying it, best execution across SaucerSwap V1 and V2, placing idle cash, reviewing a position, sizing a sale, providing liquidity, and moves above the desk's limit.",
  ],
  [
    "It decides on live data.",
    "Token keys and holders from the mirror node, pool depth and history from SaucerSwap, and Chainlink's price feeds on Hedera to check a pool's price.",
  ],
  [
    "Limits where no prompt can reach them.",
    "Amount caps and a minimum output from a fresh quote are enforced in code. In five runs' training jobs they refused 80 swaps that had a loose slippage limit or none; 40 went through.",
  ],
  ["Above the limit, the client signs.", "A larger move becomes a scheduled transaction that runs only with the client's signature, and the desk cancels it if a red flag appears."],
  [
    "Every step is on the record.",
    "Auctions, payments, births and deaths are messages on the Hedera Consensus Service, so a whole run can be rebuilt from public data and checked against the chain.",
  ],
];

export function Desk() {
  return (
    <section id="hedera" className="landing-band" aria-labelledby="hedera-title" tabIndex={-1}>
      <div className="landing-band__inner">
        <h2 className="landing-claim" id="hedera-title">What the desk does on Hedera.</h2>
        <dl className="landing-facts">
          {FACTS.map(([term, text]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
