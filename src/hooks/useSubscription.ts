import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ProPlanItem, SubscriptionStatus } from '../types';

const DEFAULT_STATUS: SubscriptionStatus = {
  isPro: false,
  isOwner: false,
  plan: 'free',
  expiresAtMs: null,
  paystackRef: '',
  paymentMode: 'unconfigured',
  dailyBankTransferUsed: 0,
  features: {
    verifiedBadge: false,
    instantLive: false,
    multiLayoutLive: false,
    brandedQrCard: false,
    unlimitedGroupsAndPolls: false,
    highTransferLimit: false,
    adFreeFeed: false,
  },
  limits: {
    dailyBankTransferNgn: 100_000,
    maxGroupMembers: 10_000,
    maxGroupsCreated: 10_000,
  },
};

export interface ProFeatureCatalogItem {
  id: string;
  title: string;
  description: string;
}

export function useSubscription(user: User | null) {
  const [status, setStatus] = useState<SubscriptionStatus>(DEFAULT_STATUS);
  const [plans, setPlans] = useState<ProPlanItem[]>([]);
  const [featureList, setFeatureList] = useState<ProFeatureCatalogItem[]>([]);
  const [proUids, setProUids] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const refreshPlans = useCallback(async () => {
    try {
      const resp = await fetch('/api/subscription/plans');
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        plans?: ProPlanItem[];
        featureList?: ProFeatureCatalogItem[];
      };
      if (resp.ok && data.ok) {
        if (Array.isArray(data.plans)) setPlans(data.plans);
        if (Array.isArray(data.featureList)) setFeatureList(data.featureList);
      }
    } catch {
      // ignore offline
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!user) {
      setStatus(DEFAULT_STATUS);
      setProUids(new Set());
      return;
    }
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const [statusResp, badgesResp] = await Promise.all([
        fetch('/api/subscription/status', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/subscription/pro-badges', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const statusData = (await statusResp.json().catch(() => ({}))) as Partial<SubscriptionStatus> & { ok?: boolean };
      if (statusResp.ok && statusData.ok) {
        setStatus({
          isPro: Boolean(statusData.isPro),
          isOwner: Boolean(statusData.isOwner),
          plan: statusData.plan || 'free',
          expiresAtMs: typeof statusData.expiresAtMs === 'number' ? statusData.expiresAtMs : null,
          paystackRef: statusData.paystackRef || '',
          paymentMode: statusData.paymentMode || 'unconfigured',
          dailyBankTransferUsed: Number(statusData.dailyBankTransferUsed || 0),
          features: statusData.features || DEFAULT_STATUS.features,
          limits: statusData.limits || DEFAULT_STATUS.limits,
        });
      }
      const badgesData = (await badgesResp.json().catch(() => ({}))) as { ok?: boolean; proUids?: string[] };
      if (badgesResp.ok && badgesData.ok && Array.isArray(badgesData.proUids)) {
        const nextSet = new Set(badgesData.proUids);
        if (statusData.isPro) nextSet.add(user.uid);
        setProUids(nextSet);
      }
    } catch {
      // Keep last known entitlement
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshPlans();
  }, [refreshPlans]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const startCheckout = useCallback(
    async (plan: 'monthly' | 'yearly') => {
      if (!user) return;
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/subscription/initialize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            plan,
            callbackUrl: window.location.origin,
            platform: 'web',
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          alreadyOwner?: boolean;
          message?: string;
          authorizationUrl?: string;
          reference?: string;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not start subscription checkout.');
          return;
        }
        if (data.alreadyOwner) {
          setInfo(data.message || 'Owner access is already unlocked permanently for free.');
          await refreshStatus();
          return;
        }
        if (data.authorizationUrl) {
          window.location.assign(data.authorizationUrl);
        }
      } catch {
        setError('Unable to reach checkout server right now.');
      } finally {
        setBusy(false);
      }
    },
    [user, refreshStatus]
  );

  const verifySubscriptionRef = useCallback(
    async (reference: string) => {
      if (!user || !reference.trim()) return false;
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/subscription/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reference: reference.trim() }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          activated?: boolean;
          alreadyActive?: boolean;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not verify subscription payment.');
          return false;
        }
        setInfo(
          data.alreadyActive
            ? 'Your JN Pro subscription is already active!'
            : 'Payment verified! JN Pro features are now unlocked on your account.'
        );
        await refreshStatus();
        return true;
      } catch {
        setError('Unable to verify subscription payment right now.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, refreshStatus]
  );

  const clearFeedback = useCallback(() => {
    setError(null);
    setInfo(null);
  }, []);

  return {
    status,
    plans,
    featureList,
    proUids,
    loading,
    busy,
    error,
    info,
    refreshStatus,
    startCheckout,
    verifySubscriptionRef,
    clearFeedback,
  };
}
