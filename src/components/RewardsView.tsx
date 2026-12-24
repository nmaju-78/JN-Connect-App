import React, { useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Flame,
  Gift,
  Loader2,
  Lock,
  Share2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { UserRewardsProfile } from '../types';

const ALL_BADGES: Array<{ id: string; title: string; subtitle: string }> = [
  { id: 'early_supporter', title: 'Early Connector', subtitle: 'Joined JN Connect rewards' },
  { id: 'streak_3', title: '3-Day Spark', subtitle: 'Checked in 3 days straight' },
  { id: 'streak_7', title: 'Week Warrior', subtitle: '7-day check-in streak (+Live Coins)' },
  { id: 'merchant', title: 'JN Merchant', subtitle: 'Listed an item on JN Market' },
  { id: 'sprayer', title: 'Big Sprayer', subtitle: 'Sprayed Naira on a post or reel' },
  { id: 'ajo_saver', title: 'Ajo Saver', subtitle: 'Contributed to a savings circle' },
  { id: 'challenger', title: 'Trendsetter', subtitle: 'Joined a community challenge' },
  { id: 'ambassador', title: 'JN Ambassador', subtitle: 'Invited a friend with your code' },
];

interface RewardsViewProps {
  rewards: UserRewardsProfile | null;
  checkedInToday: boolean;
  busy: boolean;
  error: string | null;
  info: string | null;
  onCheckIn: () => Promise<void>;
  onRedeemReferral: (code: string) => Promise<void>;
}

export function RewardsView({
  rewards,
  checkedInToday,
  busy,
  error,
  info,
  onCheckIn,
  onRedeemReferral,
}: RewardsViewProps) {
  const [inviteInput, setInviteInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const unlockedMap = new Map((rewards?.badges || []).map((b) => [b.id, b]));
  const streak = rewards?.currentStreak || 0;
  const referralCode = rewards?.referralCode || 'LOADING...';

  const handleCopyCode = async () => {
    if (!rewards?.referralCode) return;
    try {
      await navigator.clipboard.writeText(rewards.referralCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleShareCode = async () => {
    if (!rewards?.referralCode) return;
    const text = `Join me on JN CONNECT! Use my invite code ${rewards.referralCode} in Rewards to unlock +10 bonus Live Coins.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join JN CONNECT', text, url: window.location.origin });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyCode();
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (inviteInput.trim().length < 4) {
      setLocalError('Enter a valid invite code.');
      return;
    }
    try {
      await onRedeemReferral(inviteInput.trim());
      setInviteInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Invalid invite code.');
    }
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* Hero Streak Card */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Flame className="w-4 h-4" />
              Daily Check-In Streak
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold font-mono-num">
              {streak} {streak === 1 ? 'Day' : 'Days'}
            </h1>
            <p className="text-xs text-slate-300">
              Check in every day for XP. Reach Day 7 to earn bonus Live Coins!
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Total XP</p>
            <p className="font-display text-2xl font-bold font-mono-num text-emerald-400">
              {(rewards?.points || 0).toLocaleString()}
            </p>
          </div>
        </div>

        {/* 7-Day Strip */}
        <div className="grid grid-cols-7 gap-1.5 mt-5">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const filled = day <= Math.min(7, streak % 7 === 0 && streak > 0 ? 7 : streak % 7);
            const isBonus = day === 7;
            return (
              <div
                key={day}
                className={`rounded-xl py-2.5 flex flex-col items-center justify-center gap-1 border text-[11px] font-bold ${
                  filled
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : isBonus
                    ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {isBonus ? <Coins className="w-3.5 h-3.5" /> : <Sparkles className="w-3 h-3 opacity-80" />}
                <span className="font-mono-num">D{day}</span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={busy || checkedInToday}
          onClick={() => void onCheckIn()}
          className="mt-5 w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:bg-white/15 disabled:text-white/75 disabled:cursor-default transition-colors"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : checkedInToday ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <Flame className="w-4 h-4" />
          )}
          <span>
            {checkedInToday
              ? 'Checked In Today — See You Tomorrow!'
              : `Claim Day ${streak + 1} Check-In`}
          </span>
        </button>

        <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/10 text-center">
          <div>
            <p className="text-xs text-slate-400">Best Streak</p>
            <p className="font-display text-base font-bold font-mono-num">{rewards?.longestStreak || 0}d</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Badges</p>
            <p className="font-display text-base font-bold font-mono-num">
              {rewards?.badges?.length || 0}/{ALL_BADGES.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Invites</p>
            <p className="font-display text-base font-bold font-mono-num">{rewards?.referralCount || 0}</p>
          </div>
        </div>
      </div>

      {info && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{info}</span>
        </div>
      )}
      {(error || localError) && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {localError || error}
        </div>
      )}

      {/* Referral Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Invite Friends, Earn Live Coins
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share your code. When a friend redeems it, both of you receive <strong className="text-slate-900">+10 Live Coins</strong> and XP.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Your Invite Code</p>
            <p className="font-mono-num text-lg font-bold tracking-wider text-slate-900">
              {referralCode}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareCode()}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {!rewards?.referredByCode ? (
          <form onSubmit={handleRedeem} className="flex gap-2">
            <input
              type="text"
              maxLength={24}
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
              placeholder="Have a friend's invite code?"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num uppercase focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              Redeem
            </button>
          </form>
        ) : (
          <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            ✓ You already redeemed an invite code. Keep sharing yours to earn more!
          </p>
        )}
      </div>

      {/* Achievement Badges */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            Profile Badges
          </h2>
          <span className="text-xs font-semibold text-slate-500 font-mono-num">
            {rewards?.badges?.length || 0} unlocked
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ALL_BADGES.map((badge) => {
            const unlocked = unlockedMap.has(badge.id);
            return (
              <div
                key={badge.id}
                className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                  unlocked
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-slate-50 border-slate-200/80 opacity-75'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    unlocked ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {unlocked ? <Award className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{badge.title}</p>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{badge.subtitle}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
