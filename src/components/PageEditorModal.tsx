import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Loader2, X } from 'lucide-react';
import { compressImageToDataUrl } from '../lib/media';
import {
  PAGE_CATEGORIES,
  sanitizeHandle,
  validateHandle,
  validatePageName,
  validateWebsite,
} from '../lib/validation';
import type { Page, PageCategory, PublicProfile } from '../types';
import { Avatar } from './Avatar';

export interface PageFormValues {
  name: string;
  handle: string;
  category: PageCategory;
  bio: string;
  location: string;
  website: string;
  avatarUrl: string;
  coverUrl: string;
}

interface PageEditorModalProps {
  open: boolean;
  currentUser: PublicProfile;
  editingPage?: Page | null;
  onClose: () => void;
  onCheckPageHandle: (handle: string, currentPageId?: string) => Promise<boolean>;
  onSubmit: (values: PageFormValues, editingPage: Page | null) => Promise<void>;
}

export function PageEditorModal({
  open,
  currentUser,
  editingPage = null,
  onClose,
  onCheckPageHandle,
  onSubmit,
}: PageEditorModalProps) {
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleManuallyEdited, setHandleManuallyEdited] = useState(false);
  const [handleAvailable, setHandleAvailable] = useState<boolean | null>(null);
  const [handleCheckError, setHandleCheckError] = useState<string | null>(null);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkSeqRef = useRef(0);
  const [category, setCategory] = useState<PageCategory>('Business & Brand');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      checkSeqRef.current += 1;
      return;
    }
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    checkSeqRef.current += 1;
    setCheckingHandle(false);
    setHandleCheckError(null);
    if (editingPage) {
      setName(editingPage.name);
      setHandle(editingPage.handle);
      setHandleManuallyEdited(true);
      setHandleAvailable(true);
      setCategory(editingPage.category);
      setBio(editingPage.bio || '');
      setLocation(editingPage.location || '');
      setWebsite(editingPage.website || '');
      setAvatarUrl(editingPage.avatarUrl || '');
      setCoverUrl(editingPage.coverUrl || '');
    } else {
      setName('');
      setHandle('');
      setHandleManuallyEdited(false);
      setHandleAvailable(null);
      setCategory('Business & Brand');
      setBio('');
      setLocation(currentUser.location || '');
      setWebsite('');
      setAvatarUrl('');
      setCoverUrl('');
    }
    setFormError(null);
  }, [open, editingPage, currentUser.location]);

  if (!open) return null;

  const scheduleVerifyHandle = (cleanHandle: string, currentId?: string) => {
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    const seq = ++checkSeqRef.current;
    setHandleCheckError(null);
    if (validateHandle(cleanHandle)) {
      setCheckingHandle(false);
      setHandleAvailable(null);
      return;
    }
    setHandleAvailable(null);
    setCheckingHandle(true);
    checkTimerRef.current = setTimeout(async () => {
      try {
        const ok = await onCheckPageHandle(cleanHandle, currentId);
        if (checkSeqRef.current === seq) {
          setHandleAvailable(ok);
          setHandleCheckError(null);
        }
      } catch (err) {
        if (checkSeqRef.current === seq) {
          setHandleAvailable(null);
          setHandleCheckError(
            err instanceof Error ? err.message : 'Unable to check @handle right now.'
          );
        }
      } finally {
        if (checkSeqRef.current === seq) {
          setCheckingHandle(false);
        }
      }
    }, 350);
  };

  const handleNameChange = (rawName: string) => {
    setName(rawName);
    if (!editingPage && !handleManuallyEdited) {
      const suggested = sanitizeHandle(rawName.replace(/\s+/g, '_'));
      setHandle(suggested);
      scheduleVerifyHandle(suggested);
    }
  };

  const handleHandleInput = (rawHandle: string) => {
    setHandleManuallyEdited(true);
    const clean = sanitizeHandle(rawHandle);
    setHandle(clean);
    if (editingPage && clean === editingPage.handle) {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      checkSeqRef.current += 1;
      setCheckingHandle(false);
      setHandleCheckError(null);
      setHandleAvailable(true);
      return;
    }
    scheduleVerifyHandle(clean, editingPage?.id);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setFormError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 512, 220000);
      setAvatarUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process Page photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    setFormError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 340000);
      setCoverUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process Page cover.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmitPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const nameErr = validatePageName(name);
    if (nameErr) {
      setFormError(nameErr);
      return;
    }
    const handleErr = validateHandle(handle);
    if (handleErr) {
      setFormError(handleErr);
      return;
    }
    const webErr = validateWebsite(website);
    if (webErr) {
      setFormError(webErr);
      return;
    }

    setSaving(true);
    try {
      await onSubmit(
        {
          name,
          handle,
          category,
          bio,
          location,
          website,
          avatarUrl,
          coverUrl,
        },
        editingPage
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save Page.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] flex flex-col pb-safe">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {editingPage ? 'Edit Page' : 'Create a Page'}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close page modal"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitPage} className="p-6 space-y-4 overflow-y-auto">
          {/* Cover Photo */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Page Cover Photo
            </label>
            <div className="relative h-28 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt="Page cover preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                  Optional cover banner
                </div>
              )}
              <div className="absolute bottom-2 right-2 flex items-center gap-2">
                {coverUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverUrl('')}
                    className="min-h-[36px] px-3 rounded-xl bg-black/60 text-white text-xs font-semibold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
                <label className="min-h-[36px] px-3 rounded-xl bg-white/90 hover:bg-white text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs">
                  {uploadingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingCover ? 'Uploading...' : 'Choose Cover'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Page Avatar */}
          <div className="flex items-center gap-4">
            <Avatar src={avatarUrl} name={name || 'Page'} size="lg" />
            <label className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
              {uploadingAvatar ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{uploadingAvatar ? 'Updating...' : 'Page Profile Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="sr-only"
              />
            </label>
          </div>

          {/* Page Name & Handle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Page Name
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Lagos Tech Hub"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Page @handle
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  @
                </span>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={handle}
                  onChange={(e) => handleHandleInput(e.target.value)}
                  placeholder="lagostechhub"
                  className="w-full min-h-[44px] pl-7 pr-9 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-900"
                />
                {checkingHandle && (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                )}
                {!checkingHandle && handleAvailable === true && (
                  <Check className="w-4 h-4 text-emerald-600 absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>
              {handleAvailable === false && (
                <p className="text-[11px] text-rose-600 mt-1">This Page @handle is already taken.</p>
              )}
              {handleAvailable === null && handleCheckError && (
                <p className="text-[11px] text-amber-700 mt-1">{handleCheckError}</p>
              )}
              {handleAvailable === null && !handleCheckError && handle.length > 0 && handle.length < 3 && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Use at least 3 lowercase letters, numbers, or underscores.
                </p>
              )}
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as PageCategory)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
            >
              {PAGE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Bio */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              About this Page
            </label>
            <textarea
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Describe what your business, creator brand, or community offers..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 resize-none"
            />
          </div>

          {/* Location & Website */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                City / Location (Optional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Abuja, Nigeria"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Website (Optional)
              </label>
              <input
                type="url"
                maxLength={160}
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
              />
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || uploadingAvatar || uploadingCover || handleAvailable === false}
            className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {saving
                ? editingPage
                  ? 'Saving Changes...'
                  : 'Creating Page...'
                : editingPage
                ? 'Save Page Changes'
                : 'Create Page'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
