import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { PARCELS_STORAGE_KEY } from '../engine/localStore';
import { Button } from './ui/DesignSystem';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  handleEmergencyExport = () => {
    try {
      const raw = localStorage.getItem(PARCELS_STORAGE_KEY) || '[]';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `markstone-emergency-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore if localStorage is completely inaccessible
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-ms-canvas text-ms-ink flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-ms-surface border border-ms-border rounded-[8px] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-ms-warning shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-semibold text-ms-ink">
                Application display interrupted
              </h1>
              <p className="mt-1 text-[13px] text-ms-secondary leading-relaxed">
                Your locally saved parcels have not been deleted. You can reload the workspace or
                download an emergency copy of your local parcel records first.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-[6px] bg-ms-surface-secondary border border-ms-border text-xs font-mono text-ms-secondary break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="primary" onClick={() => window.location.reload()}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Workspace
            </Button>
            <Button variant="outline" onClick={this.handleEmergencyExport}>
              <Download className="w-3.5 h-3.5" />
              Export Local Records JSON
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
