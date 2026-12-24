import { useEffect, useState } from 'react';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  presence?: 'online' | 'offline' | null;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const DOT_SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-2 h-2 -bottom-0.5 -right-0.5',
  sm: 'w-2.5 h-2.5 bottom-0 right-0',
  md: 'w-3 h-3 bottom-0 right-0',
  lg: 'w-3.5 h-3.5 bottom-0.5 right-0.5',
  xl: 'w-4 h-4 bottom-1 right-1',
};

export function formatPresenceStatus(
  uid: string,
  onlineUids?: Set<string>,
  lastSeenByUid?: Record<string, number>
): { isOnline: boolean; label: string; shortLabel: string } {
  const isOnline = Boolean(uid && onlineUids?.has(uid));
  if (isOnline) {
    return { isOnline: true, label: 'Active now', shortLabel: 'Online' };
  }
  const lastSeenMs = uid && lastSeenByUid ? lastSeenByUid[uid] : 0;
  if (lastSeenMs && Number.isFinite(lastSeenMs)) {
    const diffMin = Math.max(1, Math.floor((Date.now() - lastSeenMs) / 60_000));
    if (diffMin < 60) {
      return {
        isOnline: false,
        label: `Offline · Active ${diffMin}m ago`,
        shortLabel: `Offline (${diffMin}m ago)`,
      };
    }
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) {
      return {
        isOnline: false,
        label: `Offline · Active ${diffHr}h ago`,
        shortLabel: `Offline (${diffHr}h ago)`,
      };
    }
  }
  return { isOnline: false, label: 'Offline', shortLabel: 'Offline' };
}

export function Avatar({
  src,
  name,
  size = 'md',
  className = '',
  presence = null,
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'JN';

  const core =
    !src || failed ? (
      <div
        className={`${SIZE_CLASSES[size]} rounded-full bg-emerald-950 text-emerald-100 font-display font-bold flex items-center justify-center shrink-0 select-none ${className}`}
        aria-label={name}
      >
        {initials}
      </div>
    ) : (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover bg-slate-200 shrink-0 ${className}`}
      />
    );

  if (!presence) {
    return core;
  }

  const isOnline = presence === 'online';
  return (
    <span className="relative inline-flex shrink-0">
      {core}
      <span
        title={isOnline ? 'Active now (Online)' : 'Offline'}
        aria-label={isOnline ? 'Online' : 'Offline'}
        className={`absolute ${DOT_SIZE_CLASSES[size]} rounded-full ring-2 ring-white ${
          isOnline ? 'bg-emerald-500' : 'bg-slate-300'
        }`}
      />
    </span>
  );
}
