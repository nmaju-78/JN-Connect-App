import React from 'react';
import { BadgeCheck, Crown } from 'lucide-react';

interface ProBadgeProps {
  uid?: string;
  proUids?: Set<string>;
  isPro?: boolean;
  isOwner?: boolean;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
}

export function ProBadge({
  uid,
  proUids,
  isPro,
  isOwner,
  size = 'sm',
  showLabel = false,
}: ProBadgeProps) {
  const verified = Boolean(isOwner || isPro || (uid && proUids?.has(uid)));
  if (!verified) return null;

  const iconCls =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  if (showLabel) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide shrink-0 ${
          isOwner
            ? 'bg-amber-100 text-amber-800 border border-amber-200'
            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
        }`}
        title={isOwner ? 'JN CONNECT Owner' : 'Verified JN Pro Member'}
      >
        {isOwner ? <Crown className="w-3 h-3" /> : <BadgeCheck className="w-3 h-3" />}
        <span>{isOwner ? 'OWNER' : 'PRO'}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${
        isOwner ? 'text-amber-500' : 'text-emerald-600'
      }`}
      title={isOwner ? 'JN CONNECT Owner' : 'Verified JN Pro'}
      aria-label={isOwner ? 'JN CONNECT Owner' : 'Verified JN Pro'}
    >
      {isOwner ? <Crown className={iconCls} /> : <BadgeCheck className={iconCls} />}
    </span>
  );
}
