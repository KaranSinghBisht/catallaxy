/**
 * Resolving a mind's ENS name. The registry is not connected yet, so this says so and nothing
 * else: it never answers with an account, a role or a status it did not read.
 *
 * When the registry is connected, replace the body of `resolveName` and keep the result type.
 */

export interface ResolvedName {
  readonly name: string;
  /** The Hedera account the name points to. */
  readonly account: string;
  readonly role: string;
  readonly status: "alive" | "bankrupt";
}

export type NameResult =
  | { readonly status: "resolved"; readonly record: ResolvedName }
  | { readonly status: "not-found"; readonly name: string }
  | { readonly status: "not-connected"; readonly name: string };

/** True for something shaped like an ENS name: labels of letters, digits and hyphens joined by dots. */
export function looksLikeName(input: string): boolean {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(input.trim().toLowerCase());
}

export async function resolveName(name: string): Promise<NameResult> {
  return { status: "not-connected", name: name.trim().toLowerCase() };
}
