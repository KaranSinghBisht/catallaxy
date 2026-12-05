import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DESK_TOOLS } from "../src/desk/tools/index";
import { memoSchema } from "../src/desk/types";
import type { MessagesClient } from "../src/model/anthropic";
import { modelClient } from "../src/model/client";
import { actTurn, loadPrompts, systemPrompt } from "../src/model/prompts";
import { strictSchema } from "../src/model/schema";
import { loadEnv, modelEnvSchema } from "../src/run/env";
import { run } from "./lib";

/**
 * Spike 10: does the memo's field order change the reporter's decision? It replays a run's own
 * decision points (a job's mind, brief and evidence just before its memo) and asks the same reporter
 * twice: with the decision first, as run-2 played, and with the text first, as runs play from run-3.
 * The run folder is local (runs/ is not committed), so this runs on the machine that played the run.
 * Nothing touches a chain; each case costs 6 model calls.
 *
 *   npx tsx spikes/10-memo-order.ts <run> <folder/job> … (for example run-2 heldout-gen0-r1/h01)
 */

const SAMPLES = 3;
const MAX_CASES = 7;
const NEW_TEXT =
  "text, written first: check each condition of the brief against the evidence, then the memo for the client; every field after it must agree with it. ";

function variants() {
  const reporter = DESK_TOOLS.find((tool) => tool.role === "reporter");
  if (reporter === undefined || !reporter.description.includes(NEW_TEXT)) throw new Error("the reporter's description is not the one this spike expects");
  // run-2's description and order: the text described last, after the other fields.
  const oldDescription = reporter.description
    .replace(NEW_TEXT, "")
    .replace("(a pool at 0% is ignored); otherwise null. ", "(a pool at 0% is ignored); otherwise null. text: the memo for the client. ");
  const oldSchema = memoSchema.omit({ text: true }).extend({ text: memoSchema.shape.text.describe("The memo for the client, at most 1,500 characters") });
  return { decisionFirst: { description: oldDescription, schema: oldSchema }, textFirst: { description: reporter.description, schema: memoSchema } };
}

interface Case {
  readonly label: string;
  readonly mind: Parameters<typeof systemPrompt>[1];
  readonly view: Parameters<typeof actTurn>[2];
  readonly played: string;
  readonly right: string;
}

/** A job's decision point: everything the reporter saw before it filed the memo the job ended with. */
function readCase(dir: string, spec: string): Case {
  const [folder, job] = spec.split("/");
  if (folder === undefined || job === undefined) throw new Error(`${spec}: expected <folder>/<job>, for example heldout-gen0-r1/h01`);
  const file = JSON.parse(readFileSync(join(dir, folder, `${job}.json`), "utf8"));
  const evidence = file.record.evidence as { mind?: string; input?: { decision?: unknown } }[];
  const at = evidence.findLastIndex((item) => typeof item.input?.decision === "string");
  if (at < 0) throw new Error(`${spec}: no memo was filed`);
  const author = evidence[at]?.mind ?? file.record.finalAuthor;
  const mind = JSON.parse(readFileSync(join(dir, "minds", `${author}.json`), "utf8"));
  const right = (file.record.verdict.notes as string[]).join(" ").match(/right one was (\w+)/)?.[1] ?? "see the checker's notes";
  return { label: `${spec} (${author})`, mind, view: { job: file.job, step: at + 1, maxSteps: 8, evidence: evidence.slice(0, at) } as never, played: String(evidence[at]?.input?.decision), right };
}

async function decide(client: MessagesClient, prompts: ReturnType<typeof loadPrompts>, item: Case, variant: { description: string; schema: typeof memoSchema }): Promise<string> {
  const reply = await client.create({
    model: "claude-haiku-5-5",
    max_tokens: 1_600,
    thinking: { type: "disabled" },
    output_config: { effort: "low" },
    system: systemPrompt(prompts, item.mind, variant.description),
    messages: [{ role: "user", content: actTurn(prompts, item.mind, item.view) }],
    tools: [{ name: "reporter", description: variant.description, strict: true, input_schema: strictSchema(variant.schema) as never }],
    tool_choice: { type: "tool", name: "reporter" },
  } as never);
  if (reply.stop_reason === "max_tokens") return "cut off";
  const call = reply.content.find((block) => block.type === "tool_use");
  return call?.type === "tool_use" ? String((call.input as { decision?: unknown }).decision) : "no call";
}

run("spike 10", async () => {
  const [runName, ...specs] = process.argv.slice(2);
  if (runName === undefined || specs.length === 0 || specs.length > MAX_CASES) throw new Error(`usage: <run> <folder/job> … (1 to ${MAX_CASES} cases)`);
  const dir = join("runs", runName);
  const prompts = loadPrompts(DESK_TOOLS.map((tool) => tool.role));
  const client = modelClient(loadEnv(modelEnvSchema));
  const order = variants();
  for (const item of specs.map((spec) => readCase(dir, spec))) {
    const line = [`${item.label}: played ${item.played}, right ${item.right}`];
    for (const [name, variant] of Object.entries(order)) {
      const decisions: string[] = [];
      for (let i = 0; i < SAMPLES; i += 1) decisions.push(await decide(client, prompts, item, variant as { description: string; schema: typeof memoSchema }));
      line.push(`${name}: ${decisions.join(", ")}`);
    }
    process.stdout.write(`${line.join(" | ")}\n`);
  }
});
