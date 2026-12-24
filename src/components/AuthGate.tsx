import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Camera,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  forgetRememberedAccount,
  loadRememberedAccounts,
  type RegistrationPayload,
} from '../hooks/useAuthAndProfile';
import { compressImageToDataUrl } from '../lib/media';
import type { RememberedAccount } from '../types';
import {
  formatToE164,
  sanitizeHandle,
  SUPPORTED_COUNTRIES,
  validateDisplayName,
  validateHandle,
} from '../lib/validation';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

type AuthScreenMode =
  | 'register_menu'
  | 'login_menu'
  | 'phone_auth'
  | 'email_register'
  | 'email_login'
  | 'forgot_password';

interface AuthGateProps {
  user: User | null;
  authBusy: boolean;
  authError: string | null;
  authInfo: string | null;
  phoneE164Pending: string;
  phoneOtpSent: boolean;
  phoneCooldownSeconds: number;
  onSetAuthError: (msg: string | null) => void;
  onClearAuthFeedback: () => void;
  onGoogleSignIn: () => Promise<void>;
  onSignUpWithEmail: (email: string, password: string, confirmPassword: string) => Promise<void>;
  onSignInWithEmail: (email: string, password: string) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
  onStartPhoneOtp: (e164Phone: string, containerId: string, isResend?: boolean) => Promise<void>;
  onConfirmPhoneOtp: (otp: string) => Promise<void>;
  onResetPhoneAuth: () => void;
  onSignOut: () => Promise<void>;
  onCheckHandle: (handle: string) => Promise<boolean>;
  onRegister: (payload: RegistrationPayload) => Promise<void>;
}

const RECAPTCHA_CONTAINER_ID = 'jn-phone-recaptcha-container';

export function AuthGate({
  user,
  authBusy,
  authError,
  authInfo,
  phoneE164Pending,
  phoneOtpSent,
  phoneCooldownSeconds,
  onSetAuthError,
  onClearAuthFeedback,
  onGoogleSignIn,
  onSignUpWithEmail,
  onSignInWithEmail,
  onSendPasswordReset,
  onStartPhoneOtp,
  onConfirmPhoneOtp,
  onResetPhoneAuth,
  onSignOut,
  onCheckHandle,
  onRegister,
}: AuthGateProps) {
  // Instant auth presentation (zero artificial splash delay) with fast returning-user switcher
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccount[]>(() =>
    loadRememberedAccounts()
  );
  const [mode, setMode] = useState<AuthScreenMode>(() =>
    loadRememberedAccounts().length > 0 ? 'login_menu' : 'register_menu'
  );
  const [isLoginPhoneFlow, setIsLoginPhoneFlow] = useState(false);
  const [isEmbeddedPreview] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  });

  // Phone inputs (Nigeria +234 default)
  const [countryDialCode, setCountryDialCode] = useState('+234');
  const [localPhoneInput, setLocalPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');

  // Email / Gmail inputs
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Step 2: Profile setup state
  const verifiedPhone = user?.phoneNumber?.trim() || '';
  const verifiedEmail = user?.email?.trim() || '';
  const initialHandleSeed =
    user?.displayName ||
    verifiedEmail.split('@')[0] ||
    (verifiedPhone ? `jn_${verifiedPhone.slice(-6)}` : 'member');
  const defaultHandle = sanitizeHandle(initialHandleSeed.replace(/\s+/g, '_'));

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [handle, setHandle] = useState(defaultHandle.length >= 3 ? defaultHandle : 'jn_member');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState(verifiedPhone);
  const [avatarUrl, setAvatarUrl] = useState(user?.photoURL || '');
  const [handleAvailable, setHandleAvailable] = useState<boolean | null>(null);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setDisplayName((prev) => prev || user.displayName || '');
      setAvatarUrl((prev) => prev || user.photoURL || '');
      if (user.phoneNumber) {
        setPhone(user.phoneNumber);
      }
      return;
    }
    setRememberedAccounts(loadRememberedAccounts());
  }, [user]);

  const navigateTo = (nextMode: AuthScreenMode) => {
    onClearAuthFeedback();
    if (nextMode !== 'phone_auth' && phoneOtpSent) {
      onResetPhoneAuth();
    }
    setOtpInput('');
    setMode(nextMode);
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

  const handleProfileSubmit = async (e: React.FormEvent) => {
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

  // Screen 1: CREATE ACCOUNT WITH / LOG IN (Phone, Gmail/Email, Google)
  if (!user) {
    const selectedCountry =
      SUPPORTED_COUNTRIES.find((c) => c.dialCode === countryDialCode) || SUPPORTED_COUNTRIES[0];

    const handleSendOtp = async (e?: React.FormEvent, isResend = false) => {
      e?.preventDefault();
      if (isResend && phoneE164Pending) {
        await onStartPhoneOtp(phoneE164Pending, RECAPTCHA_CONTAINER_ID, true);
        return;
      }
      const formatted = formatToE164(selectedCountry.dialCode, localPhoneInput);
      if (!formatted) {
        onSetAuthError(
          selectedCountry.dialCode === '+234'
            ? 'Enter a valid 10- or 11-digit Nigerian phone number (e.g. 08031234567).'
            : `Enter a valid mobile phone number for ${selectedCountry.name}.`
        );
        return;
      }
      await onStartPhoneOtp(formatted, RECAPTCHA_CONTAINER_ID, false);
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
      e.preventDefault();
      await onConfirmPhoneOtp(otpInput);
    };

    return (
      <div className="min-h-screen bg-[#F0F2F5] flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-md flex flex-col items-center">
          {/* Official JN CONNECT Logo Header */}
          <div className="flex flex-col items-center mb-5 text-center">
            <img
              src="/icon.svg"
              alt="JN CONNECT Logo"
              className="w-16 h-16 rounded-2xl shadow-sm"
            />
            <span className="font-display text-xl font-extrabold tracking-tight text-slate-900 mt-2.5">
              JN CONNECT
            </span>
          </div>

          <div className="w-full bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-7 shadow-sm">
            {mode !== 'register_menu' && mode !== 'login_menu' && (
              <div className="flex items-center gap-2 mb-4">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    if (mode === 'phone_auth' && phoneOtpSent) {
                      setOtpInput('');
                      onResetPhoneAuth();
                    } else if (mode === 'forgot_password') {
                      navigateTo('email_login');
                    } else if (
                      mode === 'email_login' ||
                      (mode === 'phone_auth' && isLoginPhoneFlow)
                    ) {
                      navigateTo('login_menu');
                    } else {
                      navigateTo('register_menu');
                    }
                  }}
                  aria-label="Back"
                  className="min-h-[40px] min-w-[40px] -ml-1 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                  {mode === 'phone_auth'
                    ? phoneOtpSent
                      ? 'Verify SMS OTP Code'
                      : isLoginPhoneFlow
                      ? 'Log In With Phone Number'
                      : 'Create Account With Phone Number'
                    : mode === 'email_register'
                    ? 'Create Account With Gmail / Email'
                    : mode === 'email_login'
                    ? 'Log In With Gmail / Email'
                    : 'Reset Password'}
                </h2>
              </div>
            )}

            {isEmbeddedPreview && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2 leading-relaxed">
                <p>
                  Running inside an embedded preview frame. Browsers often block Google sign-in popups or third-party storage here—use{' '}
                  <span className="font-semibold">Email &amp; Password</span> below, or open the app in a full browser tab.
                </p>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full min-h-[36px] px-3 rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-semibold text-xs transition-colors"
                >
                  <span>Open Preview in New Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                {authError}
              </div>
            )}

            {authInfo && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
                {authInfo}
              </div>
            )}

            {(mode === 'register_menu' || mode === 'login_menu') && (
              <div className="mb-5 space-y-4">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('login_menu')}
                    className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      mode === 'login_menu'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('register_menu')}
                    className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      mode === 'register_menu'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Account</span>
                  </button>
                </div>

                {rememberedAccounts.length > 0 && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/85 p-3 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 px-1">
                      Quick 1-Tap Sign In
                    </p>
                    <div className="space-y-1.5">
                      {rememberedAccounts.map((acct) => {
                        const providerLabel =
                          acct.providerId === 'google.com'
                            ? 'Google'
                            : acct.providerId === 'phone'
                            ? acct.phone || 'Phone OTP'
                            : acct.email || 'Email';
                        return (
                          <div
                            key={acct.uid}
                            className="flex items-center gap-2 rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 hover:border-emerald-400 transition-colors"
                          >
                            <button
                              type="button"
                              disabled={authBusy}
                              onClick={() => {
                                onClearAuthFeedback();
                                if (acct.providerId === 'google.com') {
                                  void onGoogleSignIn();
                                } else if (acct.providerId === 'phone') {
                                  const matchedCountry = SUPPORTED_COUNTRIES.find((c) =>
                                    acct.phone.startsWith(c.dialCode)
                                  );
                                  if (matchedCountry) {
                                    setCountryDialCode(matchedCountry.dialCode);
                                    setLocalPhoneInput(
                                      acct.phone.slice(matchedCountry.dialCode.length)
                                    );
                                  } else {
                                    setLocalPhoneInput(acct.phone);
                                  }
                                  setIsLoginPhoneFlow(true);
                                  navigateTo('phone_auth');
                                } else {
                                  setEmailInput(acct.email);
                                  navigateTo('email_login');
                                }
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-60"
                            >
                              <Avatar src={acct.avatarUrl} name={acct.displayName} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {acct.displayName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  @{acct.handle} · {providerLabel}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${acct.displayName} from quick sign in`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setRememberedAccounts(forgetRememberedAccount(acct.uid));
                              }}
                              className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CREATE ACCOUNT WITH */}
            {mode === 'register_menu' && (
              <div>
                <h1 className="font-display text-sm font-extrabold tracking-wider text-slate-900 text-center mb-4">
                  CREATE ACCOUNT WITH
                </h1>

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      setIsLoginPhoneFlow(false);
                      navigateTo('phone_auth');
                    }}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>Create Account With Phone Number</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('email_register')}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Create Account With Email</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void onGoogleSignIn()}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    ) : (
                      <GoogleGlyph />
                    )}
                    <span>
                      {authBusy ? 'Connecting Google...' : 'Create Account With Google'}
                    </span>
                  </button>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('login_menu')}
                    className="min-h-[40px] px-2 text-sm text-slate-700 cursor-pointer"
                  >
                    Already have an account?{' '}
                    <span className="font-bold text-emerald-700 hover:underline">Log In</span>
                  </button>
                </div>
              </div>
            )}

            {/* LOG IN MENU */}
            {mode === 'login_menu' && (
              <div>
                <h1 className="font-display text-sm font-extrabold tracking-wider text-slate-900 text-center mb-4">
                  LOG IN TO JN CONNECT
                </h1>

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      setIsLoginPhoneFlow(true);
                      navigateTo('phone_auth');
                    }}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>Log In With Phone Number</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('email_login')}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Log In With Gmail / Email</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void onGoogleSignIn()}
                    className="w-full min-h-[50px] px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    ) : (
                      <GoogleGlyph />
                    )}
                    <span>{authBusy ? 'Signing In...' : 'Log In With Google'}</span>
                  </button>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('register_menu')}
                    className="min-h-[40px] px-2 text-sm text-slate-700 cursor-pointer"
                  >
                    New to JN CONNECT?{' '}
                    <span className="font-bold text-emerald-700 hover:underline">
                      Create Account
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* PHONE NUMBER & SMS OTP */}
            {mode === 'phone_auth' && (
              <div>
                {!phoneOtpSent ? (
                  <form onSubmit={(e) => void handleSendOtp(e, false)} className="space-y-4">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {isLoginPhoneFlow
                        ? 'Enter your registered mobile number to receive a 6-digit SMS login code.'
                        : 'Enter your mobile number to verify your account with Firebase SMS OTP.'}
                    </p>

                    <div className="flex gap-2">
                      <select
                        aria-label="Country code"
                        disabled={authBusy}
                        value={countryDialCode}
                        onChange={(e) => setCountryDialCode(e.target.value)}
                        className="min-h-[46px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 shrink-0"
                      >
                        {SUPPORTED_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.dialCode}>
                            {c.flag} {c.dialCode}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        autoComplete="tel"
                        required
                        disabled={authBusy}
                        value={localPhoneInput}
                        onChange={(e) =>
                          setLocalPhoneInput(
                            e.target.value.replace(/[^\d+\s]/g, '').slice(0, 18)
                          )
                        }
                        placeholder={
                          countryDialCode === '+234' ? '0803 123 4567' : 'Phone number'
                        }
                        className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={authBusy || !localPhoneInput.trim()}
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{authBusy ? 'Sending OTP...' : 'Send OTP Code'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Enter the 6-digit SMS code sent to{' '}
                      <span className="font-semibold text-slate-900">{phoneE164Pending}</span>.
                    </p>

                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      disabled={authBusy}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full min-h-[50px] px-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none font-mono-num text-xl tracking-[0.35em] text-center text-slate-900"
                    />

                    <button
                      type="submit"
                      disabled={authBusy || otpInput.length !== 6}
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{authBusy ? 'Verifying OTP...' : 'Verify OTP & Continue'}</span>
                    </button>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => {
                          setOtpInput('');
                          onResetPhoneAuth();
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Change Number
                      </button>
                      <button
                        type="button"
                        disabled={authBusy || phoneCooldownSeconds > 0}
                        onClick={() => void handleSendOtp(undefined, true)}
                        className={`text-xs font-semibold cursor-pointer ${
                          phoneCooldownSeconds > 0
                            ? 'text-slate-400 cursor-not-allowed'
                            : 'text-emerald-700 hover:underline'
                        }`}
                      >
                        {phoneCooldownSeconds > 0
                          ? `Resend OTP (${phoneCooldownSeconds}s)`
                          : 'Resend OTP'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* GMAIL / EMAIL REGISTER */}
            {mode === 'email_register' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSignUpWithEmail(emailInput, passwordInput, confirmPasswordInput);
                }}
                className="space-y-3.5"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gmail / Email Address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={160}
                    disabled={authBusy}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      disabled={authBusy}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full min-h-[44px] px-3.5 pr-11 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      disabled={authBusy}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full min-h-[44px] px-3.5 pr-11 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label="Toggle confirm password visibility"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Use at least 8 characters with both letters and numbers. Your Login Password is
                    strictly separate from your 4-digit Wallet Transfer PIN.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{authBusy ? 'Creating Account...' : 'Create Account'}</span>
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => navigateTo('email_login')}
                    className="text-xs text-slate-600 cursor-pointer"
                  >
                    Already have an account?{' '}
                    <span className="font-bold text-emerald-700 hover:underline">Log In</span>
                  </button>
                </div>
              </form>
            )}

            {/* GMAIL / EMAIL LOGIN */}
            {mode === 'email_login' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSignInWithEmail(emailInput, passwordInput);
                }}
                className="space-y-3.5"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gmail / Email Address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={160}
                    disabled={authBusy}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      maxLength={128}
                      disabled={authBusy}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 pr-11 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex justify-end mt-1">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => navigateTo('forgot_password')}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{authBusy ? 'Logging In...' : 'Log In'}</span>
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Your Account Login Password and 4-digit Wallet Transfer PIN are kept separate for
                  payment protection.
                </p>
              </form>
            )}

            {/* FORGOT PASSWORD */}
            {mode === 'forgot_password' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSendPasswordReset(emailInput);
                }}
                className="space-y-4"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter the email address for your JN CONNECT account and we will send you a password reset link.
                </p>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={160}
                  disabled={authBusy}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {authBusy ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                  </span>
                </button>
              </form>
            )}

            <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <Lock className="w-3 h-3" />
              <span>Protected by Firebase Authentication</span>
            </div>

            <div id={RECAPTCHA_CONTAINER_ID} />
          </div>

          <PWAInstallButton variant="card" className="w-full mt-4" />
        </div>
      </div>
    );
  }

  // Screen 2: Profile Creation / Setup for New Accounts
  return (
    <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center px-4 py-8">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-xs font-semibold text-emerald-700">Step 2 of 2 · Complete Profile</p>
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

        {(verifiedPhone || verifiedEmail) && (
          <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="truncate">
              {verifiedPhone
                ? `Verified phone: ${verifiedPhone}`
                : user.emailVerified
                ? `Verified email: ${verifiedEmail}`
                : `Account email: ${verifiedEmail}`}
            </span>
          </div>
        )}

        <form onSubmit={handleProfileSubmit} className="space-y-4">
          <div className="flex items-center gap-4 pb-2">
            <Avatar src={avatarUrl} name={displayName || 'JN'} size="xl" />
            <div className="flex-1">
              <label className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer transition-colors">
                {uploadingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>{uploadingAvatar ? 'Compressing...' : 'Upload Profile Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
              <p className="text-xs text-slate-500 mt-1.5">
                Works with Android & iPhone camera roll
              </p>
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
                placeholder="e.g. Lagos, Abuja, London"
                maxLength={60}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {verifiedPhone ? 'Verified Phone Number' : 'Phone (Private, Optional)'}
              </label>
              <input
                type="tel"
                value={phone}
                readOnly={Boolean(verifiedPhone)}
                onChange={(e) => {
                  if (!verifiedPhone) setPhone(e.target.value);
                }}
                placeholder="+234 803 123 4567"
                maxLength={32}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 ${
                  verifiedPhone
                    ? 'bg-emerald-50/50 text-emerald-900 font-medium'
                    : 'bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none'
                }`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Creator, builder, and community member."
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
            <span>
              {submitting ? 'Creating Account & Wallet...' : 'Complete Registration (₦0.00 Wallet)'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}
