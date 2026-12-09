import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Film,
  Globe,
  ImagePlus,
  Loader2,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import {
  compressImageToDataUrl,
  formatFileSize,
  isImageFile,
  isVideoFile,
  MAX_VIDEO_SIZE_BYTES,
  uploadVideoFile,
} from '../lib/media';
import type { MediaType, PostCategory, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface ComposeModalProps {
  open: boolean;
  defaultMediaType?: MediaType;
  currentUser?: PublicProfile | null;
  onClose: () => void;
  onPublish: (input: {
    caption: string;
    mediaType: MediaType;
    mediaUrl: string;
    category: PostCategory;
  }) => Promise<void>;
}

export function ComposeModal({
  open,
  defaultMediaType = 'photo',
  currentUser,
  onClose,
  onPublish,
}: ComposeModalProps) {
  const [mediaType, setMediaType] = useState<MediaType>(defaultMediaType);
  const [category, setCategory] = useState<PostCategory>(
    defaultMediaType === 'video' ? 'Reel' : defaultMediaType === 'text' ? 'Update' : 'Moment'
  );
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setMediaType(defaultMediaType);
      setCategory(
        defaultMediaType === 'video' ? 'Reel' : defaultMediaType === 'text' ? 'Update' : 'Moment'
      );
    }
  }, [open, defaultMediaType]);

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

  const clearSelectedMedia = () => {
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
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const applyPickedFile = (file: File) => {
    setError(null);
    setPreviewWarning(null);
    setUploadedMediaUrl('');
    setUploadProgress(0);

    let nextType = mediaType;
    if (mediaType === 'photo' && isVideoFile(file) && !isImageFile(file)) {
      nextType = 'video';
      setMediaType('video');
      setCategory('Reel');
    } else if (mediaType === 'video' && isImageFile(file) && !isVideoFile(file)) {
      nextType = 'photo';
      setMediaType('photo');
      setCategory('Moment');
    }

    if (nextType === 'photo') {
      if (!isImageFile(file)) {
        setError('Please select a photo file (JPEG, PNG, WebP, or GIF) from your gallery.');
        return;
      }
    } else if (nextType === 'video') {
      if (!isVideoFile(file)) {
        setError('Please select a valid video file (MP4, MOV, WebM, M4V, or 3GP).');
        return;
      }
      if (file.size > MAX_VIDEO_SIZE_BYTES) {
        setError('Video is larger than 100 MB. Please choose or trim a shorter clip.');
        return;
      }
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const localObjectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(localObjectUrl);
  };

  const handleSelectMode = (nextType: MediaType) => {
    if (publishing) return;
    setMediaType(nextType);
    clearSelectedMedia();
    if (nextType === 'video') setCategory('Reel');
    else if (nextType === 'photo') setCategory('Moment');
    else setCategory('Update');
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

  const handleClose = () => {
    abortControllerRef.current?.abort();
    clearSelectedMedia();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mediaType === 'text' && !caption.trim()) {
      setError('Write something to share before publishing.');
      return;
    }

    if ((mediaType === 'photo' || mediaType === 'video') && !selectedFile && !uploadedMediaUrl) {
      setError(`Choose a ${mediaType} from your gallery or switch to Text.`);
      return;
    }

    setPublishing(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let finalMediaUrl = uploadedMediaUrl;

      if (mediaType === 'photo' && selectedFile && !finalMediaUrl) {
        setStatusLabel('Optimizing photo...');
        setUploadProgress(10);
        finalMediaUrl = await compressImageToDataUrl(
          selectedFile,
          1080,
          420000,
          (pct) => {
            setUploadProgress(pct);
          },
          controller.signal
        );
        setUploadedMediaUrl(finalMediaUrl);
      } else if (mediaType === 'video' && selectedFile && !finalMediaUrl) {
        setStatusLabel('Uploading video...');
        setUploadProgress(2);
        finalMediaUrl = await uploadVideoFile(
          selectedFile,
          (pct) => {
            setUploadProgress(pct);
            setStatusLabel(pct < 100 ? `Uploading video · ${pct}%` : 'Finalizing video...');
          },
          controller.signal
        );
        setUploadedMediaUrl(finalMediaUrl);
      }

      setStatusLabel('Publishing to feed...');
      await onPublish({
        caption: caption.trim(),
        mediaType,
        mediaUrl: mediaType === 'text' ? '' : finalMediaUrl,
        category,
      });

      setCaption('');
      clearSelectedMedia();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish post.';
      if (!msg.includes('cancelled')) {
        setError(msg);
      }
    } finally {
      abortControllerRef.current = null;
      setPublishing(false);
      setStatusLabel('');
    }
  };

  const firstName = currentUser?.displayName?.split(' ')[0] || 'there';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden pb-safe">
        {/* FB-style Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="w-10 sm:hidden" />
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
            Create Post
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close composer"
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {currentUser && (
            <div className="flex items-center gap-3">
              <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {currentUser.displayName}
                </p>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md mt-0.5">
                  <Globe className="w-3 h-3 text-emerald-700" />
                  <span>Public</span>
                </div>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              disabled={publishing}
              onClick={() => handleSelectMode('photo')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                mediaType === 'photo' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <ImagePlus className="w-4 h-4" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={() => handleSelectMode('video')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                mediaType === 'video' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Video / Reel</span>
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={() => handleSelectMode('text')}
              className={`min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                mediaType === 'text' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Type className="w-4 h-4" />
              <span>Text</span>
            </button>
          </div>

          <textarea
            rows={mediaType === 'text' ? 4 : 2}
            required={mediaType === 'text'}
            maxLength={2000}
            disabled={publishing}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={
              mediaType === 'video'
                ? `Say something about this video reel, ${firstName}... (optional)`
                : mediaType === 'photo'
                ? `What's on your mind, ${firstName}? (optional caption)`
                : `What's on your mind, ${firstName}?`
            }
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm sm:text-[15px] text-slate-900 resize-none disabled:opacity-70"
          />

          {mediaType !== 'text' && (
            <div>
              {previewUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
                    {mediaType === 'photo' ? (
                      <img
                        src={previewUrl}
                        alt="Selected photo preview"
                        className="w-full max-h-72 object-cover"
                      />
                    ) : (
                      <video
                        key={previewUrl}
                        src={previewUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onError={() =>
                          setPreviewWarning(
                            'Browser preview could not decode this video codec (often H.265/HEVC or MKV). You can still upload it, or pick an MP4 (H.264) clip for universal playback.'
                          )
                        }
                        className="w-full max-h-72 object-contain bg-black"
                      />
                    )}
                    {!publishing && (
                      <button
                        type="button"
                        onClick={clearSelectedMedia}
                        className="absolute top-3 right-3 min-h-[40px] min-w-[40px] rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer shadow"
                        aria-label="Remove selected media"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {previewWarning && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
                      {previewWarning}
                    </div>
                  )}

                  {selectedFile && (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 px-1">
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
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors min-h-[148px] ${
                    dragOver
                      ? 'border-emerald-600 bg-emerald-50/70'
                      : 'border-slate-200 hover:border-emerald-500 active:bg-emerald-50/40 bg-slate-50/70'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2.5">
                    {mediaType === 'photo' ? (
                      <ImagePlus className="w-6 h-6" />
                    ) : (
                      <Film className="w-6 h-6" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {mediaType === 'photo'
                      ? 'Add Photo from Phone or Computer'
                      : 'Add Video or Reel (up to 100 MB)'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {mediaType === 'photo'
                      ? 'JPEG, PNG, WebP, or GIF · Tap or drag and drop'
                      : 'MP4, MOV, WebM, 3GP, or MKV · Chunked upload with resume'}
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={mediaType === 'photo' ? 'image/*' : 'video/*,.mkv,.3gp,.mov,.mp4,.webm'}
                    onChange={handleFileChange}
                    disabled={publishing}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">Category</span>
            <div className="flex items-center gap-1.5">
              {(['Moment', 'Reel', 'Update'] as PostCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  disabled={publishing}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                    category === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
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

          <div className="flex items-center gap-2.5 pt-1">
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
              disabled={publishing}
              className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {publishing
                  ? 'Uploading & Posting...'
                  : mediaType === 'video'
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
