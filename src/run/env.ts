import { existsSync } from "node:fs";
import { z } from "zod";
import { isRpcUrlList } from "../registry/ens/rpc-urls";

/**
 * Environment loading. Every command validates only the variables it needs.
 * Error messages name the variable and the problem, never the value.
 */

const accountId = z.string().regex(/^\d+\.\d+\.\d+$/, "must look like 0.0.1234");
const hexKey = z.string().regex(/^(0x)?[0-9a-fA-F]{64}$/, "must be 64 hex characters (a leading 0x is fine)");
const hexSeed = z.string().regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters");
const usd = z.coerce.number().positive("must be a positive number of dollars");

export const hederaEnvSchema = z.object({
  HEDERA_NETWORK: z.enum(["testnet", "mainnet"], { error: "must be testnet or mainnet" }),
  HEDERA_OPERATOR_ID: accountId,
  HEDERA_OPERATOR_KEY: hexKey,
  MIND_SEED: hexSeed,
});

export const modelEnvSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  /** Used when there is no Anthropic key: the same model through OpenRouter. */
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  MAX_USD_PER_RUN: usd.default(5),
  MAX_USD_PER_DAY: usd.default(10),
});

export const ensEnvSchema = z.object({
  /** One endpoint, or several separated by commas that are tried in order (src/registry/ens/transport.ts). */
  SEPOLIA_RPC_URL: z.string().refine(isRpcUrlList, "must be a URL, or several separated by commas"),
  ENS_WRITER_KEY: hexKey,
  ENS_PARENT_NAME: z.string().regex(/^[a-z0-9-]+\.eth$/, "must look like name.eth"),
});

export const ensReadEnvSchema = ensEnvSchema.omit({ ENS_WRITER_KEY: true });

export type HederaEnv = z.infer<typeof hederaEnvSchema>;
export type ModelEnv = z.infer<typeof modelEnvSchema>;
export type EnsEnv = z.infer<typeof ensEnvSchema>;

export class EnvError extends Error {
  override readonly name = "EnvError";
}

/** Empty strings in a .env file mean "not set". */
function withoutBlanks(source: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== "") out[key] = value.trim();
  }
  return out;
}

export function parseEnv<S extends z.ZodType>(schema: S, source: Record<string, string | undefined>): z.infer<S> {
  const result = schema.safeParse(withoutBlanks(source));
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".") || "(environment)";
    const missing = issue.code === "invalid_type" && !(name in withoutBlanks(source));
    return missing ? `${name}: is not set` : `${name}: ${issue.message}`;
  });
  throw new EnvError(`Check your .env file:\n  - ${problems.join("\n  - ")}`);
}

/** Loads `.env` from the working directory if it exists, then validates. */
export function loadEnv<S extends z.ZodType>(schema: S, path = ".env"): z.infer<S> {
  if (existsSync(path)) process.loadEnvFile(path);
  return parseEnv(schema, process.env);
}
