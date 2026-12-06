import { Component, type ReactNode } from "react";
import { isMissingPart, reloadOnce } from "../lib/staleBuild";
import { Notice } from "./common";

interface Props {
  /** Changes when the visitor goes to another page, which clears an error shown for the last one. */
  readonly resetKey: string;
  readonly children: ReactNode;
}

interface State {
  readonly message: string | null;
}

/**
 * Shows a render-time error as text instead of a blank page, until the visitor moves on. A part of the page
 * that could not be fetched means a new version was published while this one was open: the page loads again.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  override state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override componentDidCatch(error: unknown): void {
    if (isMissingPart(error instanceof Error ? error.message : String(error))) reloadOnce();
  }

  override componentDidUpdate(previous: Props): void {
    if (previous.resetKey !== this.props.resetKey && this.state.message !== null) this.setState({ message: null });
  }

  override render() {
    if (this.state.message === null) return this.props.children;
    if (isMissingPart(this.state.message)) {
      return (
        <Notice kind="problem" title="This site was updated while the page was open">
          <p>A part of the page belongs to the earlier version and is no longer there. If the new version does not load by itself, load it here.</p>
          <p>
            <button type="button" className="button" onClick={() => window.location.reload()}>
              Load the new version
            </button>
          </p>
        </Notice>
      );
    }
    return (
      <Notice kind="problem" title="This page could not be displayed">
        <p>{this.state.message}</p>
        <p>
          <a href="#/">Back to the first page</a>
        </p>
      </Notice>
    );
  }
}
