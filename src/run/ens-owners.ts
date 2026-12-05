import type { Hex } from "viem";
import { evmAddressOf, mindKey } from "../chain/keys";
import { mirrorAccount, type MirrorAccount } from "../chain/mirror";
import type { MindRecord } from "../engine/ports";
import type { OwnerOf } from "../registry/ens/registry";

/**
 * Who a run's names are registered to when `ens:check --repair --send` writes them: each mind's own
 * address, derived from the run's seed as the engine derives the mind's key. Before anything is sent,
 * each address is checked against the address the mind's account acts as on the mirror node, which
 * keeps it after a bankrupt mind's account is deleted. A wrong seed, or a run from another network,
 * stops the command before any name is registered to an address nobody controls.
 */
export async function mindOwners(
  run: string,
  seed: string,
  records: readonly MindRecord[],
  lookup: (account: string) => Promise<MirrorAccount | null> = (account) => mirrorAccount("testnet", account),
): Promise<OwnerOf> {
  const owners = new Map<string, Hex>();
  for (const record of records) {
    const derived = evmAddressOf(mindKey(seed, record.serial, run)).toLowerCase() as Hex;
    const account = await lookup(record.account);
    if (account === null) throw new Error(`${record.id}: its account ${record.account} is not on Hedera testnet`);
    const actsAs = account.evm_address?.toLowerCase() ?? null;
    if (actsAs !== derived) {
      throw new Error(`${record.id}: ${record.account} acts as ${actsAs ?? "no EVM address"}, not ${derived}, the address of the key derived for it (is the seed the run's?)`);
    }
    owners.set(record.id, derived);
  }
  return (record) => {
    const owner = owners.get(record.id);
    if (owner === undefined) throw new Error(`${record.id}'s address was not checked before writing`);
    return owner;
  };
}
