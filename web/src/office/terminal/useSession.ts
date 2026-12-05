import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { dataBase, loadIndex } from "../../data/loadRun";
import { useAsync } from "../../hooks/useAsync";
import type { Controls } from "../hud/controls";
import { familyName, halfMinutes } from "../hud/format";
import { keyAction, type KeyAction, type KeyPress } from "../hud/keys";
import type { Moment } from "../hud/moment";
import { runChoices, type RunChoice } from "../hud/RunPicker";
import { useKeyPresses } from "../hud/useHud";
import { tourNow, type TourNow } from "../hud/useOverlays";
import { useWatch } from "../hud/useWatch";
import { useOffice } from "../store";
import { tourOf, tourSeconds } from "../timeline/tour";
import type { Timeline } from "../timeline/types";
import { useOfficeView } from "../useOfficeView";
import { parseCommand, type Command, type CommandContext } from "./command";
import { stamp } from "./format";

/**
 * What the terminal remembers while it is open and what its commands and keys do: the command line's last
 * answer, the help, the status line's captions, and the tour (which outlasts the terminal: hud/watchStore.ts).
 * Every command the viewer gives that moves the clock ends a tour, as on the floor.
 */

export interface Answer {
  readonly text: string;
  readonly ok: boolean;
}

export interface Session {
  readonly answer: Answer | null;
  readonly help: boolean;
  readonly captions: boolean;
  readonly tour: TourNow | null;
  readonly input: RefObject<HTMLInputElement | null>;
  /** The runs that can be opened from here, this one among them; empty until the list has loaded. */
  readonly runs: readonly RunChoice[];
  /** Opens another run, still in the terminal. */
  readonly openRun: (name: string) => void;
  /** Runs a typed command and keeps its answer. */
  readonly submit: (text: string) => void;
  readonly closeHelp: () => void;
  readonly toggleCaptions: () => void;
  /** Wraps a control the viewer uses to move the clock: they have taken over, so a tour ends. */
  readonly manual: (action: () => void) => () => void;
}

type TerminalKey = KeyAction | { readonly kind: "command" };

/** The terminal's keys: the office's (hud/keys.ts), and / to type a command. */
export function terminalKey(press: KeyPress): TerminalKey | null {
  if (press.key === "/" && !press.editable && !press.modified) return { kind: "command" };
  return keyAction(press);
}

const fine = (text: string): Answer => ({ text, ok: true });
const refused = (text: string): Answer => ({ text, ok: false });

interface Deps {
  readonly timeline: Timeline;
  readonly controls: Controls;
  readonly watch: ReturnType<typeof useWatch>;
  readonly view: ReturnType<typeof useOfficeView>;
  readonly manual: Session["manual"];
  readonly openRun: (name: string) => void;
  readonly setHelp: (open: boolean) => void;
}

/** Does what a command says and returns the line the terminal answers with. */
function carryOut(command: Command, deps: Deps): Answer {
  const { timeline, controls, watch, view, manual } = deps;
  const office = useOffice.getState();
  switch (command.kind) {
    case "job": {
      const job = timeline.jobs[command.index];
      manual(() => office.jumpToJob(command.index))();
      return fine(`JOB ${command.index + 1} · ${job?.id ?? ""} · ${familyName(job?.family ?? "").toUpperCase()}`);
    }
    case "mind":
      office.select(command.id);
      return fine(`${command.id} · ${(timeline.minds.find((mind) => mind.id === command.id)?.role ?? "").toUpperCase()} · close or Esc shuts its page`);
    case "close":
      office.select(null);
      return fine("CLOSED");
    case "play":
      office.play();
      return fine(`PLAYING AT ${office.speed}×`);
    case "pause":
      office.pause();
      return fine(`PAUSED AT ${stamp(office.t)}`);
    case "speed":
      controls.speed(command.speed);
      return fine(`SPEED ${command.speed}×`);
    case "next":
      manual(controls.next)();
      return fine("NEXT JOB");
    case "previous":
      manual(controls.previous)();
      return fine("PREVIOUS JOB");
    case "tour":
      return startTour(deps);
    case "skip":
      if (watch.watch === null || !watch.watch.tour) return refused("No tour is running: tour starts one.");
      watch.skip();
      return fine("ON TO THE NEXT STOP");
    case "view":
      if (command.view === view.view) return fine(`ALREADY ON THE ${command.view.toUpperCase()}`);
      view.setView(command.view);
      return fine(`VIEW ${command.view.toUpperCase()}`);
    case "run":
      deps.openRun(command.name);
      return fine(`OPENING ${command.name}`);
    case "help":
      deps.setHelp(true);
      return fine("HELP · Esc closes it");
  }
}

function startTour({ timeline, watch }: Deps): Answer {
  const stops = tourOf(timeline);
  if (stops.length === 0) return refused("This run has nothing to tour: no job stood out.");
  watch.start(
    stops.map((stop) => stop.job),
    true,
  );
  return fine(`TOUR · ${stops.length} STOPS · ${halfMinutes(tourSeconds(stops))} MIN · skip or N moves on`);
}

/** The runs a `run` command or the run picker may open: the floor's own list (hud/RunPicker.tsx). */
function useRunChoices(current: string): readonly RunChoice[] {
  const index = useAsync("index", () => loadIndex({ base: dataBase() }));
  return useMemo(() => (index.status === "ready" ? runChoices(index.value, current) : []), [index, current]);
}

/** Runs the terminal's keys. What a key does changes with what is open, so the listener calls the latest handler. */
function useTerminalKeys(onKey: (action: TerminalKey) => void): void {
  const latest = useRef(onKey);
  useEffect(() => {
    latest.current = onKey;
  });
  const handle = useCallback((action: TerminalKey) => latest.current(action), []);
  useKeyPresses(terminalKey, handle);
}

export function useSession(timeline: Timeline, moment: Moment, controls: Controls): Session {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [help, setHelp] = useState(false);
  const [captions, setCaptions] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const view = useOfficeView();
  const watch = useWatch(timeline, moment, controls);
  const runs = useRunChoices(timeline.run);
  const stops = useMemo(() => tourOf(timeline), [timeline]);
  const { stop } = watch;
  const manual = useCallback(
    (action: () => void) => () => {
      stop();
      action();
    },
    [stop],
  );
  const context = useMemo<CommandContext>(
    () => ({ jobs: timeline.jobs.map((job) => job.id), minds: timeline.minds.map((mind) => mind.id), runs: runs.map((choice) => choice.name) }),
    [timeline, runs],
  );
  // The address names the terminal, so the other run opens in it whatever look this browser remembers.
  const openRun = useCallback((name: string) => navigate(`/${encodeURIComponent(name)}/office?ui=terminal`), [navigate]);
  const deps: Deps = { timeline, controls, watch, view, manual, openRun, setHelp };
  const submit = (text: string): void => {
    const parsed = parseCommand(text, context);
    setAnswer(parsed.ok ? carryOut(parsed.command, deps) : refused(parsed.message));
  };
  const toggleCaptions = useCallback(() => setCaptions((value) => !value), []);
  const close = (): void => {
    if (help) setHelp(false);
    else useOffice.getState().select(null);
  };
  useTerminalKeys((action) => {
    if (action.kind === "command") input.current?.focus();
    else if (action.kind === "close") close();
    else if (action.kind === "view") view.cycle();
    else if (action.kind === "toggle") controls.toggle();
    else if (action.kind === "previous") manual(controls.previous)();
    else if (action.kind === "next") manual(controls.next)();
    else if (action.kind === "speed") controls.speed(action.speed);
    else if (action.kind === "captions") toggleCaptions();
    else if (action.kind === "skip") watch.skip();
    else setHelp((open) => !open);
  });
  const tour = tourNow(stops, watch.watch);
  return { answer, help, captions, tour, input, runs, openRun, submit, closeHelp: () => setHelp(false), toggleCaptions, manual };
}
