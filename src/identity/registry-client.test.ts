import { expect, it, vi } from "vitest";
import { ChainError } from "../chain/client";
import { ContractRevert } from "../chain/mirror";
import { retryReverts } from "./registry-client";

const noPause = async (): Promise<void> => {};

it("tries a reverted call again, since the mirror node that answers may not have the newest block yet", async () => {
  const call = vi.fn<() => Promise<number>>()
    .mockRejectedValueOnce(new ContractRevert("the call reverted"))
    .mockRejectedValueOnce(new ContractRevert("the call reverted"))
    .mockResolvedValue(42);
  await expect(retryReverts(call, 4, noPause)).resolves.toBe(42);
  expect(call).toHaveBeenCalledTimes(3);
});

it("gives up after the last attempt, and never retries any other failure", async () => {
  const revert = vi.fn<() => Promise<number>>().mockRejectedValue(new ContractRevert("the call reverted: not the owner"));
  await expect(retryReverts(revert, 3, noPause)).rejects.toThrow("not the owner");
  expect(revert).toHaveBeenCalledTimes(3);
  const down = vi.fn<() => Promise<number>>().mockRejectedValue(new ChainError("mirror node call failed"));
  await expect(retryReverts(down, 3, noPause)).rejects.toThrow("mirror node call failed");
  expect(down).toHaveBeenCalledTimes(1);
});
