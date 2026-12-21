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
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-950/30 p-6 text-slate-100"
        >
          <h2 className="text-base font-semibold text-red-300">
            {this.props.label ? `${this.props.label} encountered an error` : 'Panel error'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">{this.state.message}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400"
          >
            Reload panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
