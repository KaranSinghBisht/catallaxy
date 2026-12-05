import { useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { familyName, phaseLabel } from "../hud/format";
import type { RunChoice } from "../hud/RunPicker";
import type { TourNow } from "../hud/useOverlays";
import type { OfficeMode, Speed } from "../store";
import type { Phase } from "../timeline/now";
import { HELP } from "./command";
import { stamp } from "./format";
import { useClockText } from "./useTerminal";
import type { Answer } from "./useSession";

/**
 * The top of the terminal: a status row (run, job, phase, clock, speed, view) and the command line under it.
 * `/` focuses the line, Enter runs it, the arrows recall what was typed before, Escape leaves it.
 */

export interface StatusProps {
  /** The run's name, or the control that switches runs. */
  readonly run: ReactNode;
  readonly network: string;
  readonly jobIndex: number;
  readonly jobCount: number;
  readonly jobId: string;
  readonly family: string;
  readonly phase: Phase;
  /** The step being played, or null outside the steps. */
  readonly step: number | null;
  readonly playing: boolean;
  readonly speed: Speed;
  readonly mode: OfficeMode;
  readonly duration: number;
  readonly tour: TourNow | null;
  /** The switch between the office's looks. */
  readonly view: ReactNode;
}

function Field({ label, children, className }: { readonly label: string; readonly children: ReactNode; readonly className?: string }) {
  return (
    <span className={`term-field${className === undefined ? "" : ` ${className}`}`}>
      <span className="term-field__label">{label}</span>
      <span className="term-field__value">{children}</span>
    </span>
  );
}

/** Which run the terminal plays: a list once the runs are known, the run's name until then. */
export function RunSelect({
  current,
  choices,
  onOpen,
}: {
  readonly current: string;
  readonly choices: readonly RunChoice[];
  readonly onOpen: (name: string) => void;
}) {
  if (choices.length < 2) return <>{current}</>;
  return (
    <label className="term-runpick" title="Replay another run">
      <span className="visually-hidden">Run to replay</span>
      <select value={current} onChange={(event) => onOpen(event.target.value)}>
        {choices.map((choice) => (
          <option key={choice.name} value={choice.name}>
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function StatusRow(props: StatusProps) {
  const { run, network, jobIndex, jobCount, jobId, family, phase, step, playing, speed, mode, duration, tour, view } = props;
  const clock = useClockText();
  return (
    <header className="term-status" aria-label="Replay status">
      <span className="term-brand">TERMINAL</span>
      {/* Most important first: in a narrow window the fields that do not fit drop off the end whole. */}
      <div className="term-status__fields">
        <Field label="RUN">{run}</Field>
        <Field label="JOB" className="term-field--strong">
          {jobIndex + 1}/{jobCount} {jobId}
        </Field>
        <Field label="PHASE" className="term-field--phase">
          {step === null ? "" : `S${step} `}
          {phaseLabel(phase).toUpperCase()}
        </Field>
        <Field label="CLOCK">
          <span ref={clock} />/{stamp(duration)}
        </Field>
        <span className={`term-state${playing ? " is-on" : ""}`}>{playing ? "PLAY" : "HOLD"}</span>
        {mode === "live" ? <span className="term-state is-on">LIVE</span> : null}
        {tour === null ? null : (
          <span className="term-state is-on" title={tour.stop.line}>
            TOUR {tour.number}/{tour.count} {tour.stop.title.toUpperCase()}
          </span>
        )}
        <Field label="SPD">{speed}×</Field>
        <Field label="FAM">
          {family} {familyName(family).toUpperCase()}
        </Field>
        <Field label="NET">{network.toUpperCase()}</Field>
      </div>
      {view}
    </header>
  );
}

const HISTORY = 30;

/** What was typed before, newest last, and where the arrows are in it. */
function useHistory() {
  const [past, setPast] = useState<readonly string[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const remember = (text: string): void => {
    setPast((lines) => [...lines.filter((line) => line !== text), text].slice(-HISTORY));
    setAt(null);
  };
  /** Steps back (−1) or forward (+1) and returns the line to show; "" past the newest. */
  const step = (by: -1 | 1): string => {
    const from = at ?? past.length;
    const next = Math.min(past.length, Math.max(0, from + by));
    setAt(next >= past.length ? null : next);
    return past[next] ?? "";
  };
  return { remember, step };
}

export interface CommandLineProps {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly answer: Answer | null;
  readonly onSubmit: (text: string) => void;
}

export function CommandLine({ input, answer, onSubmit }: CommandLineProps) {
  const [text, setText] = useState("");
  const history = useHistory();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (text.trim() !== "") history.remember(text.trim());
    onSubmit(text);
    setText("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      setText("");
      event.currentTarget.blur();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setText(history.step(event.key === "ArrowUp" ? -1 : 1));
    }
  };
  return (
    <form className="term-cmd" onSubmit={submit} role="search" aria-label="Command line">
      <label className="term-cmd__prompt" htmlFor="term-cmd-input">
        <span aria-hidden="true">&gt;</span>
        <span className="visually-hidden">Command</span>
      </label>
      <input
        ref={input}
        id="term-cmd-input"
        className="term-cmd__input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="press /  ·  job 37 · m76 · tour · help"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-keyshortcuts="/"
        aria-describedby="term-cmd-answer"
      />
      <output id="term-cmd-answer" className={`term-cmd__answer${answer === null || answer.ok ? "" : " is-refused"}`} aria-live="polite" title={answer?.text}>
        {answer === null ? null : (
          <>
            <span className="term-cmd__mark">{answer.ok ? "OK" : "ERR"}</span> {answer.text}
          </>
        )}
      </output>
    </form>
  );
}

/** The commands and the keys, opened by `help` or H. */
export function HelpCard({ onClose }: { readonly onClose: () => void }) {
  const keys: readonly (readonly [string, string])[] = [
    ["/", "type a command"],
    ["Space", "play or hold"],
    ["← →", "previous or next job"],
    ["1–6", "speed"],
    ["V", "switch the view"],
    ["N", "the tour's next stop"],
    ["C", "captions"],
    ["H", "this help"],
    ["Esc", "close"],
  ];
  return (
    <section className="term-help" role="dialog" aria-label="Commands and keys">
      <header className="term-pane__head">
        <h2 className="term-pane__tag">HELP</h2>
        <button type="button" className="term-btn" onClick={onClose} aria-keyshortcuts="Escape">
          CLOSE
        </button>
      </header>
      <div className="term-help__body">
        <dl className="term-help__list">
          {HELP.map((line) => (
            <div key={line.usage}>
              <dt>{line.usage}</dt>
              <dd>{line.does}</dd>
            </div>
          ))}
        </dl>
        <dl className="term-help__list">
          {keys.map(([key, does]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
