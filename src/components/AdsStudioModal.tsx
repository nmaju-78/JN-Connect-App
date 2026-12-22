import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Loader2, Megaphone, X } from 'lucide-react';
import type {
  AdCtaLabel,
  AdPackageId,
  AdPackageItem,
  BoostPostDraft,
  PublicProfile,
} from '../types';
import type { CreateAdInput } from '../hooks/useMonetization';
import { Avatar } from './Avatar';

interface AdsStudioModalProps {
  open: boolean;
  currentUser: PublicProfile;
  isOwner: boolean;
  packages: AdPackageItem[];
  initialDraft?: BoostPostDraft | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: CreateAdInput) => Promise<{ ok: boolean; publishedFree?: boolean }>;
}

const CTA_OPTIONS: AdCtaLabel[] = [
  'Learn More',
  'Shop Now',
  'Message Us',
  'Visit Profile',
];

const FALLBACK_PACKAGES: AdPackageItem[] = [
  {
    id: 'starter',
    name: 'Starter Boost',
    priceNgn: 1500,
    durationDays: 3,
    maxImpressions: 2500,
    description: 'Boost a post or offer into the main feed for 3 days.',
    badge: 'Quick Boost',
  },
  {
    id: 'growth',
    name: 'Growth Campaign',
    priceNgn: 5000,
    durationDays: 7,
    maxImpressions: 10000,
    description: 'Weekly sponsored reach across For You and Trending feeds.',
    badge: 'Most Popular',
  },
  {
    id: 'business',
    name: 'Business Spotlight',
    priceNgn: 15000,
    durationDays: 30,
    maxImpressions: 40000,
    description: '30-day priority placement for shops, creators, and brands.',
    badge: 'Best Reach',
  },
];

export function AdsStudioModal({
  open,
  currentUser,
  isOwner,
  packages,
  initialDraft,
  busy,
  error,
  onClose,
  onSubmit,
}: AdsStudioModalProps) {
  const pkgList = packages.length > 0 ? packages : FALLBACK_PACKAGES;
  const [selectedPkg, setSelectedPkg] = useState<AdPackageId>('growth');
  const [sponsorName, setSponsorName] = useState(currentUser.displayName);
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState<AdCtaLabel>('Learn More');
  const [targetUrl, setTargetUrl] = useState(`app:profile:${currentUser.uid}`);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSponsorName(currentUser.displayName);
    setHeadline(initialDraft?.headline || '');
    setBody(initialDraft?.body || '');
    setImageUrl(initialDraft?.imageUrl || '');
    setCtaLabel(initialDraft?.ctaLabel || (initialDraft?.sourcePostId ? 'Visit Profile' : 'Learn More'));
    setTargetUrl(initialDraft?.targetUrl || `app:profile:${currentUser.uid}`);
    setLocalError(null);
  }, [open, initialDraft, currentUser.displayName, currentUser.uid]);

  if (!open) return null;

  const activePkg = pkgList.find((p) => p.id === selectedPkg) || pkgList[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (headline.trim().length < 4) {
      setLocalError('Please enter a headline of at least 4 characters.');
      return;
    }
    if (body.trim().length < 8) {
      setLocalError('Please enter a short description of at least 8 characters.');
      return;
    }
    if (!targetUrl.trim()) {
      setLocalError('Please enter a destination link or keep your JN CONNECT profile link.');
      return;
    }
    const result = await onSubmit({
      packageId: selectedPkg,
      sponsorName: sponsorName.trim() || currentUser.displayName,
      sponsorHandle: currentUser.handle,
      sponsorAvatar:
        currentUser.avatarUrl && !currentUser.avatarUrl.startsWith('data:')
          ? currentUser.avatarUrl
          : '/icon.svg',
      headline: headline.trim(),
      body: body.trim(),
      imageUrl: imageUrl.trim(),
      ctaLabel,
      targetUrl: targetUrl.trim(),
      sourcePostId: initialDraft?.sourcePostId,
    });
    if (result.ok && result.publishedFree) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {initialDraft?.sourcePostId ? 'Boost Post' : 'Create Sponsored Ad'}
              </h2>
              <p className="text-xs text-slate-500">
                {isOwner ? 'Owner account · publish immediately for free' : 'Pay once via Paystack · live right away'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ad studio"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {(localError || error) && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {localError || error}
            </div>
          )}

          {/* Package Picker */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700">Choose Reach Package</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {pkgList.map((pkg) => {
                const active = pkg.id === selectedPkg;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => setSelectedPkg(pkg.id)}
                    className={`text-left p-3 rounded-2xl border transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900">{pkg.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                    </div>
                    <p className="font-mono-num text-base font-extrabold text-emerald-700 mt-1">
                      ₦{pkg.priceNgn.toLocaleString('en-NG')}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {pkg.durationDays}d · {pkg.maxImpressions.toLocaleString()} views
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Brand / Sponsor Name</label>
              <input
                type="text"
                maxLength={50}
                value={sponsorName}
                onChange={(e) => setSponsorName(e.target.value)}
                placeholder="Your Business Name"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Button Label</label>
              <select
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value as AdCtaLabel)}
                className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              >
                {CTA_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Ad Headline</label>
            <input
              type="text"
              maxLength={90}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Weekend Promo — 20% Off All Orders in Lagos"
              className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Short Description</label>
            <textarea
              rows={2}
              maxLength={280}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tell people why they should click or message you..."
              className="w-full px-3 py-2 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Destination Link</label>
              <input
                type="text"
                maxLength={500}
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://yourshop.com"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Image URL (optional)</label>
              <input
                type="text"
                maxLength={1000}
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or keep post photo"
                className="w-full h-10 px-3 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:bg-white"
              />
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Feed Preview</p>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center gap-2.5 bg-white">
                <Avatar src={currentUser.avatarUrl} name={sponsorName || currentUser.displayName} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {sponsorName || currentUser.displayName}
                  </p>
                  <p className="text-[11px] text-emerald-700 font-medium">Sponsored</p>
                </div>
              </div>
              {imageUrl && (
                <div className="aspect-[16/9] bg-slate-200 overflow-hidden">
                  <img
                    src={imageUrl}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {headline || 'Your ad headline appears here'}
                  </p>
                  <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                    {body || 'Your short offer description appears here.'}
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                  <span>{ctaLabel}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Megaphone className="w-4 h-4" />}
            <span>
              {isOwner
                ? `Publish ${activePkg.name} Free (Owner)`
                : `Pay ₦${activePkg.priceNgn.toLocaleString('en-NG')} & Launch Ad`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
