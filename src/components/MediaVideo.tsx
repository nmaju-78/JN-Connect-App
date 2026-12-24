import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Gauge,
  Loader2,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { hydrateMediaFromFirestoreToBlobUrl } from '../lib/media';

interface MediaVideoProps {
  postId: string;
  src: string;
  videoRefCallback: (el: HTMLVideoElement | null) => void;
  muted: boolean;
  controls?: boolean;
  variant?: 'feed' | 'reels' | 'profile';
  isPaused?: boolean;
  isMine?: boolean;
  onTogglePlay?: () => void;
  onToggleMute: () => void;
  onPlay: () => void;
  onPause: () => void;
  onVolumeChange: () => void;
  onDeletePost?: () => Promise<void> | void;
}

type VideoErrorKind = 'missing' | 'codec' | null;

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function MediaVideo({
  postId,
  src,
  videoRefCallback,
  muted,
  controls = true,
  variant = 'feed',
  isPaused = false,
  isMine = false,
  onTogglePlay,
  onToggleMute,
  onPlay,
  onPause,
  onVolumeChange,
  onDeletePost,
}: MediaVideoProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<VideoErrorKind>(null);
  const [deleting, setDeleting] = useState(false);
  const [hydratedUrl, setHydratedUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [skipFeedback, setSkipFeedback] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoRefCallbackRef = useRef(videoRefCallback);
  videoRefCallbackRef.current = videoRefCallback;
  const hydratedBlobRef = useRef<string | null>(null);
  const attemptedHydrationRef = useRef(false);
  const skipTimerRef = useRef<number | null>(null);
  const waitingTimerRef = useRef<number | null>(null);

  const clearWaitingTimer = useCallback(() => {
    if (waitingTimerRef.current !== null) {
      window.clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
    }
  }, []);

  const clearLoadingState = useCallback(() => {
    clearWaitingTimer();
    setIsLoading(false);
  }, [clearWaitingTimer]);

  const attachVideoRef = useCallback((el: HTMLVideoElement | null) => {
    localVideoRef.current = el;
    videoRefCallbackRef.current(el);
  }, []);

  useEffect(() => {
    attemptedHydrationRef.current = false;
    clearWaitingTimer();
    if (hydratedBlobRef.current) {
      URL.revokeObjectURL(hydratedBlobRef.current);
      hydratedBlobRef.current = null;
    }
    setHydratedUrl(null);
    setIsLoading(true);
    setErrorKind(null);
    setCurrentTime(0);
    setDuration(0);
    setSkipFeedback(null);
  }, [src, retryCount, clearWaitingTimer]);

  useEffect(() => {
    return () => {
      clearWaitingTimer();
      if (skipTimerRef.current) {
        window.clearTimeout(skipTimerRef.current);
      }
      if (hydratedBlobRef.current) {
        URL.revokeObjectURL(hydratedBlobRef.current);
        hydratedBlobRef.current = null;
      }
    };
  }, [clearWaitingTimer]);

  const playbackRate = SPEED_OPTIONS[speedIndex];
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const rawEffectiveSrc =
    retryCount > 0
      ? `${src}${src.includes('?') ? '&' : '?'}v=${retryCount}`
      : src;
  const effectiveSrc = hydratedUrl || rawEffectiveSrc;

  const diagnosePlaybackError = async () => {
    if (!attemptedHydrationRef.current && src.startsWith('/api/media/')) {
      attemptedHydrationRef.current = true;
      setIsLoading(true);
      try {
        const blobUrl = await hydrateMediaFromFirestoreToBlobUrl(src);
        if (blobUrl) {
          hydratedBlobRef.current = blobUrl;
          setHydratedUrl(blobUrl);
          setErrorKind(null);
          return;
        }
      } catch {
        // Proceed to standard error probe
      }
    }

    setIsLoading(false);
    try {
      const resp = await fetch(src, { method: 'HEAD', cache: 'no-store' });
      if (resp.status === 404 || resp.status === 410) {
        setErrorKind('missing');
        return;
      }
    } catch {
      // Network/CORS probe failed; keep codec/network guidance
    }
    setErrorKind('codec');
  };

  const handleRetry = () => {
    setErrorKind(null);
    setIsLoading(true);
    setRetryCount((prev) => prev + 1);
  };

  const handleDelete = async () => {
    if (!onDeletePost || deleting) return;
    setDeleting(true);
    try {
      await onDeletePost();
    } finally {
      setDeleting(false);
    }
  };

  const toggleLocalPlay = () => {
    if (onTogglePlay) {
      onTogglePlay();
      return;
    }
    const vid = localVideoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => undefined);
    } else {
      vid.pause();
    }
  };

  const cycleSpeed = () => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_OPTIONS.length);
  };

  const handleSeek = (val: number) => {
    const vid = localVideoRef.current;
    if (!vid || !Number.isFinite(val)) return;
    vid.currentTime = val;
    setCurrentTime(val);
  };

  const seekBySeconds = (deltaSeconds: number) => {
    const vid = localVideoRef.current;
    if (!vid) return;
    const totalDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : duration;
    const maxTime = totalDur > 0 ? totalDur : Infinity;
    const nextTime = Math.max(0, Math.min(maxTime, (vid.currentTime || 0) + deltaSeconds));
    vid.currentTime = nextTime;
    setCurrentTime(nextTime);
    setSkipFeedback(deltaSeconds < 0 ? '-10s' : '+10s');
    if (skipTimerRef.current) {
      window.clearTimeout(skipTimerRef.current);
    }
    skipTimerRef.current = window.setTimeout(() => {
      setSkipFeedback(null);
    }, 650);
  };

  const handlePiP = async () => {
    const vid = localVideoRef.current;
    if (!vid || !('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement === vid) {
        await document.exitPictureInPicture();
      } else {
        await vid.requestPictureInPicture();
      }
    } catch {
      // ignore PiP restriction
    }
  };

  const handleFullscreen = () => {
    const vid = localVideoRef.current;
    if (!vid) return;
    if (vid.requestFullscreen) {
      void vid.requestFullscreen().catch(() => undefined);
    }
  };

  const isReels = variant === 'reels';
  const isFeed = variant === 'feed';
  const containerSizeClass = isReels
    ? 'w-full h-full'
    : variant === 'profile'
    ? 'w-full min-h-[220px] max-h-[420px]'
    : 'w-full min-h-[260px] max-h-[680px] sm:max-h-[720px]';

  const videoSizeClass = isReels
    ? 'w-full h-full object-cover cursor-pointer'
    : variant === 'profile'
    ? 'w-full max-h-[420px] object-contain mx-auto bg-black'
    : 'w-full max-h-[680px] sm:max-h-[720px] object-cover mx-auto bg-black cursor-pointer';

  if (errorKind) {
    return (
      <div
        className={`relative bg-zinc-950 flex flex-col items-center justify-center px-6 py-12 text-center ${
          isReels ? 'w-full h-full' : 'min-h-[240px]'
        }`}
      >
        <p className="text-sm font-semibold text-white">
          {errorKind === 'missing' ? 'Video no longer on server' : 'Video unavailable in preview'}
        </p>
        <p className="text-xs text-zinc-400 leading-relaxed max-w-xs mt-1.5">
          {errorKind === 'missing'
            ? 'This video was uploaded before persistent storage was enabled and was lost during an earlier server restart. Tap Remove Post and re-upload it so it stays saved.'
            : 'This video could not be decoded in this browser preview. Retry or open it directly.'}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleRetry}
            className="min-h-[40px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          {errorKind === 'codec' && (
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Video</span>
            </a>
          )}
          {errorKind === 'missing' && isMine && onDeletePost && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleting}
              className="min-h-[40px] px-4 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>Remove Post</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const cleanSrc = effectiveSrc.split('?')[0].split('#')[0].toLowerCase();
  const isQuickTimeMov = cleanSrc.endsWith('.mov');
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const supportsPiP = typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  return (
    <div className={`group relative bg-black flex items-center justify-center overflow-hidden ${containerSizeClass}`}>
      <video
        key={`${postId}_vid_${retryCount}_${hydratedUrl ? 'b' : 's'}`}
        ref={attachVideoRef}
        src={isQuickTimeMov ? undefined : effectiveSrc}
        controls={false}
        playsInline
        loop
        preload="metadata"
        muted={muted}
        onLoadStart={() => {
          const vid = localVideoRef.current;
          if (!vid || vid.readyState < 2) {
            setIsLoading(true);
          }
        }}
        onLoadedMetadata={(e) => {
          clearLoadingState();
          const vid = e.currentTarget;
          vid.playbackRate = playbackRate;
          if (Number.isFinite(vid.duration)) setDuration(vid.duration);
        }}
        onLoadedData={clearLoadingState}
        onCanPlay={clearLoadingState}
        onCanPlayThrough={clearLoadingState}
        onSeeked={clearLoadingState}
        onWaiting={(e) => {
          const vid = e.currentTarget;
          if (vid.paused || vid.seeking || vid.readyState >= 3) return;
          clearWaitingTimer();
          waitingTimerRef.current = window.setTimeout(() => {
            const current = localVideoRef.current;
            if (current && !current.paused && !current.seeking && current.readyState < 3) {
              setIsLoading(true);
            }
          }, 280);
        }}
        onPlaying={() => {
          clearLoadingState();
          setPlaying(true);
        }}
        onEnded={clearLoadingState}
        onTimeUpdate={(e) => {
          clearLoadingState();
          const vid = e.currentTarget;
          setCurrentTime(vid.currentTime || 0);
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration(vid.duration);
          }
        }}
        onPlay={() => {
          clearLoadingState();
          setPlaying(true);
          onPlay();
        }}
        onPause={() => {
          clearWaitingTimer();
          setPlaying(false);
          onPause();
        }}
        onVolumeChange={onVolumeChange}
        onError={() => {
          clearWaitingTimer();
          void diagnosePlaybackError();
        }}
        onClick={toggleLocalPlay}
        className={videoSizeClass}
      >
        {isQuickTimeMov && (
          <source
            src={effectiveSrc}
            type="video/mp4"
            onError={() => void diagnosePlaybackError()}
          />
        )}
      </video>

      {isLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
          <div className="px-3.5 py-2 rounded-full bg-black/70 text-white text-xs font-medium inline-flex items-center gap-2 backdrop-blur-xs">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading video...</span>
          </div>
        </div>
      )}

      {skipFeedback && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="px-4 py-2 rounded-full bg-black/75 border border-white/15 backdrop-blur-md text-white text-sm font-bold font-mono-num shadow-lg">
            {skipFeedback}
          </div>
        </div>
      )}

      {isReels && isPaused && !isLoading && (
        <button
          type="button"
          onClick={toggleLocalPlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center bg-black/25 cursor-pointer"
        >
          <div className="w-16 h-16 rounded-full bg-black/65 border border-white/20 backdrop-blur-md text-white flex items-center justify-center shadow-lg">
            <Play className="w-7 h-7 ml-0.5 fill-current" />
          </div>
        </button>
      )}

      {/* Reels Scrubber + Previous 10s / Play-Pause / Next 10s Transport Bar */}
      {isReels && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 bottom-[60px] lg:bottom-0 z-20 px-3 pt-4 pb-2.5 bg-gradient-to-t from-black/90 via-black/65 to-transparent space-y-2"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
              {duration > 0 && (
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek reel"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              )}
            </div>
            <span className="text-[10px] font-mono-num text-white/85 shrink-0">
              {formatVideoTime(currentTime)}/{formatVideoTime(duration)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBySeconds(-10);
                }}
                aria-label="Previous 10 seconds"
                title="Previous 10 seconds"
                className="min-h-[36px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>10s</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLocalPlay();
                }}
                aria-label={isPaused || !playing ? 'Play reel' : 'Pause reel'}
                title={isPaused || !playing ? 'Play' : 'Pause'}
                className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center shadow cursor-pointer shrink-0"
              >
                {isPaused || !playing ? (
                  <Play className="w-4 h-4 ml-0.5 fill-current" />
                ) : (
                  <Pause className="w-4 h-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  seekBySeconds(10);
                }}
                aria-label="Next 10 seconds"
                title="Next 10 seconds"
                className="min-h-[36px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>10s</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleSpeed();
              }}
              aria-label="Playback speed"
              className="min-h-[32px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-mono-num font-bold cursor-pointer"
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      )}

      {/* Facebook-Style Home Feed Video: clean edge-to-edge playback with bottom-right mute toggle only */}
      {isFeed && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          className="absolute bottom-3 right-3 z-10 w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-sm text-white flex items-center justify-center shadow-sm cursor-pointer transition-colors"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}

      {/* Profile Enhanced Video Controls */}
      {!isReels && !isFeed && (
        <>
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label="Playback speed"
              className="min-h-[36px] px-2.5 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-sm text-white text-[11px] font-mono-num font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{playbackRate}x</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute video' : 'Mute video'}
              className="min-h-[36px] min-w-[36px] rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-sm text-white flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {controls && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 z-10 px-3 py-2 bg-gradient-to-t from-black/85 via-black/55 to-transparent flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => seekBySeconds(-10)}
                aria-label="Previous 10 seconds"
                title="-10s"
                className="min-h-[34px] px-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">10s</span>
              </button>

              <button
                type="button"
                onClick={toggleLocalPlay}
                aria-label={playing ? 'Pause video' : 'Play video'}
                className="min-h-[34px] min-w-[34px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => seekBySeconds(10)}
                aria-label="Next 10 seconds"
                title="+10s"
                className="min-h-[34px] px-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span className="hidden sm:inline">10s</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 1}
                step={0.1}
                value={duration > 0 ? currentTime : 0}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Seek video timeline"
                className="flex-1 accent-emerald-500 h-1.5 cursor-pointer"
              />

              <span className="text-[11px] font-mono-num text-white/90 shrink-0">
                {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
              </span>

              {supportsPiP && (
                <button
                  type="button"
                  onClick={() => void handlePiP()}
                  aria-label="Picture in picture"
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Fullscreen video"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
