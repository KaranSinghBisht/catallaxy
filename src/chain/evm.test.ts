import { afterEach, describe, expect, it, vi } from "vitest";
import { readContract } from "./evm";
import { ContractRevert } from "./mirror";

/** The mirror node's answers, one per call, in order. */
function answers(...bodies: readonly { status: number; body: unknown }[]) {
  const calls: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      calls.push(JSON.parse(init.body));
      const next = bodies[Math.min(calls.length - 1, bodies.length - 1)] ?? { status: 500, body: null };
      return { ok: next.status === 200, status: next.status, json: async () => next.body };
    }),
  );
  return calls;
}

const reverted = (detail?: string) => ({ status: 400, body: { _status: { messages: [{ message: "CONTRACT_REVERT_EXECUTED", ...(detail === undefined ? {} : { detail }) }] } } });
const result = { status: 200, body: { result: "0x2a" } };
const request = { to: "0x0000000000000000000000000000000000000001", data: "0x" } as const;

describe("a contract call through the mirror node", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tries again when the simulation fails by chance with a Safe … failed reason", async () => {
    const calls = answers(reverted("Safe token transfer failed!"), reverted("Safe mint failed!"), result);
    expect(await readContract("mainnet", request)).toBe("0x2a");
    expect(calls).toHaveLength(3);
  });

  it("gives up on a real revert at once: one with no reason", async () => {
    const calls = answers(reverted(), result);
    await expect(readContract("mainnet", request)).rejects.toBeInstanceOf(ContractRevert);
    expect(calls).toHaveLength(1);
  });

  it("stops after five tries if the simulation keeps failing", async () => {
    const calls = answers(reverted("Safe token transfer failed!"));
    await expect(readContract("mainnet", request)).rejects.toThrow("Safe token transfer failed!");
    expect(calls).toHaveLength(5);
  });
});
