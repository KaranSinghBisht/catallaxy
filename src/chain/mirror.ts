import { z } from "zod";
import { ChainError, type Network } from "./client";

/** Read-only access to the Hedera mirror node (free, no key). It lags the network by a few seconds. */

const BASE: Record<Network, string> = {
  testnet: "https://testnet.mirrornode.hedera.com",
  mainnet: "https://mainnet.mirrornode.hedera.com",
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** GET a mirror-node path. Returns `null` on 404. Retries on throttling and server errors. */
export async function mirrorGet(network: Network, path: string, attempts = 4): Promise<unknown | null> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(500 * 2 ** attempt);
    let response: Response;
    try {
      response = await fetch(`${BASE[network]}${path}`, { headers: { accept: "application/json" } });
    } catch {
      lastStatus = -1;
      continue;
    }
    if (response.status === 404) return null;
    if (response.ok) return (await response.json()) as unknown;
    lastStatus = response.status;
    if (response.status !== 429 && response.status < 500) break;
  }
  throw new ChainError(`mirror node request failed for ${path} (status ${lastStatus})`);
}

/**
 * POST to a mirror-node path (used for free contract calls). Throws ContractRevert with the node's
 * own reason on a revert (status 400). Retries on throttling, server errors and dropped connections.
 */
export async function mirrorPost(network: Network, path: string, body: unknown, attempts = 4): Promise<unknown> {
  let last = "no response";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(500 * 2 ** attempt);
    let response: Response;
    try {
      response = await fetch(`${BASE[network]}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      last = "the connection failed";
      continue;
    }
    const parsed = (await response.json().catch(() => null)) as unknown;
    if (response.ok) return parsed;
    const detail = errorSchema.safeParse(parsed);
    const reason = detail.success ? detail.data._status.messages.map((m) => m.detail ?? m.message).join("; ") : "";
    last = `status ${response.status}${reason === "" ? "" : ` ${reason}`}`;
    if (response.status === 400) throw new ContractRevert(`the call reverted${reason === "" ? "" : `: ${reason}`}`);
    if (response.status !== 429 && response.status < 500) break;
  }
  throw new ChainError(`mirror node call failed for ${path} (${last})`);
}

/** The node ran the call and the contract refused it (status 400). Any other failure is a ChainError. */
export class ContractRevert extends ChainError {
  override readonly name = "ContractRevert";
}

const errorSchema = z.object({
  _status: z.object({ messages: z.array(z.object({ message: z.string(), detail: z.string().optional() })) }),
});

const accountSchema = z.object({
  account: z.string(),
  deleted: z.boolean(),
  evm_address: z.string().nullable(),
  balance: z.object({ balance: z.number() }),
});

export type MirrorAccount = z.infer<typeof accountSchema>;

/** Looks an account up by ID ("0.0.123") or EVM address ("0x…"). `null` if the mirror node has none. */
export async function mirrorAccount(network: Network, idOrAddress: string): Promise<MirrorAccount | null> {
  const body = await mirrorGet(network, `/api/v1/accounts/${idOrAddress}?transactions=false`);
  return body === null ? null : accountSchema.parse(body);
}

/**
 * An account's balance in tinybars, or `null` if the mirror node does not know the account.
 * The SDK's direct balance query was retired, so the mirror node is the only free way to read one;
 * it trails the network by a few seconds.
 */
export async function mirrorBalance(network: Network, idOrAddress: string): Promise<number | null> {
  const account = await mirrorAccount(network, idOrAddress);
  return account === null ? null : account.balance.balance;
}

const tokenBalanceSchema = z.object({ tokens: z.array(z.object({ token_id: z.string(), balance: z.number() })) });

/** How much of a token an account holds, in the token's smallest unit; 0 if it holds none. */
export async function mirrorTokenBalance(network: Network, accountId: string, tokenId: string): Promise<number> {
  const body = await mirrorGet(network, `/api/v1/accounts/${accountId}/tokens?token.id=${tokenId}`);
  if (body === null) return 0;
  return tokenBalanceSchema.parse(body).tokens.find((token) => token.token_id === tokenId)?.balance ?? 0;
}

const messagesSchema = z.object({
  messages: z.array(z.object({ sequence_number: z.number(), consensus_timestamp: z.string(), message: z.string() })),
});

/** A topic's messages in order, decoded from base64 to text. */
export async function mirrorTopicMessages(
  network: Network,
  topicId: string,
  limit = 25,
): Promise<{ sequence: number; timestamp: string; text: string }[]> {
  const body = await mirrorGet(network, `/api/v1/topics/${topicId}/messages?limit=${limit}&order=asc`);
  if (body === null) return [];
  return messagesSchema.parse(body).messages.map((message) => ({
    sequence: message.sequence_number,
    timestamp: message.consensus_timestamp,
    text: Buffer.from(message.message, "base64").toString("utf8"),
  }));
}

/** Polls until `read` returns a value, because the mirror node trails consensus by a few seconds. */
export async function waitForMirror<T>(read: () => Promise<T | null>, tries = 10, delayMs = 1_500): Promise<T> {
  for (let i = 0; i < tries; i += 1) {
    const value = await read();
    if (value !== null) return value;
    await sleep(delayMs);
  }
  throw new ChainError("the mirror node did not show the expected data in time");
}
