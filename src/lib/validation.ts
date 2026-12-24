// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALIDATION = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  HANDLE_PATTERN: /^[a-z0-9_]{3,24}$/,
  ACCOUNT_NUMBER_PATTERN: /^[0-9]{10}$/,
  PIN_PATTERN: /^\d{4}$/,
  HANDLE_MIN: 3,
  HANDLE_MAX: 24,
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 60,
  BIO_MAX: 240,
  WORK_MAX: 80,
  SCHOOL_MAX: 80,
  LOCATION_MAX: 60,
  PHONE_MAX: 32,
  AVATAR_URL_MAX: 400000,
  COVER_URL_MAX: 480000,
  CAPTION_MIN: 0,
  CAPTION_MAX: 2000,
  MEDIA_URL_MAX: 600000,
  COMMENT_MIN: 1,
  COMMENT_MAX: 500,
  MESSAGE_MIN: 1,
  MESSAGE_MAX: 1000,
  TX_TITLE_MIN: 1,
  TX_TITLE_MAX: 120,
  TX_NOTE_MAX: 200,
  TX_AMOUNT_MAX: 1000000,
  WALLET_BALANCE_MAX: 50000000,
  LIVE_MIN_FOLLOWERS: 2000,
  LIVE_MIN_ACCOUNT_MONTHS: 7,
  LIVE_MIN_ACCOUNT_DAYS: 210,
  LIVE_TITLE_MIN: 3,
  LIVE_TITLE_MAX: 120,
  LIVE_GAME_TITLE_MAX: 60,
  LIVE_COMMENT_MAX: 400,
  PAGE_NAME_MIN: 2,
  PAGE_NAME_MAX: 60,
  PAGE_WEBSITE_MAX: 160,
  STORY_TEXT_MAX: 280,
  STORY_DURATION_MS: 24 * 60 * 60 * 1000,
  MUSIC_TITLE_MAX: 100,
  MUSIC_ARTIST_MAX: 80,
  POLL_QUESTION_MAX: 180,
  POLL_OPTION_MAX: 80,
  REPOST_CAPTION_MAX: 600,
  REPORT_DETAILS_MAX: 400,
} as const;

export const POST_REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or hate',
  'Scam or fraud',
  'Inappropriate content',
  'Other',
] as const;

export const OWNER_LIVE_EMAIL = 'nmaju78@gmail.com';

export const STORY_GRADIENTS = [
  { id: 'emerald', label: 'Emerald', bgClass: 'from-emerald-600 via-emerald-700 to-teal-900' },
  { id: 'slate', label: 'Midnight', bgClass: 'from-slate-800 via-slate-900 to-zinc-950' },
  { id: 'sunset', label: 'Sunset', bgClass: 'from-amber-500 via-orange-600 to-rose-700' },
  { id: 'indigo', label: 'Royal', bgClass: 'from-indigo-600 via-violet-700 to-purple-900' },
  { id: 'rose', label: 'Crimson', bgClass: 'from-rose-500 via-pink-600 to-fuchsia-900' },
] as const;

export const STORY_REACTIONS = ['❤️', '🔥', '👏', '😂', '😮'] as const;

export const POST_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😡', '🔥'] as const;

export const POST_REACTION_LABELS: Record<(typeof POST_REACTIONS)[number], string> = {
  '❤️': 'Love',
  '👍': 'Like',
  '😂': 'Haha',
  '😮': 'Wow',
  '😢': 'Sad',
  '😡': 'Angry',
  '🔥': 'Fire',
};

export const CHAT_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😡', '🙏', '🔥'] as const;

export const CHAT_QUICK_EMOJIS = [
  '❤️', '😂', '🔥', '👍', '🙌', '😍', '🥳', '😭',
  '👏', '🙏', '💯', '🚀', '⚡', '👑', '💵', '🇳🇬',
  '✨', '🤩', '🤝', '😎', '🫶', '🎉', '🎶', '🥂',
] as const;

export interface ChatMediaItem {
  id: string;
  kind: 'sticker' | 'gif';
  label: string;
  category: string;
  tags: string[];
  emoji: string;
  url: string;
}

export const PAGE_CATEGORIES = [
  'Business & Brand',
  'Creator & Public Figure',
  'Community',
  'Media & Entertainment',
  'Local Shop',
  'Nonprofit',
] as const;

export const LIVE_TOPICS = [
  'General',
  'Music & Culture',
  'Business & Tech',
  'Faith & Community',
  'Sports & Gaming',
  'Q&A',
] as const;

export const LIVE_LAYOUT_MODES = [
  { id: 'solo', label: 'Solo Window', desc: 'Single full stage feed' },
  { id: 'split', label: 'Dual Split', desc: 'Camera + Game / Co-Window side by side' },
  { id: 'game_pip', label: 'Game + Facecam PiP', desc: 'Full game screen with floating camera window' },
  { id: 'multi_grid', label: '4-Pane Multi-Window', desc: 'Camera, Game, Stage Info & Live Activity grid' },
] as const;

export const RELATIONSHIP_OPTIONS = [
  '',
  'Single',
  'In a relationship',
  'Engaged',
  'Married',
  'Complicated',
  'Prefer not to say',
] as const;

export interface CountryDialCode {
  code: string;
  name: string;
  dialCode: string;
  flag: string;
}

export const SUPPORTED_COUNTRIES: CountryDialCode[] = [
  { code: 'NG', name: 'Nigeria', dialCode: '+234', flag: '🇳🇬' },
  { code: 'GH', name: 'Ghana', dialCode: '+233', flag: '🇬🇭' },
  { code: 'KE', name: 'Kenya', dialCode: '+254', flag: '🇰🇪' },
  { code: 'ZA', name: 'South Africa', dialCode: '+27', flag: '🇿🇦' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧' },
  { code: 'US', name: 'United States / Canada', dialCode: '+1', flag: '🇺🇸' },
  { code: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳' },
  { code: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪' },
];

const EMAIL_REGEX = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function validateEmail(rawEmail: string): string | null {
  const clean = rawEmail.trim();
  if (!clean) return 'Enter your Gmail or email address.';
  if (clean.length > 160 || !EMAIL_REGEX.test(clean)) {
    return 'Enter a valid email address (for example, name@gmail.com).';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password is too long.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function validatePinDistinctFromPassword(pin: string, loginPassword?: string): string | null {
  if (!VALIDATION.PIN_PATTERN.test(pin)) {
    return 'Wallet PIN must be exactly 4 numeric digits.';
  }
  if (!loginPassword) return null;
  const trimmedPw = loginPassword.trim();
  const pwDigits = trimmedPw.replace(/\D/g, '');
  if (trimmedPw === pin || pwDigits === pin) {
    return 'Wallet Transfer PIN must be different from your Login Password (cannot reuse your password digits).';
  }
  return null;
}

export function validatePasswordDistinctFromPin(password: string, walletPin?: string): string | null {
  const passErr = validatePassword(password);
  if (passErr) return passErr;
  if (!walletPin || !VALIDATION.PIN_PATTERN.test(walletPin)) return null;
  const trimmedPw = password.trim();
  const pwDigits = trimmedPw.replace(/\D/g, '');
  if (trimmedPw === walletPin || pwDigits === walletPin) {
    return 'Login Password must be different from your 4-digit Wallet Transfer PIN (cannot reuse your PIN digits).';
  }
  return null;
}

export function isOwnerLiveEmail(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(emailVerified && (email || '').trim().toLowerCase() === OWNER_LIVE_EMAIL);
}

export interface LiveEligibilityInfo {
  isEligible: boolean;
  eligibleByFollowers: boolean;
  eligibleByAge: boolean;
  ownerBypass: boolean;
  followersCount: number;
  followersRemaining: number;
  followersPercent: number;
  accountAgeDays: number;
  daysRemaining: number;
  agePercent: number;
}

export function getLiveEligibility(
  followersCountRaw: number | undefined,
  createdAt: { toDate?: () => Date; seconds?: number } | Date | string | null | undefined,
  email?: string | null,
  emailVerified?: boolean
): LiveEligibilityInfo {
  const followersCount = Math.max(0, Math.floor(followersCountRaw || 0));
  const minFollowers = VALIDATION.LIVE_MIN_FOLLOWERS;
  const minDays = VALIDATION.LIVE_MIN_ACCOUNT_DAYS;
  const ownerBypass = isOwnerLiveEmail(email, emailVerified);

  let createdMs: number | null = null;
  if (createdAt instanceof Date) {
    createdMs = createdAt.getTime();
  } else if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    createdMs = Number.isFinite(parsed) ? parsed : null;
  } else if (createdAt && typeof createdAt === 'object') {
    if (typeof createdAt.toDate === 'function') {
      createdMs = createdAt.toDate().getTime();
    } else if (typeof createdAt.seconds === 'number') {
      createdMs = createdAt.seconds * 1000;
    }
  }

  const accountAgeDays =
    createdMs !== null && Number.isFinite(createdMs)
      ? Math.max(0, Math.floor((Date.now() - createdMs) / 86_400_000))
      : 0;

  const eligibleByFollowers = followersCount >= minFollowers;
  const eligibleByAge = accountAgeDays >= minDays;
  return {
    isEligible: ownerBypass || eligibleByFollowers || eligibleByAge,
    eligibleByFollowers,
    eligibleByAge,
    ownerBypass,
    followersCount,
    followersRemaining: Math.max(0, minFollowers - followersCount),
    followersPercent: Math.min(100, Math.round((followersCount / minFollowers) * 100)),
    accountAgeDays,
    daysRemaining: Math.max(0, minDays - accountAgeDays),
    agePercent: Math.min(100, Math.round((accountAgeDays / minDays) * 100)),
  };
}

export function formatToE164(dialCode: string, rawLocalPhone: string): string | null {
  const dialDigits = dialCode.replace(/\D/g, '');
  if (!dialDigits) return null;
  let digits = rawLocalPhone.trim().replace(/\D/g, '');
  if (!digits) return null;

  if (rawLocalPhone.trim().startsWith('+') && digits.startsWith(dialDigits)) {
    digits = digits.slice(dialDigits.length);
  } else if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 7) {
    digits = digits.slice(dialDigits.length);
  }

  if (['+234', '+233', '+254', '+27', '+44'].includes(dialCode) && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (dialCode === '+234') {
    if (digits.length !== 10) return null;
  } else {
    const totalLen = dialDigits.length + digits.length;
    if (digits.length < 6 || totalLen < 8 || totalLen > 15) return null;
  }

  return `+${dialDigits}${digits}`;
}

export function mapFirebaseAuthError(
  err: unknown,
  fallback = 'Authentication failed. Please try again.',
  options?: { isEmbedded?: boolean }
): string {
  const code = (err as { code?: string } | null)?.code || '';
  const msg = err instanceof Error ? err.message : '';
  const isEmbedded = Boolean(options?.isEmbedded);
  switch (code) {
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your internet and try again.';
    case 'auth/too-many-requests':
      return 'Too many verification attempts. Please wait a few minutes before trying again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in instead.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email under another sign-in method.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email, password, or verification details. If you originally signed up with Google, tap "Log In With Google" instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-phone-number':
      return 'Enter a valid mobile phone number with country code.';
    case 'auth/invalid-verification-code':
      return 'Incorrect 6-digit OTP code. Check the SMS and try again.';
    case 'auth/code-expired':
    case 'auth/session-expired':
      return 'This OTP code has expired. Tap Resend OTP for a fresh code.';
    case 'auth/missing-phone-number':
      return 'Enter your phone number to receive an OTP.';
    case 'auth/captcha-check-failed':
    case 'auth/missing-client-identifier':
      return isEmbedded
        ? 'Security verification (reCAPTCHA) was blocked inside the embedded preview frame. Tap "Open in New Tab" above and try again.'
        : 'Security verification could not complete. Refresh and try again.';
    case 'auth/quota-exceeded':
      return 'SMS verification quota reached temporarily. Please try again shortly.';
    case 'auth/billing-not-enabled':
      return 'SMS Phone sign-in requires Firebase billing (Blaze plan) to send real SMS codes. Use Google or Email/Password sign-in instead.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider needs to be enabled in Firebase Console (Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
    case 'auth/app-not-authorized':
      return 'Add this app domain under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/popup-blocked':
      return isEmbedded
        ? 'Google sign-in popup was blocked inside the preview frame. Tap "Open in New Tab" above, or sign in with Email/Password below.'
        : 'Sign-in popup was blocked by your browser. Allow popups and try again.';
    case 'auth/missing-initial-state':
    case 'auth/web-storage-unsupported':
      return isEmbedded
        ? 'Your browser blocked third-party storage inside the preview frame for Google sign-in. Tap "Open in New Tab" above, or use Email/Password below.'
        : 'Your browser blocked sign-in popup storage. Allow site cookies/storage or use Email/Password below.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return isEmbedded
        ? 'The Google sign-in popup closed or was blocked by the embedded preview frame. Tap "Open in New Tab" above or sign in with Email/Password below.'
        : '';
    default:
      return msg || fallback;
  }
}

export function sanitizeHandle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, VALIDATION.HANDLE_MAX);
}

export function validateHandle(handle: string): string | null {
  if (!VALIDATION.HANDLE_PATTERN.test(handle)) {
    return `Username must be ${VALIDATION.HANDLE_MIN}–${VALIDATION.HANDLE_MAX} lowercase letters, numbers, or underscores.`;
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < VALIDATION.DISPLAY_NAME_MIN || trimmed.length > VALIDATION.DISPLAY_NAME_MAX) {
    return `Full name must be ${VALIDATION.DISPLAY_NAME_MIN}–${VALIDATION.DISPLAY_NAME_MAX} characters.`;
  }
  return null;
}

export function validatePageName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < VALIDATION.PAGE_NAME_MIN || trimmed.length > VALIDATION.PAGE_NAME_MAX) {
    return `Page name must be ${VALIDATION.PAGE_NAME_MIN}–${VALIDATION.PAGE_NAME_MAX} characters.`;
  }
  return null;
}

export function validateWebsite(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  if (clean.length > VALIDATION.PAGE_WEBSITE_MAX) {
    return `Website URL must be ${VALIDATION.PAGE_WEBSITE_MAX} characters or fewer.`;
  }
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(clean)) {
    return 'Website must start with https:// or http:// (or leave blank).';
  }
  return null;
}

export function validateAudioUrl(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  if (!clean) return 'Enter an online music link (https://...) or upload a track.';
  if (clean.length > VALIDATION.MEDIA_URL_MAX) {
    return 'Music link is too long.';
  }
  if (clean.startsWith('/api/music/stream/') || clean.startsWith('/api/media/')) {
    return null;
  }
  if (!/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(clean)) {
    return 'Online music URL must start with https:// (for example, an MP3, M4A, WAV, or OGG audio link).';
  }
  return null;
}

export function validateCaption(caption: string, mediaType: 'text' | 'photo' | 'video' = 'text'): string | null {
  const trimmed = caption.trim();
  if (mediaType === 'text' && trimmed.length < 1) {
    return `Write something to share (1–${VALIDATION.CAPTION_MAX} characters).`;
  }
  if (trimmed.length > VALIDATION.CAPTION_MAX) {
    return `Caption must be ${VALIDATION.CAPTION_MAX} characters or fewer.`;
  }
  return null;
}

export function validateAmount(amount: number, maxBalance?: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Enter an amount greater than ₦0.00.';
  }
  if (amount > VALIDATION.TX_AMOUNT_MAX) {
    return `Single transaction limit is ${formatCurrency(VALIDATION.TX_AMOUNT_MAX)}.`;
  }
  if (maxBalance !== undefined && amount > maxBalance) {
    return 'Insufficient wallet balance for this transaction.';
  }
  return null;
}

export function normalizeNigerianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) {
    return digits;
  }
  if (digits.length === 13 && /^234[789][01]\d{8}$/.test(digits)) {
    return `0${digits.slice(3)}`;
  }
  if (digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) {
    return `0${digits}`;
  }
  return null;
}

export function deriveAccountNumber(uid: string): string {
  // Deterministic 10-digit OPay-style virtual Naira account number starting with 81
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = String(Math.abs(hash) % 100000000).padStart(8, '0');
  return `81${suffix}`;
}

export async function hashPhoneLookupKey(rawPhone: string): Promise<string | null> {
  const normalized = normalizeNigerianPhone(rawPhone);
  const digits = normalized || rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  const bytes = new TextEncoder().encode(digits);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
  return `p_${hex}`;
}

export function formatCurrency(amount: number): string {
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `₦${formatted}`;
}

export function formatRelativeTime(timestamp: { toDate?: () => Date } | null | undefined): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') return 'Just now';
  const date = timestamp.toDate();
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return date.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
}
