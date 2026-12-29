import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { PARCELS_STORAGE_KEY } from '../engine/localStore';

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
      <div className="min-h-screen bg-[#F1F5F0] text-[#122E26] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-semibold text-[#122E26]">
                Application display interrupted
              </h1>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Your locally saved parcels have not been deleted. You can reload the workspace or
                download an emergency copy of your local parcel records first.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Workspace
            </button>
            <button
              type="button"
              onClick={this.handleEmergencyExport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export Local Records JSON
            </button>
          </div>
        </div>
      </div>
    );
  }
}
