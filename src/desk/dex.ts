import type { Network } from "../chain/client";

/**
 * SaucerSwap's contracts and tokens, from https://docs.saucerswap.finance/developers/contract-deployments.md
 * (read Fri Dec 4, 2026). `whbarContract` is the treasury of the wrapped-HBAR token (mirror node,
 * same day). `legacyWhbar` lists older wrapped-HBAR tokens that the oldest V1 pairs still name;
 * the desk never trades through them.
 */
export interface DexAddresses {
  readonly v1Factory: string;
  readonly v1Router: string;
  readonly v2Router: string;
  readonly whbar: string;
  readonly whbarContract: string;
  readonly legacyWhbar: readonly string[];
}

export const DEX: Record<Network, DexAddresses> = {
  testnet: { v1Factory: "0.0.9959", v1Router: "0.0.19264", v2Router: "0.0.1414040", whbar: "0.0.15058", whbarContract: "0.0.15057", legacyWhbar: [] },
  mainnet: { v1Factory: "0.0.1062784", v1Router: "0.0.3045981", v2Router: "0.0.3949434", whbar: "0.0.1456986", whbarContract: "0.0.1456985", legacyWhbar: ["0.0.1062664"] },
};

/** SaucerSwap V2's fee tiers, in hundredths of a basis point. */
export const V2_FEES = [500, 1500, 3000, 10000] as const;
