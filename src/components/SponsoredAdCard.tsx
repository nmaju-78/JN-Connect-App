import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Crown, Megaphone, MoreHorizontal, X } from 'lucide-react';
import type { FeedAdItem } from '../types';
import { Avatar } from './Avatar';

interface SponsoredAdCardProps {
  ad: FeedAdItem;
  onImpression: (adId: string) => void;
  onClickAd: (ad: FeedAdItem) => Promise<void>;
  onOpenPro: () => void;
  onOpenAdsStudio: () => void;
}

export function SponsoredAdCard({
  ad,
  onImpression,
  onClickAd,
  onOpenPro,
  onOpenAdsStudio,
}: SponsoredAdCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const impressionSentRef = useRef<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || hidden || impressionSentRef.current === ad.id) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.35)) {
          impressionSentRef.current = ad.id;
          onImpression(ad.id);
          observer.disconnect();
        }
      },
      { threshold: [0.35] }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ad.id, hidden, onImpression]);

  if (hidden) {
    return (
      <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-600">
        <span>Ad hidden. Want an ad-free feed forever?</span>
        <button
          type="button"
          onClick={onOpenPro}
          className="font-bold text-emerald-700 hover:underline whitespace-nowrap cursor-pointer"
        >
          Go Ad-Free with Pro
        </button>
      </div>
    );
  }

  return (
    <article
      ref={cardRef}
      className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/90 overflow-hidden shadow-2xs"
    >
      <div className="px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={ad.sponsorAvatar} name={ad.sponsorName} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{ad.sponsorName}</p>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="font-medium text-emerald-700">Sponsored</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">@{ad.sponsorHandle}</span>
            </div>
          </div>
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Ad options"
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-10 z-20 w-56 rounded-2xl bg-white border border-slate-200 shadow-lg py-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenPro();
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Remove ads with JN Pro</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAdsStudio();
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
              >
                <Megaphone className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Advertise your brand</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setHidden(true);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-500 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>Hide this ad</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {ad.imageUrl && !imgFailed ? (
        <button
          type="button"
          onClick={() => void onClickAd(ad)}
          className="block w-full bg-slate-100 aspect-[16/9] overflow-hidden cursor-pointer"
        >
          <img
            src={ad.imageUrl}
            alt={ad.headline}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover hover:scale-[1.01] transition-transform duration-200"
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void onClickAd(ad)}
          className="block w-full text-left bg-slate-900 px-5 py-7 cursor-pointer"
        >
          <p className="font-display text-lg font-extrabold text-white text-balance leading-snug">
            {ad.headline}
          </p>
        </button>
      )}

      <div className="p-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-sm sm:text-[15px] font-bold text-slate-900 text-balance leading-snug">
            {ad.headline}
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-600 mt-1 line-clamp-2 leading-relaxed">
            {ad.body}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onClickAd(ad)}
          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <span>{ad.ctaLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    </article>
  );
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdSenseBannerSlot({
  clientId,
  slotId,
}: {
  clientId: string;
  slotId: string;
}) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!/^ca-pub-\d{10,20}$/.test(clientId) || !/^\d{6,16}$/.test(slotId)) return;
    if (pushedRef.current) return;
    pushedRef.current = true;

    const scriptId = 'jn-adsense-script';
    if (!document.getElementById(scriptId)) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
      s.crossOrigin = 'anonymous';
      document.head.appendChild(s);
    }

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // AdSense blocked or still initializing
    }
  }, [clientId, slotId]);

  if (!/^ca-pub-\d{10,20}$/.test(clientId) || !/^\d{6,16}$/.test(slotId)) return null;

  return (
    <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-3 shadow-2xs overflow-hidden">
      <p className="text-[11px] font-medium text-slate-400 mb-2">Advertisement</p>
      <ins
        className="adsbygoogle block w-full min-h-[90px]"
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
