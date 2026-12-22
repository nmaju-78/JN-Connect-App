import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AdCampaignRecord,
  AdCtaLabel,
  AdPackageId,
  AdPackageItem,
  AdStatus,
  FeedAdItem,
  MonetizationSettings,
  OwnerRevenueDashboard,
} from '../types';

export interface CreateAdInput {
  packageId: AdPackageId;
  sponsorName: string;
  sponsorHandle: string;
  sponsorAvatar?: string;
  headline: string;
  body: string;
  imageUrl?: string;
  ctaLabel: AdCtaLabel;
  targetUrl: string;
  sourcePostId?: string;
}

export interface CreateOwnerAdInput {
  sponsorName: string;
  sponsorHandle?: string;
  headline: string;
  body: string;
  imageUrl?: string;
  ctaLabel: AdCtaLabel;
  targetUrl: string;
  durationDays: number;
  maxImpressions: number;
  directPaymentNgn: number;
  isHouseAd: boolean;
}

const DEFAULT_SETTINGS: MonetizationSettings = {
  adsEnabled: true,
  adsFrequency: 3,
  adsenseClientId: '',
  adsenseSlotId: '',
  allowSelfServeAds: true,
};

export function useMonetization(user: User | null, isOwner: boolean, isPro: boolean) {
  const [packages, setPackages] = useState<AdPackageItem[]>([]);
  const [feedAds, setFeedAds] = useState<FeedAdItem[]>([]);
  const [myCampaigns, setMyCampaigns] = useState<AdCampaignRecord[]>([]);
  const [adConfig, setAdConfig] = useState<MonetizationSettings>(DEFAULT_SETTINGS);
  const [ownerDashboard, setOwnerDashboard] = useState<OwnerRevenueDashboard | null>(null);
  const [paymentMode, setPaymentMode] = useState<'live' | 'test' | 'unconfigured'>('unconfigured');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [previewAdsAsOwner, setPreviewAdsAsOwner] = useState(false);

  const refreshPackages = useCallback(async () => {
    try {
      const resp = await fetch('/api/ads/packages');
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        packages?: AdPackageItem[];
        paymentMode?: 'live' | 'test' | 'unconfigured';
        allowSelfServeAds?: boolean;
      };
      if (resp.ok && data.ok) {
        if (Array.isArray(data.packages)) setPackages(data.packages);
        if (data.paymentMode) setPaymentMode(data.paymentMode);
        if (typeof data.allowSelfServeAds === 'boolean') {
          setAdConfig((prev) => ({ ...prev, allowSelfServeAds: data.allowSelfServeAds! }));
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const refreshFeedAds = useCallback(async () => {
    if (!user) {
      setFeedAds([]);
      return;
    }
    try {
      const token = await user.getIdToken();
      const url = previewAdsAsOwner && isOwner ? '/api/ads/feed?preview=1' : '/api/ads/feed';
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        adsEnabled?: boolean;
        adsFrequency?: number;
        adsenseClientId?: string;
        adsenseSlotId?: string;
        ads?: FeedAdItem[];
      };
      if (resp.ok && data.ok) {
        setFeedAds(Array.isArray(data.ads) ? data.ads : []);
        setAdConfig((prev) => ({
          ...prev,
          adsEnabled: data.adsEnabled !== false,
          adsFrequency: typeof data.adsFrequency === 'number' ? data.adsFrequency : prev.adsFrequency,
          adsenseClientId: data.adsenseClientId || '',
          adsenseSlotId: data.adsenseSlotId || '',
        }));
      }
    } catch {
      // Ignore transient network errors
    }
  }, [user, isOwner, previewAdsAsOwner]);

  const refreshMyCampaigns = useCallback(async () => {
    if (!user) {
      setMyCampaigns([]);
      return;
    }
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/ads/mine', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        campaigns?: AdCampaignRecord[];
      };
      if (resp.ok && data.ok && Array.isArray(data.campaigns)) {
        setMyCampaigns(data.campaigns);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [user]);

  const refreshOwnerDashboard = useCallback(async () => {
    if (!user || !isOwner) {
      setOwnerDashboard(null);
      return;
    }
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/owner/revenue-dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json().catch(() => ({}))) as OwnerRevenueDashboard & { ok?: boolean };
      if (resp.ok && data.ok) {
        setOwnerDashboard({
          paymentMode: data.paymentMode,
          summary: data.summary,
          settings: data.settings,
          campaigns: data.campaigns,
          recentTransactions: data.recentTransactions,
        });
        setAdConfig(data.settings);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [user, isOwner]);

  useEffect(() => {
    void refreshPackages();
  }, [refreshPackages]);

  useEffect(() => {
    void refreshFeedAds();
    void refreshMyCampaigns();
  }, [refreshFeedAds, refreshMyCampaigns, isPro]);

  useEffect(() => {
    if (isOwner) {
      void refreshOwnerDashboard();
    }
  }, [isOwner, refreshOwnerDashboard]);

  const recordImpression = useCallback(
    async (adId: string) => {
      if (!user || !adId) return;
      try {
        const token = await user.getIdToken();
        await fetch(`/api/ads/${encodeURIComponent(adId)}/impression`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Silent telemetry
      }
    },
    [user]
  );

  const recordClick = useCallback(
    async (adId: string): Promise<string | null> => {
      if (!user || !adId) return null;
      try {
        const token = await user.getIdToken();
        const resp = await fetch(`/api/ads/${encodeURIComponent(adId)}/click`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; targetUrl?: string };
        return resp.ok && data.ok ? data.targetUrl || null : null;
      } catch {
        return null;
      }
    },
    [user]
  );

  const startAdCheckout = useCallback(
    async (input: CreateAdInput): Promise<{ ok: boolean; publishedFree?: boolean }> => {
      if (!user) return { ok: false };
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/ads/initialize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...input,
            callbackUrl: window.location.origin,
            platform: 'web',
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          publishedFree?: boolean;
          message?: string;
          authorizationUrl?: string;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not start ad campaign checkout.');
          return { ok: false };
        }
        if (data.publishedFree) {
          setInfo(data.message || 'Your ad campaign is now live.');
          await Promise.all([refreshFeedAds(), refreshMyCampaigns(), refreshOwnerDashboard()]);
          return { ok: true, publishedFree: true };
        }
        if (data.authorizationUrl) {
          window.location.assign(data.authorizationUrl);
          return { ok: true };
        }
        return { ok: false };
      } catch {
        setError('Unable to reach advertising server right now.');
        return { ok: false };
      } finally {
        setBusy(false);
      }
    },
    [user, refreshFeedAds, refreshMyCampaigns, refreshOwnerDashboard]
  );

  const verifyAdRef = useCallback(
    async (reference: string): Promise<boolean> => {
      if (!user || !reference.trim()) return false;
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/ads/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reference: reference.trim() }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          alreadyActive?: boolean;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not verify ad payment.');
          return false;
        }
        setInfo(
          data.alreadyActive
            ? 'Your ad campaign is already active.'
            : 'Ad payment verified! Your sponsored campaign is now live in the feed.'
        );
        await Promise.all([refreshFeedAds(), refreshMyCampaigns(), refreshOwnerDashboard()]);
        return true;
      } catch {
        setError('Unable to verify ad payment right now.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, refreshFeedAds, refreshMyCampaigns, refreshOwnerDashboard]
  );

  const createOwnerAd = useCallback(
    async (input: CreateOwnerAdInput): Promise<boolean> => {
      if (!user || !isOwner) return false;
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/owner/ads', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(input),
        });
        const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not create direct sponsor ad.');
          return false;
        }
        setInfo('Sponsor campaign published successfully.');
        await Promise.all([refreshFeedAds(), refreshOwnerDashboard()]);
        return true;
      } catch {
        setError('Network error creating sponsor ad.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, isOwner, refreshFeedAds, refreshOwnerDashboard]
  );

  const updateOwnerAdStatus = useCallback(
    async (adId: string, status: AdStatus): Promise<boolean> => {
      if (!user || !isOwner) return false;
      setBusy(true);
      setError(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch(`/api/owner/ads/${encodeURIComponent(adId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status }),
        });
        const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not update campaign status.');
          return false;
        }
        await Promise.all([refreshFeedAds(), refreshOwnerDashboard()]);
        return true;
      } catch {
        setError('Network error updating campaign.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, isOwner, refreshFeedAds, refreshOwnerDashboard]
  );

  const deleteOwnerAd = useCallback(
    async (adId: string): Promise<boolean> => {
      if (!user || !isOwner) return false;
      setBusy(true);
      setError(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch(`/api/owner/ads/${encodeURIComponent(adId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not delete ad campaign.');
          return false;
        }
        setInfo('Ad campaign removed.');
        await Promise.all([refreshFeedAds(), refreshOwnerDashboard()]);
        return true;
      } catch {
        setError('Network error deleting campaign.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, isOwner, refreshFeedAds, refreshOwnerDashboard]
  );

  const saveMonetizationSettings = useCallback(
    async (next: Partial<MonetizationSettings>): Promise<boolean> => {
      if (!user || !isOwner) return false;
      setBusy(true);
      setError(null);
      setInfo(null);
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/owner/monetization-settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(next),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          settings?: MonetizationSettings;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          setError(data.error || 'Could not save monetization settings.');
          return false;
        }
        if (data.settings) setAdConfig(data.settings);
        setInfo('Monetization settings saved.');
        await Promise.all([refreshFeedAds(), refreshOwnerDashboard()]);
        return true;
      } catch {
        setError('Network error saving settings.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [user, isOwner, refreshFeedAds, refreshOwnerDashboard]
  );

  const clearFeedback = useCallback(() => {
    setError(null);
    setInfo(null);
  }, []);

  return {
    packages,
    feedAds,
    myCampaigns,
    adConfig,
    ownerDashboard,
    paymentMode,
    busy,
    error,
    info,
    previewAdsAsOwner,
    setPreviewAdsAsOwner,
    refreshFeedAds,
    refreshMyCampaigns,
    refreshOwnerDashboard,
    recordImpression,
    recordClick,
    startAdCheckout,
    verifyAdRef,
    createOwnerAd,
    updateOwnerAdStatus,
    deleteOwnerAd,
    saveMonetizationSettings,
    clearFeedback,
  };
}
