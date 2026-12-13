import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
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

  const hydratedBlobRef = useRef<string | null>(null);
  const attemptedHydrationRef = useRef(false);

  useEffect(() => {
    attemptedHydrationRef.current = false;
    if (hydratedBlobRef.current) {
      URL.revokeObjectURL(hydratedBlobRef.current);
      hydratedBlobRef.current = null;
    }
    setHydratedUrl(null);
    setIsLoading(true);
    setErrorKind(null);
  }, [src, retryCount]);

  useEffect(() => {
    return () => {
      if (hydratedBlobRef.current) {
        URL.revokeObjectURL(hydratedBlobRef.current);
        hydratedBlobRef.current = null;
      }
    };
  }, []);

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

  const isReels = variant === 'reels';
  const containerSizeClass = isReels
    ? 'w-full h-full'
    : variant === 'profile'
    ? 'w-full min-h-[220px] max-h-[420px]'
    : 'w-full min-h-[240px] max-h-[540px]';

  const videoSizeClass = isReels
    ? 'w-full h-full object-cover cursor-pointer'
    : variant === 'profile'
    ? 'w-full max-h-[420px] object-contain mx-auto bg-black'
    : 'w-full max-h-[540px] object-contain mx-auto bg-black';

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

  return (
    <div className={`relative bg-black flex items-center justify-center overflow-hidden ${containerSizeClass}`}>
      <video
        key={`${postId}_vid_${retryCount}_${hydratedUrl ? 'b' : 's'}`}
        ref={videoRefCallback}
        src={isQuickTimeMov ? undefined : effectiveSrc}
        controls={controls}
        playsInline
        loop
        preload="metadata"
        muted={muted}
        onLoadStart={() => setIsLoading(true)}
        onLoadedMetadata={() => setIsLoading(false)}
        onLoadedData={() => setIsLoading(false)}
        onCanPlay={() => setIsLoading(false)}
        onCanPlayThrough={() => setIsLoading(false)}
        onWaiting={() => setIsLoading(true)}
        onPlaying={() => setIsLoading(false)}
        onEnded={() => setIsLoading(false)}
        onTimeUpdate={() => {
          if (isLoading) setIsLoading(false);
        }}
        onPlay={onPlay}
        onPause={onPause}
        onVolumeChange={onVolumeChange}
        onError={() => void diagnosePlaybackError()}
        onClick={isReels ? onTogglePlay : undefined}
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

      {isReels && isPaused && !isLoading && (
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center bg-black/25 cursor-pointer"
        >
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
            <Play className="w-7 h-7 ml-0.5 fill-current" />
          </div>
        </button>
      )}

      {!isReels && (
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          className="absolute top-3 right-3 z-10 min-h-[38px] min-w-[38px] rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-sm text-white flex items-center justify-center cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
}
