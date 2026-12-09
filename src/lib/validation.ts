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
} as const;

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

export function mapFirebaseAuthError(err: unknown, fallback = 'Authentication failed. Please try again.'): string {
  const code = (err as { code?: string } | null)?.code || '';
  const msg = err instanceof Error ? err.message : '';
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
      return 'Incorrect email, password, or verification details.';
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
      return 'Security verification could not complete. Refresh and try again.';
    case 'auth/quota-exceeded':
      return 'SMS verification quota reached temporarily. Please try again shortly.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider needs to be enabled in Firebase Console (Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'Add this app domain under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups and try again.';
    case 'auth/missing-initial-state':
      return 'Mobile browser blocked the Google sign-in popup storage. Please use Email or Phone Number below, or allow popups in Chrome settings.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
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
