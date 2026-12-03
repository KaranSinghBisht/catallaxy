import { readDeployment, writeDeployment } from "../src/chain/deployment";
import { mirrorTopicMessages, waitForMirror } from "../src/chain/mirror";
import { createTopic, submitMessage, MAX_MESSAGE_BYTES } from "../src/chain/topics";
import { stepMessage } from "../src/engine/messages";
import { hbar } from "../src/engine/money";
import { houseClient, link, run, say, testnetEnv } from "./lib";

/**
 * Spike: can the house create a topic only it can write to, publish a step message, publish one
 * of exactly 1,024 bytes, and read both back from the mirror node unchanged?
 *
 * Usage: npx tsx spikes/02-topic.ts
 */
run("spike 02", async () => {
  const env = testnetEnv();
  const { client, key } = await houseClient(env);
  try {
    const topic = await createTopic(client, "Catallaxy spike topic", key);
    const topicId = topic.topicId.toString();
    say(`1. Created topic ${topicId}: ${link("topic", topicId)}`);

    // A step message as the engine writes it, with a full house of 24 bidders.
    const bids = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`m${String(i + 1).padStart(2, "0")}`, hbar(0.1) + i]));
    const step = stepMessage("spike-job-001", "train", {
      step: 3,
      awake: Object.keys(bids),
      bids,
      winner: "m24",
      paidTo: "m07",
      amount: hbar(0.1) + 23,
      actionHash: "ab".repeat(32),
      final: false,
    });
    const stepBytes = Buffer.byteLength(JSON.stringify(step));
    const first = await submitMessage(client, topic.topicId, step, key);
    say(`2. Step message with 24 bidders, ${stepBytes} bytes, sequence ${first.sequence}: ${link("transaction", first.transactionId)}`);

    const padding = MAX_MESSAGE_BYTES - Buffer.byteLength(JSON.stringify({ v: 1, t: "pad", x: "" }));
    const full = { v: 1, t: "pad", x: "x".repeat(padding) };
    const second = await submitMessage(client, topic.topicId, full, key);
    say(`3. Message of exactly ${Buffer.byteLength(JSON.stringify(full))} bytes, sequence ${second.sequence}: ${link("transaction", second.transactionId)}`);

    let refused = "no";
    try {
      await submitMessage(client, topic.topicId, { ...full, x: `${full.x}y` }, key);
    } catch (error) {
      refused = error instanceof Error ? error.message : "yes";
    }
    say(`4. A 1,025-byte message is refused before sending: ${refused}`);

    const messages = await waitForMirror(async () => {
      const found = await mirrorTopicMessages("testnet", topicId);
      return found.length >= 2 ? found : null;
    });
    const same = messages[0]?.text === JSON.stringify(step) && messages[1]?.text === JSON.stringify(full);
    say(`5. Mirror node returned ${messages.length} messages; contents identical: ${String(same)}`);
    if (!same) throw new Error("the mirror node returned different message contents");

    const deployment = readDeployment("testnet");
    writeDeployment({ ...deployment, spikes: { ...deployment.spikes, topic: topicId } });
  } finally {
    client.close();
  }
});
