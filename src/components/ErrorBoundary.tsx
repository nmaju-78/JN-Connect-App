import React from 'react';
import { AlertTriangle, ExternalLink, RotateCcw } from 'lucide-react';
import {
  FIRESTORE_PRICING_URL,
  FIRESTORE_QUOTA_UPGRADE_URL,
  isFirestoreQuotaError,
} from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    let isQuotaError = isFirestoreQuotaError(error);
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        isQuotaError = isQuotaError || isFirestoreQuotaError(parsed.error);
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'op'} on ${parsed.path})` : ''}`;
      }
    } catch {
      // Keep original message
    }
    return { hasError: true, message: readable, isQuotaError };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">
              {this.state.isQuotaError ? 'Daily Database Limit Reached' : 'Something went wrong'}
            </h2>
            {this.state.isQuotaError ? (
              <div className="space-y-3 mb-6 text-sm text-slate-600 leading-relaxed">
                <p>
                  This Firebase free-tier database reached its daily read quota. The free daily
                  limit resets at midnight Pacific time.
                </p>
                <div className="flex flex-col gap-2 pt-1">
                  <a
                    href={FIRESTORE_QUOTA_UPGRADE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-50 text-emerald-800 font-semibold text-xs hover:bg-emerald-100 transition-colors"
                  >
                    <span>Manage Database / Upgrade in Firebase Console</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={FIRESTORE_PRICING_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 underline"
                  >
                    <span>View Firestore Enterprise Spark plan limits</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600 leading-relaxed mb-6 break-words">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload JN CONNECT
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
