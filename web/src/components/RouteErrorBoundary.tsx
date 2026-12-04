import { Component, type ReactNode } from "react";
import { Notice } from "./common";

interface Props {
  /** Changes when the visitor goes to another page, which clears an error shown for the last one. */
  readonly resetKey: string;
  readonly children: ReactNode;
}

interface State {
  readonly message: string | null;
}

/** Shows a render-time error as text instead of a blank page, until the visitor moves on. */
export class RouteErrorBoundary extends Component<Props, State> {
  override state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override componentDidUpdate(previous: Props): void {
    if (previous.resetKey !== this.props.resetKey && this.state.message !== null) this.setState({ message: null });
  }

  override render() {
    if (this.state.message === null) return this.props.children;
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
