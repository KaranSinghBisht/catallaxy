import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mirrorGet } from "../chain/mirror";
import { checkOwner, runNetwork } from "./owner";
import { contractOutcome, mirrorTransactionId, SETTLE_MS, validStartMs } from "./sent";

vi.mock("../chain/mirror", () => ({ mirrorGet: vi.fn() }));
const get = vi.mocked(mirrorGet);
afterEach(() => { vi.clearAllMocks(); });

const ID = "0.0.10455530@1796425882.221623943";
const sentAt = validStartMs(ID);

describe("a transaction sent earlier", () => {
  it("is looked up in the mirror node's form", () => {
    expect(mirrorTransactionId(ID)).toBe("0.0.10455530-1796425882-221623943");
    expect(mirrorTransactionId("0.0.5@1796425882.5")).toBe("0.0.5-1796425882-000000005");
    expect(sentAt).toBe(1_796_425_882_221);
    expect(() => mirrorTransactionId("0.0.5-1796425882-5")).toThrow("not a transaction ID");
  });

  it("reads success with the call's result, and failure with its reason", async () => {
    get.mockResolvedValueOnce({ result: "SUCCESS", call_result: "0x011b" });
    expect(await contractOutcome(ID, sentAt)).toEqual({ kind: "success", callResult: "0x011b" });
    expect(get).toHaveBeenCalledWith("testnet", "/api/v1/contracts/results/0.0.10455530-1796425882-221623943");
    get.mockResolvedValueOnce({ result: "CONTRACT_REVERT_EXECUTED", call_result: "0x" });
    expect(await contractOutcome(ID, sentAt)).toEqual({ kind: "failed", result: "CONTRACT_REVERT_EXECUTED" });
    get.mockResolvedValueOnce({ unexpected: true });
    await expect(contractOutcome(ID, sentAt)).rejects.toThrow("not readable");
  });

  it("counts as never sent only once it can no longer reach the network", async () => {
    get.mockResolvedValue(null);
    await expect(contractOutcome(ID, sentAt + SETTLE_MS - 1)).rejects.toThrow("could still reach the network");
    expect(await contractOutcome(ID, sentAt + SETTLE_MS)).toEqual({ kind: "absent" });
  });
});

describe("the mind's own address", () => {
  const account = { account: "0.0.11720001", deleted: false, evm_address: "0x88ABFF49B63934AC9814CF6DAF300C4B1FF08DE5", balance: { balance: 1 } };
  const expected = "0x88abff49b63934ac9814cf6daf300c4b1ff08de5";

  it("is the alias of the key derived for the mind", () => {
    expect(checkOwner(account, expected.toUpperCase().replace("0X", "0x"), "m64")).toBe(expected);
  });

  it("refuses a missing, deleted or foreign account", () => {
    expect(() => checkOwner(null, expected, "m64")).toThrow("m64: its account is not on Hedera testnet");
    expect(() => checkOwner({ ...account, deleted: true }, expected, "m64")).toThrow("was deleted");
    expect(() => checkOwner({ ...account, evm_address: "0x0000000000000000000000000000000000b30f89" }, expected, "m64")).toThrow("another network or seed");
    expect(() => checkOwner({ ...account, evm_address: null }, expected, "m64")).toThrow("no EVM address");
  });
});

describe("the network a run was played on", () => {
  it("comes from the newest training summary, and is null without one", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "network-")), "run");
    expect(runNetwork(dir)).toBeNull();
    mkdirSync(dir);
    expect(runNetwork(dir)).toBeNull();
    writeFileSync(join(dir, "summary-after-005.json"), JSON.stringify({ network: "testnet" }));
    expect(runNetwork(dir)).toBe("testnet");
    writeFileSync(join(dir, "summary-after-012.json"), JSON.stringify({ network: "mainnet" }));
    expect(runNetwork(dir)).toBe("mainnet");
    writeFileSync(join(dir, "summary-after-013.json"), "{");
    expect(() => runNetwork(dir)).toThrow("is not JSON");
  });
});
