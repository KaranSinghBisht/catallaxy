/**
 * Walks a block range in pieces for log queries. Public RPCs cap the range of `eth_getLogs` very
 * differently (on Dec 4: publicnode answered 50,000 blocks but sometimes "pruned history
 * unavailable"; drpc's free plan 100 blocks; 1rpc 50), so a failed piece is retried at half the
 * size, down to 32 blocks, before the error is passed on.
 */

const MIN_CHUNK = 32n;

export interface BlockRange {
  readonly from: bigint;
  readonly to: bigint;
}

/** `visit` returns true to stop early. Forward goes oldest first; backward goes newest first. */
export async function scanBlocks(
  range: BlockRange,
  chunk: bigint,
  direction: "forward" | "backward",
  visit: (piece: BlockRange) => Promise<boolean>,
): Promise<void> {
  let size = chunk > 0n ? chunk : MIN_CHUNK;
  let cursor = direction === "forward" ? range.from : range.to;
  const inside = (): boolean => (direction === "forward" ? cursor <= range.to : cursor >= range.from);
  while (inside()) {
    const piece =
      direction === "forward"
        ? { from: cursor, to: cursor + size - 1n > range.to ? range.to : cursor + size - 1n }
        : { from: cursor - size + 1n < range.from ? range.from : cursor - size + 1n, to: cursor };
    let stop: boolean;
    try {
      stop = await visit(piece);
    } catch (error) {
      if (size <= MIN_CHUNK) throw error;
      size /= 2n;
      continue;
    }
    if (stop) return;
    cursor = direction === "forward" ? piece.to + 1n : piece.from - 1n;
  }
}
