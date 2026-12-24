import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  CheckCircle2,
  Film,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  isImageFile,
  isVideoFile,
  MAX_VIDEO_SIZE_BYTES,
  preparePhotoForPost,
  uploadVideoFile,
} from '../lib/media';
import { VALIDATION } from '../lib/validation';
import type { MediaType, MusicSource, Page, PostCategory, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { MusicPicker, type MusicSelection } from './MusicPicker';

export interface ComposeDuetTarget {
  postId: string;
  mode: 'duet' | 'stitch';
  authorName: string;
  authorHandle: string;
  mediaUrl: string;
}

interface ComposeModalProps {
  open: boolean;
  defaultMediaType?: MediaType;
  currentUser?: PublicProfile | null;
  ownedPages?: Page[];
  defaultPageId?: string | null;
  initialCaption?: string;
  duetTarget?: ComposeDuetTarget | null;
  onClose: () => void;
  onPublish: (input: {
    caption: string;
    mediaType: MediaType;
    mediaUrl: string;
    category: PostCategory;
    page?: Page | null;
    musicTitle?: string;
    musicArtist?: string;
    musicUrl?: string;
    musicSource?: MusicSource;
    pollQuestion?: string;
    pollOptions?: string[];
    duetOfId?: string;
    duetMode?: 'duet' | 'stitch';
    duetAuthorName?: string;
    duetAuthorHandle?: string;
    duetMediaUrl?: string;
  }) => Promise<string | void>;
}

export function ComposeModal({
  open,
  defaultMediaType = 'photo',
  currentUser,
  ownedPages = [],
  defaultPageId = null,
  initialCaption = '',
  duetTarget = null,
  onClose,
  onPublish,
}: ComposeModalProps) {
  const [mediaType, setMediaType] = useState<MediaType>(duetTarget ? 'video' : defaultMediaType);
  const [showMediaTray, setShowMediaTray] = useState<boolean>(Boolean(duetTarget) || defaultMediaType !== 'text');
  const [category, setCategory] = useState<PostCategory>(
    duetTarget || defaultMediaType === 'video' ? 'Reel' : defaultMediaType === 'text' ? 'Update' : 'Moment'
  );
  const [duetMode, setDuetMode] = useState<'duet' | 'stitch'>(duetTarget?.mode || 'duet');
  const [selectedPageId, setSelectedPageId] = useState<string>(defaultPageId || '');
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [musicSelection, setMusicSelection] = useState<MusicSelection | null>(null);
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  const anyMediaInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      const nextMediaType = duetTarget ? 'video' : defaultMediaType;
      setMediaType(nextMediaType);
      setShowMediaTray(Boolean(duetTarget) || nextMediaType !== 'text');
      setCategory(
        nextMediaType === 'video' ? 'Reel' : nextMediaType === 'text' ? 'Update' : 'Moment'
      );
      setDuetMode(duetTarget?.mode || 'duet');
      setSelectedPageId(defaultPageId || '');
      if (initialCaption) {
        setCaption(initialCaption);
      } else if (duetTarget) {
        setCaption(`${duetTarget.mode === 'stitch' ? 'Stitching' : 'Duet with'} @${duetTarget.authorHandle} `);
      }
      setMusicSelection(null);
      setShowPollBuilder(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setError(null);
    }
  }, [open, defaultMediaType, defaultPageId, initialCaption, duetTarget]);

  // Revoke object URL only when previewUrl changes or clears
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Abort active uploads only if the modal truly unmounts
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const clearSelectedMedia = (keepTray = false) => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl('');
    setUploadedMediaUrl('');
    setUploadProgress(0);
    setStatusLabel('');
    setError(null);
    setPreviewWarning(null);
    if (!keepTray) {
      setShowMediaTray(false);
      setMediaType('text');
      setCategory('Update');
      setMusicSelection(null);
    }
    if (anyMediaInputRef.current) anyMediaInputRef.current.value = '';
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const applyPickedFile = (file: File) => {
    setError(null);
    setPreviewWarning(null);
    setUploadedMediaUrl('');
    setUploadProgress(0);

    const isImg = isImageFile(file);
    const isVid = isVideoFile(file);

    let resolvedType: MediaType | null = null;
    if (isVid && !isImg) {
      resolvedType = 'video';
    } else if (isImg && !isVid) {
      resolvedType = 'photo';
    } else if (isImg && isVid) {
      resolvedType = mediaType === 'video' ? 'video' : 'photo';
    }

    if (!resolvedType) {
      setError('Unsupported file. Choose a photo (JPEG, PNG, WebP, HEIC) or video (MP4, MOV, WebM, 3GP, MKV).');
      return;
    }

    if (resolvedType === 'video' && file.size > MAX_VIDEO_SIZE_BYTES) {
      setError('Video is larger than 100 MB. Please choose or trim a shorter clip.');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const localObjectUrl = URL.createObjectURL(file);
    setMediaType(resolvedType);
    setCategory(resolvedType === 'video' ? 'Reel' : 'Moment');
    if (resolvedType === 'video') {
      setMusicSelection(null);
    }
    setShowMediaTray(true);
    setSelectedFile(file);
    setPreviewUrl(localObjectUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    applyPickedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (publishing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      applyPickedFile(file);
    }
  };

  const handleDockPhotoClick = () => {
    if (publishing) return;
    setError(null);
    setMediaType('photo');
    setCategory('Moment');
    setShowMediaTray(true);
    photoInputRef.current?.click();
  };

  const handleDockVideoClick = () => {
    if (publishing) return;
    setError(null);
    setMediaType('video');
    setCategory('Reel');
    setMusicSelection(null);
    setShowMediaTray(true);
    videoInputRef.current?.click();
  };

  const handleDockTextClick = () => {
    if (publishing) return;
    setMusicSelection(null);
    clearSelectedMedia(false);
  };

  const handleChangeMediaClick = () => {
    if (publishing) return;
    if (mediaType === 'video') {
      videoInputRef.current?.click();
    } else if (mediaType === 'photo') {
      photoInputRef.current?.click();
    } else {
      anyMediaInputRef.current?.click();
    }
  };

  const handleDockPollClick = () => {
    if (publishing) return;
    setError(null);
    setShowPollBuilder((prev) => {
      const next = !prev;
      if (!next) {
        setPollQuestion('');
        setPollOptions(['', '']);
      } else {
        setCategory('Update');
      }
      return next;
    });
  };

  const handleClose = () => {
    abortControllerRef.current?.abort();
    clearSelectedMedia(defaultMediaType !== 'text');
    setShowPollBuilder(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    onClose();
  };

  const effectiveMediaType: MediaType = selectedFile || uploadedMediaUrl
    ? mediaType === 'text'
      ? 'photo'
      : mediaType
    : 'text';

  const cleanedPollOptions = Array.from(
    new Set(pollOptions.map((o) => o.trim()).filter(Boolean))
  );
  const hasValidPoll =
    showPollBuilder && pollQuestion.trim().length >= 3 && cleanedPollOptions.length >= 2;

  const canSubmit =
    !publishing &&
    (Boolean(caption.trim()) ||
      Boolean(selectedFile) ||
      Boolean(uploadedMediaUrl) ||
      hasValidPoll);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (showPollBuilder) {
      if (pollQuestion.trim().length < 3) {
        setError('Enter a poll question (at least 3 characters).');
        return;
      }
      if (cleanedPollOptions.length < 2) {
        setError('Add at least 2 unique poll options.');
        return;
      }
    }

    if (!caption.trim() && !selectedFile && !uploadedMediaUrl && !showPollBuilder) {
      setError('Write something, add a photo/video, or attach a poll before posting.');
      return;
    }

    if (showMediaTray && !selectedFile && !uploadedMediaUrl && !caption.trim() && !showPollBuilder) {
      setError(`Choose a ${mediaType === 'video' ? 'video' : 'photo'} or write a post.`);
      return;
    }

    setPublishing(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let finalMediaUrl = uploadedMediaUrl;

      if (effectiveMediaType === 'photo' && selectedFile && !finalMediaUrl) {
        setStatusLabel('Optimizing photo...');
        setUploadProgress(10);
        finalMediaUrl = await preparePhotoForPost(
          selectedFile,
          (pct) => {
            setUploadProgress(pct);
          },
          controller.signal
        );
        setUploadedMediaUrl(finalMediaUrl);
      } else if (effectiveMediaType === 'video' && selectedFile && !finalMediaUrl) {
        setStatusLabel('Uploading video...');
        setUploadProgress(2);
        finalMediaUrl = await uploadVideoFile(
          selectedFile,
          (pct) => {
            setUploadProgress(pct);
            setStatusLabel(
              pct < 97
                ? `Uploading video · ${pct}%`
                : pct < 100
                ? 'Optimizing video for playback...'
                : 'Ready to publish...'
            );
          },
          controller.signal
        );
        setUploadedMediaUrl(finalMediaUrl);
      }

      const targetPage = selectedPageId
        ? ownedPages.find((p) => p.id === selectedPageId) || null
        : null;

      setStatusLabel('Publishing to feed...');
      await onPublish({
        caption: caption.trim(),
        mediaType: duetTarget ? 'video' : effectiveMediaType,
        mediaUrl: (duetTarget ? 'video' : effectiveMediaType) === 'text' ? '' : finalMediaUrl,
        category: duetTarget
          ? 'Reel'
          : effectiveMediaType === 'text'
          ? category === 'Reel'
            ? 'Update'
            : category
          : category,
        page: targetPage,
        ...(effectiveMediaType === 'photo' && musicSelection?.musicUrl
          ? {
              musicTitle: musicSelection.musicTitle,
              musicArtist: musicSelection.musicArtist,
              musicUrl: musicSelection.musicUrl,
              musicSource: musicSelection.musicSource,
            }
          : {}),
        ...(showPollBuilder && hasValidPoll
          ? {
              pollQuestion: pollQuestion.trim(),
              pollOptions: cleanedPollOptions.slice(0, 4),
            }
          : {}),
        ...(duetTarget
          ? {
              duetOfId: duetTarget.postId,
              duetMode,
              duetAuthorName: duetTarget.authorName,
              duetAuthorHandle: duetTarget.authorHandle,
              duetMediaUrl: duetTarget.mediaUrl,
            }
          : {}),
      });

      setCaption('');
      setMusicSelection(null);
      setShowPollBuilder(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      clearSelectedMedia(false);
      onClose();
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Failed to publish post.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = `Could not publish post: ${parsed.error}`;
        } catch {
          // Keep original message
        }
      }
      if (!msg.includes('cancelled')) {
        setError(msg);
      }
    } finally {
      abortControllerRef.current = null;
      setPublishing(false);
      setStatusLabel('');
    }
  };

  const activePage = selectedPageId
    ? ownedPages.find((p) => p.id === selectedPageId) || null
    : null;
  const activeAvatarUrl = activePage ? activePage.avatarUrl : currentUser?.avatarUrl || '';
  const activeDisplayName = activePage ? activePage.name : currentUser?.displayName || 'JN CONNECT';
  const firstName = currentUser?.displayName?.split(' ')[0] || 'there';
  const useLargeTextStyle = !showMediaTray && !previewUrl && caption.length <= 120;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden pb-safe">
        {/* Hidden native file pickers for instant one-tap access */}
        <input
          ref={anyMediaInputRef}
          type="file"
          accept="image/*,video/*,.mkv,.3gp,.mov,.mp4,.webm,.m4v,.avi,.wmv,.flv,.ts,.mts,.mpeg"
          onChange={handleFileChange}
          disabled={publishing}
          className="sr-only"
        />
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          disabled={publishing}
          className="sr-only"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*,.mkv,.3gp,.mov,.mp4,.webm,.m4v,.avi,.wmv,.flv,.ts,.mts,.mpeg"
          onChange={handleFileChange}
          disabled={publishing}
          className="sr-only"
        />

        {/* Facebook-Style Create Post Header */}
        <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between shrink-0">
          <div className="w-10" />
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
            Create Post
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close composer"
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          {/* Author Row with Public Badge, Optional Page Switcher & Inline Category Picker */}
          {currentUser && (
            <div className="flex items-center gap-3">
              <Avatar src={activeAvatarUrl} name={activeDisplayName} size="md" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {activeDisplayName}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-[#E4E6EB] px-2 py-0.5 rounded-md">
                    <Globe className="w-3 h-3 text-emerald-700" />
                    <span>Public</span>
                  </span>
                  <select
                    value={category}
                    disabled={publishing}
                    onChange={(e) => setCategory(e.target.value as PostCategory)}
                    aria-label="Post category"
                    className="text-[11px] font-semibold text-slate-700 bg-[#E4E6EB] hover:bg-slate-300/70 px-2 py-0.5 rounded-md cursor-pointer focus:outline-none disabled:opacity-60"
                  >
                    <option value="Moment">Moment</option>
                    <option value="Reel">Video Reel</option>
                    <option value="Update">Status Update</option>
                  </select>
                  {ownedPages.length > 0 && (
                    <select
                      value={selectedPageId}
                      disabled={publishing}
                      onChange={(e) => setSelectedPageId(e.target.value)}
                      aria-label="Posting as"
                      className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-md cursor-pointer focus:outline-none disabled:opacity-60 max-w-[170px]"
                    >
                      <option value="">As {currentUser.displayName}</option>
                      {ownedPages.map((pg) => (
                        <option key={pg.id} value={pg.id}>
                          Page: {pg.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Duet / Stitch Reference Banner */}
          {duetTarget && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-900">
                    {duetMode === 'duet' ? 'Duet' : 'Stitch'} with @{duetTarget.authorHandle}
                  </p>
                  <p className="text-[11px] text-emerald-700 truncate">
                    Upload your reaction video to pair with {duetTarget.authorName}&apos;s reel
                  </p>
                </div>
                <div className="flex items-center gap-1 p-0.5 bg-white rounded-xl border border-emerald-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDuetMode('duet')}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      duetMode === 'duet'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Duet
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuetMode('stitch')}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      duetMode === 'stitch'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Stitch
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl overflow-hidden bg-black aspect-[9/12] relative">
                  <video
                    src={duetTarget.mediaUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold">
                    @{duetTarget.authorHandle}
                  </span>
                </div>
                <div className="rounded-xl overflow-hidden bg-slate-900 aspect-[9/12] relative flex items-center justify-center text-white/75 text-[11px] font-semibold text-center p-2">
                  {previewUrl && mediaType === 'video' ? (
                    <video
                      src={previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>Your video clip appears here</span>
                  )}
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-semibold">
                    You
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Borderless Facebook-Style Post Input (Preserves caption across media changes) */}
          <textarea
            rows={showMediaTray || previewUrl ? 3 : 4}
            maxLength={2000}
            disabled={publishing}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={
              activePage
                ? `Share an update from ${activePage.name}...`
                : `What's on your mind, ${firstName}?`
            }
            className={`w-full px-1 py-1.5 border-0 bg-transparent focus:outline-none text-slate-900 placeholder:text-slate-400 resize-none disabled:opacity-70 transition-all ${
              useLargeTextStyle ? 'text-lg sm:text-xl leading-snug' : 'text-[15px] leading-relaxed'
            }`}
          />

          {/* Unified Facebook-Style Photo / Video Dropzone & Preview Frame */}
          {showMediaTray && (
            <div className="rounded-2xl border border-slate-200 p-2 bg-white">
              {previewUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-xl overflow-hidden bg-slate-950">
                    {mediaType === 'video' ? (
                      <video
                        key={previewUrl}
                        src={previewUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onError={() =>
                          setPreviewWarning(
                            'Browser preview could not decode this video format locally (often H.265/HEVC or MOV/MKV). You can still tap Post — it will be converted to universal MP4 automatically during upload.'
                          )
                        }
                        className="w-full max-h-72 object-contain bg-black"
                      />
                    ) : (
                      <img
                        src={previewUrl}
                        alt="Selected photo preview"
                        className="w-full max-h-80 object-contain bg-slate-100 mx-auto"
                      />
                    )}

                    {!publishing && (
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleChangeMediaClick}
                          className="min-h-[34px] px-3 rounded-full bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 shadow cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Change</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => clearSelectedMedia(false)}
                          className="min-h-[34px] min-w-[34px] rounded-full bg-white/95 hover:bg-white text-slate-800 flex items-center justify-center shadow cursor-pointer"
                          aria-label="Remove media"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {previewWarning && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
                      {previewWarning}
                    </div>
                  )}

                  {selectedFile && (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 px-1.5 pb-0.5">
                      <span className="truncate font-medium text-slate-700">{selectedFile.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num">{formatFileSize(selectedFile.size)}</span>
                        {uploadedMediaUrl && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ready
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="relative">
                  {!publishing && (
                    <button
                      type="button"
                      onClick={() => clearSelectedMedia(false)}
                      aria-label="Close media box"
                      className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center shadow-xs cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    className={`flex flex-col items-center justify-center rounded-xl px-5 py-7 text-center cursor-pointer transition-colors min-h-[156px] ${
                      dragOver
                        ? 'bg-emerald-50 border-2 border-dashed border-emerald-500'
                        : 'bg-[#F7F8FA] hover:bg-[#EBEDF0]'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-full bg-slate-200/90 text-slate-800 flex items-center justify-center mb-2.5">
                      {mediaType === 'video' ? (
                        <Film className="w-5 h-5 text-rose-600" />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-emerald-700" />
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900">
                      {mediaType === 'video' ? 'Add Video or Reel' : 'Add Photos/Videos'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {mediaType === 'video'
                        ? 'or drag and drop · MP4, MOV, WebM, 3GP up to 100 MB'
                        : 'or drag and drop from your phone gallery'}
                    </p>
                    <input
                      type="file"
                      accept={
                        mediaType === 'video'
                          ? 'video/*,.mkv,.3gp,.mov,.mp4,.webm,.m4v,.avi,.wmv,.flv,.ts,.mts,.mpeg'
                          : 'image/*,video/*,.mkv,.3gp,.mov,.mp4,.webm,.m4v,.avi,.wmv,.flv,.ts,.mts,.mpeg'
                      }
                      onChange={handleFileChange}
                      disabled={publishing}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {showMediaTray && mediaType === 'photo' && (
            <MusicPicker
              value={musicSelection}
              disabled={publishing}
              onChange={setMusicSelection}
            />
          )}

          {showPollBuilder && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <BarChart2 className="w-4 h-4" />
                  <span>Post Poll</span>
                </div>
                {!publishing && (
                  <button
                    type="button"
                    onClick={handleDockPollClick}
                    className="text-xs font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Remove Poll
                  </button>
                )}
              </div>
              <input
                type="text"
                disabled={publishing}
                maxLength={VALIDATION.POLL_QUESTION_MAX}
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
              <div className="space-y-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      disabled={publishing}
                      maxLength={VALIDATION.POLL_OPTION_MAX}
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      placeholder={`Option ${idx + 1}${idx >= 2 ? ' (optional)' : ''}`}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    {pollOptions.length > 2 && !publishing && (
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove option ${idx + 1}`}
                        className="w-8 h-8 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {pollOptions.length < 4 && !publishing && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add choice ({pollOptions.length}/4)</span>
                </button>
              )}
            </div>
          )}

          {/* Facebook "Add to your post" Action Dock */}
          <div className="rounded-2xl border border-slate-200 px-3.5 py-2 flex items-center justify-between gap-2 bg-white">
            <span className="text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
              Add to your post
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={publishing}
                onClick={handleDockPhotoClick}
                title="Add Photo"
                className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  showMediaTray && mediaType === 'photo'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <ImagePlus className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="hidden sm:inline">Photo</span>
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={handleDockVideoClick}
                title="Add Video Reel"
                className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  showMediaTray && mediaType === 'video'
                    ? 'bg-rose-50 text-rose-700'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Film className="w-5 h-5 text-rose-600 shrink-0" />
                <span className="hidden sm:inline">Video</span>
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={handleDockPollClick}
                title="Add Poll"
                className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  showPollBuilder
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <BarChart2 className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="hidden sm:inline">Poll</span>
              </button>
              {showMediaTray && (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handleDockTextClick}
                  title="Text Post Only"
                  className="min-h-[40px] px-2.5 rounded-xl hover:bg-slate-100 text-slate-600 flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Type className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Text</span>
                </button>
              )}
            </div>
          </div>

          {publishing && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  {statusLabel || 'Preparing upload...'}
                </span>
                <span className="font-mono-num text-emerald-700">{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-150"
                  style={{ width: `${Math.max(4, uploadProgress)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start justify-between gap-2">
              <span className="leading-relaxed">{error}</span>
              {selectedFile && !publishing && (
                <button
                  type="button"
                  onClick={() =>
                    void handleSubmit({ preventDefault: () => undefined } as React.FormEvent)
                  }
                  className="shrink-0 inline-flex items-center gap-1 font-semibold text-rose-800 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-0.5">
            {publishing && (
              <button
                type="button"
                onClick={() => abortControllerRef.current?.abort()}
                className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold cursor-pointer hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {publishing
                  ? 'Posting...'
                  : effectiveMediaType === 'video'
                  ? 'Post Video Reel'
                  : 'Post'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
