import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  ImagePlus,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  hydrateMediaFromFirestoreToBlobUrl,
  isImageFile,
  isVideoFile,
  MAX_VIDEO_SIZE_BYTES,
  preparePhotoForPost,
  uploadVideoFile,
} from '../lib/media';
import {
  formatRelativeTime,
  STORY_GRADIENTS,
  STORY_REACTIONS,
  VALIDATION,
} from '../lib/validation';
import type {
  MusicSource,
  PublicProfile,
  Story,
  StoryGradient,
  StoryMediaType,
  StoryReaction,
  StoryView,
} from '../types';
import { Avatar } from './Avatar';
import { MusicPicker, type MusicSelection } from './MusicPicker';

interface StoriesBarProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  stories: Story[];
  viewedStoryIds: Set<string>;
  onCreateStory: (input: {
    mediaType: StoryMediaType;
    mediaUrl: string;
    text: string;
    bgGradient: StoryGradient;
    musicTitle?: string;
    musicArtist?: string;
    musicUrl?: string;
    musicSource?: MusicSource;
  }) => Promise<void>;
  onDeleteStory: (storyId: string) => Promise<void>;
  onMarkStoryViewed: (storyId: string, reaction?: StoryReaction) => Promise<void>;
  onGetStoryViewers: (storyId: string) => Promise<StoryView[]>;
  onSendStoryReply: (target: PublicProfile, text: string) => Promise<void>;
  onViewProfile: (target: PublicProfile) => void;
}

interface StoryGroup {
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  isMine: boolean;
  hasUnviewed: boolean;
  items: Story[];
}

const PHOTO_STORY_DURATION_MS = 6000;

function getGradientClass(gradientId: StoryGradient): string {
  return (
    STORY_GRADIENTS.find((g) => g.id === gradientId)?.bgClass ||
    STORY_GRADIENTS[0].bgClass
  );
}

export function StoriesBar({
  currentUser,
  profiles,
  stories,
  viewedStoryIds,
  onCreateStory,
  onDeleteStory,
  onMarkStoryViewed,
  onGetStoryViewers,
  onSendStoryReply,
  onViewProfile,
}: StoriesBarProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewerState, setViewerState] = useState<{
    authorOrder: string[];
    groupIndex: number;
    itemIndex: number;
  } | null>(null);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    map.set(currentUser.uid, currentUser);
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [currentUser, profiles]);

  const storyGroups = useMemo<StoryGroup[]>(() => {
    const byAuthor = new Map<string, Story[]>();
    for (const s of stories) {
      const list = byAuthor.get(s.authorUid);
      if (list) list.push(s);
      else byAuthor.set(s.authorUid, [s]);
    }

    const groups: StoryGroup[] = [];
    byAuthor.forEach((items, authorUid) => {
      // Chronological inside a group so viewers watch oldest -> newest
      const sorted = [...items].sort((a, b) => {
        const aMs = a.createdAt?.toMillis?.() ?? Date.now();
        const bMs = b.createdAt?.toMillis?.() ?? Date.now();
        return aMs - bMs;
      });
      const latest = sorted[sorted.length - 1];
      const prof = profileMap.get(authorUid);
      const isMine = authorUid === currentUser.uid;
      const hasUnviewed = isMine
        ? sorted.some((s) => !viewedStoryIds.has(s.id))
        : sorted.some((s) => !viewedStoryIds.has(s.id));
      groups.push({
        authorUid,
        authorName: prof?.displayName || latest.authorName,
        authorHandle: prof?.handle || latest.authorHandle,
        authorAvatar: prof ? prof.avatarUrl : latest.authorAvatar,
        isMine,
        hasUnviewed,
        items: sorted,
      });
    });

    return groups.sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      const aLatest = a.items[a.items.length - 1]?.createdAt?.toMillis?.() ?? Date.now();
      const bLatest = b.items[b.items.length - 1]?.createdAt?.toMillis?.() ?? Date.now();
      return bLatest - aLatest;
    });
  }, [stories, profileMap, currentUser.uid, viewedStoryIds]);

  const viewerGroups = useMemo<StoryGroup[]>(() => {
    if (!viewerState) return [];
    const byUid = new Map(storyGroups.map((g) => [g.authorUid, g]));
    const ordered: StoryGroup[] = [];
    for (const uid of viewerState.authorOrder) {
      const g = byUid.get(uid);
      if (g && g.items.length > 0) ordered.push(g);
    }
    return ordered;
  }, [viewerState, storyGroups]);

  const openGroup = (groupIndex: number) => {
    const group = storyGroups[groupIndex];
    if (!group || group.items.length === 0) return;
    const firstUnviewedIdx = group.items.findIndex((s) => !viewedStoryIds.has(s.id));
    setViewerState({
      authorOrder: storyGroups.map((g) => g.authorUid),
      groupIndex,
      itemIndex: firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0,
    });
  };

  const firstName = currentUser.displayName.split(' ')[0] || 'You';

  return (
    <>
      {/* Facebook-style Stories Horizontal Strip */}
      <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 py-3 px-3 sm:p-3 shadow-2xs">
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
          {/* Create Story Card */}
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="w-[96px] h-[152px] shrink-0 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col justify-between text-center group cursor-pointer"
          >
            <div className="h-[98px] w-full bg-slate-200 overflow-hidden relative">
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              ) : (
                <div className="w-full h-full bg-emerald-700 flex items-center justify-center text-white font-display font-bold text-xl">
                  {firstName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className="relative flex-1 flex flex-col items-center justify-end pb-2 px-1 bg-white">
              <span className="w-8 h-8 rounded-full bg-emerald-600 text-white border-[3px] border-white flex items-center justify-center -mt-5 shadow-xs">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-slate-900 mt-0.5 leading-tight">
                Create Story
              </span>
            </div>
          </button>

          {/* Active 24-Hour Stories */}
          {storyGroups.map((group, idx) => {
            const cover = group.items[group.items.length - 1];
            const ringClass =
              group.hasUnviewed && !group.isMine
                ? 'ring-2 ring-emerald-500'
                : group.isMine
                ? 'ring-2 ring-emerald-400'
                : 'ring-2 ring-slate-300';

            return (
              <button
                key={group.authorUid}
                type="button"
                onClick={() => openGroup(idx)}
                className="w-[96px] h-[152px] shrink-0 rounded-2xl overflow-hidden relative bg-slate-900 text-left group cursor-pointer"
              >
                {cover.mediaType === 'photo' && cover.mediaUrl ? (
                  <img
                    src={cover.mediaUrl}
                    alt={group.authorName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                ) : cover.mediaType === 'video' && cover.mediaUrl ? (
                  <video
                    src={cover.mediaUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${getGradientClass(
                      cover.bgGradient
                    )} flex items-center justify-center p-2`}
                  >
                    <p className="text-[10px] font-bold text-white text-center line-clamp-4 leading-snug">
                      {cover.text}
                    </p>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/20" />

                <div className={`absolute top-2 left-2 rounded-full ${ringClass}`}>
                  <Avatar
                    src={group.authorAvatar}
                    name={group.authorName}
                    size="xs"
                  />
                </div>

                {group.items.length > 1 && (
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/55 text-white text-[10px] font-mono-num font-bold">
                    {group.items.length}
                  </span>
                )}

                <p className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-white leading-tight line-clamp-2">
                  {group.isMine ? 'Your Story' : group.authorName}
                </p>
              </button>
            );
          })}

          {storyGroups.length === 0 && (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex-1 min-w-[190px] h-[152px] rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 px-4 flex flex-col items-center justify-center text-center cursor-pointer transition-colors"
            >
              <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2">
                <ImagePlus className="w-4 h-4" />
              </span>
              <p className="text-xs font-bold text-slate-800">Share a 24h Story</p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Photos, short videos, or colorful status cards
              </p>
            </button>
          )}
        </div>
      </div>

      {/* Create Story Modal */}
      {composerOpen && (
        <CreateStoryModal
          onClose={() => setComposerOpen(false)}
          onCreateStory={onCreateStory}
        />
      )}

      {/* Full-Screen Interactive Story Viewer */}
      {viewerState && viewerGroups[viewerState.groupIndex] && (
        <StoryViewerModal
          currentUser={currentUser}
          profileMap={profileMap}
          groups={viewerGroups}
          viewerState={{
            groupIndex: viewerState.groupIndex,
            itemIndex: viewerState.itemIndex,
          }}
          onChangeState={(next) => {
            if (!next) {
              setViewerState(null);
            } else {
              setViewerState((prev) =>
                prev ? { ...prev, groupIndex: next.groupIndex, itemIndex: next.itemIndex } : null
              );
            }
          }}
          onClose={() => setViewerState(null)}
          onDeleteStory={onDeleteStory}
          onMarkStoryViewed={onMarkStoryViewed}
          onGetStoryViewers={onGetStoryViewers}
          onSendStoryReply={onSendStoryReply}
          onViewProfile={(target) => {
            setViewerState(null);
            onViewProfile(target);
          }}
        />
      )}
    </>
  );
}

function CreateStoryModal({
  onClose,
  onCreateStory,
}: {
  onClose: () => void;
  onCreateStory: StoriesBarProps['onCreateStory'];
}) {
  const [mode, setMode] = useState<'media' | 'text'>('media');
  const [mediaType, setMediaType] = useState<StoryMediaType>('photo');
  const [bgGradient, setBgGradient] = useState<StoryGradient>('emerald');
  const [text, setText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [musicSelection, setMusicSelection] = useState<MusicSelection | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const clearMedia = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    setUploadedMediaUrl('');
    setUploadProgress(0);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePickFile = (file: File) => {
    setError(null);
    setUploadedMediaUrl('');
    setUploadProgress(0);

    const img = isImageFile(file);
    const vid = isVideoFile(file);
    if (!img && !vid) {
      setError('Unsupported file. Pick a photo (JPEG, PNG, WebP) or video (MP4, MOV, WebM).');
      return;
    }
    if (vid && file.size > MAX_VIDEO_SIZE_BYTES) {
      setError('Video must be 100 MB or smaller.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setMediaType(vid && !img ? 'video' : 'photo');
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'text') {
      if (!text.trim()) {
        setError('Write something to post to your Story.');
        return;
      }
      setPublishing(true);
      try {
        await onCreateStory({
          mediaType: 'text',
          mediaUrl: '',
          text: text.trim(),
          bgGradient,
          ...(musicSelection?.musicUrl
            ? {
                musicTitle: musicSelection.musicTitle,
                musicArtist: musicSelection.musicArtist,
                musicUrl: musicSelection.musicUrl,
                musicSource: musicSelection.musicSource,
              }
            : {}),
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not publish story.');
      } finally {
        setPublishing(false);
      }
      return;
    }

    if (!selectedFile && !uploadedMediaUrl) {
      setError('Choose a photo or video to share to your Story.');
      return;
    }

    setPublishing(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let finalUrl = uploadedMediaUrl;
      if (!finalUrl && selectedFile) {
        if (mediaType === 'video') {
          finalUrl = await uploadVideoFile(
            selectedFile,
            (pct) => setUploadProgress(pct),
            controller.signal
          );
        } else {
          finalUrl = await preparePhotoForPost(
            selectedFile,
            (pct) => setUploadProgress(pct),
            controller.signal
          );
        }
        setUploadedMediaUrl(finalUrl);
      }

      await onCreateStory({
        mediaType,
        mediaUrl: finalUrl,
        text: text.trim(),
        bgGradient,
        ...(musicSelection?.musicUrl
          ? {
              musicTitle: musicSelection.musicTitle,
              musicArtist: musicSelection.musicArtist,
              musicUrl: musicSelection.musicUrl,
              musicSource: musicSelection.musicSource,
            }
          : {}),
      });
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message.includes('cancelled')) {
        setError('Upload cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not share story.');
      }
    } finally {
      abortRef.current = null;
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-xl pb-safe max-h-[92dvh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">Create Story</h3>
            <p className="text-[11px] text-slate-500">Visible to friends for 24 hours</p>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close"
            className="min-h-[42px] min-w-[42px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Story Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
          <button
            type="button"
            disabled={publishing}
            onClick={() => {
              setMode('media');
              setError(null);
            }}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'media'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImagePlus className="w-4 h-4 text-emerald-600" />
            <span>Photo / Video</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => {
              setMode('text');
              setError(null);
            }}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'text'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Type className="w-4 h-4 text-emerald-600" />
            <span>Text Card</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'text' ? (
            <>
              {/* Live 9:16 Text Story Card Preview */}
              <div
                className={`w-full aspect-[4/5] max-h-[320px] rounded-2xl bg-gradient-to-br ${getGradientClass(
                  bgGradient
                )} p-6 flex items-center justify-center text-center shadow-inner`}
              >
                <p className="font-display text-xl font-bold text-white whitespace-pre-wrap break-words leading-snug">
                  {text.trim() || 'Start typing your story...'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Background</span>
                <div className="flex items-center gap-2">
                  {STORY_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setBgGradient(g.id)}
                      aria-label={g.label}
                      className={`w-7 h-7 rounded-full bg-gradient-to-br ${g.bgClass} cursor-pointer transition-transform ${
                        bgGradient === g.id
                          ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={VALIDATION.STORY_TEXT_MAX}
                  rows={3}
                  placeholder="Share a quick thought, update, or announcement..."
                  className="w-full p-3.5 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
                />
                <p className="text-[11px] text-slate-400 text-right mt-1 font-mono-num">
                  {text.length}/{VALIDATION.STORY_TEXT_MAX}
                </p>
              </div>
            </>
          ) : (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,.mkv,.3gp,.mov,.mp4,.webm,.m4v,.avi,.wmv,.flv,.ts,.mts,.mpeg"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handlePickFile(file);
                }}
                className="hidden"
              />

              {!previewUrl ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full aspect-[4/5] max-h-[300px] rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100/80 flex flex-col items-center justify-center gap-2 p-6 text-center cursor-pointer transition-colors"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    {mediaType === 'video' ? (
                      <Film className="w-6 h-6" />
                    ) : (
                      <ImagePlus className="w-6 h-6" />
                    )}
                  </div>
                  <p className="text-sm font-bold text-slate-800">Choose Photo or Video</p>
                  <p className="text-xs text-slate-500 max-w-xs">
                    JPEG, PNG, WebP photos or MP4, MOV, WebM clips up to 100 MB
                  </p>
                </button>
              ) : (
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/5] max-h-[320px] flex items-center justify-center">
                  {mediaType === 'video' ? (
                    <video
                      src={previewUrl}
                      controls
                      playsInline
                      muted
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Story preview"
                      className="w-full h-full object-contain"
                    />
                  )}
                  {!publishing && (
                    <button
                      type="button"
                      onClick={clearMedia}
                      aria-label="Remove selected media"
                      className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  {selectedFile && (
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-mono-num">
                      {formatFileSize(selectedFile.size)}
                    </span>
                  )}
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={VALIDATION.STORY_TEXT_MAX}
                  placeholder="Add an optional caption to your story..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                />
              </div>

              {publishing && uploadProgress > 0 && uploadProgress < 100 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                    <span>Uploading story media...</span>
                    <span className="font-mono-num">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          <MusicPicker
            value={musicSelection}
            disabled={publishing}
            onChange={setMusicSelection}
          />

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={publishing}
            className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{publishing ? 'Sharing Story...' : 'Share to Story'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

function StoryViewerModal({
  currentUser,
  profileMap,
  groups,
  viewerState,
  onChangeState,
  onClose,
  onDeleteStory,
  onMarkStoryViewed,
  onGetStoryViewers,
  onSendStoryReply,
  onViewProfile,
}: {
  currentUser: PublicProfile;
  profileMap: Map<string, PublicProfile>;
  groups: StoryGroup[];
  viewerState: { groupIndex: number; itemIndex: number };
  onChangeState: (next: { groupIndex: number; itemIndex: number } | null) => void;
  onClose: () => void;
  onDeleteStory: (storyId: string) => Promise<void>;
  onMarkStoryViewed: (storyId: string, reaction?: StoryReaction) => Promise<void>;
  onGetStoryViewers: (storyId: string) => Promise<StoryView[]>;
  onSendStoryReply: (target: PublicProfile, text: string) => Promise<void>;
  onViewProfile: (target: PublicProfile) => void;
}) {
  const group = groups[viewerState.groupIndex];
  const story = group?.items[viewerState.itemIndex];

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [viewers, setViewers] = useState<StoryView[]>([]);
  const [videoError, setVideoError] = useState(false);
  const [hydratedMusicUrl, setHydratedMusicUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicBlobRef = useRef<string | null>(null);
  const attemptedMusicHydrationRef = useRef(false);

  const goNext = useCallback(() => {
    if (!group) {
      onClose();
      return;
    }
    if (viewerState.itemIndex + 1 < group.items.length) {
      onChangeState({
        groupIndex: viewerState.groupIndex,
        itemIndex: viewerState.itemIndex + 1,
      });
    } else if (viewerState.groupIndex + 1 < groups.length) {
      onChangeState({
        groupIndex: viewerState.groupIndex + 1,
        itemIndex: 0,
      });
    } else {
      onClose();
    }
  }, [group, groups.length, viewerState, onChangeState, onClose]);

  const goPrev = useCallback(() => {
    if (viewerState.itemIndex > 0) {
      onChangeState({
        groupIndex: viewerState.groupIndex,
        itemIndex: viewerState.itemIndex - 1,
      });
    } else if (viewerState.groupIndex > 0) {
      const prevGroup = groups[viewerState.groupIndex - 1];
      onChangeState({
        groupIndex: viewerState.groupIndex - 1,
        itemIndex: Math.max(0, prevGroup.items.length - 1),
      });
    } else {
      setProgress(0);
    }
  }, [groups, viewerState, onChangeState]);

  // Reset transient state & mark seen when story changes
  useEffect(() => {
    attemptedMusicHydrationRef.current = false;
    if (musicBlobRef.current) {
      URL.revokeObjectURL(musicBlobRef.current);
      musicBlobRef.current = null;
    }
    setHydratedMusicUrl(null);
    if (!story) return;
    setProgress(0);
    setConfirmDelete(false);
    setViewersOpen(false);
    setVideoError(false);
    setReplyDraft('');
    if (story.authorUid !== currentUser.uid) {
      void onMarkStoryViewed(story.id);
    }
  }, [story?.id, currentUser.uid, onMarkStoryViewed]);

  useEffect(() => {
    return () => {
      if (musicBlobRef.current) {
        URL.revokeObjectURL(musicBlobRef.current);
        musicBlobRef.current = null;
      }
    };
  }, []);

  // Auto-advance timer for photo & text stories (video advances via timeupdate/ended)
  useEffect(() => {
    if (!story || paused || viewersOpen || confirmDelete) return;
    if (story.mediaType === 'video' && !videoError) return;

    const tickMs = 50;
    const step = (tickMs / PHOTO_STORY_DURATION_MS) * 100;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          window.clearInterval(timer);
          goNext();
          return 100;
        }
        return prev + step;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [story, paused, viewersOpen, confirmDelete, videoError, goNext]);

  // Sync video playback with pause state
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !story || story.mediaType !== 'video') return;
    if (paused || viewersOpen || confirmDelete) {
      if (!vid.paused) vid.pause();
    } else {
      void vid.play().catch(() => undefined);
    }
  }, [paused, viewersOpen, confirmDelete, story]);

  // Sync attached story music playback
  useEffect(() => {
    const audio = musicAudioRef.current;
    if (!audio || !story?.musicUrl) return;
    audio.muted = muted;
    if (paused || viewersOpen || confirmDelete) {
      if (!audio.paused) audio.pause();
    } else {
      void audio.play().catch(() => undefined);
    }
  }, [paused, viewersOpen, confirmDelete, muted, story?.id, story?.musicUrl, hydratedMusicUrl]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goNext, goPrev]);

  if (!group || !story) {
    return null;
  }

  const isMine = story.authorUid === currentUser.uid;
  const authorProfile = profileMap.get(story.authorUid);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const handleOpenViewers = async () => {
    setViewersOpen(true);
    setLoadingViewers(true);
    try {
      const list = await onGetStoryViewers(story.id);
      setViewers(list);
    } finally {
      setLoadingViewers(false);
    }
  };

  const handleReact = async (emoji: StoryReaction) => {
    if (isMine) return;
    await onMarkStoryViewed(story.id, emoji);
    showToast(`Reacted ${emoji}`);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = replyDraft.trim();
    if (!clean || !authorProfile || isMine || sendingReply) return;
    setSendingReply(true);
    try {
      await onSendStoryReply(authorProfile, `Replied to your story: ${clean}`);
      setReplyDraft('');
      showToast('Reply sent to Messenger');
    } catch {
      showToast('Unable to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleDelete = async () => {
    if (!isMine || deleting) return;
    setDeleting(true);
    try {
      await onDeleteStory(story.id);
      if (group.items.length > 1) {
        onChangeState({
          groupIndex: viewerState.groupIndex,
          itemIndex: Math.max(0, viewerState.itemIndex - 1),
        });
      } else {
        onClose();
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center sm:p-4">
      {/* Desktop Prev/Next Chevrons */}
      <button
        type="button"
        onClick={goPrev}
        aria-label="Previous story"
        className="hidden sm:flex w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center mr-4 cursor-pointer"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      <div className="relative w-full h-full sm:max-w-[420px] sm:h-[82dvh] sm:max-h-[780px] sm:rounded-3xl overflow-hidden bg-zinc-950 flex flex-col select-none shadow-2xl">
        {/* Top Segmented Progress Bars */}
        <div className="absolute top-0 left-0 right-0 z-20 px-3 pt-3 pt-safe bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          <div className="flex gap-1 mb-2.5">
            {group.items.map((item, idx) => {
              const pct =
                idx < viewerState.itemIndex
                  ? 100
                  : idx === viewerState.itemIndex
                  ? progress
                  : 0;
              return (
                <div
                  key={item.id}
                  className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>

          {/* Author & Actions Header */}
          <div className="flex items-center justify-between gap-2 pb-2">
            <button
              type="button"
              onClick={() => {
                if (authorProfile) onViewProfile(authorProfile);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <Avatar src={group.authorAvatar} name={group.authorName} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {group.isMine ? 'Your Story' : group.authorName}
                </p>
                <p className="text-[11px] text-white/75 truncate">
                  {formatRelativeTime(story.createdAt)}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {(story.mediaType === 'video' || Boolean(story.musicUrl)) && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute story' : 'Mute story'}
                  className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume story' : 'Pause story'}
                className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>

              {isMine && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete((v) => !v)}
                  aria-label="Delete story"
                  className="w-9 h-9 rounded-full bg-black/40 hover:bg-rose-600/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close story viewer"
                className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {confirmDelete && (
            <div className="mb-2 p-2.5 rounded-2xl bg-zinc-900/95 border border-white/15 flex items-center justify-between gap-2 text-xs text-white">
              <span className="font-medium">Delete this story?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 font-semibold cursor-pointer disabled:opacity-60"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main Story Media Canvas + Tap Zones */}
        <div
          className="relative flex-1 flex items-center justify-center overflow-hidden"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerCancel={() => setPaused(false)}
        >
          {story.mediaType === 'text' ? (
            <div
              className={`w-full h-full bg-gradient-to-br ${getGradientClass(
                story.bgGradient
              )} flex items-center justify-center px-7 text-center`}
            >
              <p className="font-display text-2xl sm:text-3xl font-bold text-white whitespace-pre-wrap break-words leading-snug">
                {story.text}
              </p>
            </div>
          ) : story.mediaType === 'photo' ? (
            <img
              src={story.mediaUrl}
              alt={story.text || group.authorName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          ) : videoError ? (
            <div className="flex flex-col items-center justify-center text-center px-6 text-white/80 gap-2">
              <Film className="w-8 h-8 text-white/60" />
              <p className="text-xs font-medium">This video story could not be played.</p>
            </div>
          ) : (
            <video
              key={story.id}
              ref={videoRef}
              src={story.mediaUrl}
              autoPlay
              playsInline
              muted={muted}
              onTimeUpdate={() => {
                const vid = videoRef.current;
                if (vid && vid.duration > 0) {
                  setProgress(Math.min(100, (vid.currentTime / vid.duration) * 100));
                }
              }}
              onEnded={goNext}
              onError={() => setVideoError(true)}
              className="w-full h-full object-contain"
            />
          )}

          {story.musicUrl && (
            <audio
              key={`${story.id}_music_${hydratedMusicUrl ? 'b' : 's'}`}
              ref={musicAudioRef}
              src={hydratedMusicUrl || story.musicUrl}
              autoPlay
              loop
              muted={muted}
              playsInline
              onError={() => {
                if (
                  !attemptedMusicHydrationRef.current &&
                  story.musicUrl?.startsWith('/api/media/')
                ) {
                  attemptedMusicHydrationRef.current = true;
                  void hydrateMediaFromFirestoreToBlobUrl(story.musicUrl).then((blobUrl) => {
                    if (blobUrl) {
                      musicBlobRef.current = blobUrl;
                      setHydratedMusicUrl(blobUrl);
                    }
                  });
                }
              }}
              className="hidden"
            />
          )}

          {story.musicUrl && (
            <div className="pointer-events-none absolute top-24 left-4 right-4 z-20 flex justify-center">
              <div className="inline-flex items-center gap-1.5 max-w-full px-3 py-1 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white text-[11px] font-semibold">
                <Music2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">
                  {story.musicTitle || 'Attached Music'}
                  {story.musicArtist ? ` · ${story.musicArtist}` : ''}
                </span>
              </div>
            </div>
          )}

          {story.mediaType !== 'text' && story.text && (
            <div className="pointer-events-none absolute bottom-20 left-4 right-4 text-center">
              <span className="inline-block px-3.5 py-2 rounded-2xl bg-black/60 backdrop-blur-xs text-white text-sm font-medium">
                {story.text}
              </span>
            </div>
          )}

          {/* Tap left 30% = prev, right 70% = next */}
          <button
            type="button"
            aria-label="Previous story"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute inset-y-16 left-0 w-[30%] z-10 cursor-pointer"
          />
          <button
            type="button"
            aria-label="Next story"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute inset-y-16 right-0 w-[70%] z-10 cursor-pointer"
          />

          {toast && (
            <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-black/75 text-white text-xs font-semibold backdrop-blur-xs">
              {toast}
            </div>
          )}
        </div>

        {/* Bottom Footer: Viewers List for Owner, Reply + Reactions for Viewers */}
        <div className="relative z-20 px-3.5 py-3 pb-safe bg-gradient-to-t from-black/85 via-black/55 to-transparent">
          {isMine ? (
            <button
              type="button"
              onClick={() => void handleOpenViewers()}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-white/15 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Eye className="w-4 h-4" />
                <span>Seen by {story.viewsCount}</span>
              </span>
              <span className="text-white/75">Tap to view</span>
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-center gap-2">
                {STORY_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => void handleReact(emoji)}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 hover:scale-110 transition-all text-lg flex items-center justify-center cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyDraft}
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  placeholder={`Reply to ${group.authorName.split(' ')[0]}...`}
                  className="flex-1 min-h-[42px] px-4 rounded-full bg-white/15 border border-white/25 text-white placeholder:text-white/65 text-xs focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={!replyDraft.trim() || sendingReply}
                  aria-label="Send reply"
                  className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {sendingReply ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Owner Viewers Bottom Sheet */}
        {viewersOpen && isMine && (
          <div className="absolute inset-x-0 bottom-0 z-30 bg-white rounded-t-3xl p-5 max-h-[65%] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-700" />
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Story Viewers ({story.viewsCount})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setViewersOpen(false)}
                aria-label="Close viewers"
                className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingViewers ? (
              <div className="py-8 flex items-center justify-center text-slate-500 gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>Loading viewers...</span>
              </div>
            ) : viewers.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No friends have viewed this story yet.
              </p>
            ) : (
              <div className="overflow-y-auto divide-y divide-slate-100">
                {viewers.map((viewer) => (
                  <div
                    key={viewer.uid}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={viewer.viewerAvatar}
                        name={viewer.viewerName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {viewer.viewerName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          @{viewer.viewerHandle} · {formatRelativeTime(viewer.viewedAt)}
                        </p>
                      </div>
                    </div>
                    {viewer.reaction && (
                      <span className="text-lg shrink-0">{viewer.reaction}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={goNext}
        aria-label="Next story"
        className="hidden sm:flex w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center ml-4 cursor-pointer"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
