import { AccountId, ContractExecuteTransaction, ContractFunctionParameters, ContractId, Hbar, Long, TransactionId, type Client, type ContractFunctionResult } from "@hiero-ledger/sdk";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ChainError } from "../chain/client";
import { estimateGas, readContract, type Hex } from "../chain/evm";
import { ContractRevert, mirrorAccount } from "../chain/mirror";
import { identityAbi, IDENTITY_REGISTRY } from "./erc8004";
import { contractOutcome } from "./sent";

/**
 * The ERC-8004 Identity Registry on Hedera testnet, from code. A transaction's payer is the call's
 * sender, so the account that pays registers the agent and owns its token until it transfers it.
 * Gas is the mirror node's estimate with a fifth more, since Hedera charges for most of the limit.
 * Storing a URI is the dear part: 1.28 test HBAR for one of 889 characters (spike 09), so each
 * transaction may cost up to 5 HBAR, above the client's usual ceiling of 2.
 */

const MAX_FEE_HBAR = 5;

const registry = ContractId.fromString(IDENTITY_REGISTRY.contractId);

export interface Sent {
  readonly transactionId: string;
  /** The fee the payer was charged, in tinybars. */
  readonly feeTinybars: number;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs a mirror-node call again after a revert, up to `attempts` times in all. The node that answers
 * can be a few seconds behind one that already showed a new agent: for run-2's first identity,
 * `waitForOwner` passed and the gas estimate right after it reverted. Other failures are not retried.
 */
export async function retryReverts<T>(call: () => Promise<T>, attempts = 4, pause: (attempt: number) => Promise<void> = (attempt) => sleep(2_000 * attempt)): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof ContractRevert) || attempt >= attempts) throw error;
      await pause(attempt);
    }
  }
}

async function gasFor(from: Hex, data: Hex): Promise<number> {
  return Math.ceil((await retryReverts(() => estimateGas("testnet", { to: IDENTITY_REGISTRY.address, from, data }))) * 1.2);
}

const uint = (value: bigint): Long => Long.fromString(value.toString(), true);

/**
 * The address an account acts as when it calls a contract, as the mirror node gives it: an
 * account with an alias acts as the alias, so that is where its agent must go (spike 09).
 */
export async function actingAddress(account: string): Promise<Hex> {
  const evm = (await mirrorAccount("testnet", account))?.evm_address;
  if (evm === null || evm === undefined) throw new ChainError(`the mirror node gives no EVM address for ${account}`);
  return evm.toLowerCase() as Hex;
}

/** A new transaction ID for `payer`, to be saved before the transaction is sent. */
export function newTransactionId(payer: string): string {
  return TransactionId.generate(AccountId.fromString(payer)).toString();
}

async function send(
  client: Client,
  transaction: ContractExecuteTransaction,
  transactionId: string | null,
): Promise<Sent & { result: ContractFunctionResult | null }> {
  if (transactionId !== null) transaction.setTransactionId(TransactionId.fromString(transactionId));
  const response = await transaction.setMaxTransactionFee(new Hbar(MAX_FEE_HBAR)).execute(client);
  const record = await response.getRecord(client);
  return { transactionId: response.transactionId.toString(), feeTinybars: record.transactionFee.toTinybars().toNumber(), result: record.contractFunctionResult };
}


/** The agent's owner as the mirror node shows it, or null if the agent does not exist there. */
export async function ownerOf(agentId: bigint): Promise<Hex | null> {
  try {
    const data = await readContract("testnet", { to: IDENTITY_REGISTRY.address, data: encodeFunctionData({ abi: identityAbi, functionName: "ownerOf", args: [agentId] }) });
    return (decodeFunctionResult({ abi: identityAbi, functionName: "ownerOf", data }) as string).toLowerCase() as Hex;
  } catch (error) {
    if (error instanceof ContractRevert) return null;
    throw error;
  }
}

/**
 * Waits until the mirror node shows `owner` holding the agent. Gas is estimated on the mirror node,
 * which runs a few seconds behind consensus: an estimate made right after `register()` reverts,
 * because the agent does not exist there yet (spike 09).
 */
export async function waitForOwner(agentId: bigint, owner: Hex, attempts = 30): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if ((await ownerOf(agentId)) === owner.toLowerCase()) return;
    await sleep(1_000);
  }
  throw new ChainError(`the mirror node does not show ${owner} holding agent ${agentId} after ${attempts} seconds`);
}

/**
 * Registers a new agent with no URI yet and returns the agent id the registry assigned. It returns
 * as soon as the record arrives, so the caller can save the id before anything else can fail.
 */
export async function registerAgent(client: Client, from: Hex, transactionId: string | null = null): Promise<Sent & { agentId: bigint }> {
  const gas = await gasFor(from, encodeFunctionData({ abi: identityAbi, functionName: "register", args: [] }));
  const sent = await send(client, new ContractExecuteTransaction().setContractId(registry).setGas(gas).setFunction("register"), transactionId);
  if (sent.result === null) throw new ChainError("the registry returned no agent id");
  const agentId = BigInt(sent.result.getUint256(0).toString());
  return { transactionId: sent.transactionId, feeTinybars: sent.feeTinybars, agentId };
}

/** The agent a `register()` sent earlier created, or null if it failed or never reached the network. */
export async function registeredAgent(transactionId: string): Promise<bigint | null> {
  const outcome = await contractOutcome(transactionId);
  if (outcome.kind !== "success") return null;
  return decodeFunctionResult({ abi: identityAbi, functionName: "register", data: outcome.callResult });
}

/** Whether a transfer sent earlier went through. */
export async function transferWentThrough(transactionId: string): Promise<boolean> {
  return (await contractOutcome(transactionId)).kind === "success";
}

/** Sets an agent's URI, its registration file. Waits until the mirror node shows `from` holding the agent, as the gas estimate needs. */
export async function setAgentUri(client: Client, from: Hex, agentId: bigint, uri: string): Promise<Sent> {
  await waitForOwner(agentId, from);
  const gas = await gasFor(from, encodeFunctionData({ abi: identityAbi, functionName: "setAgentURI", args: [agentId, uri] }));
  const params = new ContractFunctionParameters().addUint256(uint(agentId)).addString(uri);
  const { transactionId, feeTinybars } = await send(client, new ContractExecuteTransaction().setContractId(registry).setGas(gas).setFunction("setAgentURI", params), null);
  return { transactionId, feeTinybars };
}

/** Gives the agent's token to `to`, who becomes the agent's owner. */
export async function transferAgent(client: Client, from: Hex, to: Hex, agentId: bigint, transactionId: string | null = null): Promise<Sent> {
  const gas = await gasFor(from, encodeFunctionData({ abi: identityAbi, functionName: "transferFrom", args: [from, to, agentId] }));
  const params = new ContractFunctionParameters().addAddress(from).addAddress(to).addUint256(uint(agentId));
  const sent = await send(client, new ContractExecuteTransaction().setContractId(registry).setGas(gas).setFunction("transferFrom", params), transactionId);
  return { transactionId: sent.transactionId, feeTinybars: sent.feeTinybars };
}

/** An agent's owner and URI as the registry holds them now. */
export async function readAgent(agentId: bigint): Promise<{ owner: Hex; uri: string }> {
  const to = IDENTITY_REGISTRY.address;
  const ownerData = await readContract("testnet", { to, data: encodeFunctionData({ abi: identityAbi, functionName: "ownerOf", args: [agentId] }) });
  const uriData = await readContract("testnet", { to, data: encodeFunctionData({ abi: identityAbi, functionName: "tokenURI", args: [agentId] }) });
  const owner = decodeFunctionResult({ abi: identityAbi, functionName: "ownerOf", data: ownerData });
  const uri = decodeFunctionResult({ abi: identityAbi, functionName: "tokenURI", data: uriData });
  return { owner: owner.toLowerCase() as Hex, uri };
}
