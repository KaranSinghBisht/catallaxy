import { Component, type ReactNode } from "react";

/**
 * Keeps a failure of the 3D floor inside the floor. If the browser gives the page no WebGL canvas, or the
 * floor's code does not load, the run's page stays up: a notice says so in plain words and offers the
 * terminal, which shows the same replay without 3D. The panels and the clock carry on meanwhile.
 */

/** What went wrong, as far as the page can tell; never the error's own text or its stack. */
export type SceneFailure = "webgl" | "other";

/** WebGL being refused is worth telling apart: the viewer can do something about it (or just use the terminal). */
export function failureOf(error: unknown): SceneFailure {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /webgl|rendering context|gl context/i.test(message) ? "webgl" : "other";
}

const REASON: Readonly<Record<SceneFailure, string>> = {
  webgl: "This browser did not give the page a WebGL canvas, which the 3D floor needs. Hardware acceleration may be turned off.",
  other: "The floor's code did not load, or it stopped while drawing.",
};

export interface SceneNoticeProps {
  readonly failure: SceneFailure;
  readonly onTerminal: () => void;
  readonly onReload: () => void;
}

export function SceneNotice({ failure, onTerminal, onReload }: SceneNoticeProps) {
  return (
    <div className="office-notice" role="alert">
      <div className="office-notice__card">
        <h2>The 3D floor could not start</h2>
        <p>{REASON[failure]}</p>
        <p>The replay itself is fine. The terminal view shows every bid, payment and memo of it without 3D.</p>
        <div className="office-notice__actions">
          <button type="button" className="office-notice__main" onClick={onTerminal}>
            Open the terminal view
          </button>
          <button type="button" onClick={onReload}>
            Reload the page
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  readonly children: ReactNode;
  /** Switches the office to the terminal. */
  readonly onTerminal: () => void;
}

interface State {
  readonly failure: SceneFailure | null;
}

const reload = (): void => window.location.reload();

export class SceneBoundary extends Component<Props, State> {
  override state: State = { failure: null };

  // React reports the error itself; this boundary's part is to say what happened and offer a way on.
  static getDerivedStateFromError(error: unknown): State {
    return { failure: failureOf(error) };
  }

  override render(): ReactNode {
    const { failure } = this.state;
    if (failure === null) return this.props.children;
    return <SceneNotice failure={failure} onTerminal={this.props.onTerminal} onReload={reload} />;
  }
}
