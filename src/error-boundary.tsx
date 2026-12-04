import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * The last line under the whole app: one component that fails to draw used to leave a blank white
 * page, with nothing to say what happened or what to do. This puts a sentence and a way back in its
 * place. Nothing typed into an open form survives a render failure either way; a reload is the
 * honest way back, and the data itself is on the server, untouched by a drawing fault.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept for whoever opens the console; the page itself says nothing technical.
    console.error("The page failed to draw.", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fullscreen-state" role="alert">
        <h1>This page could not be shown</h1>
        <p>Your figures are safe; only the screen failed. Reload to carry on.</p>
        <button type="button" className="primary-action" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
