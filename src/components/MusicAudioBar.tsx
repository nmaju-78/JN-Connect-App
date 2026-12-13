import { useEffect, useRef, useState } from 'react';
import { Loader2, Music2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { hydrateMediaFromFirestoreToBlobUrl } from '../lib/media';

interface MusicAudioBarProps {
  musicTitle?: string;
  musicArtist?: string;
  musicUrl?: string;
  variant?: 'light' | 'dark';
}

export function MusicAudioBar({
  musicTitle,
  musicArtist,
  musicUrl,
  variant = 'light',
}: MusicAudioBarProps) {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hydratedUrl, setHydratedUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hydratedBlobRef = useRef<string | null>(null);
  const attemptedHydrationRef = useRef(false);

  useEffect(() => {
    attemptedHydrationRef.current = false;
    setErrorMsg(null);
    setPlaying(false);
    if (hydratedBlobRef.current) {
      URL.revokeObjectURL(hydratedBlobRef.current);
      hydratedBlobRef.current = null;
    }
    setHydratedUrl(null);
    return () => {
      if (hydratedBlobRef.current) {
        URL.revokeObjectURL(hydratedBlobRef.current);
        hydratedBlobRef.current = null;
      }
    };
  }, [musicUrl]);

  if (!musicUrl) return null;

  const activeSrc = hydratedUrl || musicUrl;

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    setErrorMsg(null);
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    setLoading(true);
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
      setErrorMsg('Tap again to play music');
    } finally {
      setLoading(false);
    }
  };

  const handleAudioError = async () => {
    setPlaying(false);
    if (!attemptedHydrationRef.current && musicUrl.startsWith('/api/media/')) {
      attemptedHydrationRef.current = true;
      setLoading(true);
      try {
        const blobUrl = await hydrateMediaFromFirestoreToBlobUrl(musicUrl);
        if (blobUrl) {
          hydratedBlobRef.current = blobUrl;
          setHydratedUrl(blobUrl);
          setErrorMsg(null);
          return;
        }
      } finally {
        setLoading(false);
      }
    }
    setLoading(false);
    setErrorMsg('Audio unavailable');
  };

  return (
    <div
      className={`mx-4 mb-2.5 px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 border ${
        variant === 'dark'
          ? 'bg-black/45 border-white/15 text-white backdrop-blur-md'
          : 'bg-emerald-50/75 border-emerald-200/75 text-slate-900'
      }`}
    >
      <audio
        ref={audioRef}
        src={activeSrc}
        loop
        muted={muted}
        preload="none"
        onPlaying={() => {
          setLoading(false);
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onError={() => void handleAudioError()}
      />

      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={playing ? 'Pause track' : 'Play track'}
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer ${
            variant === 'dark'
              ? 'bg-white/20 hover:bg-white/30 text-white'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }`}
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : playing ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" />
          )}
        </button>
        <div className="min-w-0">
          <p className="text-xs font-bold truncate flex items-center gap-1.5">
            <Music2 className={`w-3.5 h-3.5 shrink-0 ${variant === 'dark' ? 'text-emerald-300' : 'text-emerald-700'}`} />
            <span className="truncate">{musicTitle || 'Background Music'}</span>
          </p>
          <p className={`text-[11px] truncate ${variant === 'dark' ? 'text-white/70' : 'text-slate-500'}`}>
            {errorMsg || musicArtist || 'Attached Audio'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setMuted((m) => !m)}
        aria-label={muted ? 'Unmute music' : 'Mute music'}
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer ${
          variant === 'dark' ? 'hover:bg-white/15 text-white' : 'hover:bg-emerald-100 text-slate-700'
        }`}
      >
        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      </button>
    </div>
  );
}
