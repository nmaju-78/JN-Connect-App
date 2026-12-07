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
  CAPTION_MIN: 1,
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

export function validateCaption(caption: string): string | null {
  const trimmed = caption.trim();
  if (trimmed.length < VALIDATION.CAPTION_MIN || trimmed.length > VALIDATION.CAPTION_MAX) {
    return `Caption must be 1–${VALIDATION.CAPTION_MAX} characters.`;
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
