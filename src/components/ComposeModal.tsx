import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Film, ImagePlus, Loader2, RotateCcw, Type, X } from 'lucide-react';
import {
  compressImageToDataUrl,
  formatFileSize,
  isImageFile,
  isVideoFile,
  MAX_VIDEO_SIZE_BYTES,
  uploadVideoFile,
} from '../lib/media';
import type { MediaType, PostCategory } from '../types';

interface ComposeModalProps {
  open: boolean;
  defaultMediaType?: MediaType;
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
  onClose,
  onPublish,
}: ComposeModalProps) {
  const [mediaType, setMediaType] = useState<MediaType>(defaultMediaType);
  const [category, setCategory] = useState<PostCategory>(
    defaultMediaType === 'video' ? 'Reel' : 'Moment'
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      abortControllerRef.current?.abort();
    };
  }, [previewUrl]);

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
    // Reset input value so picking the same file again after removal works
    e.target.value = '';
    if (!file) return;

    setError(null);
    setPreviewWarning(null);
    setUploadedMediaUrl('');
    setUploadProgress(0);

    if (mediaType === 'photo') {
      if (!isImageFile(file)) {
        setError('Please select a photo file (JPEG, PNG, or WebP) from your gallery.');
        return;
      }
    } else if (mediaType === 'video') {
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

  const handleClose = () => {
    abortControllerRef.current?.abort();
    clearSelectedMedia();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!caption.trim()) {
      setError('Add a caption or message before publishing.');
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
        finalMediaUrl = await compressImageToDataUrl(selectedFile, 1080, 420000, (pct) => {
          setUploadProgress(pct);
        });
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
        caption,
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

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-xl max-h-[92vh] overflow-y-auto pb-safe">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-lg font-bold text-slate-900">Create Post or Reel</h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close composer"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl mb-5">
          <button
            type="button"
            disabled={publishing}
            onClick={() => handleSelectMode('photo')}
            className={`min-h-[44px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
              mediaType === 'photo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <ImagePlus className="w-4 h-4" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => handleSelectMode('video')}
            className={`min-h-[44px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
              mediaType === 'video' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Video Reel</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => handleSelectMode('text')}
            className={`min-h-[44px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
              mediaType === 'text' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Type className="w-4 h-4" />
            <span>Text</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
                            'Browser preview could not decode this video format (often H.265/HEVC or MKV). For best playback across all phones and browsers, choose an H.264 MP4 clip.'
                          )
                        }
                        className="w-full max-h-72 object-contain bg-black"
                      />
                    )}
                    {!publishing && (
                      <button
                        type="button"
                        onClick={clearSelectedMedia}
                        className="absolute top-3 right-3 min-h-[44px] min-w-[44px] rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer shadow"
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
                            Uploaded
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-emerald-500 active:bg-emerald-50/40 rounded-2xl p-6 text-center cursor-pointer bg-slate-50/60 transition-colors min-h-[156px]">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2.5">
                    {mediaType === 'photo' ? (
                      <ImagePlus className="w-6 h-6" />
                    ) : (
                      <Film className="w-6 h-6" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {mediaType === 'photo'
                      ? 'Choose photo from phone gallery'
                      : 'Choose video from phone gallery'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {mediaType === 'photo'
                      ? 'JPEG, PNG, or WebP · Preview before posting'
                      : 'MP4, MOV, WebM, 3GP up to 100 MB · Instant preview'}
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={mediaType === 'photo' ? 'image/*' : 'video/*'}
                    onChange={handleFileChange}
                    disabled={publishing}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Caption</label>
            <textarea
              rows={3}
              required
              maxLength={2000}
              disabled={publishing}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={
                mediaType === 'video' ? 'Describe your video reel...' : 'What are you sharing today?'
              }
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none disabled:opacity-70"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-500">Category</span>
            <div className="flex items-center gap-1.5">
              {(['Moment', 'Reel', 'Update'] as PostCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  disabled={publishing}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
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

          {/* Live Upload Progress Bar */}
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
                  onClick={() => void handleSubmit({ preventDefault: () => undefined } as React.FormEvent)}
                  className="shrink-0 inline-flex items-center gap-1 font-semibold text-rose-800 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2.5">
            {publishing && (
              <button
                type="button"
                onClick={() => abortControllerRef.current?.abort()}
                className="min-h-[48px] px-4 rounded-2xl border border-slate-200 text-slate-700 text-sm font-semibold cursor-pointer hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={publishing}
              className="flex-1 min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {publishing
                  ? 'Uploading & Publishing...'
                  : mediaType === 'video'
                  ? 'Upload & Publish Video'
                  : 'Publish Post'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
