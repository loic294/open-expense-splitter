import { Component, type ReactNode } from "react";
import { reportError } from "../utils/analytics";

export default class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("[app] Rendering failed", error);
    reportError(error, { source: "render" });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main id="main-content" className="min-h-screen flex items-center justify-center bg-base-200 p-6">
        <div role="alert" className="max-w-md space-y-4">
          <h1 className="text-2xl font-semibold">The app could not load</h1>
          <p>Reload to try again. Your saved local changes will be preserved.</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload app</button>
        </div>
      </main>
    );
  }
}
