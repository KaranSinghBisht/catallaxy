import {
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  type Client,
  type PrivateKey,
  type TopicId,
} from "@hiero-ledger/sdk";
import { ChainError } from "./client";
import type { Receipt } from "./accounts";

/** A topic message holds 1,024 bytes. We never let the SDK split a message into paid chunks. */
export const MAX_MESSAGE_BYTES = 1_024;

/** Creates a topic only `submitKey` can write to. The client's operator must hold that key or sign with it. */
export async function createTopic(
  client: Client,
  memo: string,
  submitKey: PrivateKey,
): Promise<Receipt & { topicId: TopicId }> {
  const transaction = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .setSubmitKey(submitKey.publicKey)
    .freezeWith(client);
  const response = await (await transaction.sign(submitKey)).execute(client);
  const receipt = await response.getReceipt(client);
  if (receipt.topicId === null) throw new ChainError("topic creation returned no topic ID");
  return { topicId: receipt.topicId, transactionId: response.transactionId.toString() };
}

export async function submitMessage(
  client: Client,
  topicId: TopicId,
  message: Readonly<Record<string, unknown>>,
  submitKey: PrivateKey,
): Promise<Receipt & { sequence: number }> {
  const text = JSON.stringify(message);
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_MESSAGE_BYTES) throw new ChainError(`a topic message is ${bytes} bytes; the limit is ${MAX_MESSAGE_BYTES}`);
  const transaction = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(text)
    .setMaxChunks(1)
    .freezeWith(client);
  const response = await (await transaction.sign(submitKey)).execute(client);
  const receipt = await response.getReceipt(client);
  return {
    transactionId: response.transactionId.toString(),
    sequence: Number(receipt.topicSequenceNumber?.toString() ?? "0"),
  };
}
