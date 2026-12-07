import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Camera, Check, Loader2, ShieldCheck, Smartphone, Video, Wallet } from 'lucide-react';
import { compressImageToDataUrl } from '../lib/media';
import { sanitizeHandle, validateDisplayName, validateHandle } from '../lib/validation';
import type { RegistrationPayload } from '../hooks/useAuthAndProfile';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  user: User | null;
  authError: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCheckHandle: (handle: string) => Promise<boolean>;
  onRegister: (payload: RegistrationPayload) => Promise<void>;
}

export function AuthGate({
  user,
  authError,
  onSignIn,
  onSignOut,
  onCheckHandle,
  onRegister,
}: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);

  // Registration state
  const defaultHandle = sanitizeHandle((user?.displayName || user?.email?.split('@')[0] || 'member').replace(/\s+/g, '_'));
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [handle, setHandle] = useState(defaultHandle.length >= 3 ? defaultHandle : 'jn_member');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(user?.photoURL || '');
  const [handleAvailable, setHandleAvailable] = useState<boolean | null>(null);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setFormError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 512, 220000);
      setAvatarUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const verifyHandle = async (nextHandle: string) => {
    const clean = sanitizeHandle(nextHandle);
    setHandle(clean);
    setHandleAvailable(null);
    if (validateHandle(clean)) return;
    setCheckingHandle(true);
    try {
      const available = await onCheckHandle(clean);
      setHandleAvailable(available);
    } finally {
      setCheckingHandle(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const nameErr = validateDisplayName(displayName);
    if (nameErr) {
      setFormError(nameErr);
      return;
    }
    const handleErr = validateHandle(handle);
    if (handleErr) {
      setFormError(handleErr);
      return;
    }

    setSubmitting(true);
    try {
      await onRegister({
        handle,
        displayName,
        bio,
        location,
        avatarUrl,
        phone,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Screen 1: Sign In / Welcome
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-center px-4 py-8 lg:py-12">
        <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-10 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center justify-between mb-8">
                <span className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                  JN CONNECT
                </span>
                <span className="text-xs font-medium text-slate-500">Social · Reels · Pay</span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance] mb-4">
                Your social feed, video reels, and mobile wallet in one place.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed mb-8">
                Share photos and short vertical videos, connect with friends in private chat, and send instant payments with zero friction on Android, iPhone, and desktop.
              </p>

              <div className="space-y-4 mb-8">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Moments & Friend Feed</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Post updates, upload photos, follow friends, and join live comment threads.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <Video className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Full-Screen Vertical Reels</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Swipe through short-form mobile videos with native touch playback.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">JN Naira Wallet (₦0.00 Default)</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Starts at ₦0.00 with verified Paystack deposits, instant peer transfers, airtime, data, and utility bill payments.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <PWAInstallButton variant="card" className="mb-4" />

              {authError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignInClick}
                disabled={signingIn}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-3 transition-all shadow-sm cursor-pointer disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
                <span>{signingIn ? 'Connecting Account...' : 'Continue with Google to Register or Sign In'}</span>
              </button>
              <p className="text-xs text-slate-400 text-center mt-3">
                Verified Google Sign-In · Instant profile & wallet provisioning
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 hidden lg:block relative rounded-3xl overflow-hidden bg-slate-900 min-h-[540px]">
            <img
              src="/src/assets/images/feed_street_market_1796325246859.jpg"
              alt="Friends sharing street food and paying via JN CONNECT"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col justify-end p-8">
              <p className="text-xs font-medium text-emerald-300 mb-1.5">Social + Mobile Payments</p>
              <p className="font-display text-2xl font-bold text-white leading-snug max-w-md">
                “Split dinner with friends, post the highlight reel, and settle up in seconds.”
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Screen 2: Profile Creation / Registration
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center px-4 py-8">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs font-medium text-emerald-700">Step 2 of 2 · Create Profile</p>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
              Set up your JN CONNECT ID
            </h1>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-3 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            Switch Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4 pb-2">
            <Avatar src={avatarUrl} name={displayName || 'JN'} size="xl" />
            <div className="flex-1">
              <label className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer transition-colors">
                {uploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>{uploadingAvatar ? 'Compressing...' : 'Upload Profile Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
              <p className="text-xs text-slate-500 mt-1.5">Works with iPhone & Android camera roll</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Jordan Nwosu"
              maxLength={60}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Unique @Handle (used for mentions & wallet transfers)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">
                @
              </span>
              <input
                type="text"
                required
                value={handle}
                onChange={(e) => void verifyHandle(e.target.value)}
                placeholder="jordan_n"
                maxLength={24}
                className="w-full min-h-[44px] pl-8 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 font-mono"
              />
              {checkingHandle && (
                <Loader2 className="w-4 h-4 animate-spin text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
              {!checkingHandle && handleAvailable === true && (
                <Check className="w-4 h-4 text-emerald-600 absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>
            {handleAvailable === false && (
              <p className="text-xs text-rose-600 mt-1">This handle is already taken.</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                City / Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Lagos, London, NYC"
                maxLength={60}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone (Private, Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 0192"
                maxLength={32}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Bio
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Creator, builder, and foodie."
              maxLength={240}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
            />
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || uploadingAvatar || handleAvailable === false}
            className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'Creating Account & Wallet...' : 'Complete Registration (₦0.00 Wallet)'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
