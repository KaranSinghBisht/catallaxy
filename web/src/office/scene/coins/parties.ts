import { transactionUrl } from "../../../lib/format";
import type { Party } from "../../timeline/types";
import type { FloorBus } from "../bus";
import { DESK, type Vec3 } from "../layout";

/** Where coins leave from and land for each party: the vault, the client's desk, or a mind's coin stack. */
export function partyPoint(bus: FloorBus, party: Party): Vec3 {
  const { vault, client, lift } = bus.layout.anchors;
  if (party === "house") return vault.coins;
  if (party === "client") return client.coins;
  const figure = bus.figures.get(party);
  if (figure !== undefined && !figure.seated) return [figure.position.x, figure.position.y + 1, figure.position.z];
  const seat = bus.seats.get(party)?.slot.seat;
  if (seat === undefined) return [lift.front[0], 1, lift.front[2]];
  return [seat[0] + DESK.stack[0], DESK.stack[1] + 0.2, seat[2] + DESK.stack[2]];
}

/** The HashScan page of a transaction, in the form the dashboard uses everywhere else. */
export function hashscanUrl(network: string, transaction: string): string {
  return transactionUrl(network, transaction) ?? `https://hashscan.io/${network}/transaction/${encodeURIComponent(transaction)}`;
}
