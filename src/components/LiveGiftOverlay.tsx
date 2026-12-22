import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  Coins,
  Crown,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CoinRechargePack,
  LiveCoinRechargeRecord,
  LiveCoinWallet,
  LiveGiftItem,
  LiveGiftLeaderboard,
  LiveGiftPayoutRecord,
  LiveStreamGiftSummary,
  SentLiveGiftEvent,
} from '../types';
import { Avatar } from './Avatar';

export interface ActiveGiftBanner {
  id: string;
  event: SentLiveGiftEvent;
}

export interface ActiveGiftBurst {
  id: string;
  emoji: string;
  leftPct: number;
  delayMs: number;
}

interface LiveGiftStageOverlayProps {
  banners: ActiveGiftBanner[];
  bursts: ActiveGiftBurst[];
}

export function LiveGiftStageOverlay({ banners, bursts }: LiveGiftStageOverlayProps) {
  if (banners.length === 0 && bursts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
      {/* Animated gift banners */}
      <div className="absolute left-3 top-14 sm:top-16 flex flex-col gap-2 max-w-[82%] sm:max-w-xs">
        {banners.map(({ id, event }) => {
          const isLuxury = event.giftTier === 'luxury';
          const isPremium = event.giftTier === 'premium';
          return (
            <div
              key={id}
              className={`animate-jn-gift-banner flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-2xl border backdrop-blur-md shadow-xl ${
                isLuxury
                  ? 'bg-gradient-to-r from-amber-500/95 via-rose-600/95 to-fuchsia-600/95 border-amber-200/70 text-white'
                  : isPremium
                  ? 'bg-gradient-to-r from-sky-600/95 via-indigo-600/95 to-emerald-600/95 border-sky-200/60 text-white'
                  : 'bg-slate-950/82 border-white/20 text-white'
              }`}
            >
              <Avatar src={event.senderAvatar} name={event.senderName} size="xs" />
              <div className="min-w-0 leading-tight">
                <p className="text-[11px] font-bold truncate">{event.senderName}</p>
                <p className="text-[10px] text-white/90 truncate font-mono-num">
                  sent {event.giftName} · {event.coinsTotal.toLocaleString()} coins
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0 pl-1">
                <span className="text-2xl leading-none drop-shadow">{event.giftEmoji}</span>
                {event.quantity > 1 && (
                  <span className="font-mono-num text-sm font-extrabold text-amber-200">
                    ×{event.quantity}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Rising gift emoji burst */}
      {bursts.map((b) => (
        <span
          key={b.id}
          className="animate-jn-gift-rise absolute bottom-20 text-3xl sm:text-4xl drop-shadow-lg select-none"
          style={{
            left: `${b.leftPct}%`,
            animationDelay: `${b.delayMs}ms`,
          }}
        >
          {b.emoji}
        </span>
      ))}
    </div>
  );
}

interface LiveGiftDrawerProps {
  open: boolean;
  hostName: string;
  gifts: LiveGiftItem[];
  wallet: LiveCoinWallet;
  coinValueNgn: number;
  creatorSharePercent: number;
  summary: LiveStreamGiftSummary | null;
  sending: boolean;
  onClose: () => void;
  onOpenRecharge: () => void;
  onSendGift: (gift: LiveGiftItem, quantity: number) => Promise<void>;
  onOpenDirectTip?: () => void;
}

const QUANTITIES = [1, 3, 5, 10];

export function LiveGiftDrawer({
  open,
  hostName,
  gifts,
  wallet,
  coinValueNgn,
  creatorSharePercent,
  summary,
  sending,
  onClose,
  onOpenRecharge,
  onSendGift,
  onOpenDirectTip,
}: LiveGiftDrawerProps) {
  const [tab, setTab] = useState<'gifts' | 'top'>('gifts');
  const [selectedGiftId, setSelectedGiftId] = useState<string>(gifts[0]?.id || 'rose');
  const [quantity, setQuantity] = useState(1);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const selectedGift = gifts.find((g) => g.id === selectedGiftId) || gifts[0];
  const totalCoins = selectedGift ? selectedGift.coins * quantity : 0;
  const totalNgn = totalCoins * coinValueNgn;
  const hasEnough = wallet.coins >= totalCoins;

  const handleConfirmSend = async () => {
    if (!selectedGift || sending) return;
    setLocalError(null);
    if (!hasEnough) {
      onOpenRecharge();
      return;
    }
    try {
      await onSendGift(selectedGift, quantity);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send gift.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Send a Live Gift"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-jn-gift-sheet-up w-full sm:max-w-md bg-slate-950 text-white rounded-t-3xl sm:rounded-3xl border border-white/15 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
              <Gift className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-extrabold truncate">
                Send Gift to {hostName}
              </h2>
              <p className="text-[11px] text-slate-400">
                Creators receive {creatorSharePercent}% of every gift
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gift drawer"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Balance + Recharge Bar */}
        <div className="px-4 py-2.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Coins className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-mono-num text-sm font-extrabold text-amber-300">
              {wallet.coins.toLocaleString()} coins
            </span>
            <span className="text-[11px] text-slate-400 font-mono-num">
              (₦{(wallet.coins * coinValueNgn).toLocaleString('en-NG')})
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenRecharge}
            className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Recharge</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('gifts')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === 'gifts'
                ? 'bg-emerald-600 text-white'
                : 'bg-white/10 text-slate-300 hover:bg-white/15'
            }`}
          >
            Gifts ({gifts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('top')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'top'
                ? 'bg-emerald-600 text-white'
                : 'bg-white/10 text-slate-300 hover:bg-white/15'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Top Supporters</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {tab === 'gifts' ? (
            <>
              <div className="grid grid-cols-4 gap-2">
                {gifts.map((gift) => {
                  const active = selectedGift?.id === gift.id;
                  const ringClass =
                    gift.tier === 'luxury'
                      ? 'border-amber-400 bg-amber-400/15'
                      : gift.tier === 'premium'
                      ? 'border-sky-400 bg-sky-400/15'
                      : 'border-emerald-400 bg-emerald-400/15';
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      onClick={() => {
                        setSelectedGiftId(gift.id);
                        setLocalError(null);
                      }}
                      className={`min-h-[92px] px-1.5 py-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                        active
                          ? `${ringClass} scale-[1.03] shadow-lg`
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="text-3xl leading-none">{gift.emoji}</span>
                      <span className="text-[11px] font-bold text-white truncate max-w-full">
                        {gift.name}
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold text-amber-300">
                        {gift.coins.toLocaleString()}c
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Quantity picker */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs text-slate-400 font-semibold">Quantity</span>
                <div className="flex items-center gap-1.5">
                  {QUANTITIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuantity(q)}
                      className={`min-h-[34px] min-w-[44px] px-2.5 rounded-xl text-xs font-mono-num font-bold cursor-pointer transition-colors ${
                        quantity === q
                          ? 'bg-white text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>

              {localError && (
                <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
                  {localError}
                </p>
              )}

              {/* Primary CTA */}
              {selectedGift && (
                <button
                  type="button"
                  onClick={() => void handleConfirmSend()}
                  disabled={sending}
                  className={`w-full min-h-[48px] px-4 rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                    hasEnough
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                  }`}
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : hasEnough ? (
                    <Gift className="w-4 h-4" />
                  ) : (
                    <Coins className="w-4 h-4" />
                  )}
                  <span>
                    {sending
                      ? 'Sending gift...'
                      : hasEnough
                      ? `Send ${quantity > 1 ? `${quantity}× ` : ''}${selectedGift.emoji} ${selectedGift.name} (${totalCoins.toLocaleString()} coins · ₦${totalNgn.toLocaleString('en-NG')})`
                      : `Recharge to Send (${(totalCoins - wallet.coins).toLocaleString()} more coins)`}
                  </span>
                </button>
              )}

              {onOpenDirectTip && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDirectTip();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Or send cash directly from JN Wallet</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {summary && summary.totalCoins > 0 && (
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Room total gifts</span>
                  <span className="font-mono-num font-bold text-amber-300">
                    {summary.totalCoins.toLocaleString()} coins (₦{summary.totalNgn.toLocaleString('en-NG')})
                  </span>
                </div>
              )}
              {!summary || summary.topGifters.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  <Crown className="w-7 h-7 text-amber-400/60 mx-auto mb-2" />
                  No gifts in this room yet. Be the first supporter!
                </div>
              ) : (
                summary.topGifters.map((g, idx) => (
                  <div
                    key={g.uid}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/[0.05] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 text-center font-mono-num text-xs font-extrabold shrink-0 ${
                          idx === 0
                            ? 'text-amber-400'
                            : idx === 1
                            ? 'text-slate-300'
                            : idx === 2
                            ? 'text-orange-400'
                            : 'text-slate-500'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <Avatar src={g.avatar} name={g.name} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{g.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          @{g.handle} · {g.giftsCount} gift{g.giftsCount === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-extrabold text-amber-300 shrink-0">
                      {g.coins.toLocaleString()}c
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export type CoinModalTab = 'recharge' | 'cashout' | 'leaderboard';

interface CoinRechargeModalProps {
  open: boolean;
  initialTab?: CoinModalTab;
  packs: CoinRechargePack[];
  wallet: LiveCoinWallet;
  recharges: LiveCoinRechargeRecord[];
  payouts?: LiveGiftPayoutRecord[];
  minBankPayoutNgn?: number;
  coinValueNgn: number;
  creatorSharePercent: number;
  paymentMode: 'live' | 'test' | 'unconfigured';
  recharging: boolean;
  converting?: boolean;
  withdrawing?: boolean;
  error: string | null;
  info: string | null;
  onClose: () => void;
  onSelectPack: (packId: string) => Promise<void>;
  onVerifyRef: (reference: string) => Promise<boolean>;
  onRefresh: () => void;
  onConvertEarnings?: (amountNgn: number) => Promise<boolean>;
  onWithdrawEarnings?: (input: {
    amountNgn: number;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  }) => Promise<boolean>;
  onFetchBanks?: () => Promise<Array<{ name: string; code: string }>>;
  onResolveBank?: (
    accountNumber: string,
    bankCode: string
  ) => Promise<{ ok: boolean; accountName?: string; error?: string }>;
  onFetchLeaderboard?: (range: 'week' | 'all') => Promise<LiveGiftLeaderboard | null>;
  onOpenWallet?: () => void;
}

export function CoinRechargeModal({
  open,
  initialTab = 'recharge',
  packs,
  wallet,
  recharges,
  payouts = [],
  minBankPayoutNgn = 500,
  coinValueNgn,
  creatorSharePercent,
  paymentMode,
  recharging,
  converting = false,
  withdrawing = false,
  error,
  info,
  onClose,
  onSelectPack,
  onVerifyRef,
  onRefresh,
  onConvertEarnings,
  onWithdrawEarnings,
  onFetchBanks,
  onResolveBank,
  onFetchLeaderboard,
  onOpenWallet,
}: CoinRechargeModalProps) {
  const [activeTab, setActiveTab] = useState<CoinModalTab>(initialTab);
  const [manualRef, setManualRef] = useState('');

  // Cash out state
  const [convertAmount, setConvertAmount] = useState('');
  const [banks, setBanks] = useState<Array<{ name: string; code: string }>>([]);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [resolvingBank, setResolvingBank] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  // Leaderboard state
  const [lbRange, setLbRange] = useState<'week' | 'all'>('week');
  const [lbTab, setLbTab] = useState<'creators' | 'gifters'>('creators');
  const [leaderboard, setLeaderboard] = useState<LiveGiftLeaderboard | null>(null);
  const [lbLoading, setLbLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setLocalError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || activeTab !== 'cashout' || banks.length > 0 || !onFetchBanks) return;
    void onFetchBanks().then((list) => {
      if (list.length > 0) {
        setBanks(list);
        setBankCode((prev) => prev || list[0].code);
      }
    });
  }, [open, activeTab, banks.length, onFetchBanks]);

  useEffect(() => {
    if (!open || activeTab !== 'leaderboard' || !onFetchLeaderboard) return;
    let cancelled = false;
    setLbLoading(true);
    void onFetchLeaderboard(lbRange).then((res) => {
      if (!cancelled) {
        setLeaderboard(res);
        setLbLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeTab, lbRange, onFetchLeaderboard]);

  if (!open) return null;

  const busyAny = recharging || converting || withdrawing;
  const maxEarnableInt = Math.floor(Math.max(0, wallet.earnedNgn));
  const selectedBank = banks.find((b) => b.code === bankCode);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onVerifyRef(manualRef);
    if (ok) setManualRef('');
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConvertEarnings) return;
    setLocalError(null);
    const amt = Math.floor(Number(convertAmount));
    if (!Number.isFinite(amt) || amt < coinValueNgn) {
      setLocalError(`Enter at least ₦${coinValueNgn} to convert into coins.`);
      return;
    }
    if (amt > maxEarnableInt) {
      setLocalError(`Amount exceeds your ₦${maxEarnableInt.toLocaleString('en-NG')} gift earnings.`);
      return;
    }
    const ok = await onConvertEarnings(amt);
    if (ok) setConvertAmount('');
  };

  const handleResolveAccount = async () => {
    if (!onResolveBank) return;
    const digits = accountNumber.replace(/\D/g, '');
    if (digits.length !== 10 || !bankCode) {
      setLocalError('Select a bank and enter a 10-digit account number first.');
      return;
    }
    setLocalError(null);
    setResolvedName('');
    setResolvingBank(true);
    const res = await onResolveBank(digits, bankCode);
    setResolvingBank(false);
    if (res.ok && res.accountName) {
      setResolvedName(res.accountName);
    } else {
      setLocalError(res.error || 'Could not verify bank account name.');
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onWithdrawEarnings) return;
    setLocalError(null);
    const digits = accountNumber.replace(/\D/g, '');
    const amt = Math.floor(Number(withdrawAmount));
    if (!Number.isFinite(amt) || amt < minBankPayoutNgn) {
      setLocalError(`Minimum bank withdrawal is ₦${minBankPayoutNgn.toLocaleString('en-NG')}.`);
      return;
    }
    if (amt > maxEarnableInt) {
      setLocalError(`Amount exceeds your ₦${maxEarnableInt.toLocaleString('en-NG')} gift earnings.`);
      return;
    }
    if (!bankCode || digits.length !== 10 || !resolvedName) {
      setLocalError('Verify your bank account name before withdrawing.');
      return;
    }
    const ok = await onWithdrawEarnings({
      amountNgn: amt,
      bankCode,
      bankName: selectedBank?.name || 'Nigerian Bank',
      accountNumber: digits,
      accountName: resolvedName,
    });
    if (ok) setWithdrawAmount('');
  };

  const activeError = localError || error;
  const lbList =
    lbTab === 'creators' ? leaderboard?.topCreators || [] : leaderboard?.topGifters || [];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !busyAny && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Live Coins, Cash Out and Leaderboard"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-jn-gift-sheet-up w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              {activeTab === 'leaderboard' ? (
                <Trophy className="w-5 h-5" />
              ) : activeTab === 'cashout' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <Coins className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-extrabold text-slate-900">
                {activeTab === 'leaderboard'
                  ? 'Live Gift Leaderboard'
                  : activeTab === 'cashout'
                  ? 'Cash Out Gift Earnings'
                  : 'Recharge Live Coins'}
              </h2>
              <p className="text-xs text-slate-500 font-mono-num">
                1 coin = ₦{coinValueNgn} · Creators earn {creatorSharePercent}%
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !busyAny && onClose()}
            aria-label="Close live coins modal"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 pb-2 bg-slate-50/70 border-b border-slate-100 grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'recharge', label: 'Recharge', icon: Coins },
              { id: 'cashout', label: 'Cash Out', icon: ArrowLeftRight },
              { id: 'leaderboard', label: 'Leaders', icon: Trophy },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setLocalError(null);
                }}
                className={`min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Balances Summary (always visible on Recharge & Cash Out) */}
          {activeTab !== 'leaderboard' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-slate-950 text-white p-3.5">
                <p className="text-[11px] text-slate-400">Available Coins</p>
                <p className="font-mono-num text-xl font-extrabold text-amber-400 mt-0.5">
                  {wallet.coins.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                  Value: ₦{(wallet.coins * coinValueNgn).toLocaleString('en-NG')}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3.5">
                <p className="text-[11px] text-emerald-800">Creator Gift Earnings</p>
                <p className="font-mono-num text-xl font-extrabold text-emerald-900 mt-0.5">
                  ₦{wallet.earnedNgn.toLocaleString('en-NG')}
                </p>
                <p className="text-[11px] text-emerald-700 font-mono-num mt-0.5">
                  {wallet.earnedCoins.toLocaleString()}c ({creatorSharePercent}% share)
                </p>
              </div>
            </div>
          )}

          {activeError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {activeError}
            </div>
          )}
          {info && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
              {info}
            </div>
          )}

          {activeTab === 'recharge' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Choose a Coin Pack
                  </h3>
                  <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Paystack {paymentMode === 'live' ? 'Live' : paymentMode === 'test' ? 'Test' : 'Setup'}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {packs.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={busyAny}
                      onClick={() => void onSelectPack(pack.id)}
                      className="min-h-[96px] p-3 rounded-2xl border border-slate-200 hover:border-amber-500 hover:bg-amber-50/40 transition-all text-left flex flex-col justify-between cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-base font-extrabold text-slate-900 font-mono-num">
                          {pack.totalCoins.toLocaleString()}
                        </span>
                        <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                      </div>
                      {pack.badge ? (
                        <span className="text-[10px] font-bold text-emerald-700">{pack.badge}</span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Live coins</span>
                      )}
                      <span className="font-mono-num text-xs font-bold text-slate-800 pt-1 border-t border-slate-100">
                        ₦{pack.priceNgn.toLocaleString('en-NG')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleVerifySubmit} className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="coin-ref-input" className="text-xs font-bold text-slate-800">
                    Already paid? Verify Reference
                  </label>
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="coin-ref-input"
                    type="text"
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    placeholder="Paste JNC_... reference"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={busyAny || !manualRef.trim()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {recharging && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Verify</span>
                  </button>
                </div>
              </form>

              {recharges.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-slate-700">Recent Recharges</h3>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {recharges.slice(0, 4).map((r) => (
                      <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 font-mono-num">
                            +{r.coins.toLocaleString()} coins
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{r.reference}</p>
                        </div>
                        <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                          ₦{r.amountNgn.toLocaleString('en-NG')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'cashout' && (
            <div className="space-y-4">
              {/* Instant Swap Earnings -> Coins */}
              <form onSubmit={handleConvertSubmit} className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <ArrowLeftRight className="w-4 h-4 text-amber-700" />
                    <h3 className="text-xs font-extrabold text-slate-900">Convert Earnings to Coins</h3>
                  </div>
                  <span className="text-[10px] font-bold text-amber-800">Instant · Zero Fee</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Swap earned Naira directly into Live Coins (₦{coinValueNgn} = 1 coin) to send gifts to other creators.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={coinValueNgn}
                    step={coinValueNgn}
                    value={convertAmount}
                    onChange={(e) => setConvertAmount(e.target.value)}
                    placeholder={`Amount in ₦ (min ${coinValueNgn})`}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-amber-200 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setConvertAmount(String(Math.floor(maxEarnableInt / coinValueNgn) * coinValueNgn))}
                    className="min-h-[40px] px-2.5 rounded-xl bg-white border border-amber-300 text-[11px] font-bold text-amber-800 cursor-pointer"
                  >
                    Max
                  </button>
                  <button
                    type="submit"
                    disabled={busyAny || maxEarnableInt < coinValueNgn || !onConvertEarnings}
                    className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {converting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Swap</span>
                  </button>
                </div>
              </form>

              {/* Real Bank Withdrawal */}
              <form onSubmit={handleWithdrawSubmit} className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-emerald-700" />
                    <h3 className="text-xs font-extrabold text-slate-900">Withdraw to Nigerian Bank</h3>
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-700 font-mono-num">
                    Min ₦{minBankPayoutNgn.toLocaleString('en-NG')}
                  </span>
                </div>

                <div className="space-y-2">
                  <select
                    value={bankCode}
                    onChange={(e) => {
                      setBankCode(e.target.value);
                      setResolvedName('');
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                  >
                    {banks.length === 0 && <option value="">Loading Nigerian banks...</option>}
                    {banks.map((b) => (
                      <option key={`${b.code}-${b.name}`} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      value={accountNumber}
                      onChange={(e) => {
                        setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                        setResolvedName('');
                      }}
                      placeholder="10-digit NUBAN account number"
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono-num text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={resolvingBank || accountNumber.length !== 10 || !bankCode}
                      onClick={() => void handleResolveAccount()}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {resolvingBank && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Check</span>
                    </button>
                  </div>

                  {resolvedName && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span className="truncate">{resolvedName}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={minBankPayoutNgn}
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      placeholder={`Amount in ₦ (min ${minBankPayoutNgn})`}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono-num text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setWithdrawAmount(String(maxEarnableInt))}
                      className="min-h-[40px] px-2.5 rounded-xl bg-white border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      Max
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAny || !resolvedName || maxEarnableInt < minBankPayoutNgn || !onWithdrawEarnings}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {withdrawing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                    <span>{withdrawing ? 'Sending payout...' : 'Withdraw to Bank Account'}</span>
                  </button>
                </div>
              </form>

              {/* Payout History */}
              {payouts.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-slate-700">Recent Cash-Outs</h3>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {payouts.slice(0, 5).map((p) => (
                      <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {p.kind === 'coin_swap'
                              ? `Swapped to +${p.coinsCredited.toLocaleString()} coins`
                              : `${p.bankName} · ${p.accountNumber.slice(-4)}`}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {p.reference} ·{' '}
                            <span
                              className={
                                p.status === 'completed'
                                  ? 'text-emerald-700 font-semibold'
                                  : p.status === 'failed'
                                  ? 'text-rose-600 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {p.status}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono-num font-bold text-slate-900 shrink-0">
                          ₦{p.amountNgn.toLocaleString('en-NG')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'leaderboard' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLbTab('creators')}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      lbTab === 'creators'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Top Creators
                  </button>
                  <button
                    type="button"
                    onClick={() => setLbTab('gifters')}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      lbTab === 'gifters'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Top Gifters
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setLbRange('week')}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      lbRange === 'week' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    This Week
                  </button>
                  <button
                    type="button"
                    onClick={() => setLbRange('all')}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      lbRange === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    All Time
                  </button>
                </div>
              </div>

              {lbLoading ? (
                <div className="py-10 flex items-center justify-center text-slate-500 gap-2 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading leaderboard...</span>
                </div>
              ) : lbList.length === 0 ? (
                <div className="py-10 text-center space-y-1.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <Trophy className="w-7 h-7 text-amber-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">No gifts recorded for this period yet.</p>
                  <p className="text-[11px] text-slate-500">Go live or send a gift to take the #1 spot!</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  {lbList.map((entry, idx) => (
                    <div key={`${lbTab}-${entry.uid}`} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 text-center font-mono-num text-xs font-extrabold shrink-0 ${
                            idx === 0
                              ? 'text-amber-500'
                              : idx === 1
                              ? 'text-slate-500'
                              : idx === 2
                              ? 'text-orange-500'
                              : 'text-slate-400'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <Avatar src={entry.avatar} name={entry.name} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{entry.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {entry.handle ? `@${entry.handle} · ` : ''}
                            {entry.giftsCount.toLocaleString()} gift{entry.giftsCount === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-xs font-extrabold text-amber-600">
                          {entry.coins.toLocaleString()}c
                        </p>
                        <p className="font-mono-num text-[10px] text-emerald-700 font-semibold">
                          ₦{Math.round(entry.amountNgn).toLocaleString('en-NG')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {onOpenWallet && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWallet();
              }}
              className="w-full min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>Open Full JN Naira Wallet</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
