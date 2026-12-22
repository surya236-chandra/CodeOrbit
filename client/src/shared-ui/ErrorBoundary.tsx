import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  label?: string;
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Feature-level ErrorBoundary (EC-091): isolates crashes to a single panel/route
 * without unmounting the rest of CodeOrbit.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected render error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.label ?? 'panel'}]`, error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div role="alert" className="border border-rose-500/60 bg-rose-950/30 p-6 text-slate-100">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-rose-400">
            [ISOLATED_FAULT]
          </p>
          <h2 className="mt-1 font-mono text-sm font-bold uppercase text-rose-200">
            {this.props.label ? `${this.props.label} encountered an error` : 'Panel error'}
          </h2>
          <p className="mt-1 text-xs text-slate-300">{this.state.message}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="co-btn-primary mt-4 px-4 py-2 text-xs"
          >
            Reload Panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
