import React, { useEffect, useState } from 'react';
import { Banknote, Coins, Fingerprint, Loader2, Sparkles, X } from 'lucide-react';
import type { Post, PublicProfile } from '../types';
import { Avatar } from './Avatar';

const SPRAY_PRESETS = [100, 200, 500, 1000, 5000];

interface NairaSprayModalProps {
  open: boolean;
  post: Post | null;
  creatorProfile: PublicProfile | null;
  coinBalance: number;
  coinValueNgn: number;
  pinSet: boolean;
  hasBiometric: boolean;
  onVerifyBiometric?: () => Promise<string | null>;
  onClose: () => void;
  onSpray: (input: {
    post: Post;
    creatorProfile: PublicProfile;
    amountNgn: number;
    source: 'wallet' | 'coins';
    pin?: string;
    biometricToken?: string;
    note?: string;
  }) => Promise<void>;
}

export function NairaSprayModal({
  open,
  post,
  creatorProfile,
  coinBalance,
  coinValueNgn,
  pinSet,
  hasBiometric,
  onVerifyBiometric,
  onClose,
  onSpray,
}: NairaSprayModalProps) {
  const [source, setSource] = useState<'coins' | 'wallet'>('coins');
  const [amountNgn, setAmountNgn] = useState<number>(200);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSource(coinBalance >= Math.ceil(100 / Math.max(1, coinValueNgn)) ? 'coins' : 'wallet');
      setAmountNgn(200);
      setCustomAmount('');
      setNote('');
      setPin('');
      setError(null);
    }
  }, [open, coinBalance, coinValueNgn]);

  if (!open || !post || !creatorProfile) return null;

  const effectiveAmount = customAmount.trim()
    ? Math.floor(Number(customAmount.replace(/[^0-9]/g, '')))
    : amountNgn;
  const safeCoinValue = Math.max(1, coinValueNgn || 10);
  const coinsRequired = Math.max(1, Math.ceil(Math.max(100, effectiveAmount || 0) / safeCoinValue));

  const submitSpray = async (biometricToken?: string) => {
    setError(null);
    if (!Number.isFinite(effectiveAmount) || effectiveAmount < 100) {
      setError('Minimum spray amount is ₦100.');
      return;
    }
    if (effectiveAmount > 100000) {
      setError('Maximum single spray is ₦100,000.');
      return;
    }
    if (source === 'coins' && coinBalance < coinsRequired) {
      setError(`You need ${coinsRequired} Live Coins (you have ${coinBalance}). Switch to JN Wallet or recharge coins.`);
      return;
    }
    if (source === 'wallet' && !biometricToken && pinSet && pin.trim().length !== 4) {
      setError('Enter your 4-digit Wallet PIN or tap Biometric.');
      return;
    }

    setBusy(true);
    try {
      await onSpray({
        post,
        creatorProfile,
        amountNgn: effectiveAmount,
        source,
        pin: source === 'wallet' && !biometricToken ? pin.trim() : undefined,
        biometricToken,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spray failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricSpray = async () => {
    if (!onVerifyBiometric) return;
    setError(null);
    const token = await onVerifyBiometric();
    if (!token) {
      setError('Biometric verification cancelled.');
      return;
    }
    await submitSpray(token);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={creatorProfile.avatarUrl} name={creatorProfile.displayName} size="sm" />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Spray Naira</span>
              </p>
              <p className="text-xs text-slate-300 truncate">
                Celebrate @{creatorProfile.handle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spray dialog"
            className="min-h-[40px] min-w-[40px] rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitSpray();
          }}
          className="p-5 space-y-4"
        >
          {/* Source Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setSource('coins');
                setError(null);
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                source === 'coins'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Coins className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Coins ({coinBalance})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSource('wallet');
                setError(null);
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                source === 'wallet'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>JN Wallet</span>
            </button>
          </div>

          {/* Preset Amounts */}
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">Choose spray amount</p>
            <div className="grid grid-cols-5 gap-1.5">
              {SPRAY_PRESETS.map((amt) => {
                const selected = !customAmount.trim() && amountNgn === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setAmountNgn(amt);
                      setCustomAmount('');
                    }}
                    className={`min-h-[44px] rounded-xl text-xs font-bold font-mono-num border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400'
                    }`}
                  >
                    ₦{amt >= 1000 ? `${amt / 1000}k` : amt}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="Or enter custom amount (min ₦100)"
              className="mt-2.5 w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {source === 'coins' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>Live Coins required</span>
              <span className="font-bold font-mono-num">
                {coinsRequired} coins (≈ ₦{(coinsRequired * safeCoinValue).toLocaleString()})
              </span>
            </div>
          )}

          {/* Hype Note */}
          <input
            type="text"
            maxLength={80}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional hype message (e.g. Too sweet!)"
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
          />

          {/* Wallet PIN */}
          {source === 'wallet' && pinSet && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                4-digit Wallet PIN
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base tracking-[0.4em] font-mono-num text-center text-slate-900 focus:outline-none focus:border-emerald-600"
                />
                {hasBiometric && onVerifyBiometric && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBiometricSpray()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Fingerprint className="w-4 h-4" />
                    <span>Unlock</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span className="font-mono-num">
              {busy
                ? 'Spraying...'
                : `Spray ₦${Number.isFinite(effectiveAmount) && effectiveAmount > 0 ? effectiveAmount.toLocaleString() : 0}`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
