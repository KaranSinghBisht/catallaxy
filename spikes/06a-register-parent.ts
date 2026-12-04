import { concat, createPublicClient, createWalletClient, formatEther, formatUnits, getAddress, keccak256, parseAbi, toHex, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { REGISTRY_ROLES, registryAbi, SEPOLIA_ENS } from "../src/registry/ens/contracts";
import { isRpcUrlList } from "../src/registry/ens/rpc-urls";
import { sepoliaTx } from "../src/registry/ens/setup";
import { sepoliaTransport } from "../src/registry/ens/transport";
import { loadEnv } from "../src/run/env";
import { run, say } from "./lib";

/**
 * Spike 06a: registers the parent .eth name on Sepolia (ENSv2) from the ENS writer key, by calling
 * the ETH registrar directly as its documentation describes: mint the test payment token, approve
 * it, commit, wait, register. Everything it spends is a test token; it needs a little Sepolia ETH.
 *
 *   npx tsx spikes/06a-register-parent.ts           read-only: the price, the balances, what it would send
 *   npx tsx spikes/06a-register-parent.ts --send    sends up to four transactions
 *
 * Registering a name is the builder's decision: run with --send only on their go-ahead. Running it
 * again is safe: each step is skipped if the chain already shows it done. The commitment's secret
 * is derived from the writer key, so a run cut short after the commit can be finished later.
 * Call shapes: https://docs.ens.domains (ENSv2, "ETH Registrar"). Addresses: its Sepolia deployment.
 */

const ETH_REGISTRAR = getAddress("0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3");
const MOCK_USDC = getAddress("0x240b0316df57887dbbe58b586508b19e633a14aa");
const PUBLIC_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const ONE_YEAR = 31_536_000n;

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) view returns (bytes32)",
  "function commitmentAt(bytes32 commitment) view returns (uint64)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256 tokenId)",
]);
const tokenAbi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function mint(address to, uint256 amount)",
]);

const envSchema = z.object({
  SEPOLIA_RPC_URL: z.string().refine(isRpcUrlList, "must be a URL, or several separated by commas").optional(),
  ENS_WRITER_KEY: z.string().regex(/^(0x)?[0-9a-fA-F]{64}$/, "must be 64 hex characters"),
  ENS_PARENT_NAME: z.string().regex(/^[a-z0-9-]+\.eth$/, "must look like name.eth"),
});

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  const env = loadEnv(envSchema);
  const send = process.argv.includes("--send");
  const key: Hex = `0x${env.ENS_WRITER_KEY.replace(/^0x/, "")}`;
  const account = privateKeyToAccount(key);
  const owner: Address = account.address;
  const label = env.ENS_PARENT_NAME.replace(/\.eth$/, "");
  const transport = sepoliaTransport(env.SEPOLIA_RPC_URL ?? PUBLIC_RPC);
  const client = createPublicClient({ chain: sepolia, transport });
  const wallet = createWalletClient({ account, chain: sepolia, transport });
  if ((await client.getChainId()) !== sepolia.id) throw new Error("the RPC is not a Sepolia endpoint");

  const authorised = await client.readContract({ address: SEPOLIA_ENS.ethRegistry, abi: registryAbi, functionName: "hasRootRoles", args: [REGISTRY_ROLES.registrar, ETH_REGISTRAR] });
  if (!authorised) throw new Error("the registrar address may not register names in the ETH registry this project uses");
  const registrar = { address: ETH_REGISTRAR, abi: registrarAbi } as const;
  const token = { address: MOCK_USDC, abi: tokenAbi } as const;
  const ethBalance = await client.getBalance({ address: owner });
  say(`${send ? "Sending" : "Read-only"}. Writer ${owner}: ${formatEther(ethBalance)} Sepolia ETH.`);

  if (!(await client.readContract({ ...registrar, functionName: "isAvailable", args: [label] }))) {
    say(`${label}.eth is not available. If the writer registered it, check with: npx tsx spikes/06-ens.ts --dry-run --writer ${owner}`);
    return;
  }
  const [base, premium] = await client.readContract({ ...registrar, functionName: "getRegisterPrice", args: [label, ONE_YEAR, MOCK_USDC] });
  const cost = base + premium;
  const held = await client.readContract({ ...token, functionName: "balanceOf", args: [owner] });
  const allowed = await client.readContract({ ...token, functionName: "allowance", args: [owner, ETH_REGISTRAR] });
  const secret = keccak256(concat([key, toHex(`catallaxy/ens-commit/${label}`)]));
  const terms = [label, owner, secret, zeroAddress, zeroAddress, ONE_YEAR, zeroHash] as const;
  const commitment = await client.readContract({ ...registrar, functionName: "makeCommitment", args: terms });
  const minAge = Number(await client.readContract({ ...registrar, functionName: "MIN_COMMITMENT_AGE" }));
  const committedAt = Number(await client.readContract({ ...registrar, functionName: "commitmentAt", args: [commitment] }));
  say(`${label}.eth is available. One year costs ${formatUnits(cost, 6)} MockUSDC (a test token anyone may mint); the writer holds ${formatUnits(held, 6)} and has approved ${formatUnits(allowed, 6)}.`);
  say(`Commitment ${committedAt === 0 ? "not yet made" : `made at ${new Date(committedAt * 1000).toISOString()}`}; the registrar asks for ${minAge} s between commit and register.`);
  if (!send) {
    say(`With --send: ${held < cost ? "mint, " : ""}${allowed < cost ? "approve, " : ""}${committedAt === 0 ? "commit, " : ""}wait, register.`);
    return;
  }
  if (ethBalance === 0n) throw new Error("the writer has no Sepolia ETH for gas");

  const sent = async (what: string, hash: Hex): Promise<void> => {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (receipt.status !== "success") throw new Error(`${what} reverted: ${sepoliaTx(hash)}`);
    say(`  ${what}: ${sepoliaTx(hash)}`);
  };
  if (held < cost) await sent("mint MockUSDC", await wallet.writeContract((await client.simulateContract({ ...token, functionName: "mint", args: [owner, cost * 2n], account })).request));
  if (allowed < cost) await sent("approve the registrar", await wallet.writeContract((await client.simulateContract({ ...token, functionName: "approve", args: [ETH_REGISTRAR, cost], account })).request));
  let since = committedAt;
  if (since === 0) {
    await sent("commit", await wallet.writeContract((await client.simulateContract({ ...registrar, functionName: "commit", args: [commitment], account })).request));
    since = Number(await client.readContract({ ...registrar, functionName: "commitmentAt", args: [commitment] }));
  }
  for (let now = Number((await client.getBlock()).timestamp); now < since + minAge + 5; now = Number((await client.getBlock()).timestamp)) {
    say(`  waiting: the commitment is ${now - since} s old`);
    await sleep(15_000);
  }
  await sent(`register ${label}.eth`, await wallet.writeContract((await client.simulateContract({ ...registrar, functionName: "register", args: [label, owner, secret, zeroAddress, zeroAddress, ONE_YEAR, MOCK_USDC, zeroHash], account })).request));
  say(`Registered. Check with: npx tsx spikes/06-ens.ts --dry-run --writer ${owner}`);
}

run("spike 06a", main);
