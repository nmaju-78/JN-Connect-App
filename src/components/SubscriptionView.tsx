import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Check,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AdCampaignRecord,
  AdCtaLabel,
  AdPackageItem,
  AdStatus,
  MonetizationSettings,
  OwnerRevenueDashboard,
  ProPlanItem,
  SubscriptionStatus,
} from '../types';
import type { CreateOwnerAdInput } from '../hooks/useMonetization';
import type { ProFeatureCatalogItem } from '../hooks/useSubscription';

export type MonetizeHubTab = 'pro' | 'advertise' | 'owner';

interface SubscriptionViewProps {
  initialTab?: MonetizeHubTab;
  status: SubscriptionStatus;
  plans: ProPlanItem[];
  featureList: ProFeatureCatalogItem[];
  adPackages: AdPackageItem[];
  myCampaigns: AdCampaignRecord[];
  ownerDashboard: OwnerRevenueDashboard | null;
  previewAdsAsOwner: boolean;
  onTogglePreviewAdsAsOwner: (next: boolean) => void;
  busy: boolean;
  adBusy: boolean;
  error: string | null;
  adError: string | null;
  info: string | null;
  adInfo: string | null;
  onStartCheckout: (plan: 'monthly' | 'yearly') => Promise<void>;
  onVerifyRef: (ref: string) => Promise<boolean>;
  onVerifyAdRef: (ref: string) => Promise<boolean>;
  onOpenAdsStudio: () => void;
  onCreateOwnerAd: (input: CreateOwnerAdInput) => Promise<boolean>;
  onUpdateOwnerAdStatus: (adId: string, status: AdStatus) => Promise<boolean>;
  onDeleteOwnerAd: (adId: string) => Promise<boolean>;
  onSaveMonetizationSettings: (next: Partial<MonetizationSettings>) => Promise<boolean>;
  onRefreshOwnerDashboard: () => Promise<void>;
  onClearFeedback: () => void;
}

const FEATURE_ICONS: Record<string, React.ReactNode> = {
  verifiedBadge: <BadgeCheck className="w-5 h-5 text-emerald-600" />,
  instantLive: <Radio className="w-5 h-5 text-rose-600" />,
  multiLayoutLive: <Crown className="w-5 h-5 text-amber-600" />,
  brandedQrCard: <QrCode className="w-5 h-5 text-emerald-700" />,
  unlimitedGroupsAndPolls: <Users className="w-5 h-5 text-sky-600" />,
  highTransferLimit: <Wallet className="w-5 h-5 text-amber-600" />,
  adFreeFeed: <EyeOff className="w-5 h-5 text-emerald-700" />,
};

const FALLBACK_FEATURES: ProFeatureCatalogItem[] = [
  { id: 'adFreeFeed', title: 'Ad-Free Feed Experience', description: 'Browse posts, photos, and reels cleanly with zero sponsored ads.' },
  { id: 'verifiedBadge', title: 'Verified Pro Badge', description: 'Emerald verified badge across feed, profile, comments, chat, and Add Friends.' },
  { id: 'instantLive', title: 'Instant Go Live', description: 'Bypass the 2,000-follower and 7-month wait to broadcast live right away.' },
  { id: 'multiLayoutLive', title: 'Multi-Layout Live Broadcasts', description: 'Split-screen, game PiP, and multi-grid layouts during live streams.' },
  { id: 'brandedQrCard', title: 'Custom Branded QR Payment Card', description: 'Emerald-obsidian branded QR cards for fast Naira receiving.' },
  { id: 'unlimitedGroupsAndPolls', title: 'Unlimited Group Chats & Polls', description: 'Create unlimited groups up to 50 members and run interactive polls.' },
  { id: 'highTransferLimit', title: '₦1,000,000 Daily Bank Transfer Limit', description: 'Upgrade from ₦100,000/day free limit to ₦1,000,000/day payouts.' },
];

export function SubscriptionView({
  initialTab = 'pro',
  status,
  plans,
  featureList,
  adPackages,
  myCampaigns,
  ownerDashboard,
  previewAdsAsOwner,
  onTogglePreviewAdsAsOwner,
  busy,
  adBusy,
  error,
  adError,
  info,
  adInfo,
  onStartCheckout,
  onVerifyRef,
  onVerifyAdRef,
  onOpenAdsStudio,
  onCreateOwnerAd,
  onUpdateOwnerAdStatus,
  onDeleteOwnerAd,
  onSaveMonetizationSettings,
  onRefreshOwnerDashboard,
  onClearFeedback,
}: SubscriptionViewProps) {
  const [tab, setTab] = useState<MonetizeHubTab>(
    initialTab === 'owner' && !status.isOwner ? 'pro' : initialTab
  );
  const [manualRef, setManualRef] = useState('');
  const [manualAdRef, setManualAdRef] = useState('');

  // Owner direct sponsor ad form state
  const [sponsorName, setSponsorName] = useState('');
  const [headline, setHeadline] = useState('');
  const [adBody, setAdBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('https://');
  const [ctaLabel, setCtaLabel] = useState<AdCtaLabel>('Learn More');
  const [durationDays, setDurationDays] = useState('30');
  const [directPaymentNgn, setDirectPaymentNgn] = useState('0');
  const [maxImpressions, setMaxImpressions] = useState('25000');

  // Owner settings state
  const [adsEnabled, setAdsEnabled] = useState(true);
  const [allowSelfServeAds, setAllowSelfServeAds] = useState(true);
  const [adsFrequency, setAdsFrequency] = useState(3);
  const [adsenseClientId, setAdsenseClientId] = useState('');
  const [adsenseSlotId, setAdsenseSlotId] = useState('');

  useEffect(() => {
    if (initialTab === 'owner' && !status.isOwner) {
      setTab('pro');
    } else {
      setTab(initialTab);
    }
  }, [initialTab, status.isOwner]);

  useEffect(() => {
    if (!ownerDashboard?.settings) return;
    setAdsEnabled(ownerDashboard.settings.adsEnabled);
    setAllowSelfServeAds(ownerDashboard.settings.allowSelfServeAds);
    setAdsFrequency(ownerDashboard.settings.adsFrequency);
    setAdsenseClientId(ownerDashboard.settings.adsenseClientId || '');
    setAdsenseSlotId(ownerDashboard.settings.adsenseSlotId || '');
  }, [ownerDashboard?.settings]);

  const expiresLabel = status.expiresAtMs
    ? new Date(status.expiresAtMs).toLocaleDateString('en-NG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  const activeError = error || adError;
  const activeInfo = info || adInfo;

  const displayPlans =
    plans.length > 0
      ? plans
      : [
          {
            id: 'monthly' as const,
            name: 'JN Pro Monthly',
            priceNgn: 2500,
            durationDays: 30,
            savingsLabel: 'Cancel anytime',
            badge: 'Popular',
          },
          {
            id: 'yearly' as const,
            name: 'JN Pro Yearly',
            priceNgn: 25000,
            durationDays: 365,
            savingsLabel: 'Save ₦5,000 (2 months free)',
            badge: 'Best Value',
          },
        ];

  const displayFeatures = featureList.length > 0 ? featureList : FALLBACK_FEATURES;

  const totalRev = ownerDashboard?.summary.totalRevenueNgn || 0;
  const subRev = ownerDashboard?.summary.subscriptionRevenueNgn || 0;
  const adRev = ownerDashboard?.summary.adRevenueNgn || 0;
  const giftRev = ownerDashboard?.summary.liveGiftFeeRevenueNgn || 0;
  const subShare = totalRev > 0 ? Math.round((subRev / totalRev) * 100) : 34;
  const adShare = totalRev > 0 ? Math.round((adRev / totalRev) * 100) : 33;
  const giftShare = totalRev > 0 ? Math.max(0, 100 - subShare - adShare) : 33;

  const handleOwnerAdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onCreateOwnerAd({
      sponsorName: sponsorName.trim(),
      headline: headline.trim(),
      body: adBody.trim(),
      imageUrl: imageUrl.trim(),
      targetUrl: targetUrl.trim(),
      ctaLabel,
      durationDays: Number(durationDays) || 30,
      maxImpressions: Number(maxImpressions) || 25000,
      directPaymentNgn: Number(directPaymentNgn) || 0,
      isHouseAd: (Number(directPaymentNgn) || 0) === 0,
    });
    if (ok) {
      setSponsorName('');
      setHeadline('');
      setAdBody('');
      setImageUrl('');
      setTargetUrl('https://');
      setDirectPaymentNgn('0');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-1 sm:px-0 py-1 pb-24 space-y-4">
      {/* Header Hero */}
      <div className="rounded-3xl bg-slate-900 text-white p-6 shadow-md">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-emerald-300">JN CONNECT Monetization</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-balance">
            {tab === 'owner'
              ? 'Owner Revenue & Ad Manager'
              : tab === 'advertise'
              ? 'Advertise & Boost Your Posts'
              : 'Go Ad-Free & Unlock JN Pro'}
          </h1>
          <p className="text-sm text-slate-300 max-w-xl">
            {tab === 'owner'
              ? 'Track subscription earnings, paid ad campaigns, direct sponsorships, and Google AdSense settings.'
              : tab === 'advertise'
              ? 'Put your business, product, or post in front of real people in the feed from ₦1,500.'
              : 'Browse without sponsored ads, get the Verified Pro Badge, go Live instantly, and unlock ₦1,000,000 daily bank transfers.'}
          </p>
        </div>

        {/* Clean Segmented Hub Switch */}
        <div className="mt-5 flex items-center gap-1 p-1 rounded-2xl bg-white/10 w-full sm:w-fit overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setTab('pro')}
            className={`px-4 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 ${
              tab === 'pro' ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>JN Pro</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('advertise')}
            className={`px-4 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 ${
              tab === 'advertise' ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Advertise</span>
          </button>
          {status.isOwner && (
            <button
              type="button"
              onClick={() => {
                setTab('owner');
                void onRefreshOwnerDashboard();
              }}
              className={`px-4 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 ${
                tab === 'owner' ? 'bg-amber-400 text-slate-950' : 'text-amber-200 hover:bg-white/10'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Owner Revenue</span>
            </button>
          )}
        </div>
      </div>

      {activeError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-2">
          <span>{activeError}</span>
          <button type="button" onClick={onClearFeedback} className="text-xs font-bold underline cursor-pointer shrink-0">
            Dismiss
          </button>
        </div>
      )}
      {activeInfo && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-2">
          <span>{activeInfo}</span>
          <button type="button" onClick={onClearFeedback} className="text-xs font-bold underline cursor-pointer shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: JN PRO SUBSCRIPTIONS */}
      {tab === 'pro' && (
        <>
          {status.isOwner ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    App Owner Access · Free Forever
                  </p>
                  <p className="text-xs text-slate-600">
                    All Pro features and ad-free browsing are permanently unlocked on your account. Other users pay via Paystack.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('owner')}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Revenue
              </button>
            </div>
          ) : status.isPro ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-emerald-900">
                  JN Pro Active ({status.plan === 'yearly' ? 'Yearly' : 'Monthly'})
                </p>
                <p className="text-xs text-emerald-800/80">
                  {expiresLabel ? `Active through ${expiresLabel}. ` : ''}
                  You are browsing ad-free. Renew any time to extend.
                </p>
              </div>
            </div>
          ) : null}

          {!status.isOwner && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {displayPlans.map((plan) => {
                const isYearly = plan.id === 'yearly';
                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-5 border flex flex-col gap-4 bg-white shadow-2xs ${
                      isYearly ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display font-bold text-base text-slate-900">{plan.name}</h2>
                        <p className="text-xs text-slate-500 mt-0.5">{plan.savingsLabel}</p>
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 shrink-0">
                        {plan.badge}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className="font-display font-extrabold text-3xl text-slate-900 font-mono-num">
                        ₦{plan.priceNgn.toLocaleString('en-NG')}
                      </span>
                      <span className="text-xs text-slate-500">/ {isYearly ? 'year' : 'month'}</span>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onStartCheckout(plan.id)}
                      className={`w-full min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                        isYearly
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                      <span>{status.isPro ? 'Extend Plan' : 'Subscribe with Paystack'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
            <h2 className="font-display font-bold text-base text-slate-900 mb-3">
              Everything included in JN Pro
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {displayFeatures.map((feat) => (
                <div key={feat.id} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-100 flex items-center justify-center shrink-0">
                    {FEATURE_ICONS[feat.id] || <Check className="w-4 h-4 text-emerald-600" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{feat.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{feat.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {!status.isOwner && (
            <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
              <h3 className="font-display font-bold text-sm text-slate-900">
                Already paid on Paystack? Verify reference
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 mb-3">
                Paste your JNPRO reference if you closed the checkout tab before redirecting back.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="JNPRO_MONTHLY_..."
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
                />
                <button
                  type="button"
                  disabled={busy || !manualRef.trim()}
                  onClick={async () => {
                    const ok = await onVerifyRef(manualRef.trim());
                    if (ok) setManualRef('');
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  Verify
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: ADVERTISE & BOOST */}
      {tab === 'advertise' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Launch a Sponsored Feed Campaign
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Promote a shop, event, product, or your own post right inside the For You and Trending feeds. Track real views and clicks.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAdsStudio}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Ad</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(adPackages.length > 0
              ? adPackages
              : [
                  { id: 'starter' as const, name: 'Starter Boost', priceNgn: 1500, durationDays: 3, maxImpressions: 2500, description: 'Boost a post into the feed for 3 days.', badge: 'Quick Boost' },
                  { id: 'growth' as const, name: 'Growth Campaign', priceNgn: 5000, durationDays: 7, maxImpressions: 10000, description: 'Weekly reach across For You and Trending.', badge: 'Most Popular' },
                  { id: 'business' as const, name: 'Business Spotlight', priceNgn: 15000, durationDays: 30, maxImpressions: 40000, description: '30-day priority placement for brands.', badge: 'Best Reach' },
                ]
            ).map((pkg) => (
              <div key={pkg.id} className="bg-white rounded-2xl border border-slate-200/85 p-4 flex flex-col justify-between gap-3 shadow-2xs">
                <div>
                  <p className="text-xs font-semibold text-emerald-700">{pkg.badge}</p>
                  <h3 className="font-display font-bold text-base text-slate-900 mt-0.5">{pkg.name}</h3>
                  <p className="font-mono-num text-2xl font-extrabold text-slate-900 mt-2">
                    ₦{pkg.priceNgn.toLocaleString('en-NG')}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {pkg.durationDays} days · up to {pkg.maxImpressions.toLocaleString()} views
                  </p>
                  <p className="text-xs text-slate-600 mt-2">{pkg.description}</p>
                </div>
                <button
                  type="button"
                  onClick={onOpenAdsStudio}
                  className="w-full min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Choose {pkg.name.split(' ')[0]}
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
            <h3 className="font-display font-bold text-base text-slate-900 mb-3">
              My Ad Campaigns ({myCampaigns.length})
            </h3>
            {myCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500">
                You have not launched any ads yet. Click Create Ad above or tap Boost on any of your feed posts.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myCampaigns.map((c) => (
                  <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{c.headline}</p>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {c.status.toUpperCase()} · {c.impressions.toLocaleString()} views · {c.clicks.toLocaleString()} clicks · {c.ctr}% CTR
                      </p>
                    </div>
                    <span className="text-xs font-bold font-mono-num text-emerald-700 shrink-0">
                      {c.amountPaidNgn > 0 ? `₦${c.amountPaidNgn.toLocaleString('en-NG')}` : 'Owner Free'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
            <h3 className="font-display font-bold text-sm text-slate-900">
              Already paid for an ad on Paystack? Verify reference
            </h3>
            <div className="flex gap-2 mt-3">
              <input
                type="text"
                value={manualAdRef}
                onChange={(e) => setManualAdRef(e.target.value)}
                placeholder="JNAD_GROWTH_..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <button
                type="button"
                disabled={adBusy || !manualAdRef.trim()}
                onClick={async () => {
                  const ok = await onVerifyAdRef(manualAdRef.trim());
                  if (ok) setManualAdRef('');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Verify
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: OWNER REVENUE & AD MANAGER (nmaju78@gmail.com ONLY) */}
      {tab === 'owner' && status.isOwner && (
        <div className="space-y-4">
          {/* KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
              <p className="text-xs text-slate-500">Total Revenue</p>
              <p className="font-mono-num text-xl font-extrabold text-slate-900 mt-1">
                ₦{(ownerDashboard?.summary.totalRevenueNgn || 0).toLocaleString('en-NG')}
              </p>
              <p className="text-[11px] text-emerald-700 mt-1 font-mono-num">
                MRR est: ₦{(ownerDashboard?.summary.mrrEstimateNgn || 0).toLocaleString('en-NG')}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
              <p className="text-xs text-slate-500">Pro Subscribers</p>
              <p className="font-mono-num text-xl font-extrabold text-slate-900 mt-1">
                {ownerDashboard?.summary.activeSubscribers || 0}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                {ownerDashboard?.summary.monthlySubscribers || 0} mo · {ownerDashboard?.summary.yearlySubscribers || 0} yr
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
              <p className="text-xs text-slate-500">Ad Views</p>
              <p className="font-mono-num text-xl font-extrabold text-slate-900 mt-1">
                {(ownerDashboard?.summary.totalImpressions || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                {ownerDashboard?.summary.activeAdsCount || 0} active ads
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
              <p className="text-xs text-slate-500">Ad Clicks &amp; CTR</p>
              <p className="font-mono-num text-xl font-extrabold text-slate-900 mt-1">
                {(ownerDashboard?.summary.totalClicks || 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-emerald-700 mt-1 font-mono-num">
                {ownerDashboard?.summary.avgCtr || 0}% click rate
              </p>
            </div>
          </div>

          {/* Revenue Split Bar + Owner Preview Toggle */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">Revenue Mix</h2>
                <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                  Subscriptions: ₦{subRev.toLocaleString('en-NG')} · Ads: ₦{adRev.toLocaleString('en-NG')} · Live Gifts: ₦{giftRev.toLocaleString('en-NG')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onTogglePreviewAdsAsOwner(!previewAdsAsOwner)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  previewAdsAsOwner
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {previewAdsAsOwner ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{previewAdsAsOwner ? 'Stop Ad Preview' : 'Preview Ads in Feed'}</span>
              </button>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="bg-emerald-600 h-full transition-all"
                style={{ width: `${subShare}%` }}
              />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{ width: `${adShare}%` }}
              />
              <div
                className="bg-rose-500 h-full transition-all"
                style={{ width: `${giftShare}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-600">
              <span>Paystack mode: <strong className="capitalize">{ownerDashboard?.paymentMode || 'unconfigured'}</strong></span>
              <span>Emerald: Subscriptions · Amber: Ads · Rose: Live Gift Fees</span>
            </div>
          </div>

          {/* Add Direct Sponsor / House Ad */}
          <form onSubmit={handleOwnerAdSubmit} className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Add Direct Sponsor or House Ad
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Use this when a brand pays you directly by bank transfer or cash, or to promote your own offers. Leave payment at 0 for a house ad.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={sponsorName}
                onChange={(e) => setSponsorName(e.target.value)}
                placeholder="Sponsor / Business Name"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <input
                type="text"
                required
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Ad Headline"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
            </div>
            <textarea
              rows={2}
              required
              value={adBody}
              onChange={(e) => setAdBody(e.target.value)}
              placeholder="Ad description / offer details..."
              className="w-full px-3 py-2 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white resize-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://... or app:pro"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Image URL (optional)"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <select
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value as AdCtaLabel)}
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              >
                <option value="Learn More">Learn More</option>
                <option value="Shop Now">Shop Now</option>
                <option value="Message Us">Message Us</option>
                <option value="Visit Profile">Visit Profile</option>
                <option value="Upgrade to Pro">Upgrade to Pro</option>
                <option value="Start an Ad">Start an Ad</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <input
                type="number"
                min={1}
                max={365}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                placeholder="Days"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <input
                type="number"
                min={100}
                value={maxImpressions}
                onChange={(e) => setMaxImpressions(e.target.value)}
                placeholder="Max Views"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
              <input
                type="number"
                min={0}
                value={directPaymentNgn}
                onChange={(e) => setDirectPaymentNgn(e.target.value)}
                placeholder="Amount Paid (₦)"
                className="h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={adBusy}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {adBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Publish Sponsor Ad</span>
            </button>
          </form>

          {/* Ad Settings & Google AdSense */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Ad Delivery &amp; Google AdSense Settings
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800">Show Sponsored Ads to Free Users</span>
                <input
                  type="checkbox"
                  checked={adsEnabled}
                  onChange={(e) => setAdsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800">Allow Self-Serve Paid Ads</span>
                <input
                  type="checkbox"
                  checked={allowSelfServeAds}
                  onChange={(e) => setAllowSelfServeAds(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Ad Every N Posts</label>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={adsFrequency}
                  onChange={(e) => setAdsFrequency(Number(e.target.value) || 3)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">AdSense Publisher ID</label>
                <input
                  type="text"
                  value={adsenseClientId}
                  onChange={(e) => setAdsenseClientId(e.target.value)}
                  placeholder="ca-pub-..."
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">AdSense Slot ID</label>
                <input
                  type="text"
                  value={adsenseSlotId}
                  onChange={(e) => setAdsenseSlotId(e.target.value)}
                  placeholder="1234567890"
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={adBusy}
              onClick={() =>
                void onSaveMonetizationSettings({
                  adsEnabled,
                  allowSelfServeAds,
                  adsFrequency,
                  adsenseClientId,
                  adsenseSlotId,
                })
              }
              className="min-h-[40px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              Save Ad Settings
            </button>
          </div>

          {/* All Campaigns */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
            <h2 className="font-display text-base font-bold text-slate-900 mb-3">
              Active &amp; Past Campaigns ({ownerDashboard?.campaigns.length || 0})
            </h2>
            <div className="divide-y divide-slate-100">
              {(ownerDashboard?.campaigns || []).map((c) => (
                <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {c.sponsorName} · {c.headline}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                      {c.status.toUpperCase()} · {c.impressions.toLocaleString()} views · {c.clicks.toLocaleString()} clicks · {c.ctr}% CTR ·{' '}
                      {c.amountPaidNgn > 0 ? `₦${c.amountPaidNgn.toLocaleString('en-NG')}` : 'House Ad'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={adBusy}
                      onClick={() =>
                        void onUpdateOwnerAdStatus(c.id, c.status === 'active' ? 'paused' : 'active')
                      }
                      aria-label={c.status === 'active' ? 'Pause ad' : 'Resume ad'}
                      className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      {c.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{c.status === 'active' ? 'Pause' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adBusy}
                      onClick={() => void onDeleteOwnerAd(c.id)}
                      aria-label="Delete ad"
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Revenue Transactions */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs">
            <h2 className="font-display text-base font-bold text-slate-900 mb-3">
              Recent Earnings
            </h2>
            {(ownerDashboard?.recentTransactions || []).length === 0 ? (
              <p className="text-xs text-slate-500">
                Completed Paystack subscriptions, boosted posts, and direct sponsorships will appear here automatically.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(ownerDashboard?.recentTransactions || []).map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{tx.label}</p>
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        {tx.kind === 'subscription' ? 'Subscription' : 'Advertising'}
                        {tx.reference ? ` · ${tx.reference}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold font-mono-num text-emerald-700 shrink-0">
                      +₦{tx.amountNgn.toLocaleString('en-NG')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
