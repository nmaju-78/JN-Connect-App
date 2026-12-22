import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  CoinRechargePack,
  LiveCoinRechargeRecord,
  LiveCoinWallet,
  LiveGiftItem,
  LiveGiftLeaderboard,
  LiveGiftPayoutRecord,
  LiveStreamGiftSummary,
  PublicProfile,
  SentLiveGiftEvent,
} from '../types';

const EMPTY_WALLET: LiveCoinWallet = {
  uid: '',
  coins: 0,
  earnedCoins: 0,
  earnedNgn: 0,
  totalSentCoins: 0,
  totalRechargedCoins: 0,
  totalRechargedNgn: 0,
  updatedAtMs: 0,
};

export interface SendGiftResult {
  ok: boolean;
  insufficientCoins?: boolean;
  gift?: SentLiveGiftEvent;
  error?: string;
}

export function useLiveGifts(user: User | null) {
  const [gifts, setGifts] = useState<LiveGiftItem[]>([]);
  const [packs, setPacks] = useState<CoinRechargePack[]>([]);
  const [coinValueNgn, setCoinValueNgn] = useState(10);
  const [creatorSharePercent, setCreatorSharePercent] = useState(80);
  const [paymentMode, setPaymentMode] = useState<'live' | 'test' | 'unconfigured'>('unconfigured');
  const [wallet, setWallet] = useState<LiveCoinWallet>(EMPTY_WALLET);
  const [recharges, setRecharges] = useState<LiveCoinRechargeRecord[]>([]);
  const [payouts, setPayouts] = useState<LiveGiftPayoutRecord[]>([]);
  const [minBankPayoutNgn, setMinBankPayoutNgn] = useState(500);
  const [recentSent, setRecentSent] = useState<SentLiveGiftEvent[]>([]);
  const [recentReceived, setRecentReceived] = useState<SentLiveGiftEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [recharging, setRecharging] = useState(false);
  const [converting, setConverting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const clearFeedback = useCallback(() => {
    setError(null);
    setInfo(null);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const resp = await fetch('/api/live/gifts/catalog');
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        coinValueNgn?: number;
        creatorSharePercent?: number;
        paymentMode?: 'live' | 'test' | 'unconfigured';
        gifts?: LiveGiftItem[];
        packs?: CoinRechargePack[];
      };
      if (resp.ok && data.ok) {
        if (Array.isArray(data.gifts)) setGifts(data.gifts);
        if (Array.isArray(data.packs)) setPacks(data.packs);
        if (typeof data.coinValueNgn === 'number') setCoinValueNgn(data.coinValueNgn);
        if (typeof data.creatorSharePercent === 'number') setCreatorSharePercent(data.creatorSharePercent);
        if (data.paymentMode) setPaymentMode(data.paymentMode);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!user) {
      setWallet(EMPTY_WALLET);
      setRecharges([]);
      setPayouts([]);
      setRecentSent([]);
      setRecentReceived([]);
      return;
    }
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/live/coins/balance', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        wallet?: LiveCoinWallet;
        recharges?: LiveCoinRechargeRecord[];
        payouts?: LiveGiftPayoutRecord[];
        minBankPayoutNgn?: number;
        recentSent?: SentLiveGiftEvent[];
        recentReceived?: SentLiveGiftEvent[];
        paymentMode?: 'live' | 'test' | 'unconfigured';
      };
      if (resp.ok && data.ok) {
        if (data.wallet) setWallet(data.wallet);
        if (Array.isArray(data.recharges)) setRecharges(data.recharges);
        if (Array.isArray(data.payouts)) setPayouts(data.payouts);
        if (typeof data.minBankPayoutNgn === 'number') setMinBankPayoutNgn(data.minBankPayoutNgn);
        if (Array.isArray(data.recentSent)) setRecentSent(data.recentSent);
        if (Array.isArray(data.recentReceived)) setRecentReceived(data.recentReceived);
        if (data.paymentMode) setPaymentMode(data.paymentMode);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    void refreshBalance();
  }, [refreshBalance]);

  const startCoinRecharge = useCallback(
    async (packId: string): Promise<{ ok: boolean; authorizationUrl?: string; reference?: string }> => {
      if (!user) {
        setError('Sign in to recharge live coins.');
        return { ok: false };
      }
      setRecharging(true);
      setError(null);
      setInfo(null);
      try {
        const idToken = await user.getIdToken();
        const callbackUrl = `${window.location.origin}${window.location.pathname}`;
        const resp = await fetch('/api/live/coins/recharge/initialize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ packId, callbackUrl, platform: 'web' }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          authorizationUrl?: string;
          reference?: string;
          coins?: number;
        };
        if (!resp.ok || !data.ok || !data.authorizationUrl) {
          setError(data.error || 'Could not start coin recharge checkout.');
          return { ok: false };
        }
        setInfo(
          `Opening Paystack checkout for ${data.coins?.toLocaleString() || ''} coins... Complete payment to credit your balance automatically.`
        );
        // Redirect inside the current tab so we never rely on window.open popups
        window.location.assign(data.authorizationUrl);
        return { ok: true, authorizationUrl: data.authorizationUrl, reference: data.reference };
      } catch {
        setError('Unable to reach Paystack right now. Please try again.');
        return { ok: false };
      } finally {
        setRecharging(false);
      }
    },
    [user]
  );

  const verifyCoinRechargeRef = useCallback(
    async (reference: string): Promise<boolean> => {
      if (!user) {
        setError('Sign in to verify your coin recharge.');
        return false;
      }
      const cleanRef = reference.trim();
      if (!cleanRef) {
        setError('Enter your Paystack recharge reference (e.g. JNC_...).');
        return false;
      }
      setRecharging(true);
      setError(null);
      setInfo(null);
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/live/coins/recharge/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ reference: cleanRef }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          alreadyCredited?: boolean;
          creditedCoins?: number;
          wallet?: LiveCoinWallet;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Unable to verify this coin recharge reference.');
          return false;
        }
        if (data.wallet) setWallet(data.wallet);
        setInfo(
          data.alreadyCredited
            ? `${(data.creditedCoins || 0).toLocaleString()} coins were already credited to your balance.`
            : `Recharge successful! ${(data.creditedCoins || 0).toLocaleString()} coins added to your Live balance.`
        );
        void refreshBalance();
        return true;
      } catch {
        setError('Network error while verifying coin recharge.');
        return false;
      } finally {
        setRecharging(false);
      }
    },
    [user, refreshBalance]
  );

  const fetchStreamGiftSummary = useCallback(async (streamId: string): Promise<LiveStreamGiftSummary | null> => {
    if (!streamId) return null;
    try {
      const resp = await fetch(`/api/live/gifts/stream/${encodeURIComponent(streamId)}`);
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        totalCoins?: number;
        totalNgn?: number;
        giftsCount?: number;
        topGifters?: LiveStreamGiftSummary['topGifters'];
        recentGifts?: SentLiveGiftEvent[];
      };
      if (!resp.ok || !data.ok) return null;
      return {
        totalCoins: data.totalCoins || 0,
        totalNgn: data.totalNgn || 0,
        giftsCount: data.giftsCount || 0,
        topGifters: Array.isArray(data.topGifters) ? data.topGifters : [],
        recentGifts: Array.isArray(data.recentGifts) ? data.recentGifts : [],
      };
    } catch {
      return null;
    }
  }, []);

  const sendLiveGift = useCallback(
    async (input: {
      streamId: string;
      hostUid: string;
      hostName: string;
      giftId: string;
      quantity?: number;
      sender: PublicProfile;
    }): Promise<SendGiftResult> => {
      if (!user) {
        return { ok: false, error: 'Sign in to send live gifts.' };
      }
      setBusy(true);
      setError(null);
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/live/gifts/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            streamId: input.streamId,
            hostUid: input.hostUid,
            hostName: input.hostName,
            giftId: input.giftId,
            quantity: input.quantity ?? 1,
            senderName: input.sender.displayName,
            senderHandle: input.sender.handle,
            senderAvatar: input.sender.avatarUrl,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          error?: string;
          gift?: SentLiveGiftEvent;
          wallet?: LiveCoinWallet;
        };
        if (!resp.ok || !data.ok || !data.gift) {
          return {
            ok: false,
            insufficientCoins: data.code === 'INSUFFICIENT_COINS',
            error: data.error || 'Could not send gift right now.',
          };
        }
        if (data.wallet) setWallet(data.wallet);
        return { ok: true, gift: data.gift };
      } catch {
        return { ok: false, error: 'Network error while sending gift.' };
      } finally {
        setBusy(false);
      }
    },
    [user]
  );

  const fetchLeaderboard = useCallback(async (range: 'week' | 'all'): Promise<LiveGiftLeaderboard | null> => {
    try {
      const resp = await fetch(`/api/live/gifts/leaderboard?range=${encodeURIComponent(range)}`);
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        range?: 'week' | 'all';
        topCreators?: LiveGiftLeaderboard['topCreators'];
        topGifters?: LiveGiftLeaderboard['topGifters'];
      };
      if (!resp.ok || !data.ok) return null;
      return {
        range: data.range === 'all' ? 'all' : 'week',
        topCreators: Array.isArray(data.topCreators) ? data.topCreators : [],
        topGifters: Array.isArray(data.topGifters) ? data.topGifters : [],
      };
    } catch {
      return null;
    }
  }, []);

  const convertEarningsToCoins = useCallback(
    async (amountNgn: number): Promise<boolean> => {
      if (!user) {
        setError('Sign in to convert your gift earnings.');
        return false;
      }
      setConverting(true);
      setError(null);
      setInfo(null);
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/live/coins/convert', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ amountNgn }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          convertedNgn?: number;
          creditedCoins?: number;
          wallet?: LiveCoinWallet;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not convert gift earnings right now.');
          return false;
        }
        if (data.wallet) setWallet(data.wallet);
        setInfo(
          `Converted ₦${(data.convertedNgn || 0).toLocaleString('en-NG')} into +${(data.creditedCoins || 0).toLocaleString()} Live Coins!`
        );
        void refreshBalance();
        return true;
      } catch {
        setError('Network error while converting gift earnings.');
        return false;
      } finally {
        setConverting(false);
      }
    },
    [user, refreshBalance]
  );

  const withdrawEarningsToBank = useCallback(
    async (input: {
      amountNgn: number;
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountName: string;
    }): Promise<boolean> => {
      if (!user) {
        setError('Sign in to withdraw your gift earnings.');
        return false;
      }
      setWithdrawing(true);
      setError(null);
      setInfo(null);
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/live/coins/withdraw', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(input),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          wallet?: LiveCoinWallet;
          payout?: LiveGiftPayoutRecord;
        };
        if (data.wallet) setWallet(data.wallet);
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not initiate bank withdrawal right now.');
          void refreshBalance();
          return false;
        }
        setInfo(
          data.payout?.status === 'completed'
            ? `₦${input.amountNgn.toLocaleString('en-NG')} sent to ${data.payout.accountName} (${input.bankName})!`
            : `Withdrawal of ₦${input.amountNgn.toLocaleString('en-NG')} to ${input.bankName} is processing (Ref: ${data.payout?.reference || ''}).`
        );
        void refreshBalance();
        return true;
      } catch {
        setError('Network error while submitting withdrawal.');
        return false;
      } finally {
        setWithdrawing(false);
      }
    },
    [user, refreshBalance]
  );

  const fetchPayoutBanks = useCallback(async (): Promise<Array<{ name: string; code: string }>> => {
    try {
      const resp = await fetch('/api/wallet/banks');
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        banks?: Array<{ name?: string; code?: string }>;
      };
      if (!resp.ok || !data.ok || !Array.isArray(data.banks)) return [];
      return data.banks
        .filter((b): b is { name: string; code: string } => Boolean(b?.name && b?.code))
        .map((b) => ({ name: b.name, code: b.code }));
    } catch {
      return [];
    }
  }, []);

  const resolvePayoutBank = useCallback(
    async (accountNumber: string, bankCode: string): Promise<{ ok: boolean; accountName?: string; error?: string }> => {
      if (!user) return { ok: false, error: 'Sign in first.' };
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/wallet/bank/resolve', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ accountNumber, bankCode }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          accountName?: string;
          error?: string;
        };
        if (!resp.ok || !data.ok || !data.accountName) {
          return { ok: false, error: data.error || 'Could not resolve account name.' };
        }
        return { ok: true, accountName: data.accountName };
      } catch {
        return { ok: false, error: 'Network error resolving bank account.' };
      }
    },
    [user]
  );

  return {
    gifts,
    packs,
    coinValueNgn,
    creatorSharePercent,
    paymentMode,
    wallet,
    recharges,
    payouts,
    minBankPayoutNgn,
    recentSent,
    recentReceived,
    busy,
    recharging,
    converting,
    withdrawing,
    error,
    info,
    clearFeedback,
    refreshCatalog,
    refreshBalance,
    startCoinRecharge,
    verifyCoinRechargeRef,
    fetchStreamGiftSummary,
    sendLiveGift,
    fetchLeaderboard,
    convertEarningsToCoins,
    withdrawEarningsToBank,
    fetchPayoutBanks,
    resolvePayoutBank,
  };
}
