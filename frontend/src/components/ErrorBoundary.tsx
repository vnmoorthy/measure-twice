import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="hud max-w-md p-6 text-center">
          <div className="label-xs mb-2 text-block">System fault</div>
          <div className="text-[15px] font-semibold">Something broke on stage</div>
          <p className="mt-2 font-mono text-[11px] text-dim">{this.state.error.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-[3px] bg-dream px-4 py-2 font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-[#140600]"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
