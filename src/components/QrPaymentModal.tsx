import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  Copy,
  Crown,
  Download,
  QrCode,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import type { PublicProfile } from '../types';

export interface ParsedQrPayPayload {
  uid?: string;
  handle?: string;
  accountNumber?: string;
  name?: string;
}

export function parseJnQrPayload(raw: string): ParsedQrPayPayload | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    if (text.startsWith('jnconnect://pay')) {
      const url = new URL(text);
      return {
        uid: url.searchParams.get('uid') || undefined,
        handle: url.searchParams.get('handle') || undefined,
        accountNumber: url.searchParams.get('acct') || undefined,
        name: url.searchParams.get('name') || undefined,
      };
    }
    const asJson = JSON.parse(text) as Record<string, unknown>;
    if (asJson && (asJson.handle || asJson.uid || asJson.accountNumber)) {
      return {
        uid: typeof asJson.uid === 'string' ? asJson.uid : undefined,
        handle: typeof asJson.handle === 'string' ? asJson.handle : undefined,
        accountNumber: typeof asJson.accountNumber === 'string' ? asJson.accountNumber : undefined,
        name: typeof asJson.name === 'string' ? asJson.name : undefined,
      };
    }
  } catch {
    if (/^[a-z0-9_]{3,24}$/i.test(text.replace(/^@/, ''))) {
      return { handle: text.replace(/^@/, '').toLowerCase() };
    }
    if (/^\d{10}$/.test(text)) {
      return { accountNumber: text };
    }
  }
  return null;
}

interface QrPaymentModalProps {
  open: boolean;
  initialMode?: 'show' | 'scan';
  profile: PublicProfile;
  isPro: boolean;
  onClose: () => void;
  onScanResult?: (payload: ParsedQrPayPayload) => void;
  onOpenPro?: () => void;
}

export function QrPaymentModal({
  open,
  initialMode = 'show',
  profile,
  isPro,
  onClose,
  onScanResult,
  onOpenPro,
}: QrPaymentModalProps) {
  const [mode, setMode] = useState<'show' | 'scan'>(initialMode);
  const [cardTheme, setCardTheme] = useState<'classic' | 'pro'>(isPro ? 'pro' : 'classic');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pasteValue, setPasteValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const payPayload = `jnconnect://pay?uid=${encodeURIComponent(profile.uid)}&handle=${encodeURIComponent(
    profile.handle
  )}&acct=${encodeURIComponent(profile.accountNumber || '')}&name=${encodeURIComponent(
    profile.displayName
  )}`;

  useEffect(() => {
    setMode(initialMode);
    setScanError(null);
  }, [initialMode, open]);

  useEffect(() => {
    if (!open || mode !== 'show') return;
    const dark = cardTheme === 'pro' && isPro ? '#064e3b' : '#0f172a';
    void QRCode.toDataURL(payPayload, {
      width: 320,
      margin: 2,
      color: { dark, light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [open, mode, payPayload, cardTheme, isPro]);

  useEffect(() => {
    if (!open || mode !== 'scan') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: number | null = null;

    const startScanner = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setScanError('Camera unavailable here. Upload a QR screenshot or paste the pay link below.');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        timer = window.setInterval(() => {
          if (cancelled || !videoRef.current || !ctx || videoRef.current.readyState < 2) return;
          canvas.width = videoRef.current.videoWidth;
          canvas.height = videoRef.current.videoHeight;
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(img.data, img.width, img.height);
          if (decoded?.data) {
            const parsed = parseJnQrPayload(decoded.data);
            if (parsed) {
              onScanResult?.(parsed);
              onClose();
            }
          }
        }, 350);
      } catch {
        setScanError('Allow camera access to scan, or upload a QR image below.');
      }
    };

    void startScanner();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, mode, onScanResult, onClose]);

  if (!open) return null;

  const handleCopy = () => {
    void navigator.clipboard?.writeText(payPayload);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `jn-connect-qr-${profile.handle}.png`;
    a.click();
  };

  const handleShare = async () => {
    if (navigator.share) {
      await navigator
        .share({
          title: `Pay ${profile.displayName} on JN CONNECT`,
          text: `Send Naira to @${profile.handle} (${profile.accountNumber || ''})`,
          url: window.location.origin,
        })
        .catch(() => undefined);
    } else {
      handleCopy();
    }
  };

  const handleFileUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (!decoded?.data) {
          setScanError('No valid QR code found in that image.');
          return;
        }
        const parsed = parseJnQrPayload(decoded.data);
        if (!parsed) {
          setScanError('This QR code is not a valid JN CONNECT payment code.');
          return;
        }
        onScanResult?.(parsed);
        onClose();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-600" />
            <h2 className="font-display font-bold text-base text-slate-900">QR Payment Card</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR payment modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setMode('show')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              mode === 'show' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            My QR Card
          </button>
          <button
            type="button"
            onClick={() => setMode('scan')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              mode === 'scan' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Scan to Pay
          </button>
        </div>

        {mode === 'show' ? (
          <div className="p-5 space-y-4">
            <div
              className={`rounded-2xl p-5 text-center transition-all ${
                cardTheme === 'pro' && isPro
                  ? 'bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 text-white shadow-lg'
                  : 'bg-slate-50 border border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 mb-1">
                <span className="font-display font-extrabold text-sm tracking-tight">
                  {profile.displayName}
                </span>
                {cardTheme === 'pro' && isPro && <Crown className="w-4 h-4 text-amber-400" />}
              </div>
              <p
                className={`text-xs mb-3 ${
                  cardTheme === 'pro' && isPro ? 'text-emerald-200' : 'text-slate-500'
                }`}
              >
                @{profile.handle} {profile.accountNumber ? `· ${profile.accountNumber}` : ''}
              </p>

              <div className="bg-white rounded-2xl p-3 inline-block shadow-sm">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="JN CONNECT payment QR" className="w-48 h-48 mx-auto" />
                ) : (
                  <div className="w-48 h-48 bg-slate-100 rounded-xl animate-pulse" />
                )}
              </div>

              <p
                className={`text-[11px] mt-3 font-medium ${
                  cardTheme === 'pro' && isPro ? 'text-emerald-100/80' : 'text-slate-500'
                }`}
              >
                Scan with JN CONNECT to send Naira instantly
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setCardTheme('classic')}
                className={`flex-1 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                  cardTheme === 'classic'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Classic
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isPro) setCardTheme('pro');
                  else onOpenPro?.();
                }}
                className={`flex-1 py-1.5 rounded-lg font-semibold border flex items-center justify-center gap-1 cursor-pointer ${
                  cardTheme === 'pro' && isPro
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>{isPro ? 'Pro Branded' : 'Unlock Pro Card'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Save PNG</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 flex flex-col items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white flex flex-col items-center gap-1 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-square flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-8 border-2 border-emerald-400/80 rounded-2xl pointer-events-none" />
              <Camera className="w-6 h-6 text-white/40 absolute pointer-events-none" />
            </div>

            {scanError && <p className="text-xs text-rose-600 text-center">{scanError}</p>}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload QR Image</span>
            </button>

            <div className="flex gap-2">
              <input
                type="text"
                value={pasteValue}
                onChange={(e) => setPasteValue(e.target.value)}
                placeholder="Paste jnconnect://pay?... or @handle"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => {
                  const parsed = parseJnQrPayload(pasteValue);
                  if (!parsed) {
                    setScanError('Enter a valid @handle, 10-digit account, or QR pay link.');
                    return;
                  }
                  onScanResult?.(parsed);
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Use
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
