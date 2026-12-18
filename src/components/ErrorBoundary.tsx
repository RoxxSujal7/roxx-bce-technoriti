import * as React from "react";

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: unknown;
  title?: string;
  description?: string;
  showReload?: boolean;
  onRetry?: () => void;
  onClose?: () => void;
  onReload?: () => void;
  onError?: (error: Error, info: React.ErrorInfo) => void;
  className?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, info);
    this.props.onError?.(error, info);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
    this.props.onRetry?.();
  };

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      title = "Something went wrong",
      description = "An unexpected error interrupted this view. Please reload the page to continue.",
      showReload = true,
      onRetry,
      onClose,
      className,
    } = this.props;

    return (
      <div
        role="alert"
        className={className}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "0.75rem",
          padding: "2rem 1.25rem",
          textAlign: "center",
          minHeight: "220px",
          color: "var(--site-fg, #f8fafc)",
          backgroundColor: "var(--site-bg, #09090b)",
        }}
      >
        <h2 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 600 }}>
          {title}
        </h2>
        <p
          style={{
            margin: 0,
            maxWidth: "28rem",
            fontSize: "0.875rem",
            opacity: 0.8,
          }}
        >
          {description}
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.5rem",
            marginTop: "0.25rem",
          }}
        >
          {onRetry ? (
            <button
              type="button"
              onClick={this.handleRetry}
              style={{
                minHeight: "44px",
                padding: "0.5rem 1rem",
                borderRadius: "0.5rem",
                border: "1px solid currentColor",
                background: "transparent",
                color: "inherit",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Retry
            </button>
          ) : null}
          {showReload ? (
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                minHeight: "44px",
                padding: "0.5rem 1rem",
                borderRadius: "0.5rem",
                border: "1px solid currentColor",
                background: "transparent",
                color: "inherit",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Reload
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: "44px",
                padding: "0.5rem 1rem",
                borderRadius: "0.5rem",
                border: "1px solid currentColor",
                background: "transparent",
                color: "inherit",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Close
            </button>
          ) : null}
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
