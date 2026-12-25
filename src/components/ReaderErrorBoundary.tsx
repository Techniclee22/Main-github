"use client";

import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

export class ReaderErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="rtm">
        <header className="rtm-head">
          <h1>The reader stopped</h1>
          <p>Reload to open the page again.</p>
        </header>
        <button className="rtm-primary" type="button" onClick={() => window.location.reload()}>
          Reload reader
        </button>
      </main>
    );
  }
}
