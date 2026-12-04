import type { z } from "zod";

/** Fetching and checking JSON at the boundary. Every failure says which URL and why. */

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export class DataError extends Error {
  override readonly name = "DataError";
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

function describeIssues(error: z.ZodError): string {
  const first = error.issues[0];
  if (first === undefined) return "unexpected shape";
  return `${first.path.join(".") || "(root)"}: ${first.message}`;
}

/** Checks a value that has already been parsed from JSON. */
export function check<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new DataError(`${label} is not in the expected shape (${describeIssues(parsed.error)})`);
  return parsed.data;
}

export async function fetchJson<T>(url: string, schema: z.ZodType<T>, fetcher: Fetcher = fetch, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetcher(url, init);
  } catch (error) {
    throw new DataError(`${url} could not be reached (${error instanceof Error ? error.message : "network error"})`);
  }
  if (!response.ok) throw new DataError(`${url} answered ${response.status}`, response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new DataError(`${url} did not return JSON`, response.status);
  }
  return check(schema, body, url);
}

/** Like `fetchJson`, but a 404 is `null`: the file is allowed to be missing. */
export async function fetchOptionalJson<T>(url: string, schema: z.ZodType<T>, fetcher: Fetcher = fetch): Promise<T | null> {
  try {
    return await fetchJson(url, schema, fetcher);
  } catch (error) {
    if (error instanceof DataError && error.status === 404) return null;
    throw error;
  }
}
