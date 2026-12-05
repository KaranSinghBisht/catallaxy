import { SPEEDS, type Speed } from "../store";
import type { MindId } from "../timeline/types";
import { VIEWS, type OfficeView } from "../view";

/**
 * The terminal's command line as a pure function: what was typed, and what the run has, in; a command or
 * the reason it is not one, out. Nothing here touches the clock; ./useSession.ts runs what this returns.
 */

export type Command =
  | { readonly kind: "job"; readonly index: number }
  | { readonly kind: "mind"; readonly id: MindId }
  | { readonly kind: "close" }
  | { readonly kind: "play" }
  | { readonly kind: "pause" }
  | { readonly kind: "speed"; readonly speed: Speed }
  | { readonly kind: "next" }
  | { readonly kind: "previous" }
  | { readonly kind: "tour" }
  | { readonly kind: "skip" }
  | { readonly kind: "view"; readonly view: OfficeView }
  | { readonly kind: "run"; readonly name: string }
  | { readonly kind: "help" };

export type Parsed = { readonly ok: true; readonly command: Command } | { readonly ok: false; readonly message: string };

/** What a command can refer to in the run on screen. */
export interface CommandContext {
  /** The run's job ids in order: t01, t02, … */
  readonly jobs: readonly string[];
  readonly minds: readonly MindId[];
  /** The other runs that can be opened; empty while the list is not known, and then any name is refused. */
  readonly runs: readonly string[];
}

export const HELP: readonly { readonly usage: string; readonly does: string }[] = [
  { usage: "job 37", does: "go to job 37 (also t37, or just 37)" },
  { usage: "m76", does: "open a mind's page; close shuts it" },
  { usage: "play · pause", does: "run or hold the replay" },
  { usage: "speed 4", does: `set the speed: ${SPEEDS.join(", ")}` },
  { usage: "next · prev", does: "the next or the previous job" },
  { usage: "tour · skip", does: "the run's best jobs in turn; skip to the next stop" },
  { usage: VIEWS.map((view) => view.id).join(" · "), does: "switch the view" },
  { usage: "run run-2", does: "open another run" },
  { usage: "help", does: "this list" },
];

/** Every command in one line, short enough for the command line's answer (a wrong speed lists the speeds itself). */
export const ALLOWED = `job <n> · m<id> · play · pause · speed <n> · next · prev · tour · skip · ${VIEWS.map((view) => view.id).join(" · ")} · run <name> · close · help`;

const ok = (command: Command): Parsed => ({ ok: true, command });
const no = (message: string): Parsed => ({ ok: false, message });

const SIMPLE: Readonly<Record<string, Command>> = {
  play: { kind: "play" },
  p: { kind: "play" },
  pause: { kind: "pause" },
  stop: { kind: "pause" },
  next: { kind: "next" },
  n: { kind: "next" },
  prev: { kind: "previous" },
  previous: { kind: "previous" },
  back: { kind: "previous" },
  tour: { kind: "tour" },
  skip: { kind: "skip" },
  close: { kind: "close" },
  x: { kind: "close" },
  help: { kind: "help" },
  h: { kind: "help" },
  "?": { kind: "help" },
};

function job(word: string | undefined, context: CommandContext): Parsed {
  if (word === undefined) return no("Which job? Type job and its number, as in job 37.");
  const byId = context.jobs.indexOf(word);
  const number = /^\d+$/.test(word) ? Number(word) : /^t\d+$/.test(word) ? Number(word.slice(1)) : Number.NaN;
  const index = byId >= 0 ? byId : number - 1;
  if (Number.isInteger(index) && index >= 0 && index < context.jobs.length) return ok({ kind: "job", index });
  return no(`There is no job ${word}: this run has jobs 1 to ${context.jobs.length}.`);
}

/** m76, m076 and 76 all name the mind whose serial is 76. */
function mind(word: string | undefined, context: CommandContext): Parsed {
  if (word === undefined) return no("Which mind? Type its id, as in m76.");
  const serial = /^m?0*(\d+)$/.exec(word)?.[1];
  const found = serial === undefined ? undefined : context.minds.find((id) => id.replace(/^m0*/, "") === serial);
  return found === undefined ? no(`There is no mind ${word} in this run.`) : ok({ kind: "mind", id: found });
}

function speed(word: string | undefined): Parsed {
  const value = Number((word ?? "").replace(/[x×]/g, ""));
  const found = SPEEDS.find((candidate) => candidate === value);
  return found === undefined ? no(`Speed is one of ${SPEEDS.join(", ")}, as in speed 4.`) : ok({ kind: "speed", speed: found });
}

function view(word: string | undefined): Parsed {
  const found = VIEWS.find((candidate) => candidate.id === word);
  return found === undefined ? no(`The views are ${VIEWS.map((candidate) => candidate.id).join(" and ")}.`) : ok({ kind: "view", view: found.id });
}

function run(word: string | undefined, context: CommandContext): Parsed {
  if (word !== undefined && context.runs.includes(word)) return ok({ kind: "run", name: word });
  const known = context.runs.length === 0 ? "The list of runs has not loaded yet." : `The runs are ${context.runs.join(", ")}.`;
  return no(word === undefined ? `Which run? ${known}` : `There is no run ${word}. ${known}`);
}

/** The commands that take one word after them. */
const WITH_ONE: ReadonlySet<string> = new Set(["job", "j", "mind", "speed", "view", "run"]);

/** A command that is one word on its own: a simple one, a view's name, or a bare job, mind or speed. Null if it is none. */
function bare(head: string, context: CommandContext): Parsed | null {
  const simple = SIMPLE[head];
  if (simple !== undefined) return ok(simple);
  if (VIEWS.some((candidate) => candidate.id === head)) return view(head);
  if (/^(t?\d+)$/.test(head)) return job(head, context);
  if (/^m\d+$/.test(head)) return mind(head, context);
  if (/^(\d+(\.\d+)?[x×]|[x×]\d+(\.\d+)?)$/.test(head)) return speed(head);
  return null;
}

export function parseCommand(input: string, context: CommandContext): Parsed {
  const [head, arg, ...rest] = input
    .trim()
    .toLowerCase()
    .replace(/^[/>]\s*/, "")
    .split(/\s+/);
  if (head === undefined || head === "") return no(`Type a command: ${ALLOWED}`);
  const takesOne = WITH_ONE.has(head);
  const alone = takesOne ? null : bare(head, context);
  // An unknown word is said to be unknown, whatever follows it.
  if (!takesOne && alone === null) return no(`"${head}" is not a command. Allowed: ${ALLOWED}`);
  if (rest.length > 0) return no(`Too many words after ${head}. Allowed: ${ALLOWED}`);
  if (alone !== null) return arg === undefined ? alone : no(`${head} takes nothing after it. Allowed: ${ALLOWED}`);
  if (head === "job" || head === "j") return job(arg, context);
  if (head === "mind") return mind(arg, context);
  if (head === "speed") return speed(arg);
  if (head === "view") return view(arg);
  return run(arg, context);
}
