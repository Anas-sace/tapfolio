import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(displayMsg);
      if (parsed && typeof parsed.error === 'string') {
        displayMsg = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: displayMsg };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Tapfolio ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9FC] text-[#202234] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E6E8F0] rounded-2xl p-8 shadow-sm text-center">
            <h1 className="text-xl font-bold mb-2">Something went wrong</h1>
            <p className="text-sm text-[#5B607A] mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#6558D9] text-white text-sm font-medium hover:bg-[#574BC5] transition-colors whitespace-nowrap"
            >
              Reload Tapfolio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
