import { AccountId, Client, Hbar, type PrivateKey } from "@hiero-ledger/sdk";

export type Network = "testnet" | "mainnet";

export class ChainError extends Error {
  override readonly name: string = "ChainError";
}

/** A client whose operator pays for every transaction it sends. Close it when done. */
export function newClient(network: Network, operatorId: string, operatorKey: PrivateKey): Client {
  const client = network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  client.setOperator(AccountId.fromString(operatorId), operatorKey);
  // A ceiling per transaction; real fees are far lower (a transfer is about $0.0001).
  client.setDefaultMaxTransactionFee(new Hbar(2));
  return client;
}

export function hashscan(network: Network, kind: "transaction" | "account" | "topic", id: string): string {
  return `https://hashscan.io/${network}/${kind}/${id}`;
}
