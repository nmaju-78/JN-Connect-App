import express, { type NextFunction, type Request, type Response } from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { promisify } from 'util';
import { WebSocketServer, type WebSocket } from 'ws';
import zlib from 'zlib';
import {
  CABLE_PACKAGES,
  CABLE_VTPASS_SERVICE,
  DATA_PLANS,
  ELECTRICITY_DISCOS,
  NIGERIAN_BANK_CODES,
  NIGERIAN_BANK_OPTIONS,
  NIGERIAN_BANKS,
  TELECOM_NETWORKS,
} from './src/data/nigeriaBills.ts';

const execFileAsync = promisify(execFile);
const __filename = path.resolve('server.ts');
const __dirname = path.dirname(__filename);

const rawUploadDir = process.env.MEDIA_UPLOAD_DIR?.trim() || '';
const customUploadDir =
  rawUploadDir && !/^(pk|sk)_(live|test)_/i.test(rawUploadDir) ? rawUploadDir : '';
const UPLOAD_DIR = customUploadDir ? path.resolve(customUploadDir) : path.resolve(__dirname, 'uploads');
const TMP_UPLOAD_DIR = path.resolve(UPLOAD_DIR, '.tmp');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
if (!fs.existsSync(TMP_UPLOAD_DIR)) {
  fs.mkdirSync(TMP_UPLOAD_DIR, { recursive: true });
}

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseApiKey = '';
let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';
if (fs.existsSync(configPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
      apiKey?: string;
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    firebaseApiKey = parsed.apiKey || '';
    firebaseProjectId = parsed.projectId || '';
    firestoreDatabaseId = parsed.firestoreDatabaseId || '(default)';
  } catch {
    firebaseApiKey = '';
    firebaseProjectId = '';
    firestoreDatabaseId = '(default)';
  }
}

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB total for mobile gallery videos
const MAX_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MB server hard ceiling per chunk
const DEFAULT_CHUNK_BYTES = 512 * 1024; // 512 KB default chunk for reliable mobile/proxy uploads

const MIME_EXT_MAP: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/mp4v-es': 'mp4',
  'video/h264': 'mp4',
  'video/hevc': 'mp4',
  'application/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/3gpp': '3gp',
  'video/3gp': '3gp',
  'video/3gpp2': '3g2',
  'video/x-matroska': 'mkv',
  'video/matroska': 'mkv',
  'video/ogg': 'ogv',
  'video/mpeg': 'mpeg',
  'video/x-msvideo': 'avi',
  'video/avi': 'avi',
  'video/msvideo': 'avi',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/mp2t': 'ts',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/x-aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm': 'weba',
  'audio/flac': 'flac',
};

const EXT_MIME_MAP: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
  ts: 'video/mp2t',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  weba: 'audio/webm',
  flac: 'audio/flac',
};

const VIDEO_EXTS = new Set([
  'mp4',
  'webm',
  'mov',
  'm4v',
  '3gp',
  '3g2',
  'mkv',
  'ogv',
  'mpeg',
  'mpg',
  'avi',
  'wmv',
  'flv',
  'ts',
  'mts',
  'm2ts',
]);

const SAFE_MEDIA_FILENAME = /^[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v|3gp|3g2|mkv|ogv|mpeg|mpg|avi|wmv|flv|ts|mts|m2ts|jpg|jpeg|png|webp|gif|avif|heic|heif|mp3|m4a|aac|wav|ogg|oga|opus|weba|flac)$/;
const SAFE_UPLOAD_ID = /^[a-zA-Z0-9_-]{8,64}$/;
const SAFE_IDEMPOTENCY_KEY = /^[a-zA-Z0-9_-]{8,128}$/;
const SAFE_PAYSTACK_REF = /^[a-zA-Z0-9_-]{6,100}$/;
const PIN_REGEX = /^\d{4}$/;
const SCRYPT_HASH_REGEX = /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/;

interface UploadSessionMeta {
  uid: string;
  ext: string;
  mimeType: string;
  expectedSize: number;
  receivedBytes: number;
  createdAt: number;
}

interface UploadJobState {
  uploadId: string;
  uid: string;
  status: 'processing' | 'done' | 'error';
  url?: string;
  mimeType?: string;
  size?: number;
  persisted?: boolean;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

interface PinAttemptState {
  fails: number;
  lockedUntil: number;
}

interface ProcessedWalletResponse {
  ok: true;
  sandboxMode: false;
  gatewayStatus?: 'success' | 'pending';
  reference: string;
  idempotencyKey: string;
  provider: string;
  title: string;
  counterpartyName: string;
  counterpartyHandle: string;
  targetIdentifier: string;
  packageName: string;
  tokenCode: string;
  note: string;
  amount: number;
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  hasPasswordProvider: boolean;
  phoneNumber: string;
  idToken: string;
}

const uploadSessions = new Map<string, UploadSessionMeta>();
const uploadJobs = new Map<string, UploadJobState>();
const uploadJobPromises = new Map<string, Promise<UploadJobState>>();
const pinAttempts = new Map<string, PinAttemptState>();
const inFlightTransactions = new Set<string>();
const processedTransactions = new Map<string, { createdAt: number; result: ProcessedWalletResponse }>();
const inFlightPaystackRefs = new Set<string>();
const verifiedPaystackRefs = new Set<string>();

function getUploadPartPath(uploadId: string): string {
  return path.join(TMP_UPLOAD_DIR, `${uploadId}.part`);
}

function getUploadMetaPath(uploadId: string): string {
  return path.join(TMP_UPLOAD_DIR, `${uploadId}.meta.json`);
}

function getUploadJobPath(uploadId: string): string {
  return path.join(TMP_UPLOAD_DIR, `${uploadId}.job.json`);
}

async function saveUploadSession(uploadId: string, session: UploadSessionMeta): Promise<void> {
  uploadSessions.set(uploadId, session);
  await fs.promises.writeFile(getUploadMetaPath(uploadId), JSON.stringify(session), 'utf-8');
}

async function loadUploadSession(uploadId: string): Promise<UploadSessionMeta | null> {
  let session = uploadSessions.get(uploadId) || null;
  if (!session) {
    try {
      const raw = await fs.promises.readFile(getUploadMetaPath(uploadId), 'utf-8');
      session = JSON.parse(raw) as UploadSessionMeta;
      uploadSessions.set(uploadId, session);
    } catch {
      return null;
    }
  }
  const partStat = await fs.promises.stat(getUploadPartPath(uploadId)).catch(() => null);
  if (partStat && Number.isFinite(partStat.size)) {
    session.receivedBytes = partStat.size;
  }
  return session;
}

async function deleteUploadSessionFiles(uploadId: string): Promise<void> {
  uploadSessions.delete(uploadId);
  await Promise.all([
    fs.promises.unlink(getUploadPartPath(uploadId)).catch(() => undefined),
    fs.promises.unlink(getUploadMetaPath(uploadId)).catch(() => undefined),
  ]);
}

async function saveUploadJob(job: UploadJobState): Promise<void> {
  uploadJobs.set(job.uploadId, job);
  await fs.promises.writeFile(getUploadJobPath(job.uploadId), JSON.stringify(job), 'utf-8').catch(() => undefined);
}

async function loadUploadJob(uploadId: string): Promise<UploadJobState | null> {
  const existing = uploadJobs.get(uploadId);
  if (existing) return existing;
  try {
    const raw = await fs.promises.readFile(getUploadJobPath(uploadId), 'utf-8');
    const parsed = JSON.parse(raw) as UploadJobState;
    uploadJobs.set(uploadId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

const UPLOAD_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
async function cleanupStaleTempUploads() {
  const now = Date.now();
  for (const [id, session] of uploadSessions.entries()) {
    if (now - session.createdAt > UPLOAD_TTL_MS) {
      await deleteUploadSessionFiles(id);
    }
  }
  for (const [id, job] of uploadJobs.entries()) {
    if (now - job.updatedAt > UPLOAD_TTL_MS) {
      uploadJobs.delete(id);
      uploadJobPromises.delete(id);
      await fs.promises.unlink(getUploadJobPath(id)).catch(() => undefined);
    }
  }
  const entries = await fs.promises.readdir(TMP_UPLOAD_DIR).catch(() => [] as string[]);
  for (const name of entries) {
    if (!name.endsWith('.part') && !name.endsWith('.meta.json') && !name.endsWith('.job.json')) continue;
    const id = name.replace(/\.(part|meta\.json|job\.json)$/, '');
    if (uploadSessions.has(id) || uploadJobs.has(id)) continue;
    const fullPath = path.resolve(TMP_UPLOAD_DIR, name);
    if (!fullPath.startsWith(TMP_UPLOAD_DIR + path.sep)) continue;
    const stat = await fs.promises.stat(fullPath).catch(() => null);
    if (!stat) continue;
    const isOrphanZeroPart = name.endsWith('.part') && stat.size === 0 && !fs.existsSync(getUploadMetaPath(id)) && now - stat.mtimeMs > 60 * 1000;
    if (isOrphanZeroPart || now - stat.mtimeMs > UPLOAD_TTL_MS) {
      await fs.promises.unlink(fullPath).catch(() => undefined);
    }
  }
}
void cleanupStaleTempUploads();
setInterval(() => {
  void cleanupStaleTempUploads();
}, 30 * 60 * 1000).unref();

function hashPinScrypt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPinScrypt(pin: string, storedHash: string): boolean {
  if (!PIN_REGEX.test(pin) || !SCRYPT_HASH_REGEX.test(storedHash)) {
    return false;
  }
  const parts = storedHash.split('$');
  const salt = parts[1];
  const expectedHex = parts[2];
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function checkAndVerifyUserPin(uid: string, pin: string | undefined, storedHash: string | undefined): { ok: true } | { ok: false; status: number; error: string } {
  const now = Date.now();
  const state = pinAttempts.get(uid);
  if (state && state.lockedUntil > now) {
    const minsLeft = Math.max(1, Math.ceil((state.lockedUntil - now) / 60000));
    return {
      ok: false,
      status: 429,
      error: `Too many incorrect Wallet PIN attempts. Try again in ${minsLeft} minute(s).`,
    };
  }

  if (!storedHash || !SCRYPT_HASH_REGEX.test(storedHash)) {
    return {
      ok: false,
      status: 400,
      error: 'Wallet PIN is not configured yet. Set up your 4-digit PIN in Wallet PIN Settings first.',
    };
  }

  if (!pin || !PIN_REGEX.test(pin)) {
    return {
      ok: false,
      status: 400,
      error: 'Enter your 4-digit Wallet PIN.',
    };
  }

  if (!verifyPinScrypt(pin, storedHash)) {
    const nextFails = (state && state.lockedUntil <= now ? state.fails : 0) + 1;
    const lockedUntil = nextFails >= 5 ? now + 5 * 60 * 1000 : 0;
    pinAttempts.set(uid, { fails: lockedUntil ? 0 : nextFails, lockedUntil });
    return {
      ok: false,
      status: 403,
      error: lockedUntil
        ? 'Incorrect Wallet PIN 5 times. PIN entry locked for 5 minutes.'
        : `Incorrect Wallet PIN (${5 - nextFails} attempt(s) remaining).`,
    };
  }

  pinAttempts.delete(uid);
  return { ok: true };
}

function normalizeNgPhone(raw: string | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) return digits;
  if (digits.length === 13 && /^234[789][01]\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  if (digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) return `0${digits}`;
  return null;
}

function resolvePublicBaseUrl(req: Request): string {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  const host = req.get('host');
  return host ? `${forwardedProto}://${host}` : 'http://localhost:3000';
}

function resolveCallbackUrl(rawUrl: string | undefined, req: Request, platform?: string): string {
  if (platform === 'android' || rawUrl?.startsWith('jnconnect://')) {
    return `${resolvePublicBaseUrl(req)}/api/wallet/paystack/mobile-callback`;
  }
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}${parsed.pathname}`;
      }
    } catch {
      // Ignore invalid caller URL
    }
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    return appUrl;
  }
  const host = req.get('host');
  return host ? `${req.protocol}://${host}/` : 'http://localhost:3000/';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNaira(amount: number): string {
  return `₦${new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function resolveMediaExtension(rawMime: string | undefined, filename: string | undefined): { ext: string; mimeType: string } | null {
  const cleanMime = (rawMime || '').split(';')[0].trim().toLowerCase();
  const extMatch = filename?.toLowerCase().match(/\.([a-z0-9]+)$/);
  const rawExt = extMatch?.[1];

  if (cleanMime && cleanMime in MIME_EXT_MAP) {
    const ext = MIME_EXT_MAP[cleanMime];
    return { ext, mimeType: EXT_MIME_MAP[ext] || cleanMime };
  }
  if (rawExt && rawExt in EXT_MIME_MAP) {
    const normalizedExt = rawExt === 'mpg' ? 'mpeg' : rawExt;
    return { ext: normalizedExt, mimeType: EXT_MIME_MAP[rawExt] };
  }
  if (cleanMime.startsWith('video/')) {
    return { ext: 'mp4', mimeType: 'video/mp4' };
  }
  if (cleanMime.startsWith('image/')) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  if (cleanMime.startsWith('audio/')) {
    return { ext: 'mp3', mimeType: 'audio/mpeg' };
  }
  return null;
}

function extractFirebaseAuthHeader(req: Request, bodyToken?: unknown): string | undefined {
  for (const key of ['x-jn-token', 'x-firebase-auth'] as const) {
    const val = req.headers[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (Array.isArray(val) && val[0]?.trim()) {
      return val[0].trim();
    }
  }
  if (typeof bodyToken === 'string' && bodyToken.trim()) {
    return bodyToken.trim();
  }
  return req.headers.authorization;
}

async function verifyFirebaseAuth(authHeader: string | undefined): Promise<AuthenticatedUser | null> {
  if (!authHeader || !firebaseApiKey) {
    return null;
  }
  const trimmed = authHeader.trim();
  const idToken = /^Bearer\s+/i.test(trimmed) ? trimmed.replace(/^Bearer\s+/i, '').trim() : trimmed;
  if (!idToken || idToken.length > 4096) {
    return null;
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        phoneNumber?: string;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    const hasVerifiedEmail = Boolean(user.emailVerified);
    const hasVerifiedPhone = Boolean(user.phoneNumber && user.phoneNumber.trim().length >= 7);
    const hasPasswordProvider = Boolean(
      user.providerUserInfo?.some((p) => p.providerId === 'password')
    );
    if (!hasVerifiedEmail && !hasVerifiedPhone && !hasPasswordProvider) return null;
    return {
      uid: user.localId,
      email: user.email || '',
      emailVerified: hasVerifiedEmail,
      hasPasswordProvider,
      phoneNumber: user.phoneNumber || '',
      idToken,
    };
  } catch {
    return null;
  }
}

async function verifyFirebaseUser(authHeader: string | undefined): Promise<string | null> {
  const auth = await verifyFirebaseAuth(authHeader);
  return auth?.uid || null;
}

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocResult {
  status: 'found' | 'not_found' | 'forbidden' | 'error';
  fields: Record<string, FirestoreRestValue> | null;
}

function sanitizeTxId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
}

async function getFirestoreDoc(docPath: string, idToken: string): Promise<FirestoreDocResult> {
  if (!firebaseProjectId || !idToken) {
    return { status: 'error', fields: null };
  }
  const encodedPath = docPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/${encodedPath}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (resp.status === 404) {
      return { status: 'not_found', fields: null };
    }
    if (resp.status === 403) {
      return { status: 'forbidden', fields: null };
    }
    if (!resp.ok) {
      return { status: 'error', fields: null };
    }
    const json = (await resp.json().catch(() => ({}))) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    return { status: 'found', fields: json.fields || {} };
  } catch {
    return { status: 'error', fields: null };
  }
}

function readFirestoreString(fields: Record<string, FirestoreRestValue> | null, key: string): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val : '';
}

function readFirestoreNumber(fields: Record<string, FirestoreRestValue> | null, key: string): number | null {
  const field = fields?.[key];
  if (!field) return null;
  if (typeof field.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return field.doubleValue;
  }
  if (typeof field.integerValue === 'string' && field.integerValue.trim() !== '') {
    const parsed = Number(field.integerValue);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readFirestoreTimestampMs(fields: Record<string, FirestoreRestValue> | null, key: string): number | null {
  const raw = fields?.[key]?.timestampValue;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

const FIRESTORE_MEDIA_CHUNK_BYTES = 512 * 1024; // 512 KB per Firestore chunk (< 600 KB rule limit)
const MAX_PERSISTENT_MEDIA_BYTES = 100 * 1024 * 1024; // 100 MB max per persisted media file
const MAX_PERSISTENT_CHUNKS = 210;
const mediaHydrationInFlight = new Map<string, Promise<boolean>>();

function mediaFilenameToFileId(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function getFirestoreDocumentNamePrefix(): string {
  return `projects/${firebaseProjectId}/databases/${firestoreDatabaseId}/documents`;
}

function getFirestoreCommitUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:commit`;
}

async function persistMediaToFirestore(
  localPath: string,
  filename: string,
  mimeType: string,
  ownerUid: string,
  idToken: string
): Promise<boolean> {
  if (!firebaseProjectId || !idToken || !ownerUid) return false;
  const fileId = mediaFilenameToFileId(filename);
  if (!fileId) return false;

  const stat = await fs.promises.stat(localPath).catch(() => null);
  if (!stat || stat.size <= 0 || stat.size > MAX_PERSISTENT_MEDIA_BYTES) {
    return false;
  }

  const chunkCount = Math.ceil(stat.size / FIRESTORE_MEDIA_CHUNK_BYTES);
  if (chunkCount < 1 || chunkCount > MAX_PERSISTENT_CHUNKS) {
    return false;
  }

  const prefix = getFirestoreDocumentNamePrefix();
  const commitUrl = getFirestoreCommitUrl();

  const fileHandle = await fs.promises.open(localPath, 'r');
  try {
    const readChunk = async (index: number): Promise<Buffer> => {
      const start = index * FIRESTORE_MEDIA_CHUNK_BYTES;
      const len = Math.min(FIRESTORE_MEDIA_CHUNK_BYTES, stat.size - start);
      const buf = Buffer.allocUnsafe(len);
      const { bytesRead } = await fileHandle.read(buf, 0, len, start);
      return bytesRead === len ? buf : buf.subarray(0, bytesRead);
    };

    const commitWrites = async (writes: Array<Record<string, unknown>>): Promise<void> => {
      let lastErr: Error | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const resp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ writes }),
          });
          if (resp.ok) {
            return;
          }
          const errText = await resp.text().catch(() => '');
          const err = new Error(`Firestore media commit failed (${resp.status}): ${errText.slice(0, 220)}`);
          if ((resp.status === 429 || resp.status >= 500) && attempt < 2) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            continue;
          }
          throw err;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            continue;
          }
          throw lastErr;
        }
      }
      if (lastErr) throw lastErr;
    };

    const makeChunkWrite = (chunkIndex: number, dataBuf: Buffer): Record<string, unknown> => ({
      update: {
        name: `${prefix}/mediaFiles/${fileId}/chunks/${chunkIndex}`,
        fields: {
          fileId: { stringValue: fileId },
          chunkIndex: { integerValue: String(chunkIndex) },
          ownerUid: { stringValue: ownerUid },
          data: { bytesValue: dataBuf.toString('base64') },
        },
      },
      currentDocument: { exists: false },
    });

    // First atomic commit creates the manifest + initial chunks so master-gate rules validate atomically
    const firstBatchWrites: Array<Record<string, unknown>> = [
      {
        update: {
          name: `${prefix}/mediaFiles/${fileId}`,
          fields: {
            id: { stringValue: fileId },
            ownerUid: { stringValue: ownerUid },
            filename: { stringValue: filename.slice(0, 160) },
            mimeType: { stringValue: (mimeType || 'video/mp4').slice(0, 64) },
            size: { integerValue: String(stat.size) },
            chunkCount: { integerValue: String(chunkCount) },
            visibility: { stringValue: 'public' },
          },
        },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false },
      },
    ];

    const firstChunkLimit = Math.min(chunkCount, 3);
    for (let i = 0; i < firstChunkLimit; i += 1) {
      const buf = await readChunk(i);
      if (buf.length > 0) {
        firstBatchWrites.push(makeChunkWrite(i, buf));
      }
    }
    await commitWrites(firstBatchWrites);

    // Remaining chunks written in 4-chunk batches (~2.7 MB base64 JSON per request)
    for (let startIdx = firstChunkLimit; startIdx < chunkCount; startIdx += 4) {
      const endIdx = Math.min(chunkCount, startIdx + 4);
      const writes: Array<Record<string, unknown>> = [];
      for (let i = startIdx; i < endIdx; i += 1) {
        const buf = await readChunk(i);
        if (buf.length > 0) {
          writes.push(makeChunkWrite(i, buf));
        }
      }
      if (writes.length > 0) {
        await commitWrites(writes);
      }
    }

    return true;
  } catch (err) {
    console.warn('Persistent media backup skipped:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    await fileHandle.close().catch(() => undefined);
  }
}

async function hydrateMediaFromFirestore(filename: string): Promise<boolean> {
  if (!firebaseProjectId || !SAFE_MEDIA_FILENAME.test(filename)) return false;
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return false;

  const existingStat = await fs.promises.stat(resolved).catch(() => null);
  if (existingStat && existingStat.size > 0) return true;

  const active = mediaHydrationInFlight.get(filename);
  if (active) return active;

  const task = (async (): Promise<boolean> => {
    const fileId = mediaFilenameToFileId(filename);
    const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/mediaFiles/${encodeURIComponent(fileId)}`;
    const tmpTarget = path.join(
      TMP_UPLOAD_DIR,
      `hydrate_${fileId}_${crypto.randomBytes(4).toString('hex')}`
    );

    try {
      const manifestResp = await fetch(baseDocUrl, { method: 'GET' });
      if (!manifestResp.ok) return false;
      const manifestJson = (await manifestResp.json().catch(() => ({}))) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      const chunkCount = Math.floor(readFirestoreNumber(manifestJson.fields || null, 'chunkCount') ?? 0);
      const expectedSize = Math.floor(readFirestoreNumber(manifestJson.fields || null, 'size') ?? 0);
      if (chunkCount < 1 || chunkCount > MAX_PERSISTENT_CHUNKS || expectedSize <= 0) {
        return false;
      }

      const fetchChunkWithRetry = async (idx: number): Promise<Buffer> => {
        let lastErr: Error | null = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const chunkResp = await fetch(`${baseDocUrl}/chunks/${idx}`, { method: 'GET' });
            if (!chunkResp.ok) {
              throw new Error(`Missing media chunk ${idx} (${chunkResp.status})`);
            }
            const chunkJson = (await chunkResp.json().catch(() => ({}))) as {
              fields?: { data?: { bytesValue?: string } };
            };
            const b64 = chunkJson.fields?.data?.bytesValue;
            if (!b64) {
              throw new Error(`Empty media chunk ${idx}`);
            }
            return Buffer.from(b64, 'base64');
          } catch (err) {
            lastErr = err instanceof Error ? err : new Error(String(err));
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
            }
          }
        }
        throw lastErr || new Error(`Failed chunk ${idx}`);
      };

      const outStream = await fs.promises.open(tmpTarget, 'w');
      let writtenTotal = 0;
      try {
        for (let start = 0; start < chunkCount; start += 6) {
          const end = Math.min(chunkCount, start + 6);
          const batchBuffers = await Promise.all(
            Array.from({ length: end - start }, (_unused, offsetIdx) =>
              fetchChunkWithRetry(start + offsetIdx)
            )
          );

          for (const buf of batchBuffers) {
            await outStream.write(buf);
            writtenTotal += buf.length;
          }
        }
      } finally {
        await outStream.close().catch(() => undefined);
      }

      if (writtenTotal <= 0) {
        await fs.promises.unlink(tmpTarget).catch(() => undefined);
        return false;
      }

      try {
        await fs.promises.rename(tmpTarget, resolved);
      } catch (renameErr) {
        const code = (renameErr as NodeJS.ErrnoException)?.code;
        if (code === 'EXDEV') {
          await fs.promises.copyFile(tmpTarget, resolved);
          await fs.promises.unlink(tmpTarget).catch(() => undefined);
        } else {
          throw renameErr;
        }
      }
      return true;
    } catch (err) {
      console.warn('Media hydration from Firestore failed:', err instanceof Error ? err.message : err);
      await fs.promises.unlink(tmpTarget).catch(() => undefined);
      return false;
    } finally {
      mediaHydrationInFlight.delete(filename);
    }
  })();

  mediaHydrationInFlight.set(filename, task);
  return task;
}

async function deletePersistedMediaFromFirestore(filename: string, idToken: string): Promise<void> {
  if (!firebaseProjectId || !idToken || !SAFE_MEDIA_FILENAME.test(filename)) return;
  const fileId = mediaFilenameToFileId(filename);
  const manifestRes = await getFirestoreDoc(`mediaFiles/${fileId}`, idToken);
  if (manifestRes.status !== 'found' || !manifestRes.fields) return;

  const chunkCount = Math.floor(readFirestoreNumber(manifestRes.fields, 'chunkCount') ?? 0);
  const prefix = getFirestoreDocumentNamePrefix();
  const commitUrl = getFirestoreCommitUrl();

  const writes: Array<Record<string, unknown>> = [];
  for (let i = 0; i < Math.min(chunkCount, MAX_PERSISTENT_CHUNKS); i += 1) {
    writes.push({ delete: `${prefix}/mediaFiles/${fileId}/chunks/${i}` });
  }
  writes.push({ delete: `${prefix}/mediaFiles/${fileId}` });

  for (let start = 0; start < writes.length; start += 40) {
    const slice = writes.slice(start, start + 40);
    await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: slice }),
    }).catch(() => undefined);
  }
}

const LIVE_MIN_FOLLOWERS = 2000;
const LIVE_MIN_ACCOUNT_DAYS = 210;
const OWNER_LIVE_EMAIL = 'nmaju78@gmail.com';

function isOwnerLiveBypass(email: string | undefined, emailVerified: boolean): boolean {
  return Boolean(emailVerified && (email || '').trim().toLowerCase() === OWNER_LIVE_EMAIL);
}

function getIdTokenAuthTimeSec(idToken: string): number | null {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      auth_time?: unknown;
    };
    return typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
      ? payload.auth_time
      : null;
  } catch {
    return null;
  }
}

function computeLiveEligibility(
  followersCount: number,
  createdAtMs: number | null,
  ownerBypass = false
) {
  const safeFollowers = Math.max(0, Math.floor(followersCount || 0));
  const accountAgeDays =
    createdAtMs !== null && Number.isFinite(createdAtMs)
      ? Math.max(0, Math.floor((Date.now() - createdAtMs) / 86_400_000))
      : 0;
  const eligibleByFollowers = safeFollowers >= LIVE_MIN_FOLLOWERS;
  const eligibleByAge = accountAgeDays >= LIVE_MIN_ACCOUNT_DAYS;
  return {
    followersCount: safeFollowers,
    requiredFollowers: LIVE_MIN_FOLLOWERS,
    accountAgeDays,
    requiredDays: LIVE_MIN_ACCOUNT_DAYS,
    requiredMonths: 7,
    eligibleByFollowers,
    eligibleByAge,
    ownerBypass,
    eligible: ownerBypass || eligibleByFollowers || eligibleByAge,
  };
}

interface MusicCatalogItem {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  durationSec: number;
  chordHz: [number, number, number, number];
}

const BUILTIN_MUSIC_CATALOG: MusicCatalogItem[] = [
  {
    id: 'afrobeat_groove',
    title: 'Lagos Groove',
    artist: 'JN Studio',
    genre: 'Afrobeats',
    bpm: 108,
    durationSec: 12,
    chordHz: [220, 277.18, 329.63, 440],
  },
  {
    id: 'lagos_lofi',
    title: 'Island Sunset Lo-Fi',
    artist: 'JN Beats',
    genre: 'Chill Lo-Fi',
    bpm: 86,
    durationSec: 12,
    chordHz: [196, 246.94, 293.66, 392],
  },
  {
    id: 'warm_acoustic',
    title: 'Golden Hour Acoustic',
    artist: 'Abuja Strings',
    genre: 'Acoustic',
    bpm: 96,
    durationSec: 12,
    chordHz: [261.63, 329.63, 392, 523.25],
  },
  {
    id: 'midnight_chill',
    title: 'Midnight Neon',
    artist: 'Naija Synth',
    genre: 'Ambient',
    bpm: 90,
    durationSec: 12,
    chordHz: [174.61, 220, 261.63, 349.23],
  },
  {
    id: 'gospel_praise',
    title: 'Morning Grace',
    artist: 'Joy Choir',
    genre: 'Uplifting',
    bpm: 100,
    durationSec: 12,
    chordHz: [293.66, 369.99, 440, 587.33],
  },
  {
    id: 'celebrate_brass',
    title: 'Naija Celebration',
    artist: 'Eko Brass',
    genre: 'Party',
    bpm: 116,
    durationSec: 12,
    chordHz: [246.94, 311.13, 369.99, 493.88],
  },
];

const generatedMusicCache = new Map<string, Buffer>();

function getOrSynthesizeMusicWav(track: MusicCatalogItem): Buffer {
  const existing = generatedMusicCache.get(track.id);
  if (existing) return existing;

  const sampleRate = 22050;
  const totalSamples = sampleRate * track.durationSec;
  const dataBytes = totalSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);

  const beatSec = 60 / track.bpm;
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatSec);
    const beatPhase = (t % beatSec) / beatSec;
    const noteFreq = track.chordHz[beatIndex % track.chordHz.length];
    const bassFreq = track.chordHz[0] / 2;

    const pluckEnv = Math.exp(-beatPhase * 4.2);
    const padEnv = 0.35 + 0.15 * Math.sin(2 * Math.PI * (t / 4));
    const melody = Math.sin(2 * Math.PI * noteFreq * t) * pluckEnv * 0.42;
    const harmony = Math.sin(2 * Math.PI * (noteFreq * 1.5) * t) * pluckEnv * 0.16;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * padEnv * 0.32;
    const kick =
      beatIndex % 2 === 0 && beatPhase < 0.18
        ? Math.sin(2 * Math.PI * (95 - beatPhase * 260) * t) * Math.exp(-beatPhase * 18) * 0.35
        : 0;

    const fadeSamples = Math.floor(sampleRate * 0.08);
    let edgeFade = 1;
    if (i < fadeSamples) edgeFade = i / fadeSamples;
    else if (i > totalSamples - fadeSamples) edgeFade = (totalSamples - i) / fadeSamples;

    const sample = Math.max(-0.92, Math.min(0.92, (melody + harmony + bass + kick) * edgeFade));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  generatedMusicCache.set(track.id, buffer);
  return buffer;
}

interface PaystackBankEntry {
  name: string;
  code: string;
}

function getPaystackConfig(): { secretKey: string; isTestMode: boolean; mode: 'live' | 'test' | 'unconfigured' } {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  if (!secretKey) {
    return { secretKey: '', isTestMode: false, mode: 'unconfigured' };
  }
  const isTestMode = /^sk_test_/i.test(secretKey);
  return {
    secretKey,
    isTestMode,
    mode: isTestMode ? 'test' : 'live',
  };
}

let cachedPaystackBanks: { mode: string; fetchedAt: number; banks: PaystackBankEntry[] } | null = null;
const resolvedBankCache = new Map<
  string,
  { accountNumber: string; accountName: string; bankCode: string; cachedAt: number }
>();

async function getNigerianBankDirectory(): Promise<PaystackBankEntry[]> {
  const ps = getPaystackConfig();
  const baseList = NIGERIAN_BANK_OPTIONS.map((b) => ({ name: b.name, code: b.code }));
  const fallback: PaystackBankEntry[] = ps.isTestMode
    ? [{ name: 'Paystack Test Bank (001)', code: '001' }, ...baseList]
    : baseList;

  if (!ps.secretKey) {
    return fallback;
  }
  const now = Date.now();
  if (
    cachedPaystackBanks &&
    cachedPaystackBanks.mode === ps.mode &&
    now - cachedPaystackBanks.fetchedAt < 6 * 60 * 60 * 1000
  ) {
    return cachedPaystackBanks.banks;
  }
  try {
    const resp = await fetch('https://api.paystack.co/bank?currency=NGN&perPage=150', {
      method: 'GET',
      headers: { Authorization: `Bearer ${ps.secretKey}` },
    });
    const json = (await resp.json().catch(() => ({}))) as {
      status?: boolean;
      data?: Array<{ name?: string; code?: string; active?: boolean }>;
    };
    if (!resp.ok || !json.status || !Array.isArray(json.data) || json.data.length === 0) {
      return fallback;
    }
    const seenCodes = new Set<string>();
    const merged: PaystackBankEntry[] = [];
    for (const item of fallback) {
      seenCodes.add(item.code);
      merged.push(item);
    }
    for (const entry of json.data) {
      const name = (entry.name || '').trim();
      const code = (entry.code || '').trim();
      if (!name || !code || entry.active === false) continue;
      if (!seenCodes.has(code)) {
        seenCodes.add(code);
        merged.push({ name, code });
      }
    }
    cachedPaystackBanks = { mode: ps.mode, fetchedAt: now, banks: merged };
    return merged;
  } catch {
    return fallback;
  }
}

async function callVtpassPay(input: {
  requestId: string;
  serviceID: string;
  billersCode: string;
  variationCode?: string;
  amount: number;
  phone: string;
}): Promise<{ ok: true; reference: string; tokenCode: string } | { ok: false; status: number; gatewayStatus: 'pending' | 'failed'; error: string }> {
  const apiKey = process.env.VTPASS_API_KEY?.trim() || '';
  const secretKey = process.env.VTPASS_SECRET_KEY?.trim() || '';
  const baseUrl = (process.env.VTPASS_BASE_URL?.trim() || 'https://vtpass.com/api').replace(/\/+$/, '');

  if (!apiKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      gatewayStatus: 'failed',
      error: 'Utility bill provider credentials (VTPASS_API_KEY / VTPASS_SECRET_KEY) are not configured on the server. Wallet balance was not changed.',
    };
  }

  try {
    const resp = await fetch(`${baseUrl}/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
        'secret-key': secretKey,
      },
      body: JSON.stringify({
        request_id: input.requestId,
        serviceID: input.serviceID,
        billersCode: input.billersCode,
        ...(input.variationCode ? { variation_code: input.variationCode } : {}),
        amount: Math.round(input.amount),
        phone: input.phone,
      }),
    });

    const json = (await resp.json().catch(() => ({}))) as {
      code?: string;
      response_description?: string;
      purchased_code?: string;
      token?: string;
      content?: {
        transactions?: {
          status?: string;
          transactionId?: string;
        };
      };
    };

    const txStatus = (json.content?.transactions?.status || '').toLowerCase();
    if (resp.ok && json.code === '000' && txStatus === 'delivered') {
      return {
        ok: true,
        reference: json.content?.transactions?.transactionId || input.requestId,
        tokenCode: (json.purchased_code || json.token || '').slice(0, 64),
      };
    }

    if (json.code === '099' || txStatus === 'pending' || txStatus === 'initiated') {
      return {
        ok: false,
        status: 402,
        gatewayStatus: 'pending',
        error: json.response_description || 'Bill payment is pending provider confirmation. Wallet balance was not changed.',
      };
    }

    return {
      ok: false,
      status: 400,
      gatewayStatus: 'failed',
      error: json.response_description || 'Bill provider declined this payment. Wallet balance was not changed.',
    };
  } catch {
    return {
      ok: false,
      status: 502,
      gatewayStatus: 'failed',
      error: 'Unable to reach utility bill provider. Wallet balance was not changed.',
    };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const port = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 300000;
  httpServer.headersTimeout = 65000;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/live/eligibility', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ownerBypass = isOwnerLiveBypass(authUser.email, authUser.emailVerified);
    const docRes = await getFirestoreDoc(`publicProfiles/${authUser.uid}`, authUser.idToken);
    const followersCount = readFirestoreNumber(docRes.fields, 'followersCount') ?? 0;
    const createdAtMs = readFirestoreTimestampMs(docRes.fields, 'createdAt');
    const eligibility = computeLiveEligibility(followersCount, createdAtMs, ownerBypass);
    res.json({
      ok: true,
      ...eligibility,
    });
  });

  app.get('/api/music/catalog', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      tracks: BUILTIN_MUSIC_CATALOG.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        genre: t.genre,
        bpm: t.bpm,
        durationSec: t.durationSec,
        url: `/api/music/stream/${t.id}`,
      })),
    });
  });

  function serveMusicTrack(req: Request, res: Response) {
    const trackId = (req.params.trackId || '').replace(/\.wav$/i, '').trim();
    const track = BUILTIN_MUSIC_CATALOG.find((t) => t.id === trackId);
    if (!track) {
      res.status(404).json({ error: 'Music track not found.' });
      return;
    }
    const wav = getOrSynthesizeMusicWav(track);
    const totalSize = wav.length;

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }
      const slice = wav.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(slice.length));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(slice);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).end(wav);
  }

  app.head('/api/music/stream/:trackId', serveMusicTrack);
  app.get('/api/music/stream/:trackId', serveMusicTrack);

  // Payment provider configuration status (never falls back to fake/simulated credits)
  app.get('/api/wallet/provider-status', (_req, res) => {
    const ps = getPaystackConfig();
    const hasVtpass = Boolean(
      process.env.VTPASS_API_KEY &&
        process.env.VTPASS_API_KEY.trim() &&
        process.env.VTPASS_SECRET_KEY &&
        process.env.VTPASS_SECRET_KEY.trim()
    );
    res.json({
      paystackConfigured: Boolean(ps.secretKey),
      paystackMode: ps.mode,
      billsConfigured: hasVtpass,
      transferProvider:
        ps.mode === 'live'
          ? 'Paystack Live'
          : ps.mode === 'test'
          ? 'Paystack Test Mode'
          : 'Paystack Not Configured',
      billsProvider: hasVtpass ? 'VTpass Live' : 'VTpass Not Configured',
      currency: 'NGN',
    });
  });

  app.get('/api/wallet/catalog', async (_req, res) => {
    const bankDirectory = await getNigerianBankDirectory();
    res.json({
      networks: TELECOM_NETWORKS,
      dataPlans: DATA_PLANS,
      electricityDiscos: ELECTRICITY_DISCOS,
      cablePackages: CABLE_PACKAGES,
      banks: bankDirectory.map((b) => b.name),
      bankOptions: bankDirectory,
    });
  });

  app.get('/api/wallet/banks', async (_req, res) => {
    const banks = await getNigerianBankDirectory();
    res.json({ ok: true, banks });
  });

  // Resolve Nigerian NUBAN account holder name before sending from JN CONNECT to another bank
  app.post('/api/wallet/bank/resolve', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Paystack bank verification requires PAYSTACK_SECRET_KEY configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as { accountNumber?: string; bankCode?: string; bankName?: string };
    const accountNumber = (body.accountNumber || '').replace(/\D/g, '');
    if (!/^\d{10}$/.test(accountNumber)) {
      res.status(400).json({ ok: false, error: 'Enter a valid 10-digit NUBAN bank account number.' });
      return;
    }

    let bankCode = (body.bankCode || '').trim();
    if (!bankCode && body.bankName) {
      const directory = await getNigerianBankDirectory();
      const match = directory.find((b) => b.name === body.bankName?.trim());
      bankCode = match?.code || NIGERIAN_BANK_CODES[body.bankName.trim()] || '';
    }
    if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
      res.status(400).json({ ok: false, error: 'Select a valid Nigerian bank.' });
      return;
    }

    const cacheKey = `${ps.mode}:${bankCode}:${accountNumber}`;
    const cached = resolvedBankCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 24 * 60 * 60 * 1000) {
      res.json({
        ok: true,
        accountNumber: cached.accountNumber,
        accountName: cached.accountName,
        bankCode: cached.bankCode,
        paystackMode: ps.mode,
      });
      return;
    }

    try {
      const psResp = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${ps.secretKey}` },
        }
      );
      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { account_number?: string; account_name?: string };
      };
      if (!psResp.ok || !psJson.status || !psJson.data?.account_name) {
        const rawMsg = psJson.message || '';
        const isTestLimit =
          ps.isTestMode && /daily limit|test mode|001|live bank resolves/i.test(rawMsg);
        if (isTestLimit) {
          res.status(429).json({
            ok: false,
            testModeLimitReached: true,
            paystackMode: 'test',
            error:
              "Paystack is currently running in Test Mode (sk_test_), which allows only 3 live Nigerian bank lookups per day. Select 'Paystack Test Bank (001)' to test, or update PAYSTACK_SECRET_KEY in Secrets to your Paystack Live Secret Key (sk_live_) for real bank transfers.",
          });
          return;
        }
        res.status(400).json({
          ok: false,
          paystackMode: ps.mode,
          error: rawMsg || 'Could not resolve bank account name. Check the account number and bank.',
        });
        return;
      }

      const resolvedAccountNumber = psJson.data.account_number || accountNumber;
      const resolvedAccountName = psJson.data.account_name;
      resolvedBankCache.set(cacheKey, {
        accountNumber: resolvedAccountNumber,
        accountName: resolvedAccountName,
        bankCode,
        cachedAt: Date.now(),
      });
      if (resolvedBankCache.size > 2000) {
        const oldestKey = resolvedBankCache.keys().next().value;
        if (oldestKey) resolvedBankCache.delete(oldestKey);
      }

      res.json({
        ok: true,
        accountNumber: resolvedAccountNumber,
        accountName: resolvedAccountName,
        bankCode,
        paystackMode: ps.mode,
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Unable to reach Nigerian bank verification service. Try again shortly.',
      });
    }
  });

  // Provision or retrieve Paystack Dedicated Virtual Account (or fallback bank-transfer instructions) for receiving from other Nigerian banks
  app.post('/api/wallet/bank-receive/account', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(200).json({
        ok: true,
        virtualAccountAvailable: false,
        mode: 'bank_transfer_checkout',
        message: 'Configure PAYSTACK_SECRET_KEY on the server to receive money directly from any Nigerian bank into your JN wallet.',
      });
      return;
    }
    const paystackSecret = ps.secretKey;

    const profileDoc = await getFirestoreDoc(`publicProfiles/${authUser.uid}`, authUser.idToken);
    const displayName =
      (profileDoc.status === 'found' ? readFirestoreString(profileDoc.fields, 'displayName') : '') ||
      'JN Connect User';
    const nameParts = displayName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'JN';
    const lastName = nameParts.slice(1).join(' ') || 'Member';
    const customerEmail = authUser.email || `${authUser.uid}@jnconnect.app`;

    try {
      const custResp = await fetch('https://api.paystack.co/customer', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: customerEmail,
          first_name: firstName.slice(0, 40),
          last_name: lastName.slice(0, 40),
          phone: authUser.phoneNumber || undefined,
          metadata: { uid: authUser.uid },
        }),
      });
      const custJson = (await custResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { customer_code?: string; id?: number };
      };
      const customerCode = custJson.data?.customer_code || '';
      if (!custResp.ok || !custJson.status || !customerCode) {
        res.status(200).json({
          ok: true,
          virtualAccountAvailable: false,
          mode: 'bank_transfer_checkout',
          message: custJson.message || 'Use Instant Bank Transfer via Paystack to receive funds from any Nigerian bank.',
        });
        return;
      }

      // Check existing dedicated account for this customer first
      const fetchCustResp = await fetch(`https://api.paystack.co/customer/${encodeURIComponent(customerCode)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${paystackSecret}` },
      });
      const fetchCustJson = (await fetchCustResp.json().catch(() => ({}))) as {
        status?: boolean;
        data?: {
          dedicated_account?: {
            bank?: { name?: string };
            account_number?: string;
            account_name?: string;
            active?: boolean;
          } | null;
        };
      };
      const existingDva = fetchCustJson.data?.dedicated_account;
      if (existingDva?.account_number && existingDva.active !== false) {
        res.json({
          ok: true,
          virtualAccountAvailable: true,
          mode: 'dedicated_virtual_account',
          customerCode,
          bankName: existingDva.bank?.name || 'Wema Bank',
          accountNumber: existingDva.account_number,
          accountName: existingDva.account_name || displayName,
        });
        return;
      }

      const dvaResp = await fetch('https://api.paystack.co/dedicated_account', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customer: customerCode,
          preferred_bank: 'wema-bank',
        }),
      });
      const dvaJson = (await dvaResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          bank?: { name?: string };
          account_number?: string;
          account_name?: string;
        };
      };
      if (dvaResp.ok && dvaJson.status && dvaJson.data?.account_number) {
        res.json({
          ok: true,
          virtualAccountAvailable: true,
          mode: 'dedicated_virtual_account',
          customerCode,
          bankName: dvaJson.data.bank?.name || 'Wema Bank',
          accountNumber: dvaJson.data.account_number,
          accountName: dvaJson.data.account_name || displayName,
        });
        return;
      }

      res.json({
        ok: true,
        virtualAccountAvailable: false,
        mode: 'bank_transfer_checkout',
        customerCode,
        message:
          dvaJson.message ||
          'Use Instant Bank Transfer via Paystack below to generate a Nigerian bank account number for transfers from GTBank, Access, OPay, Zenith, or any other bank.',
      });
    } catch {
      res.status(200).json({
        ok: true,
        virtualAccountAvailable: false,
        mode: 'bank_transfer_checkout',
        message: 'Use Instant Bank Transfer via Paystack below to receive funds from any Nigerian bank.',
      });
    }
  });

  // Check Paystack customer transactions for settled bank transfers (DVA / bank_transfer) so uncredited references can be verified
  app.get('/api/wallet/bank-receive/check', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({ ok: false, error: 'Paystack is not configured on the server yet.' });
      return;
    }
    const paystackSecret = ps.secretKey;

    const customerEmail = authUser.email || `${authUser.uid}@jnconnect.app`;
    try {
      const custResp = await fetch(`https://api.paystack.co/customer/${encodeURIComponent(customerEmail)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${paystackSecret}` },
      });
      const custJson = (await custResp.json().catch(() => ({}))) as {
        status?: boolean;
        data?: { id?: number; customer_code?: string };
      };
      const customerId = custJson.data?.id;
      if (!custResp.ok || !custJson.status || !customerId) {
        res.json({ ok: true, references: [] });
        return;
      }

      const txResp = await fetch(
        `https://api.paystack.co/transaction?customer=${encodeURIComponent(String(customerId))}&status=success&perPage=15`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${paystackSecret}` },
        }
      );
      const txJson = (await txResp.json().catch(() => ({}))) as {
        status?: boolean;
        data?: Array<{
          reference?: string;
          amount?: number;
          currency?: string;
          channel?: string;
          paid_at?: string;
        }>;
      };
      if (!txResp.ok || !txJson.status || !Array.isArray(txJson.data)) {
        res.json({ ok: true, references: [] });
        return;
      }

      const references: Array<{ reference: string; amount: number; channel: string; paidAt: string }> = [];
      for (const tx of txJson.data) {
        const ref = (tx.reference || '').trim();
        if (!ref || !SAFE_PAYSTACK_REF.test(ref)) continue;
        if ((tx.currency || '').toUpperCase() !== 'NGN') continue;
        const verifiedTxDocId = `ps_${sanitizeTxId(ref)}`;
        const existingDoc = await getFirestoreDoc(`walletTransactions/${verifiedTxDocId}`, authUser.idToken);
        if (existingDoc.status === 'not_found') {
          references.push({
            reference: ref,
            amount: Number(((tx.amount || 0) / 100).toFixed(2)),
            channel: tx.channel || 'bank_transfer',
            paidAt: tx.paid_at || '',
          });
        }
      }

      res.json({ ok: true, references });
    } catch {
      res.status(502).json({ ok: false, error: 'Unable to check incoming bank transfers right now.' });
    }
  });

  // HTTPS callback bridge for Android Chrome Custom Tabs -> returns into jnconnect://paystack-callback
  app.get('/api/wallet/paystack/mobile-callback', (req, res) => {
    const rawRef = typeof req.query.reference === 'string'
      ? req.query.reference
      : typeof req.query.trxref === 'string'
      ? req.query.trxref
      : '';
    const cleanRef = rawRef.trim();
    const safeRef = SAFE_PAYSTACK_REF.test(cleanRef) ? cleanRef : '';
    const deepLink = safeRef
      ? `jnconnect://paystack-callback?reference=${encodeURIComponent(safeRef)}`
      : 'jnconnect://paystack-callback';
    const intentUrl = safeRef
      ? `intent://paystack-callback?reference=${encodeURIComponent(safeRef)}#Intent;scheme=jnconnect;package=com.jnconnect.app;end`
      : 'intent://paystack-callback#Intent;scheme=jnconnect;package=com.jnconnect.app;end';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Return to JN CONNECT</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #F7F8FA; color: #0F172A; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
      .card { max-width: 380px; width: 100%; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 24px; padding: 28px 24px; text-align: center; box-shadow: 0 10px 25px rgba(15,23,42,0.06); }
      .badge { width: 52px; height: 52px; border-radius: 16px; background: #059669; color: #FFFFFF; font-weight: 800; font-size: 20px; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 16px; }
      h1 { font-size: 20px; margin: 0 0 8px; }
      p { font-size: 14px; color: #475569; line-height: 1.5; margin: 0 0 18px; }
      .ref { font-family: ui-monospace, monospace; font-size: 12px; background: #F1F5F9; padding: 8px 12px; border-radius: 12px; margin-bottom: 18px; word-break: break-all; }
      .btn { display: block; width: 100%; box-sizing: border-box; padding: 14px 18px; border-radius: 16px; background: #059669; color: #FFFFFF; font-weight: 700; font-size: 14px; text-decoration: none; }
      .sub { display: block; margin-top: 12px; font-size: 12px; color: #059669; font-weight: 600; text-decoration: none; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">JN</div>
      <h1>Completing Paystack Return</h1>
      <p>Tap below to return to the JN CONNECT Android app and verify your payment securely.</p>
      ${safeRef ? `<div class="ref">Ref: ${escapeHtml(safeRef)}</div>` : ''}
      <a class="btn" href="${escapeHtml(deepLink)}">Return to JN CONNECT App</a>
      <a class="sub" href="${escapeHtml(intentUrl)}">Open with Android App Link</a>
    </div>
    <script>
      setTimeout(function () {
        window.location.replace(${JSON.stringify(deepLink)});
      }, 150);
    </script>
  </body>
</html>`);
  });

  // Create or update 4-digit Wallet PIN using salted scrypt hash (never stored plaintext)
  app.post('/api/wallet/pin/set', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to manage Wallet PIN.' });
      return;
    }

    const { newPin, currentPin, existingPinHash } = (req.body || {}) as {
      newPin?: string;
      currentPin?: string;
      existingPinHash?: string;
    };

    if (!newPin || !PIN_REGEX.test(newPin)) {
      res.status(400).json({ error: 'Wallet PIN must be exactly 4 numeric digits.' });
      return;
    }

    const settingsDoc = await getFirestoreDoc(`userSettings/${authUser.uid}`, authUser.idToken);
    if (settingsDoc.status === 'error' || settingsDoc.status === 'forbidden') {
      res.status(503).json({ error: 'Unable to verify Wallet PIN settings. Please try again.' });
      return;
    }

    const storedPinHash =
      settingsDoc.status === 'found' ? readFirestoreString(settingsDoc.fields, 'pinHash') : '';
    const authoritativeExistingHash =
      storedPinHash || (settingsDoc.status === 'not_found' ? existingPinHash || '' : '');

    if (authoritativeExistingHash.trim() !== '') {
      const check = checkAndVerifyUserPin(authUser.uid, currentPin, authoritativeExistingHash);
      if (!check.ok) {
        res.status(check.status).json({ error: check.error });
        return;
      }
      if (currentPin === newPin) {
        res.status(400).json({ error: 'New PIN must be different from your current Wallet PIN.' });
        return;
      }
    }

    const pinHash = hashPinScrypt(newPin);
    res.status(200).json({
      pinHash,
      pinUpdatedAt: new Date().toISOString(),
    });
  });

  // Verify 4-digit Wallet PIN against stored scrypt hash
  app.post('/api/wallet/pin/verify', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { pin, pinHash } = (req.body || {}) as { pin?: string; pinHash?: string };
    const settingsDoc = await getFirestoreDoc(`userSettings/${authUser.uid}`, authUser.idToken);
    if (settingsDoc.status === 'error' || settingsDoc.status === 'forbidden') {
      res.status(503).json({ error: 'Unable to verify Wallet PIN settings. Please try again.' });
      return;
    }

    const authoritativePinHash =
      settingsDoc.status === 'found'
        ? readFirestoreString(settingsDoc.fields, 'pinHash')
        : pinHash || '';

    const check = checkAndVerifyUserPin(authUser.uid, pin, authoritativePinHash);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    res.status(200).json({ valid: true });
  });

  // Reset/recover a forgotten 4-digit Wallet PIN after fresh Firebase Auth verification (auth_time <= 5 min)
  app.post('/api/wallet/pin/recover', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to recover Wallet PIN.' });
      return;
    }

    const authTimeSec = getIdTokenAuthTimeSec(authUser.idToken);
    const nowSec = Math.floor(Date.now() / 1000);
    if (authTimeSec === null || nowSec - authTimeSec > 300) {
      res.status(403).json({
        requiresReauth: true,
        error: 'For your security, please verify your sign-in again before resetting your Wallet PIN.',
      });
      return;
    }

    const { newPin } = (req.body || {}) as { newPin?: string };
    if (!newPin || !PIN_REGEX.test(newPin)) {
      res.status(400).json({ error: 'New Wallet PIN must be exactly 4 numeric digits.' });
      return;
    }

    pinAttempts.delete(authUser.uid);
    const pinHash = hashPinScrypt(newPin);
    res.status(200).json({
      ok: true,
      pinHash,
      pinUpdatedAt: new Date().toISOString(),
    });
  });

  // Step 1 for Wallet Funding: Initialize real Paystack NGN checkout (does NOT modify balance)
  app.post('/api/wallet/paystack/initialize', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Please sign in again before funding your wallet.' });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Paystack is not configured on the server yet. Your wallet balance remains ₦0.00 until Paystack deposits are enabled and verified.',
      });
      return;
    }
    const paystackSecret = ps.secretKey;

    const body = (req.body || {}) as {
      amount?: number;
      idempotencyKey?: string;
      callbackUrl?: string;
      platform?: string;
      channels?: string[];
    };

    const idempotencyKey = (body.idempotencyKey || '').trim();
    if (!SAFE_IDEMPOTENCY_KEY.test(idempotencyKey)) {
      res.status(400).json({ ok: false, error: 'Invalid deposit request key.' });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 100 || amount > 1000000) {
      res.status(400).json({ ok: false, error: 'Paystack deposit amount must be between ₦100.00 and ₦1,000,000.00.' });
      return;
    }

    const allowedChannels = new Set(['card', 'bank', 'ussd', 'bank_transfer', 'qr']);
    const requestedChannels = Array.isArray(body.channels)
      ? body.channels.filter((c): c is string => typeof c === 'string' && allowedChannels.has(c))
      : [];

    const reference = `JNPS_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const callbackUrl = resolveCallbackUrl(body.callbackUrl, req, body.platform);

    try {
      const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: authUser.email || `${authUser.uid}@jnconnect.app`,
          amount: Math.round(amount * 100),
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          ...(requestedChannels.length > 0 ? { channels: requestedChannels } : {}),
          metadata: {
            uid: authUser.uid,
            idempotencyKey,
            source: 'jn_connect_wallet',
          },
        }),
      });

      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          authorization_url?: string;
          access_code?: string;
          reference?: string;
        };
      };

      if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
        res.status(502).json({
          ok: false,
          error: psJson.message || 'Paystack could not initialize checkout. Wallet balance was not changed.',
        });
        return;
      }

      res.status(200).json({
        ok: true,
        reference: psJson.data.reference || reference,
        authorizationUrl: psJson.data.authorization_url,
        accessCode: psJson.data.access_code || '',
        amount: Number(amount.toFixed(2)),
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Unable to reach Paystack checkout service. Wallet balance was not changed.',
      });
    }
  });

  // Step 2 for Wallet Funding: Verify Paystack payment server-side before crediting wallet
  app.post('/api/wallet/paystack/verify', express.json({ limit: '16kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, verified: false, gatewayStatus: 'failed', error: 'Authentication required.' });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({
        ok: false,
        verified: false,
        gatewayStatus: 'failed',
        error: 'Paystack is not configured on the server yet. Wallet balance cannot be credited.',
      });
      return;
    }
    const paystackSecret = ps.secretKey;

    const body = (req.body || {}) as { reference?: string };
    const reference = (body.reference || '').trim();
    if (!SAFE_PAYSTACK_REF.test(reference)) {
      res.status(400).json({
        ok: false,
        verified: false,
        gatewayStatus: 'failed',
        error: 'Enter a valid Paystack payment reference.',
      });
      return;
    }

    if (inFlightPaystackRefs.has(reference)) {
      res.status(409).json({
        ok: false,
        verified: false,
        gatewayStatus: 'pending',
        reference,
        error: 'Verification for this Paystack reference is already in progress.',
      });
      return;
    }

    if (verifiedPaystackRefs.has(reference)) {
      res.status(409).json({
        ok: false,
        verified: false,
        gatewayStatus: 'duplicate',
        reference,
        error: 'Duplicate deposit blocked: this Paystack reference has already been credited.',
      });
      return;
    }

    const verifiedTxDocId = `ps_${sanitizeTxId(reference)}`;
    const existingVerifiedDoc = await getFirestoreDoc(`walletTransactions/${verifiedTxDocId}`, authUser.idToken);
    if (existingVerifiedDoc.status === 'found' || existingVerifiedDoc.status === 'forbidden') {
      verifiedPaystackRefs.add(reference);
      res.status(409).json({
        ok: false,
        verified: false,
        gatewayStatus: 'duplicate',
        reference,
        error: 'Duplicate deposit blocked: this Paystack reference has already been credited.',
      });
      return;
    }
    if (existingVerifiedDoc.status === 'error') {
      res.status(503).json({
        ok: false,
        verified: false,
        gatewayStatus: 'failed',
        reference,
        error: 'Unable to verify transaction ledger state. Wallet balance was not changed.',
      });
      return;
    }

    inFlightPaystackRefs.add(reference);
    try {
      const psResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
          },
        }
      );

      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          reference?: string;
          channel?: string;
          paid_at?: string;
          gateway_response?: string;
          metadata?: {
            uid?: string;
          };
        };
      };

      if (!psResp.ok || !psJson.status || !psJson.data) {
        res.status(400).json({
          ok: false,
          verified: false,
          gatewayStatus: 'failed',
          reference,
          error: psJson.message || 'Paystack could not verify this payment reference. Wallet balance unchanged.',
        });
        return;
      }

      const data = psJson.data;
      if (data.metadata?.uid && String(data.metadata.uid) !== authUser.uid) {
        res.status(403).json({
          ok: false,
          verified: false,
          gatewayStatus: 'failed',
          reference,
          error: 'This Paystack payment reference belongs to another account.',
        });
        return;
      }

      if ((data.currency || '').toUpperCase() !== 'NGN') {
        res.status(400).json({
          ok: false,
          verified: false,
          gatewayStatus: 'failed',
          reference,
          error: 'Only NGN Paystack payments can fund a JN Naira Wallet.',
        });
        return;
      }

      const paidNaira = Number((Number(data.amount || 0) / 100).toFixed(2));
      const rawStatus = (data.status || 'failed').toLowerCase();

      if (rawStatus === 'success' && Number.isFinite(paidNaira) && paidNaira > 0 && paidNaira <= 1000000) {
        verifiedPaystackRefs.add(reference);
        if (verifiedPaystackRefs.size > 5000) {
          const oldest = verifiedPaystackRefs.values().next().value;
          if (oldest) verifiedPaystackRefs.delete(oldest);
        }

        res.status(200).json({
          ok: true,
          verified: true,
          gatewayStatus: 'success',
          reference: data.reference || reference,
          amount: paidNaira,
          channel: data.channel || 'Paystack',
          paidAt: data.paid_at || new Date().toISOString(),
        });
        return;
      }

      const mappedStatus: 'pending' | 'failed' | 'cancelled' =
        rawStatus === 'abandoned'
          ? 'cancelled'
          : rawStatus === 'pending' || rawStatus === 'ongoing' || rawStatus === 'queued'
          ? 'pending'
          : 'failed';

      res.status(200).json({
        ok: false,
        verified: false,
        gatewayStatus: mappedStatus,
        rawStatus,
        reference: data.reference || reference,
        amount: paidNaira,
        error:
          mappedStatus === 'cancelled'
            ? 'Paystack checkout was cancelled or abandoned. Wallet balance was not changed.'
            : mappedStatus === 'pending'
            ? 'Payment is still pending confirmation at Paystack. Wallet balance will not change until Paystack confirms success.'
            : `Paystack reported payment ${rawStatus}${data.gateway_response ? ` (${data.gateway_response})` : ''}. Wallet balance was not changed.`,
      });
    } catch {
      res.status(502).json({
        ok: false,
        verified: false,
        gatewayStatus: 'failed',
        reference,
        error: 'Network error verifying Paystack transaction. Wallet balance was not changed.',
      });
    } finally {
      inFlightPaystackRefs.delete(reference);
    }
  });

  // Paystack Live/Test Webhook receiver (verified via HMAC-SHA512 x-paystack-signature)
  app.post('/api/wallet/paystack/webhook', express.raw({ type: 'application/json', limit: '128kb' }), (req, res) => {
    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({ ok: false, error: 'Paystack is not configured on the server.' });
      return;
    }

    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({ ok: false, error: 'Invalid webhook payload format.' });
      return;
    }

    const signatureHeader = (req.get('x-paystack-signature') || '').trim().toLowerCase();
    if (!/^[0-9a-f]{128}$/.test(signatureHeader)) {
      res.status(401).json({ ok: false, error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha512', ps.secretKey)
      .update(req.body)
      .digest('hex')
      .toLowerCase();

    const providedBuf = Buffer.from(signatureHeader, 'utf8');
    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      res.status(401).json({ ok: false, error: 'Invalid Paystack webhook signature.' });
      return;
    }

    let eventName = 'unknown';
    try {
      const parsed = JSON.parse(req.body.toString('utf8')) as { event?: unknown };
      if (typeof parsed?.event === 'string' && parsed.event.trim()) {
        eventName = parsed.event.trim().slice(0, 64);
      }
    } catch {
      res.status(400).json({ ok: false, error: 'Malformed JSON webhook payload.' });
      return;
    }

    res.status(200).json({ received: true, event: eventName });
  });

  // Secure Nigerian Naira (NGN) Outgoing Transaction Processor (Zero simulated deductions)
  app.post('/api/wallet/process', express.json({ limit: '32kb' }), async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again before completing a transaction.' });
      return;
    }
    const uid = authUser.uid;

    const body = (req.body || {}) as {
      idempotencyKey?: string;
      type?: string;
      amount?: number;
      availableBalance?: number;
      pin?: string;
      pinHash?: string;
      note?: string;
      recipientUid?: string;
      recipientName?: string;
      recipientHandle?: string;
      accountHolderName?: string;
      bankName?: string;
      bankCode?: string;
      accountNumber?: string;
      network?: string;
      phoneNumber?: string;
      planId?: string;
      disco?: string;
      meterNumber?: string;
      meterType?: string;
      cableProvider?: string;
      smartcardNumber?: string;
      packageId?: string;
    };

    const txType = body.type || '';
    if (txType === 'topup') {
      res.status(400).json({
        error: 'Wallet funding is only permitted through server-verified Paystack checkout.',
      });
      return;
    }

    const idempotencyKey = (body.idempotencyKey || '').trim();
    if (!SAFE_IDEMPOTENCY_KEY.test(idempotencyKey)) {
      res.status(400).json({ error: 'Missing or invalid transaction idempotency key.' });
      return;
    }

    const dedupeKey = `${uid}:${idempotencyKey}`;
    if (inFlightTransactions.has(dedupeKey)) {
      res.status(409).json({ error: 'This transaction is already being processed.' });
      return;
    }
    if (processedTransactions.has(dedupeKey)) {
      res.status(409).json({ error: 'Duplicate transaction blocked. Start a fresh request to pay again.' });
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      res.status(400).json({ error: 'Amount must be between ₦1.00 and ₦1,000,000.00.' });
      return;
    }

    const [existingTxDoc, walletDoc, settingsDoc] = await Promise.all([
      getFirestoreDoc(`walletTransactions/${idempotencyKey}`, authUser.idToken),
      getFirestoreDoc(`wallets/${uid}`, authUser.idToken),
      getFirestoreDoc(`userSettings/${uid}`, authUser.idToken),
    ]);

    if (existingTxDoc.status === 'found' || existingTxDoc.status === 'forbidden') {
      res.status(409).json({ error: 'Duplicate transaction blocked. Start a fresh request to pay again.' });
      return;
    }
    if (existingTxDoc.status === 'error') {
      res.status(503).json({ gatewayStatus: 'failed', error: 'Unable to check transaction ledger. Wallet balance unchanged.' });
      return;
    }

    if (walletDoc.status !== 'found') {
      res.status(walletDoc.status === 'not_found' ? 400 : 503).json({
        gatewayStatus: 'failed',
        error: 'Unable to verify your authoritative wallet balance. Wallet balance was not changed.',
      });
      return;
    }

    const storedCurrency = readFirestoreString(walletDoc.fields, 'currency');
    const storedBalance = readFirestoreNumber(walletDoc.fields, 'balance');
    if (storedCurrency !== 'NGN' || storedBalance === null || storedBalance < 0) {
      res.status(400).json({
        gatewayStatus: 'failed',
        error: 'Your wallet must be active in Nigerian Naira (NGN) before transacting.',
      });
      return;
    }

    const availableBalance = storedBalance;
    if (amount > availableBalance) {
      res.status(400).json({
        gatewayStatus: 'failed',
        error: `Insufficient wallet balance. Available balance is ${formatNaira(availableBalance)}.`,
      });
      return;
    }

    if (settingsDoc.status !== 'found') {
      res.status(settingsDoc.status === 'not_found' ? 400 : 503).json({
        gatewayStatus: 'failed',
        error: 'Wallet PIN is not configured yet. Set up your 4-digit PIN in Wallet PIN Settings first.',
      });
      return;
    }

    const authoritativePinHash = readFirestoreString(settingsDoc.fields, 'pinHash');
    // All outgoing payments require Wallet PIN verification against Firestore-stored hash
    const pinCheck = checkAndVerifyUserPin(uid, body.pin, authoritativePinHash);
    if (!pinCheck.ok) {
      res.status(pinCheck.status).json({ gatewayStatus: 'failed', error: pinCheck.error });
      return;
    }

    inFlightTransactions.add(dedupeKey);
    try {
      const reference = `JN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const cleanNote = (body.note || '').trim().slice(0, 200);
      let result: ProcessedWalletResponse;

      if (txType === 'transfer') {
        if (!body.recipientUid || !body.recipientName || !body.recipientHandle) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Recipient verification is required before sending money.' });
          return;
        }
        if (body.recipientUid === uid) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'You cannot send money to your own wallet.' });
          return;
        }
        const cleanRecipientUid = body.recipientUid.trim();
        if (!SAFE_IDEMPOTENCY_KEY.test(cleanRecipientUid) && !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanRecipientUid)) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Invalid recipient identifier.' });
          return;
        }
        const recipientProfileDoc = await getFirestoreDoc(`publicProfiles/${cleanRecipientUid}`, authUser.idToken);
        if (recipientProfileDoc.status !== 'found') {
          res.status(recipientProfileDoc.status === 'not_found' ? 404 : 503).json({
            gatewayStatus: 'failed',
            error: 'Recipient JN CONNECT account could not be verified. Wallet balance was not changed.',
          });
          return;
        }
        const verifiedRecipientName = readFirestoreString(recipientProfileDoc.fields, 'displayName') || body.recipientName;
        const verifiedRecipientHandle = readFirestoreString(recipientProfileDoc.fields, 'handle') || body.recipientHandle;
        result = {
          ok: true,
          sandboxMode: false,
          reference: `JN-TRF-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          idempotencyKey,
          provider: 'JN Wallet Instant Transfer',
          title: `Sent to ${verifiedRecipientName}`.slice(0, 120),
          counterpartyName: verifiedRecipientName.slice(0, 80),
          counterpartyHandle: verifiedRecipientHandle.slice(0, 30),
          targetIdentifier: `@${verifiedRecipientHandle}`,
          packageName: 'JN Naira Transfer',
          tokenCode: '',
          note: cleanNote || 'Instant JN Naira transfer',
          amount: Number(amount.toFixed(2)),
        };
      } else if (txType === 'withdrawal') {
        const bankDirectory = await getNigerianBankDirectory();
        const rawBankName = (body.bankName || '').trim();
        const rawBankCode = (body.bankCode || '').trim();
        const matchedBank = bankDirectory.find(
          (b) => (rawBankCode && b.code === rawBankCode) || (rawBankName && b.name === rawBankName)
        );
        const bankName = (matchedBank?.name || rawBankName).slice(0, 60);
        const bankCode = matchedBank?.code || NIGERIAN_BANK_CODES[bankName] || (rawBankCode && /^[a-zA-Z0-9_-]{2,16}$/.test(rawBankCode) ? rawBankCode : '');
        const acct = (body.accountNumber || '').replace(/\D/g, '');
        if (!bankName || !bankCode) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select a valid Nigerian bank.' });
          return;
        }
        if (!/^\d{10}$/.test(acct)) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Enter a valid 10-digit NUBAN bank account number.' });
          return;
        }

        const ps = getPaystackConfig();
        if (!ps.secretKey) {
          res.status(503).json({
            gatewayStatus: 'failed',
            error: 'Bank transfers require Paystack live payout credentials configured on the server. Your wallet balance was not changed.',
          });
          return;
        }
        const paystackSecret = ps.secretKey;

        const recResp = await fetch('https://api.paystack.co/transferrecipient', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'nuban',
            name: (body.accountHolderName || 'JN Connect Member').slice(0, 80),
            account_number: acct,
            bank_code: bankCode,
            currency: 'NGN',
          }),
        });
        const recJson = (await recResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { recipient_code?: string; details?: { account_name?: string } };
        };
        if (!recResp.ok || !recJson.status || !recJson.data?.recipient_code) {
          const recMsg = recJson.message || '';
          const isTestLimit =
            ps.isTestMode && /daily limit|test mode|001|live bank resolves/i.test(recMsg);
          res.status(isTestLimit ? 429 : 400).json({
            gatewayStatus: 'failed',
            error: isTestLimit
              ? "Paystack is running in Test Mode (sk_test_), which caps live bank lookups at 3/day. Select 'Paystack Test Bank (001)' to test, or update PAYSTACK_SECRET_KEY in Secrets to your Live Secret Key (sk_live_)."
              : recMsg || 'Could not verify bank transfer recipient with Paystack. Wallet balance unchanged.',
          });
          return;
        }

        const resolvedHolderName =
          recJson.data.details?.account_name || (body.accountHolderName || bankName).slice(0, 80);

        const trfResp = await fetch('https://api.paystack.co/transfer', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            source: 'balance',
            amount: Math.round(amount * 100),
            recipient: recJson.data.recipient_code,
            reason: cleanNote || `JN Wallet transfer to ${bankName}`,
            reference,
          }),
        });
        const trfJson = (await trfResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; reference?: string };
        };
        const transferStatus = (trfJson.data?.status || '').toLowerCase();
        const acceptedTransferStatuses = new Set(['success', 'pending', 'received']);
        if (!trfResp.ok || !trfJson.status || !acceptedTransferStatuses.has(transferStatus)) {
          const gwStatus = transferStatus === 'otp' ? 'pending' : 'failed';
          const trfMsg = trfJson.message || '';
          const otpHint =
            transferStatus === 'otp'
              ? "Paystack Transfer OTP is enabled on your Paystack account. Turn off 'Confirm transfers before sending (OTP)' in Paystack Dashboard -> Settings -> Preferences to send instant bank transfers."
              : '';
          const testModeHint =
            ps.isTestMode && /starter|third party|insufficient|balance|disabled/i.test(trfMsg)
              ? ' (Paystack Test Mode active — live payouts require a registered Paystack business & Live Secret Key sk_live_).'
              : '';
          res.status(402).json({
            gatewayStatus: gwStatus,
            error:
              otpHint ||
              (trfMsg
                ? `${trfMsg}${testModeHint}`
                : `Paystack transfer status is ${transferStatus || 'unconfirmed'}. Wallet balance was not changed.`),
          });
          return;
        }

        const isPendingSettlement = transferStatus === 'pending' || transferStatus === 'received';
        result = {
          ok: true,
          sandboxMode: false,
          gatewayStatus: isPendingSettlement ? 'pending' : 'success',
          reference: trfJson.data?.reference || reference,
          idempotencyKey,
          provider: `${bankName} (Paystack NIP)`,
          title: `Bank Transfer · ${bankName}`.slice(0, 120),
          counterpartyName: resolvedHolderName.slice(0, 80),
          counterpartyHandle: 'ngn_payout',
          targetIdentifier: `${bankName} · ••••••${acct.slice(-4)}`,
          packageName: isPendingSettlement ? 'NIBSS Bank Transfer (Settling)' : 'NIBSS Instant Bank Transfer',
          tokenCode: '',
          note:
            cleanNote ||
            (isPendingSettlement
              ? `Submitted via NIBSS NIP to ${resolvedHolderName} (${bankName} · ${acct})`
              : `Transfer to ${resolvedHolderName} (${bankName} · ${acct})`),
          amount: Number(amount.toFixed(2)),
        };
      } else if (txType === 'airtime') {
        const net = TELECOM_NETWORKS.find((n) => n.id === body.network);
        const ngPhone = normalizeNgPhone(body.phoneNumber);
        if (!net) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select MTN, Airtel, Glo, or 9mobile.' });
          return;
        }
        if (!ngPhone) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Enter a valid 11-digit Nigerian mobile number (e.g. 0803...).' });
          return;
        }
        if (amount < 50 || amount > 50000) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Airtime purchase must be between ₦50 and ₦50,000.' });
          return;
        }

        const vtResult = await callVtpassPay({
          requestId: reference,
          serviceID: net.vtpassAirtimeId,
          billersCode: ngPhone,
          amount,
          phone: ngPhone,
        });
        if (!vtResult.ok) {
          res.status(vtResult.status).json({ gatewayStatus: vtResult.gatewayStatus, error: vtResult.error });
          return;
        }

        result = {
          ok: true,
          sandboxMode: false,
          reference: vtResult.reference,
          idempotencyKey,
          provider: `${net.label} (VTpass)`,
          title: `${net.id} Airtime · ${ngPhone}`.slice(0, 120),
          counterpartyName: net.label,
          counterpartyHandle: `${net.id.toLowerCase()}_airtime`,
          targetIdentifier: ngPhone,
          packageName: `${net.id} VTU Airtime`,
          tokenCode: '',
          note: cleanNote || `${net.id} airtime recharge for ${ngPhone}`,
          amount: Number(amount.toFixed(2)),
        };
      } else if (txType === 'data') {
        const net = TELECOM_NETWORKS.find((n) => n.id === body.network);
        const ngPhone = normalizeNgPhone(body.phoneNumber);
        const plan = DATA_PLANS.find((p) => p.id === body.planId && p.network === body.network);
        if (!net) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select MTN, Airtel, Glo, or 9mobile.' });
          return;
        }
        if (!ngPhone) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Enter a valid 11-digit Nigerian mobile number.' });
          return;
        }
        if (!plan) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select a valid data bundle plan.' });
          return;
        }
        if (plan.price > availableBalance) {
          res.status(400).json({ gatewayStatus: 'failed', error: `Insufficient wallet balance for ${plan.name}.` });
          return;
        }

        const vtResult = await callVtpassPay({
          requestId: reference,
          serviceID: net.vtpassDataId,
          billersCode: ngPhone,
          variationCode: plan.vtpassVariation,
          amount: plan.price,
          phone: ngPhone,
        });
        if (!vtResult.ok) {
          res.status(vtResult.status).json({ gatewayStatus: vtResult.gatewayStatus, error: vtResult.error });
          return;
        }

        result = {
          ok: true,
          sandboxMode: false,
          reference: vtResult.reference,
          idempotencyKey,
          provider: `${net.label} Data (VTpass)`,
          title: `${plan.name} · ${ngPhone}`.slice(0, 120),
          counterpartyName: net.label,
          counterpartyHandle: `${net.id.toLowerCase()}_data`,
          targetIdentifier: ngPhone,
          packageName: `${plan.dataAllowance} (${plan.validity})`,
          tokenCode: '',
          note: cleanNote || `${plan.name} sent to ${ngPhone}`,
          amount: plan.price,
        };
      } else if (txType === 'electricity') {
        const disco = ELECTRICITY_DISCOS.find((d) => d.code === body.disco);
        const meter = (body.meterNumber || '').replace(/\D/g, '');
        const meterType = body.meterType === 'postpaid' ? 'postpaid' : body.meterType === 'prepaid' ? 'prepaid' : null;
        if (!disco) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select an electricity distribution company (DisCo).' });
          return;
        }
        if (!/^\d{10,13}$/.test(meter)) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Enter a valid 10 to 13-digit electricity meter number.' });
          return;
        }
        if (!meterType) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select Prepaid or Postpaid meter type.' });
          return;
        }
        if (amount < 500) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Minimum electricity payment is ₦500.00.' });
          return;
        }

        const vtResult = await callVtpassPay({
          requestId: reference,
          serviceID: disco.vtpassServiceId,
          billersCode: meter,
          variationCode: meterType,
          amount,
          phone: normalizeNgPhone(body.phoneNumber) || '08000000000',
        });
        if (!vtResult.ok) {
          res.status(vtResult.status).json({ gatewayStatus: vtResult.gatewayStatus, error: vtResult.error });
          return;
        }

        result = {
          ok: true,
          sandboxMode: false,
          reference: vtResult.reference,
          idempotencyKey,
          provider: `${disco.name} (VTpass)`,
          title: `${disco.code} ${meterType === 'prepaid' ? 'Prepaid' : 'Postpaid'} · ${meter}`.slice(0, 120),
          counterpartyName: disco.name,
          counterpartyHandle: `${disco.code.toLowerCase()}_power`,
          targetIdentifier: `Meter ${meter}`,
          packageName: meterType === 'prepaid' ? 'Prepaid Token' : 'Postpaid Bill',
          tokenCode: vtResult.tokenCode,
          note: cleanNote || `${disco.code} ${meterType} bill payment`,
          amount: Number(amount.toFixed(2)),
        };
      } else if (txType === 'cable_tv') {
        const pkg = CABLE_PACKAGES.find((p) => p.id === body.packageId && p.provider === body.cableProvider);
        const smartcard = (body.smartcardNumber || '').replace(/\D/g, '');
        if (!pkg) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Select DStv, GOtv, or StarTimes and a valid package.' });
          return;
        }
        if (!/^\d{10,12}$/.test(smartcard)) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Enter a valid 10 to 12-digit Smartcard / IUC number.' });
          return;
        }
        if (pkg.price > availableBalance) {
          res.status(400).json({ gatewayStatus: 'failed', error: `Insufficient wallet balance for ${pkg.name}.` });
          return;
        }

        const vtResult = await callVtpassPay({
          requestId: reference,
          serviceID: CABLE_VTPASS_SERVICE[pkg.provider],
          billersCode: smartcard,
          variationCode: pkg.vtpassVariation,
          amount: pkg.price,
          phone: normalizeNgPhone(body.phoneNumber) || '08000000000',
        });
        if (!vtResult.ok) {
          res.status(vtResult.status).json({ gatewayStatus: vtResult.gatewayStatus, error: vtResult.error });
          return;
        }

        result = {
          ok: true,
          sandboxMode: false,
          reference: vtResult.reference,
          idempotencyKey,
          provider: `${pkg.provider} (VTpass)`,
          title: `${pkg.name} · IUC ${smartcard}`.slice(0, 120),
          counterpartyName: pkg.provider,
          counterpartyHandle: `${pkg.provider.toLowerCase()}_tv`,
          targetIdentifier: `IUC ${smartcard}`,
          packageName: pkg.name,
          tokenCode: '',
          note: cleanNote || `${pkg.name} renewal for ${smartcard}`,
          amount: pkg.price,
        };
      } else {
        res.status(400).json({ error: 'Unsupported wallet transaction type.' });
        return;
      }

      processedTransactions.set(dedupeKey, { createdAt: Date.now(), result });
      if (processedTransactions.size > 2000) {
        const oldestKey = processedTransactions.keys().next().value;
        if (oldestKey) processedTransactions.delete(oldestKey);
      }

      res.status(200).json(result);
    } finally {
      inFlightTransactions.delete(dedupeKey);
    }
  });

  // Chunked upload: Step 1 — Initialize session
  app.post('/api/upload/init', express.json({ limit: '64kb' }), async (req, res) => {
    const uid = await verifyFirebaseUser(extractFirebaseAuthHeader(req));
    if (!uid) {
      res.status(401).json({ error: 'Please sign in again before uploading media.' });
      return;
    }

    const { filename, mimeType, totalSize } = (req.body || {}) as {
      filename?: string;
      mimeType?: string;
      totalSize?: number;
    };

    const resolved = resolveMediaExtension(mimeType, filename);
    if (!resolved) {
      res.status(400).json({
        error: 'Unsupported file format. Please choose an MP4, MOV, WebM, M4V, 3GP, MKV, AVI, JPEG/PNG image, or MP3/M4A/WAV audio.',
      });
      return;
    }

    if (typeof totalSize !== 'number' || !Number.isFinite(totalSize) || totalSize <= 0) {
      res.status(400).json({ error: 'Selected file appears to be empty.' });
      return;
    }

    if (totalSize > MAX_UPLOAD_BYTES) {
      res.status(413).json({
        error: 'File exceeds the 100 MB upload limit. Please trim the video and try again.',
      });
      return;
    }

    const uploadId = crypto.randomBytes(16).toString('hex');
    await fs.promises.writeFile(getUploadPartPath(uploadId), Buffer.alloc(0));

    await saveUploadSession(uploadId, {
      uid,
      ext: resolved.ext,
      mimeType: resolved.mimeType,
      expectedSize: totalSize,
      receivedBytes: 0,
      createdAt: Date.now(),
    });

    res.status(201).json({ uploadId, maxChunkBytes: DEFAULT_CHUNK_BYTES });
  });

  // Chunked upload: Step 2 — Append chunk (offset-idempotent & disk-backed)
  app.post(
    '/api/upload/chunk/:uploadId',
    express.raw({
      type: () => true,
      limit: MAX_CHUNK_BYTES,
    }),
    async (req, res) => {
      const uid = await verifyFirebaseUser(extractFirebaseAuthHeader(req));
      if (!uid) {
        res.status(401).json({ error: 'Authentication expired. Please sign in and retry.' });
        return;
      }

      const { uploadId } = req.params;
      if (!SAFE_UPLOAD_ID.test(uploadId)) {
        res.status(400).json({ error: 'Invalid upload session.' });
        return;
      }

      const session = await loadUploadSession(uploadId);
      if (!session || session.uid !== uid) {
        res.status(404).json({ error: 'Upload session not found or expired. Please retry.' });
        return;
      }

      const chunk = req.body as Buffer;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        res.status(400).json({ error: 'Received an empty upload chunk.' });
        return;
      }

      const rawOffsetHeader = req.headers['x-chunk-offset'];
      const rawOffset = typeof rawOffsetHeader === 'string' ? Number.parseInt(rawOffsetHeader, 10) : NaN;
      let writeSlice = chunk;

      if (Number.isFinite(rawOffset) && rawOffset >= 0) {
        if (rawOffset > session.receivedBytes) {
          res.status(409).json({
            error: 'Upload chunk sequence mismatch. Resuming from server offset.',
            receivedBytes: session.receivedBytes,
          });
          return;
        }
        if (rawOffset < session.receivedBytes) {
          const overlap = session.receivedBytes - rawOffset;
          if (overlap >= chunk.length) {
            res.status(200).json({ receivedBytes: session.receivedBytes });
            return;
          }
          writeSlice = chunk.subarray(overlap);
        }
      }

      if (session.receivedBytes + writeSlice.length > MAX_UPLOAD_BYTES) {
        await deleteUploadSessionFiles(uploadId);
        res.status(413).json({ error: 'File exceeds the 100 MB upload limit.' });
        return;
      }

      const tmpPath = getUploadPartPath(uploadId);
      await fs.promises.appendFile(tmpPath, writeSlice);
      session.receivedBytes += writeSlice.length;
      await saveUploadSession(uploadId, session);

      res.status(200).json({ receivedBytes: session.receivedBytes });
    }
  );

  // Chunked upload: Abort & clean up partial temp file
  app.delete('/api/upload/abort/:uploadId', async (req, res) => {
    const uid = await verifyFirebaseUser(extractFirebaseAuthHeader(req));
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { uploadId } = req.params;
    if (!SAFE_UPLOAD_ID.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session.' });
      return;
    }

    const session = await loadUploadSession(uploadId);
    if (session && session.uid === uid) {
      await deleteUploadSessionFiles(uploadId);
    }
    res.status(200).json({ ok: true });
  });

  async function ensureBrowserPlayableVideo(
    inputPath: string,
    currentExt: string,
    currentMime: string
  ): Promise<{ finalFilename: string; mimeType: string; size: number }> {
    const originalStat = await fs.promises.stat(inputPath);
    const originalName = path.basename(inputPath);
    if (!VIDEO_EXTS.has(currentExt.toLowerCase())) {
      return { finalFilename: originalName, mimeType: currentMime, size: originalStat.size };
    }

    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt', '-of', 'json', inputPath],
        { timeout: 20000, maxBuffer: 1024 * 1024 }
      );
      const probe = JSON.parse(stdout) as {
        streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }>;
      };
      const streams = probe.streams || [];
      const videoStream = streams.find((s) => s.codec_type === 'video');
      if (!videoStream) {
        return { finalFilename: originalName, mimeType: currentMime, size: originalStat.size };
      }
      const audioStream = streams.find((s) => s.codec_type === 'audio');
      const vCodec = (videoStream.codec_name || '').toLowerCase();
      const pixFmt = (videoStream.pix_fmt || '').toLowerCase();
      const aCodec = (audioStream?.codec_name || '').toLowerCase();

      const isWebmNative =
        currentExt === 'webm' &&
        (vCodec === 'vp8' || vCodec === 'vp9') &&
        (!aCodec || aCodec === 'opus' || aCodec === 'vorbis');
      if (isWebmNative) {
        return { finalFilename: originalName, mimeType: 'video/webm', size: originalStat.size };
      }

      const isMp4Native =
        (currentExt === 'mp4' || currentExt === 'm4v') &&
        vCodec === 'h264' &&
        (!pixFmt || pixFmt === 'yuv420p') &&
        (!aCodec || aCodec === 'aac' || aCodec === 'mp3');

      const baseName = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const outFilename = `${baseName}.mp4`;
      const outPath = path.join(UPLOAD_DIR, outFilename);

      if (isMp4Native) {
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', inputPath, '-c', 'copy', '-movflags', '+faststart', outPath],
          { timeout: 45000, maxBuffer: 2 * 1024 * 1024 }
        );
      } else {
        const preset = originalStat.size > 20 * 1024 * 1024 ? 'ultrafast' : 'veryfast';
        const args = [
          '-y',
          '-i',
          inputPath,
          '-c:v',
          'libx264',
          '-preset',
          preset,
          '-threads',
          '0',
          '-crf',
          '24',
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'main',
          '-level',
          '4.0',
          '-vf',
          "scale='trunc(min(1280,iw)/2)*2':-2",
          ...(audioStream ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : ['-an']),
          '-movflags',
          '+faststart',
          outPath,
        ];
        await execFileAsync('ffmpeg', args, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
      }

      const outStat = await fs.promises.stat(outPath).catch(() => null);
      if (outStat && outStat.size > 0) {
        if (outStat.size > MAX_PERSISTENT_MEDIA_BYTES) {
          const compactFilename = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.mp4`;
          const compactPath = path.join(UPLOAD_DIR, compactFilename);
          try {
            const compactArgs = [
              '-y',
              '-i',
              outPath,
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-threads',
              '0',
              '-crf',
              '29',
              '-pix_fmt',
              'yuv420p',
              '-profile:v',
              'main',
              '-level',
              '4.0',
              '-vf',
              "scale='trunc(min(854,iw)/2)*2':-2",
              ...(audioStream ? ['-c:a', 'aac', '-b:a', '96k', '-ac', '2'] : ['-an']),
              '-movflags',
              '+faststart',
              compactPath,
            ];
            await execFileAsync('ffmpeg', compactArgs, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
            const compactStat = await fs.promises.stat(compactPath).catch(() => null);
            if (compactStat && compactStat.size > 0 && compactStat.size <= MAX_PERSISTENT_MEDIA_BYTES) {
              await fs.promises.unlink(outPath).catch(() => undefined);
              await fs.promises.unlink(inputPath).catch(() => undefined);
              return { finalFilename: compactFilename, mimeType: 'video/mp4', size: compactStat.size };
            }
            if (compactStat && compactStat.size > MAX_PERSISTENT_MEDIA_BYTES) {
              const ultraFilename = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.mp4`;
              const ultraPath = path.join(UPLOAD_DIR, ultraFilename);
              try {
                const ultraArgs = [
                  '-y',
                  '-i',
                  compactPath,
                  '-c:v',
                  'libx264',
                  '-preset',
                  'veryfast',
                  '-threads',
                  '0',
                  '-crf',
                  '32',
                  '-maxrate',
                  '850k',
                  '-bufsize',
                  '1700k',
                  '-pix_fmt',
                  'yuv420p',
                  '-profile:v',
                  'main',
                  '-level',
                  '4.0',
                  '-vf',
                  "scale='trunc(min(720,iw)/2)*2':-2",
                  ...(audioStream ? ['-c:a', 'aac', '-b:a', '64k', '-ac', '1'] : ['-an']),
                  '-movflags',
                  '+faststart',
                  ultraPath,
                ];
                await execFileAsync('ffmpeg', ultraArgs, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
                const ultraStat = await fs.promises.stat(ultraPath).catch(() => null);
                if (ultraStat && ultraStat.size > 0 && ultraStat.size < compactStat.size) {
                  await fs.promises.unlink(compactPath).catch(() => undefined);
                  await fs.promises.unlink(outPath).catch(() => undefined);
                  await fs.promises.unlink(inputPath).catch(() => undefined);
                  return { finalFilename: ultraFilename, mimeType: 'video/mp4', size: ultraStat.size };
                }
              } catch {
                // Keep compactPath if ultra pass fails
              }
              await fs.promises.unlink(ultraPath).catch(() => undefined);
            }
            if (compactStat && compactStat.size > 0 && compactStat.size < outStat.size) {
              await fs.promises.unlink(outPath).catch(() => undefined);
              await fs.promises.unlink(inputPath).catch(() => undefined);
              return { finalFilename: compactFilename, mimeType: 'video/mp4', size: compactStat.size };
            }
          } catch {
            // Fall through to returning outPath
          }
          await fs.promises.unlink(compactPath).catch(() => undefined);
        }
        await fs.promises.unlink(inputPath).catch(() => undefined);
        return { finalFilename: outFilename, mimeType: 'video/mp4', size: outStat.size };
      }
      await fs.promises.unlink(outPath).catch(() => undefined);
    } catch (err) {
      console.warn('Video optimization fallback to original file:', err instanceof Error ? err.message : err);
    }
    return { finalFilename: originalName, mimeType: currentMime, size: originalStat.size };
  }

  // Chunked upload: Step 3 — Finalize upload (fast sync or async background job to avoid proxy 504 timeouts)
  app.post('/api/upload/complete/:uploadId', async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication expired. Please sign in and retry.' });
      return;
    }
    const uid = authUser.uid;

    const { uploadId } = req.params;
    if (!SAFE_UPLOAD_ID.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session.' });
      return;
    }

    // Idempotent handling if client retries /complete while job already started or finished
    const existingJob = await loadUploadJob(uploadId);
    if (existingJob) {
      if (existingJob.uid !== uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      if (existingJob.status === 'done' && existingJob.url) {
        res.status(201).json({
          url: existingJob.url,
          mimeType: existingJob.mimeType || 'video/mp4',
          size: existingJob.size || 0,
          persisted: existingJob.persisted === true,
        });
        return;
      }
      if (existingJob.status === 'error') {
        res.status(500).json({ error: existingJob.error || 'Video optimization failed.' });
        return;
      }
      res.status(202).json({ processing: true, status: 'processing', uploadId });
      return;
    }

    const session = await loadUploadSession(uploadId);
    if (!session || session.uid !== uid) {
      res.status(404).json({ error: 'Upload session not found. Please try uploading again.' });
      return;
    }

    const tmpPath = getUploadPartPath(uploadId);
    const stat = await fs.promises.stat(tmpPath).catch(() => null);
    if (!stat || stat.size === 0) {
      await deleteUploadSessionFiles(uploadId);
      res.status(400).json({ error: 'No video data was received by the server.' });
      return;
    }

    const rawFilename = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${session.ext}`;
    const rawFinalPath = path.join(UPLOAD_DIR, rawFilename);
    try {
      await fs.promises.rename(tmpPath, rawFinalPath);
    } catch (renameErr) {
      const code = (renameErr as NodeJS.ErrnoException)?.code;
      if (code === 'EXDEV') {
        await fs.promises.copyFile(tmpPath, rawFinalPath);
        await fs.promises.unlink(tmpPath).catch(() => undefined);
      } else {
        throw renameErr;
      }
    }
    uploadSessions.delete(uploadId);
    await fs.promises.unlink(getUploadMetaPath(uploadId)).catch(() => undefined);

    const job: UploadJobState = {
      uploadId,
      uid,
      status: 'processing',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveUploadJob(job);

    const jobPromise = (async (): Promise<UploadJobState> => {
      try {
        const processed = await ensureBrowserPlayableVideo(rawFinalPath, session.ext, session.mimeType);
        const persistedPath = path.join(UPLOAD_DIR, processed.finalFilename);
        const persisted = await persistMediaToFirestore(
          persistedPath,
          processed.finalFilename,
          processed.mimeType,
          uid,
          authUser.idToken
        );
        const doneJob: UploadJobState = {
          uploadId,
          uid,
          status: 'done',
          url: `/api/media/${processed.finalFilename}`,
          mimeType: processed.mimeType,
          size: processed.size,
          persisted,
          createdAt: job.createdAt,
          updatedAt: Date.now(),
        };
        await saveUploadJob(doneJob);
        return doneJob;
      } catch (err) {
        const errJob: UploadJobState = {
          uploadId,
          uid,
          status: 'error',
          error: err instanceof Error ? err.message : 'Unable to finalize uploaded video.',
          createdAt: job.createdAt,
          updatedAt: Date.now(),
        };
        await saveUploadJob(errJob);
        return errJob;
      } finally {
        uploadJobPromises.delete(uploadId);
      }
    })();

    uploadJobPromises.set(uploadId, jobPromise);

    const fastResult = await Promise.race<'timeout' | UploadJobState>([
      jobPromise,
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 8000)),
    ]);

    if (fastResult === 'timeout') {
      res.status(202).json({
        processing: true,
        status: 'processing',
        uploadId,
      });
      return;
    }

    if (fastResult.status === 'error') {
      res.status(500).json({ error: fastResult.error || 'Failed to optimize uploaded video.' });
      return;
    }

    res.status(201).json({
      url: fastResult.url,
      mimeType: fastResult.mimeType,
      size: fastResult.size,
      persisted: fastResult.persisted === true,
    });
  });

  // Chunked upload: Step 4 — Poll async video finalization status
  app.get('/api/upload/status/:uploadId', async (req, res) => {
    const uid = await verifyFirebaseUser(extractFirebaseAuthHeader(req));
    if (!uid) {
      res.status(401).json({ error: 'Authentication expired. Please sign in and retry.' });
      return;
    }

    const { uploadId } = req.params;
    if (!SAFE_UPLOAD_ID.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session.' });
      return;
    }

    const job = await loadUploadJob(uploadId);
    if (!job || job.uid !== uid) {
      res.status(404).json({ error: 'Upload job not found or expired.' });
      return;
    }

    if (job.status === 'processing') {
      res.status(202).json({ processing: true, status: 'processing', uploadId });
      return;
    }

    if (job.status === 'error') {
      res.status(500).json({ processing: false, status: 'error', error: job.error || 'Video optimization failed.' });
      return;
    }

    res.status(200).json({
      processing: false,
      status: 'done',
      url: job.url,
      mimeType: job.mimeType,
      size: job.size,
      persisted: job.persisted === true,
    });
  });

  // Single-request upload fallback for smaller files (<25 MB)
  app.post(
    '/api/upload',
    express.raw({
      type: () => true,
      limit: '25mb',
    }),
    async (req, res) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ error: 'Authentication required for media upload.' });
        return;
      }
      const uid = authUser.uid;

      const rawFilename = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : undefined;
      const resolved = resolveMediaExtension(req.headers['content-type'], rawFilename);
      if (!resolved) {
        res.status(400).json({ error: 'Unsupported media format. Use MP4, WebM, MOV, M4V, 3GP, JPEG, PNG, or WebP.' });
        return;
      }

      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Empty upload payload.' });
        return;
      }

      const filename = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${resolved.ext}`;
      const targetPath = path.join(UPLOAD_DIR, filename);
      await fs.promises.writeFile(targetPath, body);

      let finalFilename = filename;
      let finalUrl = `/api/media/${filename}`;
      let finalMime = resolved.mimeType;
      let finalSize = body.length;
      if (resolved.mimeType.startsWith('video/')) {
        try {
          const processed = await ensureBrowserPlayableVideo(targetPath, resolved.ext, resolved.mimeType);
          finalFilename = processed.finalFilename;
          finalUrl = `/api/media/${processed.finalFilename}`;
          finalMime = processed.mimeType;
          finalSize = processed.size;
        } catch {
          // Keep original uploaded file if optimization fails
        }
      }

      const persisted = await persistMediaToFirestore(
        path.join(UPLOAD_DIR, finalFilename),
        finalFilename,
        finalMime,
        uid,
        authUser.idToken
      );

      res.status(201).json({
        url: finalUrl,
        mimeType: finalMime,
        size: finalSize,
        persisted,
      });
    }
  );

  async function serveMediaFile(req: Request, res: Response) {
    const { filename } = req.params;
    if (!SAFE_MEDIA_FILENAME.test(filename)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      const hydrated = await hydrateMediaFromFirestore(filename);
      if (!hydrated || !fs.existsSync(resolved)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).json({ error: 'Media not found.' });
        return;
      }
    }

    const stat = fs.statSync(resolved);
    const totalSize = stat.size;
    const ext = path.extname(filename).slice(1).toLowerCase();
    const mimeType = EXT_MIME_MAP[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Encoding', 'identity');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }
      const chunkLength = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkLength));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(resolved, { start, end });
      req.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    req.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  app.head('/api/media/:filename', (req, res) => {
    void serveMediaFile(req, res);
  });
  app.get('/api/media/:filename', (req, res) => {
    void serveMediaFile(req, res);
  });

  app.delete('/api/media/:filename', async (req, res) => {
    const auth = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { filename } = req.params;
    if (!SAFE_MEDIA_FILENAME.test(filename)) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }

    const postId = typeof req.query.postId === 'string' ? req.query.postId.trim() : '';
    const storyId = typeof req.query.storyId === 'string' ? req.query.storyId.trim() : '';

    const docPath = /^[a-zA-Z0-9_-]{4,128}$/.test(postId)
      ? `posts/${postId}`
      : /^[a-zA-Z0-9_-]{4,128}$/.test(storyId)
      ? `stories/${storyId}`
      : '';

    if (!docPath) {
      res.status(400).json({ error: 'Valid postId or storyId is required.' });
      return;
    }

    const ownerDoc = await getFirestoreDoc(docPath, auth.idToken);
    if (ownerDoc.status !== 'found' || !ownerDoc.fields) {
      res.status(ownerDoc.status === 'forbidden' ? 403 : 404).json({ error: 'Media owner record not found.' });
      return;
    }

    const authorUid = readFirestoreString(ownerDoc.fields, 'authorUid');
    const docMediaUrl = readFirestoreString(ownerDoc.fields, 'mediaUrl');
    const docMusicUrl = readFirestoreString(ownerDoc.fields, 'musicUrl');
    const targetUrl = `/api/media/${filename}`;
    if (authorUid !== auth.uid || (docMediaUrl !== targetUrl && docMusicUrl !== targetUrl)) {
      res.status(403).json({ error: 'You can only delete media from your own post or story.' });
      return;
    }

    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    await fs.promises.unlink(resolved).catch(() => undefined);
    await deletePersistedMediaFromFirestore(filename, auth.idToken);
    res.status(200).json({ ok: true });
  });

  // Owner-only project source export (excludes node_modules, build outputs, uploads, and secret files)
  const PROJECT_OWNER_EMAIL = 'nmaju78@gmail.com';
  const ZIP_EXCLUDED_DIRS = new Set([
    'node_modules',
    'dist',
    'dev-dist',
    '.git',
    '.aistudio',
    'uploads',
    '.gradle',
    '.idea',
    'build',
    '.tmp',
  ]);
  const ZIP_EXCLUDED_FILES = new Set([
    'keystore.properties',
    'local.properties',
    'google-services.json',
    '.DS_Store',
  ]);

  function shouldSkipZipEntry(fullPath: string, name: string, isDir: boolean): boolean {
    if (path.resolve(fullPath) === UPLOAD_DIR) return true;
    if (isDir) {
      if (ZIP_EXCLUDED_DIRS.has(name) || name === 'aistudio') return true;
      if (/^(pk|sk)_(live|test)_/i.test(name)) return true;
      return false;
    }
    if (ZIP_EXCLUDED_FILES.has(name)) return true;
    if (name.startsWith('.env') && name !== '.env.example') return true;
    if (/\.(jks|keystore|p12|log)$/i.test(name)) return true;
    return false;
  }

  async function collectProjectZipEntries(
    baseDir: string,
    currentDir: string,
    out: Array<{ name: string; data: Buffer; mode: number }>
  ): Promise<void> {
    const dirents = await fs.promises.readdir(currentDir, { withFileTypes: true });
    for (const entry of dirents) {
      const fullPath = path.join(currentDir, entry.name);
      const isDir = entry.isDirectory();
      if (entry.isSymbolicLink()) continue;
      if (shouldSkipZipEntry(fullPath, entry.name, isDir)) continue;

      if (isDir) {
        await collectProjectZipEntries(baseDir, fullPath, out);
        continue;
      }

      if (!entry.isFile()) continue;
      const stat = await fs.promises.stat(fullPath).catch(() => null);
      if (!stat || stat.size > 20 * 1024 * 1024) continue;

      const relName = path.relative(baseDir, fullPath).split(path.sep).join('/');
      const data = await fs.promises.readFile(fullPath);
      const isExecutable = relName.endsWith('/gradlew') || relName === 'gradlew' || (stat.mode & 0o111) !== 0;
      out.push({
        name: relName,
        data,
        mode: isExecutable ? 0o100755 : 0o100644,
      });
    }
  }

  function buildZipArchive(entries: Array<{ name: string; data: Buffer; mode: number }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    for (const entry of entries) {
      const nameBuf = Buffer.from(entry.name, 'utf8');
      const crc = zlib.crc32(entry.data) >>> 0;
      const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
      const useDeflate = compressed.length < entry.data.length;
      const payload = useDeflate ? compressed : entry.data;
      const method = useDeflate ? 8 : 0;

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4); // version needed
      localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
      localHeader.writeUInt16LE(method, 8);
      localHeader.writeUInt16LE(dosTime, 10);
      localHeader.writeUInt16LE(dosDate, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(payload.length, 18);
      localHeader.writeUInt32LE(entry.data.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, payload);

      const centralHeader = Buffer.alloc(46);
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE((3 << 8) | 20, 4); // UNIX + version 2.0
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8);
      centralHeader.writeUInt16LE(method, 10);
      centralHeader.writeUInt16LE(dosTime, 12);
      centralHeader.writeUInt16LE(dosDate, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(payload.length, 20);
      centralHeader.writeUInt32LE(entry.data.length, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE((entry.mode << 16) >>> 0, 38);
      centralHeader.writeUInt32LE(offset, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + payload.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, eocd]);
  }

  const exportZipTickets = new Map<string, { expiresAt: number; usesLeft: number }>();
  let cachedZipBuffer: Buffer | null = null;
  let cachedZipAt = 0;
  const ZIP_CACHE_TTL_MS = 15 * 1000;

  function cleanupExpiredExportTickets() {
    const now = Date.now();
    for (const [token, info] of exportZipTickets.entries()) {
      if (info.expiresAt <= now || info.usesLeft <= 0) {
        exportZipTickets.delete(token);
      }
    }
  }

  app.post('/api/export/project-zip-ticket', express.json({ limit: '16kb' }), async (req: Request, res: Response) => {
    const bodyToken = (req.body as { idToken?: unknown } | undefined)?.idToken;
    const auth = await verifyFirebaseAuth(extractFirebaseAuthHeader(req, bodyToken));
    if (!auth) {
      res.status(401).json({ error: 'Authentication required to export project source.' });
      return;
    }
    const isOwnerAccount =
      auth.email.toLowerCase() === PROJECT_OWNER_EMAIL &&
      (auth.emailVerified || auth.hasPasswordProvider);
    if (!isOwnerAccount) {
      res.status(403).json({
        error: 'Only the project owner account (Nmaju78@gmail.com) can download the source ZIP.',
      });
      return;
    }

    cleanupExpiredExportTickets();
    const ticket = crypto.randomBytes(32).toString('hex');
    exportZipTickets.set(ticket, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      usesLeft: 10,
    });

    res.status(200).json({
      ok: true,
      downloadPath: `/api/export/project-zip?ticket=${encodeURIComponent(ticket)}`,
    });
  });

  async function handleExportProjectZip(req: Request, res: Response) {
    cleanupExpiredExportTickets();
    const rawTicket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';

    if (rawTicket) {
      const entry = exportZipTickets.get(rawTicket);
      if (!entry || entry.expiresAt <= Date.now() || entry.usesLeft <= 0) {
        exportZipTickets.delete(rawTicket);
        res.status(401).json({ error: 'Download link expired. Tap Download again inside Settings.' });
        return;
      }
      if (req.method === 'GET') {
        entry.usesLeft -= 1;
        if (entry.usesLeft <= 0) {
          exportZipTickets.delete(rawTicket);
        }
      }
    } else {
      const auth = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!auth) {
        res.status(401).json({ error: 'Authentication required to export project source.' });
        return;
      }
      const isOwnerAccount =
        auth.email.toLowerCase() === PROJECT_OWNER_EMAIL &&
        (auth.emailVerified || auth.hasPasswordProvider);
      if (!isOwnerAccount) {
        res.status(403).json({
          error: 'Only the project owner account (Nmaju78@gmail.com) can download the source ZIP.',
        });
        return;
      }
    }

    try {
      const now = Date.now();
      let zipBuffer = cachedZipBuffer;
      if (!zipBuffer || now - cachedZipAt > ZIP_CACHE_TTL_MS) {
        const entries: Array<{ name: string; data: Buffer; mode: number }> = [];
        await collectProjectZipEntries(__dirname, __dirname, entries);
        entries.sort((a, b) => a.name.localeCompare(b.name));
        zipBuffer = buildZipArchive(entries);
        cachedZipBuffer = zipBuffer;
        cachedZipAt = now;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="jn-connect-project.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('Content-Encoding', 'identity');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.status(200).end(zipBuffer);
    } catch (err) {
      console.error('Project ZIP export failed:', err);
      res.status(500).json({ error: 'Unable to prepare project ZIP export.' });
    }
  }

  app.head('/api/export/project-zip', (req: Request, res: Response) => {
    void handleExportProjectZip(req, res);
  });

  app.get('/api/export/project-zip', (req: Request, res: Response) => {
    void handleExportProjectZip(req, res);
  });

  // Return JSON 404 for unmatched /api routes instead of SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Always return JSON errors for /api routes
  app.use('/api', (err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json({ error: 'Upload chunk exceeded server size limit.' });
      return;
    }
    res.status(err.status || 500).json({ error: err.message || 'Server upload error.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (!cleanId.endsWith('/vite/dist/client/client.mjs')) {
              return null;
            }
            const startMarker = 'const transport = normalizeModuleRunnerTransport((() => {';
            const endMarker = 'let willUnload = false;';
            const startIdx = code.indexOf(startMarker);
            const endIdx = code.indexOf(endMarker, startIdx);
            if (startIdx === -1 || endIdx === -1) {
              return null;
            }
            const stubTransport =
              'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n';
            return {
              code: code.slice(0, startIdx) + stubTransport + code.slice(endIdx),
              map: null,
            };
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  interface LiveHostPeer {
    clientId: string;
    uid: string;
    ws: WebSocket;
    videoEnabled: boolean;
    audioEnabled: boolean;
  }

  interface LiveViewerPeer {
    clientId: string;
    uid: string;
    displayName: string;
    ws: WebSocket;
  }

  interface LiveRoomState {
    host: LiveHostPeer | null;
    viewers: Map<string, LiveViewerPeer>;
  }

  const liveRooms = new Map<string, LiveRoomState>();
  const liveWss = new WebSocketServer({ noServer: true });

  const safeWsSend = (ws: WebSocket, payload: Record<string, unknown>) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const broadcastLiveRoomState = (streamId: string) => {
    const room = liveRooms.get(streamId);
    if (!room) return;
    const payload = {
      type: 'room-state',
      streamId,
      viewerCount: room.viewers.size,
      hostOnline: Boolean(room.host),
      videoEnabled: room.host?.videoEnabled ?? true,
      audioEnabled: room.host?.audioEnabled ?? true,
    };
    if (room.host) safeWsSend(room.host.ws, payload);
    for (const viewer of room.viewers.values()) {
      safeWsSend(viewer.ws, payload);
    }
  };

  const pingInterval = setInterval(() => {
    for (const client of liveWss.clients) {
      if (client.readyState === client.OPEN) {
        client.ping();
      }
    }
  }, 25000);
  pingInterval.unref();

  liveWss.on('connection', (ws: WebSocket) => {
    const clientId = crypto.randomUUID();
    let joinedStreamId = '';
    let joinedRole: 'host' | 'viewer' | null = null;
    let joinedUid = '';

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'join') {
        const streamId = typeof msg.streamId === 'string' ? msg.streamId.trim() : '';
        const role = msg.role === 'host' ? 'host' : msg.role === 'viewer' ? 'viewer' : null;
        const idToken = typeof msg.idToken === 'string' ? msg.idToken.trim() : '';
        const displayName = typeof msg.displayName === 'string' ? msg.displayName.trim().slice(0, 60) : 'Viewer';

        if (!role || !/^[a-zA-Z0-9_-]{3,128}$/.test(streamId) || !idToken) {
          safeWsSend(ws, { type: 'error', message: 'Invalid live session request.' });
          ws.close();
          return;
        }

        const authUser = await verifyFirebaseAuth(idToken);
        if (!authUser) {
          safeWsSend(ws, { type: 'error', message: 'Authentication expired. Sign in again.' });
          ws.close();
          return;
        }

        if (role === 'host') {
          const ownerBypass = isOwnerLiveBypass(authUser.email, authUser.emailVerified);
          const profDoc = await getFirestoreDoc(`publicProfiles/${authUser.uid}`, authUser.idToken);
          const followersCount = readFirestoreNumber(profDoc.fields, 'followersCount') ?? 0;
          const createdAtMs = readFirestoreTimestampMs(profDoc.fields, 'createdAt');
          const eligibility = computeLiveEligibility(followersCount, createdAtMs, ownerBypass);
          if (!eligibility.eligible) {
            safeWsSend(ws, {
              type: 'error',
              message: 'Going Live requires at least 2,000 followers/friends or a 7-month-old account.',
            });
            ws.close();
            return;
          }
        }

        joinedStreamId = streamId;
        joinedRole = role;
        joinedUid = authUser.uid;

        let room = liveRooms.get(streamId);
        if (!room) {
          room = { host: null, viewers: new Map() };
          liveRooms.set(streamId, room);
        }

        if (role === 'host') {
          if (room.host && room.host.ws !== ws) {
            room.host.ws.close();
          }
          const videoEnabled = msg.videoEnabled !== false;
          const audioEnabled = msg.audioEnabled !== false;
          room.host = { clientId, uid: authUser.uid, ws, videoEnabled, audioEnabled };
          safeWsSend(ws, { type: 'joined', clientId, role: 'host', streamId });
          for (const viewer of room.viewers.values()) {
            safeWsSend(viewer.ws, {
              type: 'host-online',
              videoEnabled,
              audioEnabled,
            });
            safeWsSend(ws, {
              type: 'viewer-joined',
              viewerId: viewer.clientId,
              uid: viewer.uid,
              displayName: viewer.displayName,
            });
          }
        } else {
          room.viewers.set(clientId, { clientId, uid: authUser.uid, displayName, ws });
          safeWsSend(ws, {
            type: 'joined',
            clientId,
            role: 'viewer',
            streamId,
            hostOnline: Boolean(room.host),
            videoEnabled: room.host?.videoEnabled ?? true,
            audioEnabled: room.host?.audioEnabled ?? true,
          });
          if (room.host) {
            safeWsSend(room.host.ws, {
              type: 'viewer-joined',
              viewerId: clientId,
              uid: authUser.uid,
              displayName,
            });
          }
        }
        broadcastLiveRoomState(streamId);
        return;
      }

      if (!joinedStreamId || !joinedRole || !joinedUid) return;
      const room = liveRooms.get(joinedStreamId);
      if (!room) return;

      if (type === 'offer' && joinedRole === 'host') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const viewer = room.viewers.get(targetId);
        if (viewer) {
          safeWsSend(viewer.ws, {
            type: 'offer',
            fromId: clientId,
            sdp: msg.sdp,
          });
        }
      } else if (type === 'answer' && joinedRole === 'viewer') {
        if (room.host) {
          safeWsSend(room.host.ws, {
            type: 'answer',
            fromId: clientId,
            sdp: msg.sdp,
          });
        }
      } else if (type === 'ice-candidate') {
        if (joinedRole === 'host') {
          const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
          const viewer = room.viewers.get(targetId);
          if (viewer) {
            safeWsSend(viewer.ws, {
              type: 'ice-candidate',
              fromId: clientId,
              candidate: msg.candidate,
            });
          }
        } else if (room.host) {
          safeWsSend(room.host.ws, {
            type: 'ice-candidate',
            fromId: clientId,
            candidate: msg.candidate,
          });
        }
      } else if (type === 'host-media-state' && joinedRole === 'host' && room.host) {
        room.host.videoEnabled = msg.videoEnabled !== false;
        room.host.audioEnabled = msg.audioEnabled !== false;
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, {
            type: 'host-media-state',
            videoEnabled: room.host.videoEnabled,
            audioEnabled: room.host.audioEnabled,
          });
        }
      } else if (type === 'reaction') {
        const emoji = typeof msg.emoji === 'string' ? msg.emoji.slice(0, 8) : '❤️';
        const senderName = typeof msg.senderName === 'string' ? msg.senderName.slice(0, 40) : '';
        const payload = { type: 'reaction', emoji, senderName };
        if (room.host) safeWsSend(room.host.ws, payload);
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, payload);
        }
      } else if (type === 'host-ended' && joinedRole === 'host') {
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, { type: 'host-ended' });
        }
      }
    });

    ws.on('close', () => {
      if (!joinedStreamId || !joinedRole) return;
      const room = liveRooms.get(joinedStreamId);
      if (!room) return;
      if (joinedRole === 'host' && room.host?.clientId === clientId) {
        room.host = null;
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, { type: 'host-offline' });
        }
      } else if (joinedRole === 'viewer') {
        room.viewers.delete(clientId);
        if (room.host) {
          safeWsSend(room.host.ws, { type: 'viewer-left', viewerId: clientId });
        }
      }
      if (!room.host && room.viewers.size === 0) {
        liveRooms.delete(joinedStreamId);
      } else {
        broadcastLiveRoomState(joinedStreamId);
      }
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath === '/ws/live') {
      liveWss.handleUpgrade(req, socket, head, (ws) => {
        liveWss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`JN CONNECT server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
