import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Globe,
  Loader2,
  Music2,
  Pause,
  Play,
  Upload,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  isAudioFile,
  MAX_AUDIO_SIZE_BYTES,
  uploadAudioFile,
} from '../lib/media';
import { validateAudioUrl, VALIDATION } from '../lib/validation';
import type { MusicCatalogTrack, MusicSource } from '../types';

export interface MusicSelection {
  musicTitle: string;
  musicArtist: string;
  musicUrl: string;
  musicSource: MusicSource;
}

interface MusicPickerProps {
  value: MusicSelection | null;
  disabled?: boolean;
  onChange: (next: MusicSelection | null) => void;
}

type PickerTab = 'library' | 'file' | 'online';

export function MusicPicker({ value, disabled = false, onChange }: MusicPickerProps) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<PickerTab>('library');
  const [catalog, setCatalog] = useState<MusicCatalogTrack[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [onlineUrl, setOnlineUrl] = useState('');
  const [onlineTitle, setOnlineTitle] = useState('');
  const [onlineArtist, setOnlineArtist] = useState('');

  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [previewPlayingUrl, setPreviewPlayingUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  useEffect(() => {
    if (!expanded || tab !== 'library' || catalog.length > 0) return;
    let cancelled = false;
    setLoadingCatalog(true);
    setCatalogError(null);
    fetch('/api/music/catalog')
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Unable to load music library.');
        const data = (await resp.json()) as { tracks?: MusicCatalogTrack[] };
        if (!cancelled) {
          setCatalog(Array.isArray(data.tracks) ? data.tracks : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalogError(err instanceof Error ? err.message : 'Unable to load music library.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, tab, catalog.length]);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPreviewPlayingUrl(null);
  };

  const togglePreview = (url: string) => {
    if (!url) return;
    if (previewPlayingUrl === url) {
      stopPreview();
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.loop = true;
      audioRef.current.onended = () => setPreviewPlayingUrl(null);
      audioRef.current.onerror = () => {
        setPreviewPlayingUrl(null);
        setError('Could not preview this audio track in the browser.');
      };
    }
    setError(null);
    audioRef.current.src = url;
    void audioRef.current
      .play()
      .then(() => setPreviewPlayingUrl(url))
      .catch(() => setError('Tap play again to preview audio.'));
  };

  const handleSelectCatalogTrack = (track: MusicCatalogTrack) => {
    stopPreview();
    onChange({
      musicTitle: track.title.slice(0, VALIDATION.MUSIC_TITLE_MAX),
      musicArtist: track.artist.slice(0, VALIDATION.MUSIC_ARTIST_MAX),
      musicUrl: track.url,
      musicSource: 'library',
    });
    setExpanded(false);
  };

  const handleAudioFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    setError(null);
    if (!isAudioFile(file)) {
      setError('Select an MP3, M4A, AAC, WAV, OGG, FLAC, or Opus audio file.');
      return;
    }
    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setError(`Audio file (${formatFileSize(file.size)}) exceeds the 25 MB limit.`);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setUploadingAudio(true);
    setUploadProgress(5);

    try {
      const uploadedUrl = await uploadAudioFile(
        file,
        (pct) => setUploadProgress(pct),
        controller.signal
      );
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      onChange({
        musicTitle: (cleanName || 'My Audio Track').slice(0, VALIDATION.MUSIC_TITLE_MAX),
        musicArtist: 'Device Audio',
        musicUrl: uploadedUrl,
        musicSource: 'file',
      });
      stopPreview();
      setExpanded(false);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('cancelled'))) {
        setError(err instanceof Error ? err.message : 'Unable to upload audio track.');
      }
    } finally {
      abortRef.current = null;
      setUploadingAudio(false);
      setUploadProgress(0);
    }
  };

  const handleApplyOnlineUrl = () => {
    setError(null);
    const urlErr = validateAudioUrl(onlineUrl);
    if (urlErr) {
      setError(urlErr);
      return;
    }
    const cleanUrl = onlineUrl.trim();
    const inferredName = cleanUrl.split('/').pop()?.split('?')[0]?.replace(/\.[^/.]+$/, '') || 'Online Audio';
    onChange({
      musicTitle: (onlineTitle.trim() || inferredName).slice(0, VALIDATION.MUSIC_TITLE_MAX),
      musicArtist: (onlineArtist.trim() || 'Online Track').slice(0, VALIDATION.MUSIC_ARTIST_MAX),
      musicUrl: cleanUrl,
      musicSource: 'online',
    });
    stopPreview();
    setExpanded(false);
  };

  if (value && value.musicUrl) {
    const isPlaying = previewPlayingUrl === value.musicUrl;
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => togglePreview(value.musicUrl)}
              aria-label={isPlaying ? 'Pause selected music' : 'Preview selected music'}
              className="w-9 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {value.musicTitle || 'Attached Music'}
              </p>
              <p className="text-[11px] text-emerald-800 truncate">
                {value.musicArtist || 'Audio'} ·{' '}
                {value.musicSource === 'file'
                  ? 'Uploaded File'
                  : value.musicSource === 'online'
                  ? 'Online URL'
                  : 'Music Library'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                stopPreview();
                setExpanded((v) => !v);
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
            >
              Change
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                stopPreview();
                onChange(null);
              }}
              aria-label="Remove music"
              className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-rose-100 text-slate-500 hover:text-rose-700 flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            maxLength={VALIDATION.MUSIC_TITLE_MAX}
            disabled={disabled}
            value={value.musicTitle}
            onChange={(e) => onChange({ ...value, musicTitle: e.target.value })}
            placeholder="Track title"
            className="min-h-[34px] px-2.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-900 focus:outline-none"
          />
          <input
            type="text"
            maxLength={VALIDATION.MUSIC_ARTIST_MAX}
            disabled={disabled}
            value={value.musicArtist}
            onChange={(e) => onChange({ ...value, musicArtist: e.target.value })}
            placeholder="Artist name"
            className="min-h-[34px] px-2.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-900 focus:outline-none"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setError(null);
          setExpanded((v) => !v);
        }}
        className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
      >
        <span className="flex items-center gap-2">
          <Music2 className="w-4 h-4 text-emerald-600" />
          <span>Add Music (Device File, Library, or Online URL)</span>
        </span>
        <span className="text-emerald-700 font-bold">{expanded ? 'Hide' : 'Choose'}</span>
      </button>

      {expanded && (
        <div className="p-3 pt-2 border-t border-slate-100 space-y-3 bg-slate-50/70">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'library', label: 'Library' },
                { id: 'file', label: 'Device File' },
                { id: 'online', label: 'Online URL' },
              ] as Array<{ id: PickerTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={uploadingAudio}
                onClick={() => {
                  setError(null);
                  setTab(t.id);
                }}
                className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'library' && (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
              {loadingCatalog ? (
                <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Loading tracks...</span>
                </div>
              ) : catalogError ? (
                <p className="text-xs text-rose-600 py-3 text-center">{catalogError}</p>
              ) : (
                catalog.map((track) => {
                  const playing = previewPlayingUrl === track.url;
                  return (
                    <div
                      key={track.id}
                      className="p-2.5 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => togglePreview(track.url)}
                          aria-label={playing ? `Pause ${track.title}` : `Preview ${track.title}`}
                          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                        </button>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{track.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {track.artist} · {track.genre} · {track.durationSec}s
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectCatalogTrack(track)}
                        className="min-h-[32px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Use</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'file' && (
            <div className="space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.weba"
                onChange={handleAudioFilePicked}
                disabled={disabled || uploadingAudio}
                className="sr-only"
              />
              <button
                type="button"
                disabled={disabled || uploadingAudio}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[96px] rounded-xl border-2 border-dashed border-slate-300 bg-white hover:bg-slate-50 p-4 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer disabled:opacity-60"
              >
                {uploadingAudio ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                    <span className="text-xs font-semibold text-slate-800">
                      Uploading audio · {uploadProgress}%
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-emerald-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Choose Audio From Your Device
                    </span>
                    <span className="text-[11px] text-slate-500">
                      MP3, M4A, AAC, WAV, OGG, FLAC up to 25 MB
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {tab === 'online' && (
            <div className="space-y-2">
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={onlineUrl}
                  onChange={(e) => {
                    setError(null);
                    setOnlineUrl(e.target.value);
                  }}
                  placeholder="https://example.com/song.mp3"
                  className="w-full min-h-[40px] pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={VALIDATION.MUSIC_TITLE_MAX}
                  value={onlineTitle}
                  onChange={(e) => setOnlineTitle(e.target.value)}
                  placeholder="Song title (optional)"
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                />
                <input
                  type="text"
                  maxLength={VALIDATION.MUSIC_ARTIST_MAX}
                  value={onlineArtist}
                  onChange={(e) => setOnlineArtist(e.target.value)}
                  placeholder="Artist (optional)"
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!onlineUrl.trim()}
                  onClick={() => togglePreview(onlineUrl.trim())}
                  className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {previewPlayingUrl === onlineUrl.trim() ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Test</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!onlineUrl.trim()}
                  onClick={handleApplyOnlineUrl}
                  className="flex-1 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Attach Music Link
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="text-[11px] text-rose-600 font-medium leading-relaxed">{error}</p>
          )}
        </div>
      )}
    </div>
  );
}
