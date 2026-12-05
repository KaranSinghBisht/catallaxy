import { useEffect, useRef, type MouseEvent } from "react";
import { useOfficeView } from "./useOfficeView";
import { VIEWS, type OfficeView } from "./view";
import "./view.css";

/**
 * The switch between the office's looks: a segmented control, one button per look, the current one pressed.
 * It sits in the floor's top bar, on its landing card (with a line about each look) and in the terminal's
 * header; V switches from the keyboard. `tone` dresses it for the glass panels or for the terminal.
 */

export interface ViewChoiceProps {
  readonly view: OfficeView;
  readonly onChange: (view: OfficeView) => void;
  readonly tone: "glass" | "terminal";
  /** Show each look's one-line description under its name, for the landing card. */
  readonly detailed?: boolean;
}

/**
 * Switching unmounts the switch that was used and mounts the other look's. When the keyboard made the
 * choice, the new switch takes the focus, so the viewer is not sent back to the top of the page.
 */
let handFocusOver = false;

export function ViewChoice({ view, onChange, tone, detailed = false }: ViewChoiceProps) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!handFocusOver) return;
    handFocusOver = false;
    group.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  const pick = (next: OfficeView) => (event: MouseEvent<HTMLButtonElement>) => {
    if (next === view) return;
    // A click with no pointer behind it (detail 0) came from Enter or Space.
    handFocusOver = event.detail === 0;
    onChange(next);
  };
  return (
    <div ref={group} className={`view-switch view-switch--${tone}${detailed ? " view-switch--detailed" : ""}`} role="group" aria-label="How to watch the office">
      <span className="view-switch__legend" aria-hidden="true">
        View
      </span>
      {VIEWS.map((option) => (
        <button
          key={option.id}
          type="button"
          className="view-switch__option"
          aria-pressed={option.id === view}
          aria-keyshortcuts="V"
          title={`${option.line} (V switches)`}
          onClick={pick(option.id)}
        >
          <span className="view-switch__label">{option.label}</span>
          {detailed ? <span className="view-switch__line">{option.line}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** The switch wired to the office's look. */
export function ViewSwitch({ tone, detailed = false }: Pick<ViewChoiceProps, "tone" | "detailed">) {
  const { view, setView } = useOfficeView();
  return <ViewChoice view={view} onChange={setView} tone={tone} detailed={detailed} />;
}
