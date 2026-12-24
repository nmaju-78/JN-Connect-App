import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AjoCircle,
  CommunityChallenge,
  GroupBillSplit,
  MarketCategory,
  MarketCondition,
  MarketListing,
  MarketOrder,
  MarketSellerBalance,
  Post,
  PostSpraySummary,
  PublicProfile,
  UserRewardsProfile,
} from '../types';
import type { WalletProcessInput, WalletReceiptResult } from './useSocialData';

export interface MarketPayoutRecord {
  id: string;
  uid: string;
  amountNgn: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  status: 'completed' | 'pending' | 'failed';
  error: string;
  createdAtMs: number;
}

export interface SprayBurstState {
  postId: string;
  amountNgn: number;
  senderName: string;
  id: string;
}

type PublicBadgeMap = Record<
  string,
  Array<{ id: string; title: string; subtitle: string; unlockedAtMs: number }>
>;

export function useCommunityFeatures(
  user: User | null,
  profile: PublicProfile | null,
  executeWalletTransaction: (input: WalletProcessInput) => Promise<WalletReceiptResult>,
  refreshLiveCoins?: () => Promise<void>
) {
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [myOrders, setMyOrders] = useState<MarketOrder[]>([]);
  const [sellerBalance, setSellerBalance] = useState<MarketSellerBalance>({
    uid: '',
    escrowPendingNgn: 0,
    availableNgn: 0,
    totalSalesNgn: 0,
    totalWithdrawnNgn: 0,
    completedOrders: 0,
  });
  const [marketPayouts, setMarketPayouts] = useState<MarketPayoutRecord[]>([]);
  const [marketPaymentMode, setMarketPaymentMode] = useState<'live' | 'test' | 'unconfigured'>('unconfigured');

  const [sprayByPost, setSprayByPost] = useState<Record<string, PostSpraySummary>>({});
  const [activeSprayBurst, setActiveSprayBurst] = useState<SprayBurstState | null>(null);

  const [ajoCircles, setAjoCircles] = useState<AjoCircle[]>([]);
  const [billSplits, setBillSplits] = useState<GroupBillSplit[]>([]);

  const [challenges, setChallenges] = useState<CommunityChallenge[]>([]);

  const [rewards, setRewards] = useState<UserRewardsProfile | null>(null);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [publicBadgesByUid, setPublicBadgesByUid] = useState<PublicBadgeMap>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const getAuthHeaders = useCallback(async () => {
    const token = await user?.getIdToken();
    if (!token) throw new Error('Please sign in again.');
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Firebase-Auth': token,
    };
  }, [user]);

  const clearFeedback = useCallback(() => {
    setError(null);
    setInfo(null);
  }, []);

  const refreshPublic = useCallback(async () => {
    try {
      const [listRes, sprayRes, chgRes, badgeRes] = await Promise.all([
        fetch('/api/community/market/listings'),
        fetch('/api/community/spray/summary'),
        fetch('/api/community/challenges'),
        fetch('/api/community/badges/public'),
      ]);
      if (listRes.ok) {
        const d = (await listRes.json()) as { listings?: MarketListing[] };
        if (Array.isArray(d.listings)) setListings(d.listings);
      }
      if (sprayRes.ok) {
        const d = (await sprayRes.json()) as { byPost?: Record<string, PostSpraySummary> };
        if (d.byPost && typeof d.byPost === 'object') setSprayByPost(d.byPost);
      }
      if (chgRes.ok) {
        const d = (await chgRes.json()) as { challenges?: CommunityChallenge[] };
        if (Array.isArray(d.challenges)) setChallenges(d.challenges);
      }
      if (badgeRes.ok) {
        const d = (await badgeRes.json()) as { byUid?: PublicBadgeMap };
        if (d.byUid && typeof d.byUid === 'object') setPublicBadgesByUid(d.byUid);
      }
    } catch {
      // Soft fail when offline
    }
  }, []);

  const refreshMarketOrders = useCallback(async () => {
    if (!user) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/community/market/orders', { headers });
      if (!res.ok) return;
      const d = (await res.json()) as {
        orders?: MarketOrder[];
        balance?: MarketSellerBalance;
        payouts?: MarketPayoutRecord[];
        paymentMode?: 'live' | 'test' | 'unconfigured';
      };
      if (Array.isArray(d.orders)) setMyOrders(d.orders);
      if (d.balance) setSellerBalance(d.balance);
      if (Array.isArray(d.payouts)) setMarketPayouts(d.payouts);
      if (d.paymentMode) setMarketPaymentMode(d.paymentMode);
    } catch {
      // Ignore transient
    }
  }, [user, getAuthHeaders]);

  const refreshAjo = useCallback(async () => {
    if (!user) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/community/ajo', { headers });
      if (!res.ok) return;
      const d = (await res.json()) as { circles?: AjoCircle[]; splits?: GroupBillSplit[] };
      if (Array.isArray(d.circles)) setAjoCircles(d.circles);
      if (Array.isArray(d.splits)) setBillSplits(d.splits);
    } catch {
      // Ignore
    }
  }, [user, getAuthHeaders]);

  const refreshRewards = useCallback(async () => {
    if (!user) return;
    try {
      const headers = await getAuthHeaders();
      const handleParam = profile?.handle ? `?handle=${encodeURIComponent(profile.handle)}` : '';
      const res = await fetch(`/api/community/rewards${handleParam}`, { headers });
      if (!res.ok) return;
      const d = (await res.json()) as {
        rewards?: UserRewardsProfile;
        checkedInToday?: boolean;
      };
      if (d.rewards) setRewards(d.rewards);
      setCheckedInToday(Boolean(d.checkedInToday));
    } catch {
      // Ignore
    }
  }, [user, profile?.handle, getAuthHeaders]);

  useEffect(() => {
    void refreshPublic();
  }, [refreshPublic]);

  useEffect(() => {
    if (!user?.uid) {
      setMyOrders([]);
      setAjoCircles([]);
      setBillSplits([]);
      setRewards(null);
      setCheckedInToday(false);
      return;
    }
    void refreshMarketOrders();
    void refreshAjo();
    void refreshRewards();
  }, [user?.uid, refreshMarketOrders, refreshAjo, refreshRewards]);

  // ---------------- 1. JN Market Escrow ----------------

  const createListing = useCallback(
    async (input: {
      title: string;
      description: string;
      priceNgn: number;
      category: MarketCategory;
      condition: MarketCondition;
      location: string;
      imageUrl: string;
      pageId?: string;
      pageName?: string;
    }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/market/listings', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...input,
            sellerName: profile.displayName,
            sellerHandle: profile.handle,
            sellerAvatar: profile.avatarUrl && profile.avatarUrl.length <= 380_000 ? profile.avatarUrl : '',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          listing?: MarketListing;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.listing) {
          throw new Error(data.error || 'Could not publish listing.');
        }
        setListings((prev) => [data.listing!, ...prev]);
        setInfo('Item listed on JN Market! Earned +25 XP & Merchant badge.');
        void refreshRewards();
        void refreshPublic();
        return data.listing;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to list item.';
        setError(msg);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, profile, getAuthHeaders, refreshRewards, refreshPublic]
  );

  const deleteListing = useCallback(
    async (id: string) => {
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/community/market/listings/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers,
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not delete listing.');
        setListings((prev) => prev.filter((l) => l.id !== id));
        setInfo('Listing removed.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to remove listing.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [getAuthHeaders]
  );

  const placeWalletEscrowOrder = useCallback(
    async (input: {
      listing: MarketListing;
      deliveryNote: string;
      pin?: string;
      biometricToken?: string;
    }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const idempotencyKey = `mktesc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const receipt = await executeWalletTransaction({
          idempotencyKey,
          type: 'bill_pay',
          amount: input.listing.priceNgn,
          pin: input.pin,
          biometricToken: input.biometricToken,
          provider: 'JN Market Escrow',
          targetIdentifier: input.listing.id,
          packageName: input.listing.title.slice(0, 90),
          note: `Escrow: ${input.listing.title}`.slice(0, 120),
        });
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/market/orders/wallet', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            listingId: input.listing.id,
            walletTxId: receipt.id,
            buyerName: profile.displayName,
            buyerHandle: profile.handle,
            deliveryNote: input.deliveryNote,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: MarketOrder;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.order) {
          throw new Error(data.error || 'Order could not be recorded in escrow.');
        }
        setMyOrders((prev) => [data.order!, ...prev]);
        setInfo(`₦${input.listing.priceNgn.toLocaleString('en-NG')} held safely in escrow until delivery is confirmed.`);
        void refreshPublic();
        void refreshMarketOrders();
        return data.order;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Escrow order failed.';
        setError(msg);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, profile, executeWalletTransaction, getAuthHeaders, refreshPublic, refreshMarketOrders]
  );

  const startPaystackEscrowOrder = useCallback(
    async (input: { listing: MarketListing; deliveryNote: string }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/market/orders/paystack/initialize', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            listingId: input.listing.id,
            buyerName: profile.displayName,
            buyerHandle: profile.handle,
            deliveryNote: input.deliveryNote,
            callbackUrl: window.location.origin,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          authorizationUrl?: string;
          reference?: string;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.authorizationUrl) {
          throw new Error(data.error || 'Could not start Paystack escrow checkout.');
        }
        window.location.href = data.authorizationUrl;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Checkout failed.');
        setBusy(false);
        throw err;
      }
    },
    [user, profile, getAuthHeaders]
  );

  const verifyPaystackEscrowOrder = useCallback(
    async (reference: string) => {
      if (!user) return;
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/market/orders/paystack/verify', {
          method: 'POST',
          headers,
          body: JSON.stringify({ reference }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: MarketOrder;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.order) {
          throw new Error(data.error || 'Could not verify Paystack escrow payment.');
        }
        setInfo(`Escrow payment confirmed for ${data.order.listingTitle}!`);
        void refreshMarketOrders();
        void refreshPublic();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Payment verification failed.');
      } finally {
        setBusy(false);
      }
    },
    [user, getAuthHeaders, refreshMarketOrders, refreshPublic]
  );

  const updateOrderAction = useCallback(
    async (orderId: string, action: 'ship' | 'confirm' | 'dispute' | 'refund', reason?: string) => {
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/community/market/orders/${encodeURIComponent(orderId)}/${action}`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(reason ? { reason } : {}),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: MarketOrder;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.order) {
          throw new Error(data.error || `Could not ${action} order.`);
        }
        setMyOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
        if (action === 'ship') setInfo('Order marked as shipped. Buyer notified.');
        if (action === 'confirm') setInfo('Delivery confirmed! Escrow funds released to seller (+35 XP).');
        if (action === 'dispute') setInfo('Dispute opened. Escrow funds remain locked safely.');
        if (action === 'refund') setInfo('Refund issued to buyer withdrawable balance.');
        void refreshMarketOrders();
        void refreshRewards();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [getAuthHeaders, refreshMarketOrders, refreshRewards]
  );

  const withdrawMarketBalance = useCallback(
    async (input: {
      amountNgn: number;
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountName: string;
    }) => {
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/market/withdraw', {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          balance?: MarketSellerBalance;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          if (data.balance) setSellerBalance(data.balance);
          throw new Error(data.error || 'Payout failed.');
        }
        if (data.balance) setSellerBalance(data.balance);
        setInfo(`₦${input.amountNgn.toLocaleString('en-NG')} sent to ${input.bankName} (${input.accountNumber}).`);
        void refreshMarketOrders();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bank payout failed.';
        setError(msg);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [getAuthHeaders, refreshMarketOrders]
  );

  // ---------------- 2. Naira Spray Tipping ----------------

  const sendPostSpray = useCallback(
    async (input: {
      post: Post;
      creatorProfile: PublicProfile;
      amountNgn: number;
      source: 'wallet' | 'coins';
      pin?: string;
      biometricToken?: string;
      note?: string;
    }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      try {
        let walletTxId: string | undefined;
        if (input.source === 'wallet') {
          const idempotencyKey = `spray_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          const receipt = await executeWalletTransaction({
            idempotencyKey,
            type: 'transfer',
            amount: input.amountNgn,
            recipient: input.creatorProfile,
            pin: input.pin,
            biometricToken: input.biometricToken,
            note: input.note || `Naira Spray on ${input.post.category}`,
            notifyInChat: false,
          });
          walletTxId = receipt.id;
        }

        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/spray', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            postId: input.post.id,
            creatorUid: input.post.authorUid,
            amountNgn: input.amountNgn,
            source: input.source,
            walletTxId,
            senderName: profile.displayName,
            senderHandle: profile.handle,
            senderAvatar: profile.avatarUrl && profile.avatarUrl.length <= 380_000 ? profile.avatarUrl : '',
            note: input.note || '',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          event?: { id: string; amountNgn: number; senderName: string };
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Could not send Naira Spray.');
        }

        const burstId = data.event?.id || `burst_${Date.now()}`;
        const sprayedAmt = data.event?.amountNgn || input.amountNgn;
        setActiveSprayBurst({
          id: burstId,
          postId: input.post.id,
          amountNgn: sprayedAmt,
          senderName: profile.displayName,
        });
        window.setTimeout(() => {
          setActiveSprayBurst((curr) => (curr?.id === burstId ? null : curr));
        }, 2600);

        if (input.source === 'coins' && refreshLiveCoins) {
          void refreshLiveCoins();
        }
        void refreshPublic();
        void refreshRewards();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Spray failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, profile, executeWalletTransaction, getAuthHeaders, refreshLiveCoins, refreshPublic, refreshRewards]
  );

  // ---------------- 3. Ajo Savings Circles & Bill Splits ----------------

  const createBillSplit = useCallback(
    async (input: {
      groupId?: string;
      groupName?: string;
      title: string;
      totalNgn: number;
      members: Array<{ uid: string; name: string; handle: string }>;
    }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/ajo/splits', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...input,
            creatorName: profile.displayName,
            creatorHandle: profile.handle,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          split?: GroupBillSplit;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.split) {
          throw new Error(data.error || 'Could not create bill split.');
        }
        setBillSplits((prev) => [data.split!, ...prev]);
        setInfo(`Bill split "${data.split.title}" created.`);
        return data.split;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Bill split failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, profile, getAuthHeaders]
  );

  const payBillSplitShare = useCallback(
    async (input: {
      split: GroupBillSplit;
      shareNgn: number;
      creatorProfile: PublicProfile;
      pin?: string;
      biometricToken?: string;
    }) => {
      setBusy(true);
      setError(null);
      try {
        const idempotencyKey = `split_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const receipt = await executeWalletTransaction({
          idempotencyKey,
          type: 'transfer',
          amount: input.shareNgn,
          recipient: input.creatorProfile,
          pin: input.pin,
          biometricToken: input.biometricToken,
          note: `Split Bill: ${input.split.title}`.slice(0, 120),
          notifyInChat: false,
        });
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/community/ajo/splits/${encodeURIComponent(input.split.id)}/pay`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ walletTxId: receipt.id }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          split?: GroupBillSplit;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.split) {
          throw new Error(data.error || 'Could not record bill share payment.');
        }
        setBillSplits((prev) => prev.map((s) => (s.id === input.split.id ? data.split! : s)));
        setInfo('Your share is paid!');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Payment failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [executeWalletTransaction, getAuthHeaders]
  );

  const createAjoCircle = useCallback(
    async (input: {
      groupId?: string;
      groupName?: string;
      name: string;
      contributionNgn: number;
      frequency: 'Daily' | 'Weekly' | 'Monthly';
      members: Array<{ uid: string; name: string; handle: string; avatarUrl?: string }>;
    }) => {
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/ajo/circles', {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          circle?: AjoCircle;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.circle) {
          throw new Error(data.error || 'Could not create Ajo circle.');
        }
        setAjoCircles((prev) => [data.circle!, ...prev]);
        setInfo(`Ajo Circle "${data.circle.name}" launched!`);
        return data.circle;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create Ajo circle.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [getAuthHeaders]
  );

  const contributeAjoRound = useCallback(
    async (input: {
      circle: AjoCircle;
      recipientProfile: PublicProfile;
      pin?: string;
      biometricToken?: string;
    }) => {
      setBusy(true);
      setError(null);
      try {
        const idempotencyKey = `ajo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const receipt = await executeWalletTransaction({
          idempotencyKey,
          type: 'transfer',
          amount: input.circle.contributionNgn,
          recipient: input.recipientProfile,
          pin: input.pin,
          biometricToken: input.biometricToken,
          note: `Ajo Round ${input.circle.currentRound}: ${input.circle.name}`.slice(0, 120),
          notifyInChat: false,
        });
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/community/ajo/circles/${encodeURIComponent(input.circle.id)}/contribute`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ walletTxId: receipt.id }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          circle?: AjoCircle;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.circle) {
          throw new Error(data.error || 'Could not record Ajo contribution.');
        }
        setAjoCircles((prev) => prev.map((c) => (c.id === input.circle.id ? data.circle! : c)));
        setInfo(`Round ${input.circle.currentRound} contribution sent (+30 XP)!`);
        void refreshRewards();
        void refreshPublic();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Contribution failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [executeWalletTransaction, getAuthHeaders, refreshRewards, refreshPublic]
  );

  // ---------------- 4. Explore Challenges ----------------

  const createChallenge = useCallback(
    async (input: { tag: string; title: string; description: string; rewardLabel: string }) => {
      if (!user || !profile) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/challenges', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...input,
            creatorName: profile.displayName,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          challenge?: CommunityChallenge;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.challenge) {
          throw new Error(data.error || 'Could not launch challenge.');
        }
        setChallenges((prev) => [data.challenge!, ...prev]);
        setInfo(`Challenge ${data.challenge.tag} is now live!`);
        return data.challenge;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create challenge.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, profile, getAuthHeaders]
  );

  const joinChallenge = useCallback(
    async (challengeId: string) => {
      if (!user) throw new Error('Sign in required.');
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/community/challenges/${encodeURIComponent(challengeId)}/join`, {
          method: 'POST',
          headers,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          challenge?: CommunityChallenge;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.challenge) {
          throw new Error(data.error || 'Could not join challenge.');
        }
        setChallenges((prev) => prev.map((c) => (c.id === challengeId ? data.challenge! : c)));
        setInfo(`Joined ${data.challenge.tag}! Post with this tag to enter (+15 XP).`);
        void refreshRewards();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not join challenge.');
      } finally {
        setBusy(false);
      }
    },
    [user, getAuthHeaders, refreshRewards]
  );

  // ---------------- 5. Daily Streaks & Referrals ----------------

  const dailyCheckIn = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/community/rewards/checkin', {
        method: 'POST',
        headers,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        alreadyCheckedIn?: boolean;
        rewards?: UserRewardsProfile;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.rewards) {
        throw new Error(data.error || 'Check-in failed.');
      }
      setRewards(data.rewards);
      setCheckedInToday(true);
      setInfo(
        data.alreadyCheckedIn
          ? 'Already checked in today — come back tomorrow!'
          : `Day ${data.rewards.currentStreak} streak checked in! Keep it going.`
      );
      void refreshPublic();
      if (data.rewards.currentStreak >= 7 && refreshLiveCoins) {
        void refreshLiveCoins();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setBusy(false);
    }
  }, [user, getAuthHeaders, refreshPublic, refreshLiveCoins]);

  const redeemReferralCode = useCallback(
    async (code: string) => {
      if (!user) return;
      setBusy(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/community/rewards/redeem-referral', {
          method: 'POST',
          headers,
          body: JSON.stringify({ code: code.trim().toUpperCase() }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          rewards?: UserRewardsProfile;
          bonusCoins?: number;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.rewards) {
          throw new Error(data.error || 'Could not redeem invite code.');
        }
        setRewards(data.rewards);
        setInfo(`Invite code redeemed! You & your friend earned +${data.bonusCoins || 10} Live Coins.`);
        if (refreshLiveCoins) void refreshLiveCoins();
        void refreshPublic();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not redeem code.';
        setError(msg);
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [user, getAuthHeaders, refreshLiveCoins, refreshPublic]
  );

  return {
    listings,
    myOrders,
    sellerBalance,
    marketPayouts,
    marketPaymentMode,
    sprayByPost,
    activeSprayBurst,
    ajoCircles,
    billSplits,
    challenges,
    rewards,
    checkedInToday,
    publicBadgesByUid,
    busy,
    error,
    info,
    clearFeedback,
    refreshPublic,
    refreshMarketOrders,
    refreshAjo,
    refreshRewards,
    createListing,
    deleteListing,
    placeWalletEscrowOrder,
    startPaystackEscrowOrder,
    verifyPaystackEscrowOrder,
    shipOrder: (id: string) => updateOrderAction(id, 'ship'),
    confirmOrderDelivery: (id: string) => updateOrderAction(id, 'confirm'),
    disputeOrder: (id: string, reason: string) => updateOrderAction(id, 'dispute', reason),
    refundOrder: (id: string) => updateOrderAction(id, 'refund'),
    withdrawMarketBalance,
    sendPostSpray,
    createBillSplit,
    payBillSplitShare,
    createAjoCircle,
    contributeAjoRound,
    createChallenge,
    joinChallenge,
    dailyCheckIn,
    redeemReferralCode,
  };
}
