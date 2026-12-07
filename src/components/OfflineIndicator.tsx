import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 left-4 z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-medium shadow-lg border border-slate-700/80"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>You are offline · Cached screens stay available</span>
    </div>
  );
}
