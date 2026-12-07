import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'button';
  className?: string;
}

export function PWAInstallButton({
  variant = 'button',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isEmbedded, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const currentUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://jnconnect.app/';

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && !isIOS) {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard may be restricted in some embedded contexts
    }
  };

  return (
    <>
      {variant === 'compact' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          aria-label="Install JN CONNECT app"
          title="Install JN CONNECT app"
          className={`min-h-[36px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      )}

      {variant === 'button' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          className={`w-full min-h-[46px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${className}`}
        >
          <Download className="w-4 h-4" />
          <span>{isInstallable ? 'Install JN CONNECT App' : 'Download / Install App'}</span>
        </button>
      )}

      {variant === 'card' && (
        <div
          className={`rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center justify-between gap-3 ${className}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">Install JN CONNECT App</p>
              <p className="text-xs text-slate-600 truncate">
                {isInstallable
                  ? 'Add directly to your phone home screen'
                  : isIOS
                    ? 'Install on iPhone via Safari Share menu'
                    : 'Install on Android Chrome or desktop'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAction()}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        </div>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install JN CONNECT App"
        >
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="JN CONNECT icon"
                  className="w-11 h-11 rounded-2xl border border-slate-200 shrink-0"
                />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Install JN CONNECT
                  </h2>
                  <p className="text-xs text-slate-500">
                    Full-screen mobile app · No App Store required
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install instructions"
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isEmbedded && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                You are viewing inside an embedded frame. Open the app directly in{' '}
                <span className="font-semibold">{isIOS ? 'Safari' : 'Chrome'}</span> first so your
                phone can show the native <span className="font-semibold">Install app</span> option.
              </div>
            )}

            {isIOS ? (
              <div className="space-y-2.5 text-xs text-slate-700 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
                <p className="font-bold text-slate-900 text-sm">iPhone / iPad (Safari)</p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>Open this page in Safari (not inside WhatsApp or another app).</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    Tap the <Share className="w-3.5 h-3.5 text-emerald-700 inline" />{' '}
                    <strong>Share</strong> button at the bottom of Safari.
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Scroll down, tap <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-700 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
                <p className="font-bold text-slate-900 text-sm">
                  {isAndroid ? 'Android Phone (Google Chrome)' : 'Chrome / Edge Browser'}
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Make sure this page is open in <strong>Google Chrome</strong> (not an in-app
                    browser).
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap the <strong>⋮ menu</strong> at the top-right corner of Chrome.
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and
                    confirm <strong>Install</strong>.
                  </span>
                </p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>App Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy App Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="min-h-[42px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
