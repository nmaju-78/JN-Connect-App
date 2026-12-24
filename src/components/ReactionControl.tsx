import { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { POST_REACTIONS, POST_REACTION_LABELS } from '../lib/validation';
import type { PostReaction } from '../types';

interface BurstParticle {
  id: number;
  emoji: PostReaction;
  dx: number;
}

function getReactionAnimClass(emoji: string): string {
  switch (emoji) {
    case '❤️':
      return 'animate-jn-react-love';
    case '😂':
      return 'animate-jn-react-haha';
    case '😡':
      return 'animate-jn-react-angry';
    case '👍':
      return 'animate-jn-react-like';
    case '😮':
      return 'animate-jn-react-wow';
    case '😢':
      return 'animate-jn-react-sad';
    case '🔥':
      return 'animate-jn-react-fire';
    default:
      return '';
  }
}

interface ReactionSummaryProps {
  likesCount: number;
  reactionCounts?: Partial<Record<PostReaction, number>>;
  userReaction?: PostReaction;
  variant?: 'light' | 'dark';
}

export function ReactionSummary({
  likesCount,
  reactionCounts,
  userReaction,
  variant = 'light',
}: ReactionSummaryProps) {
  const activeEmojis = POST_REACTIONS.filter((emoji) => (reactionCounts?.[emoji] || 0) > 0).sort(
    (a, b) => (reactionCounts?.[b] || 0) - (reactionCounts?.[a] || 0)
  );

  const fallbackEmojis =
    activeEmojis.length > 0
      ? activeEmojis.slice(0, 3)
      : likesCount > 0
      ? [userReaction || '❤️']
      : [];

  return (
    <div
      className={`inline-flex items-center gap-1.5 text-xs ${
        variant === 'dark' ? 'text-white/85' : 'text-slate-600'
      }`}
    >
      {fallbackEmojis.length > 0 && (
        <span className="inline-flex items-center -space-x-1">
          {fallbackEmojis.map((emoji) => (
            <span
              key={emoji}
              className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] leading-none transition-transform duration-200 ${
                userReaction === emoji ? 'scale-110' : ''
              } ${
                variant === 'dark'
                  ? 'bg-zinc-900 ring-1 ring-white/20'
                  : 'bg-slate-100 ring-1 ring-white'
              }`}
            >
              <span className={getReactionAnimClass(emoji)}>{emoji}</span>
            </span>
          ))}
        </span>
      )}
      <span className="font-mono-num">
        {likesCount} {likesCount === 1 ? 'reaction' : 'reactions'}
      </span>
      {activeEmojis.length > 1 && (
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400">
          {activeEmojis.slice(0, 3).map((emoji) => (
            <span key={emoji} className="font-mono-num">
              {emoji} {reactionCounts?.[emoji] || 0}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

interface ReactionControlProps {
  userReaction?: PostReaction;
  likesCount: number;
  onReact: (emoji: PostReaction) => Promise<void> | void;
  variant?: 'light' | 'dark';
}

export function ReactionControl({
  userReaction,
  likesCount,
  onReact,
  variant = 'light',
}: ReactionControlProps) {
  const [trayOpen, setTrayOpen] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const [bursts, setBursts] = useState<BurstParticle[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const closeTimeoutRef = useRef<number | null>(null);
  const longPressRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const particleIdRef = useRef(0);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setTrayOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
      if (longPressRef.current) window.clearTimeout(longPressRef.current);
    };
  }, []);

  const triggerBurst = (emoji: PostReaction) => {
    setPopKey((k) => k + 1);
    const created: BurstParticle[] = [-26, 0, 26].map((dx) => {
      particleIdRef.current += 1;
      return { id: particleIdRef.current, emoji, dx };
    });
    setBursts((prev) => [...prev.slice(-6), ...created]);
    window.setTimeout(() => {
      const ids = new Set(created.map((p) => p.id));
      setBursts((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 820);
  };

  const openTray = () => {
    if (closeTimeoutRef.current) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setTrayOpen(true);
  };

  const scheduleClose = () => {
    if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
    closeTimeoutRef.current = window.setTimeout(() => setTrayOpen(false), 180);
  };

  const handlePrimaryClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    const targetEmoji = userReaction || '❤️';
    if (!userReaction) {
      triggerBurst(targetEmoji);
    } else {
      setPopKey((k) => k + 1);
    }
    void onReact(targetEmoji);
    setTrayOpen(false);
  };

  const handlePick = (emoji: PostReaction) => {
    setTrayOpen(false);
    if (emoji !== userReaction) {
      triggerBurst(emoji);
    }
    void onReact(emoji);
  };

  const startLongPress = () => {
    longPressTriggeredRef.current = false;
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setTrayOpen(true);
    }, 360);
  };

  const cancelLongPress = () => {
    if (longPressRef.current) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const renderBurstOverlay = () => (
    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-40">
      {popKey > 0 && (
        <span
          key={`ring-${popKey}`}
          className="absolute left-0 top-0 w-9 h-9 rounded-full border-2 border-rose-400/70 animate-jn-reaction-ring"
        />
      )}
      {bursts.map((p) => (
        <span
          key={p.id}
          style={{ ['--jn-dx' as string]: `${p.dx}px` }}
          className="absolute left-0 -top-2 text-lg leading-none animate-jn-reaction-float select-none"
        >
          <span className={getReactionAnimClass(p.emoji)}>{p.emoji}</span>
        </span>
      ))}
    </div>
  );

  if (variant === 'dark') {
    return (
      <div ref={containerRef} className="relative flex flex-col items-center">
        {renderBurstOverlay()}
        {trayOpen && (
          <div className="absolute right-14 bottom-1 z-30 flex items-center gap-0.5 sm:gap-1 px-2 py-1.5 rounded-full bg-zinc-900/95 border border-white/15 shadow-2xl backdrop-blur-md animate-jn-tray-in">
            {POST_REACTIONS.map((emoji) => {
              const selected = userReaction === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  title={POST_REACTION_LABELS[emoji]}
                  aria-label={`React with ${POST_REACTION_LABELS[emoji]}`}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 cursor-pointer ${
                    selected ? 'bg-white/20 ring-2 ring-emerald-400' : 'hover:bg-white/10'
                  }`}
                >
                  <span className={getReactionAnimClass(emoji)}>{emoji}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={handlePrimaryClick}
          onTouchStart={startLongPress}
          onTouchEnd={cancelLongPress}
          onTouchCancel={cancelLongPress}
          onContextMenu={(e) => {
            e.preventDefault();
            setTrayOpen((v) => !v);
          }}
          aria-label="React to reel"
          className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
        >
          <div
            className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md transition-transform active:scale-90 ${
              userReaction ? 'bg-rose-500/90 text-white' : 'bg-black/45 text-white'
            }`}
          >
            {userReaction ? (
              <span key={`emoji-${popKey}-${userReaction}`} className="text-xl leading-none animate-jn-reaction-pop">
                <span className={getReactionAnimClass(userReaction)}>{userReaction}</span>
              </span>
            ) : (
              <Heart className="w-5 h-5" />
            )}
          </div>
          <span className="text-[11px] font-semibold font-mono-num">{likesCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setTrayOpen((v) => !v)}
          className="text-[10px] text-white/75 hover:text-white underline mt-0.5 cursor-pointer"
        >
          React
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseEnter={openTray}
      onMouseLeave={scheduleClose}
      className="relative flex"
    >
      {renderBurstOverlay()}
      {trayOpen && (
        <div
          onMouseEnter={openTray}
          onMouseLeave={scheduleClose}
          className="absolute bottom-full left-0 mb-1.5 z-30 flex items-center gap-0.5 sm:gap-1 px-2 py-1.5 rounded-full bg-white border border-slate-200 shadow-xl animate-jn-tray-in"
        >
          {POST_REACTIONS.map((emoji) => {
            const selected = userReaction === emoji;
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => handlePick(emoji)}
                title={POST_REACTION_LABELS[emoji]}
                aria-label={`React with ${POST_REACTION_LABELS[emoji]}`}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 cursor-pointer ${
                  selected ? 'bg-emerald-50 ring-2 ring-emerald-500' : 'hover:bg-slate-100'
                }`}
              >
                <span className={getReactionAnimClass(emoji)}>{emoji}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 flex items-center">
        <button
          type="button"
          onClick={handlePrimaryClick}
          onTouchStart={startLongPress}
          onTouchEnd={cancelLongPress}
          onTouchCancel={cancelLongPress}
          onContextMenu={(e) => {
            e.preventDefault();
            setTrayOpen((v) => !v);
          }}
          className={`flex-1 min-h-[42px] rounded-l-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            userReaction
              ? 'text-rose-600 bg-rose-50/70'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {userReaction ? (
            <span key={`emoji-${popKey}-${userReaction}`} className="text-base leading-none animate-jn-reaction-pop">
              <span className={getReactionAnimClass(userReaction)}>{userReaction}</span>
            </span>
          ) : (
            <Heart key={`heart-${popKey}`} className="w-4 h-4 transition-transform active:scale-90" />
          )}
          <span>{userReaction ? POST_REACTION_LABELS[userReaction] : 'React'}</span>
        </button>
        <button
          type="button"
          onClick={() => setTrayOpen((v) => !v)}
          aria-label="Choose reaction emoji"
          title="Choose emoji reaction"
          className={`min-h-[42px] px-2 rounded-r-xl text-[11px] font-semibold border-l transition-colors cursor-pointer ${
            userReaction
              ? 'text-rose-600 bg-rose-50/70 border-rose-200/70 hover:bg-rose-100/80'
              : 'text-slate-500 border-slate-100 hover:bg-slate-100'
          }`}
        >
          ▾
        </button>
      </div>
    </div>
  );
}
