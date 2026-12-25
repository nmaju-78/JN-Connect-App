import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { promisify } from 'util';
import { WebSocketServer, type WebSocket } from 'ws';
import * as webPush from 'web-push';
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
import { registerAiRoutes } from './serverAi.ts';
import { registerCommunityRoutes } from './serverCommunity.ts';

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
const BIOMETRIC_CHALLENGE_TTL_MS = 120_000;
const BIOMETRIC_TOKEN_TTL_MS = 90_000;
const BIOMETRIC_HMAC_SECRET = process.env.BIOMETRIC_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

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
const biometricChallenges = new Map<string, { challenge: string; rpId: string; expiresAt: number }>();
const issuedBiometricTokens = new Map<string, { uid: string; expiresAt: number }>();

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

function decodeBase64Flexible(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  try {
    return Buffer.from(normalized + pad, 'base64');
  } catch {
    return null;
  }
}

function extractEcP256SpkiPublicKey(rawBase64: string): { key: crypto.KeyObject; normalizedBase64Url: string } | null {
  const der = decodeBase64Flexible(rawBase64);
  if (!der || der.length < 32 || der.length > 512) return null;
  try {
    const key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ec') return null;
    if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
    const exported = key.export({ format: 'der', type: 'spki' });
    return { key, normalizedBase64Url: Buffer.from(exported).toString('base64url') };
  } catch {
    return null;
  }
}

function normalizeRequestRpId(req: Request): string {
  const rawHost = String(req.get('x-forwarded-host') || req.get('host') || req.hostname || 'localhost')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostWithoutPort = rawHost.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return hostWithoutPort || 'localhost';
}

function isOriginAllowedForRpId(origin: string, expectedRpId: string): boolean {
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'https:') {
      return hostname === expectedRpId || hostname.endsWith(`.${expectedRpId}`);
    }
    if (parsed.protocol === 'http:') {
      return (
        (hostname === 'localhost' || hostname === '127.0.0.1') &&
        (expectedRpId === 'localhost' || expectedRpId === '127.0.0.1')
      );
    }
    return false;
  } catch {
    return false;
  }
}

function verifyAndroidEcdsaSignature(pubKey: crypto.KeyObject, challengeStr: string, sigBase64: string): boolean {
  const sigBuf = decodeBase64Flexible(sigBase64);
  if (!sigBuf || sigBuf.length < 32 || sigBuf.length > 256) return false;
  try {
    return crypto.verify('sha256', Buffer.from(challengeStr, 'utf8'), pubKey, sigBuf);
  } catch {
    return false;
  }
}

function verifyWebAuthnAssertion(
  pubKey: crypto.KeyObject,
  expectedChallenge: string,
  expectedRpId: string,
  authDataB64: string,
  clientDataB64: string,
  sigB64: string
): { ok: true } | { ok: false; error: string } {
  const authData = decodeBase64Flexible(authDataB64);
  const clientData = decodeBase64Flexible(clientDataB64);
  const sig = decodeBase64Flexible(sigB64);
  if (!authData || authData.length < 37 || !clientData || clientData.length > 4096 || !sig || sig.length < 32) {
    return { ok: false, error: 'Malformed WebAuthn assertion payload.' };
  }

  let parsedClient: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    parsedClient = JSON.parse(clientData.toString('utf8')) as { type?: unknown; challenge?: unknown; origin?: unknown };
  } catch {
    return { ok: false, error: 'Invalid WebAuthn client data.' };
  }

  if (parsedClient.type !== 'webauthn.get') {
    return { ok: false, error: 'Unexpected WebAuthn ceremony type.' };
  }
  if (parsedClient.challenge !== expectedChallenge) {
    return { ok: false, error: 'Biometric challenge mismatch or expired.' };
  }
  if (typeof parsedClient.origin !== 'string' || !isOriginAllowedForRpId(parsedClient.origin, expectedRpId)) {
    return { ok: false, error: 'Biometric origin did not match app domain.' };
  }

  const rpIdHash = authData.subarray(0, 32);
  const expectedRpHash = crypto.createHash('sha256').update(expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
    return { ok: false, error: 'Biometric relying party mismatch.' };
  }

  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    return { ok: false, error: 'Device did not confirm Fingerprint or Face ID verification.' };
  }

  const clientDataHash = crypto.createHash('sha256').update(clientData).digest();
  const signedBytes = Buffer.concat([authData, clientDataHash]);
  try {
    const valid = crypto.verify('sha256', signedBytes, pubKey, sig);
    if (!valid) {
      return { ok: false, error: 'Biometric signature verification failed.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to verify biometric cryptographic signature.' };
  }
}

function issueBiometricToken(uid: string): { token: string; expiresAt: number } {
  const now = Date.now();
  for (const [k, entry] of issuedBiometricTokens.entries()) {
    if (entry.expiresAt <= now) issuedBiometricTokens.delete(k);
  }
  const tokenId = crypto.randomBytes(24).toString('base64url');
  const expiresAt = now + BIOMETRIC_TOKEN_TTL_MS;
  const sig = crypto
    .createHmac('sha256', BIOMETRIC_HMAC_SECRET)
    .update(`${tokenId}.${uid}.${expiresAt}`)
    .digest('base64url');
  issuedBiometricTokens.set(tokenId, { uid, expiresAt });
  return { token: `${tokenId}.${expiresAt}.${sig}`, expiresAt };
}

function verifyAndConsumeBiometricToken(
  uid: string,
  rawToken: string | undefined
): { ok: true } | { ok: false; status: number; error: string } {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length > 256) {
    return { ok: false, status: 400, error: 'Missing or invalid biometric authorization token.' };
  }
  const parts = rawToken.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 403, error: 'Invalid biometric authorization token.' };
  }
  const [tokenId, expStr, providedSig] = parts;
  const exp = Number(expStr);
  if (!tokenId || !Number.isFinite(exp) || !providedSig) {
    return { ok: false, status: 403, error: 'Invalid biometric authorization token.' };
  }
  const expectedSig = crypto
    .createHmac('sha256', BIOMETRIC_HMAC_SECRET)
    .update(`${tokenId}.${uid}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 403, error: 'Biometric authorization signature mismatch.' };
  }
  const entry = issuedBiometricTokens.get(tokenId);
  if (!entry || entry.uid !== uid || entry.expiresAt <= Date.now()) {
    issuedBiometricTokens.delete(tokenId);
    return { ok: false, status: 403, error: 'Biometric confirmation expired. Please verify Fingerprint / Face ID again.' };
  }
  issuedBiometricTokens.delete(tokenId);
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

function sanitizePlainJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 12 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePlainJsonValue(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = sanitizePlainJsonValue(v, depth + 1);
  }
  return clean;
}

function stripPrototypePollution(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizePlainJsonValue(req.body);
  }
  next();
}

const apiRateBuckets = new Map<string, number[]>();
let lastRatePruneAt = 0;

function checkRateLimit(bucket: string, key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (now - lastRatePruneAt > 60_000) {
    lastRatePruneAt = now;
    for (const [k, stamps] of apiRateBuckets.entries()) {
      const fresh = stamps.filter((t) => now - t < 15 * 60 * 1000);
      if (fresh.length === 0) apiRateBuckets.delete(k);
      else apiRateBuckets.set(k, fresh);
    }
  }
  const fullKey = `${bucket}:${key}`;
  const cutoff = now - windowMs;
  const stamps = (apiRateBuckets.get(fullKey) || []).filter((t) => t > cutoff);
  if (stamps.length >= maxRequests) {
    const oldest = stamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    apiRateBuckets.set(fullKey, stamps);
    return { allowed: false, retryAfterSec };
  }
  stamps.push(now);
  apiRateBuckets.set(fullKey, stamps);
  return { allowed: true, retryAfterSec: 0 };
}

function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const check = checkRateLimit(bucket, ip, maxRequests, windowMs);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: `Too many requests. Please wait ${check.retryAfterSec}s and try again.`,
      });
      return;
    }
    next();
  };
}

function isAllowedWsOrigin(req: http.IncomingMessage): boolean {
  const rawOrigin = req.headers.origin;
  if (!rawOrigin) return true; // Native mobile OkHttp clients omit Origin header
  try {
    const parsedOrigin = new URL(rawOrigin);
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      return false;
    }
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsedOrigin.host.toLowerCase() === reqHost) {
      return true;
    }
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (parsedOrigin.host.toLowerCase() === new URL(appUrl).host.toLowerCase()) {
          return true;
        }
      } catch {
        // Ignore malformed APP_URL
      }
    }
    if (
      (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1') &&
      (!reqHost ||
        reqHost.startsWith('localhost:') ||
        reqHost.startsWith('127.0.0.1:') ||
        reqHost === 'localhost' ||
        reqHost === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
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
  const publicBase = resolvePublicBaseUrl(req);
  if (platform === 'android' || rawUrl?.startsWith('jnconnect://')) {
    return `${publicBase}/api/wallet/paystack/mobile-callback`;
  }

  const allowedOrigins = new Set<string>();
  try {
    allowedOrigins.add(new URL(publicBase).origin.toLowerCase());
  } catch {
    // Ignore
  }
  const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const reqProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim().toLowerCase();
  if (reqHost && (reqProto === 'https' || reqProto === 'http')) {
    allowedOrigins.add(`${reqProto}://${reqHost}`.toLowerCase());
  }

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        allowedOrigins.has(parsed.origin.toLowerCase())
      ) {
        return `${parsed.origin}${parsed.pathname}`;
      }
    } catch {
      // Ignore invalid or untrusted caller URL
    }
  }
  return `${publicBase}/`;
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

const authTokenCache = new Map<string, { user: AuthenticatedUser; expiresAt: number }>();
const AUTH_CACHE_TTL_MS = 30_000;
const AUTH_CACHE_MAX_SIZE = 500;

async function verifyFirebaseAuth(authHeader: string | undefined): Promise<AuthenticatedUser | null> {
  if (!authHeader || !firebaseApiKey) {
    return null;
  }
  const trimmed = authHeader.trim();
  const idToken = /^Bearer\s+/i.test(trimmed) ? trimmed.replace(/^Bearer\s+/i, '').trim() : trimmed;
  if (!idToken || idToken.length > 4096) {
    return null;
  }
  const now = Date.now();
  const tokenKey = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = authTokenCache.get(tokenKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.user, idToken };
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
    const verifiedUser: AuthenticatedUser = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: hasVerifiedEmail,
      hasPasswordProvider,
      phoneNumber: user.phoneNumber || '',
      idToken,
    };
    if (authTokenCache.size >= AUTH_CACHE_MAX_SIZE) {
      for (const [k, v] of authTokenCache.entries()) {
        if (v.expiresAt <= now) authTokenCache.delete(k);
      }
      if (authTokenCache.size >= AUTH_CACHE_MAX_SIZE) {
        const firstKey = authTokenCache.keys().next().value;
        if (firstKey) authTokenCache.delete(firstKey);
      }
    }
    authTokenCache.set(tokenKey, { user: verifiedUser, expiresAt: now + AUTH_CACHE_TTL_MS });
    return verifiedUser;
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
  status: 'found' | 'not_found' | 'forbidden' | 'quota_exceeded' | 'error';
  fields: Record<string, FirestoreRestValue> | null;
}

interface CachedUserSecurity {
  pinHash: string;
  biometricCredentialId: string;
  biometricPublicKey: string;
  biometricType: string;
  fetchedAtMs: number;
}

const SECURITY_CACHE_FILE = path.join(UPLOAD_DIR, '.jn-security-cache.json');
const userSecurityCache = new Map<string, CachedUserSecurity>();
let securityCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;

try {
  if (fs.existsSync(SECURITY_CACHE_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(SECURITY_CACHE_FILE, 'utf-8')) as Record<
      string,
      Partial<CachedUserSecurity>
    >;
    if (parsed && typeof parsed === 'object') {
      for (const [uid, entry] of Object.entries(parsed)) {
        if (!uid || !entry || typeof entry !== 'object') continue;
        userSecurityCache.set(uid, {
          pinHash: typeof entry.pinHash === 'string' ? entry.pinHash : '',
          biometricCredentialId:
            typeof entry.biometricCredentialId === 'string' ? entry.biometricCredentialId : '',
          biometricPublicKey:
            typeof entry.biometricPublicKey === 'string' ? entry.biometricPublicKey : '',
          biometricType: typeof entry.biometricType === 'string' ? entry.biometricType : '',
          fetchedAtMs: typeof entry.fetchedAtMs === 'number' ? entry.fetchedAtMs : 0,
        });
      }
    }
  }
} catch {
  // Ignore malformed security cache file on startup
}

function scheduleSaveSecurityCache() {
  if (securityCacheSaveTimer) return;
  securityCacheSaveTimer = setTimeout(() => {
    securityCacheSaveTimer = null;
    try {
      const obj = Object.fromEntries(userSecurityCache.entries());
      fs.writeFileSync(SECURITY_CACHE_FILE, JSON.stringify(obj), {
        encoding: 'utf-8',
        mode: 0o600,
      });
    } catch {
      // Ignore write failures
    }
  }, 500);
}

function updateCachedUserSecurity(uid: string, patch: Partial<CachedUserSecurity>) {
  if (!uid) return;
  const existing = userSecurityCache.get(uid) || {
    pinHash: '',
    biometricCredentialId: '',
    biometricPublicKey: '',
    biometricType: '',
    fetchedAtMs: 0,
  };
  userSecurityCache.set(uid, {
    ...existing,
    ...patch,
    fetchedAtMs: typeof patch.fetchedAtMs === 'number' ? patch.fetchedAtMs : Date.now(),
  });
  scheduleSaveSecurityCache();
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
    if (resp.status === 429) {
      return { status: 'quota_exceeded', fields: null };
    }
    if (resp.status === 403) {
      return { status: 'forbidden', fields: null };
    }
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const lower = errText.toLowerCase();
      if (lower.includes('resource_exhausted') || lower.includes('quota')) {
        return { status: 'quota_exceeded', fields: null };
      }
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

async function loadUserSecuritySettings(
  uid: string,
  idToken: string,
  options?: { allowCacheFreshMs?: number }
): Promise<
  | { ok: true; notFound: boolean; fromCache: boolean; security: CachedUserSecurity }
  | { ok: false; status: number; quotaExceeded: boolean; error: string }
> {
  const cached = userSecurityCache.get(uid);
  const freshMs = options?.allowCacheFreshMs ?? 0;
  if (cached && freshMs > 0 && Date.now() - cached.fetchedAtMs <= freshMs) {
    return { ok: true, notFound: false, fromCache: true, security: cached };
  }

  const settingsDoc = await getFirestoreDoc(`userSettings/${uid}`, idToken);
  if (settingsDoc.status === 'found') {
    const security: CachedUserSecurity = {
      pinHash: readFirestoreString(settingsDoc.fields, 'pinHash'),
      biometricCredentialId: readFirestoreString(settingsDoc.fields, 'biometricCredentialId'),
      biometricPublicKey: readFirestoreString(settingsDoc.fields, 'biometricPublicKey'),
      biometricType: readFirestoreString(settingsDoc.fields, 'biometricType'),
      fetchedAtMs: Date.now(),
    };
    updateCachedUserSecurity(uid, security);
    return { ok: true, notFound: false, fromCache: false, security };
  }
  if (settingsDoc.status === 'not_found') {
    return {
      ok: true,
      notFound: true,
      fromCache: false,
      security: {
        pinHash: '',
        biometricCredentialId: '',
        biometricPublicKey: '',
        biometricType: '',
        fetchedAtMs: Date.now(),
      },
    };
  }
  if (settingsDoc.status === 'quota_exceeded') {
    if (cached && (cached.pinHash || cached.biometricPublicKey)) {
      return { ok: true, notFound: false, fromCache: true, security: cached };
    }
    return {
      ok: false,
      status: 503,
      quotaExceeded: true,
      error:
        'Database daily read limit reached (resets tomorrow at midnight Pacific). Unable to verify Wallet PIN settings right now.',
    };
  }
  return {
    ok: false,
    status: 503,
    quotaExceeded: false,
    error: 'Unable to verify Wallet PIN settings. Please try again.',
  };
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
const mediaMissingUntilMs = new Map<string, number>();
const MISSING_MEDIA_CACHE_TTL_MS = 5 * 60 * 1000;

class MissingMediaChunkError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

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

    mediaMissingUntilMs.delete(filename);
    return true;
  } catch (err) {
    // Clean up any partial manifest if remaining chunk commits failed so client fallback can retry cleanly
    await deletePersistedMediaFromFirestore(filename, idToken).catch(() => undefined);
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

  const missingUntil = mediaMissingUntilMs.get(filename);
  if (missingUntil && missingUntil > Date.now()) {
    return false;
  }
  if (missingUntil) {
    mediaMissingUntilMs.delete(filename);
  }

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
      if (manifestResp.status === 404 || manifestResp.status === 403) {
        mediaMissingUntilMs.set(filename, Date.now() + MISSING_MEDIA_CACHE_TTL_MS);
        return false;
      }
      if (!manifestResp.ok) return false;
      const manifestJson = (await manifestResp.json().catch(() => ({}))) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      const chunkCount = Math.floor(readFirestoreNumber(manifestJson.fields || null, 'chunkCount') ?? 0);
      const expectedSize = Math.floor(readFirestoreNumber(manifestJson.fields || null, 'size') ?? 0);
      if (chunkCount < 1 || chunkCount > MAX_PERSISTENT_CHUNKS || expectedSize <= 0) {
        mediaMissingUntilMs.set(filename, Date.now() + MISSING_MEDIA_CACHE_TTL_MS);
        return false;
      }

      const fetchChunkWithRetry = async (idx: number): Promise<Buffer> => {
        let lastErr: Error | null = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const chunkResp = await fetch(`${baseDocUrl}/chunks/${idx}`, { method: 'GET' });
            if (chunkResp.status === 404 || chunkResp.status === 403) {
              throw new MissingMediaChunkError(
                chunkResp.status,
                `Missing media chunk ${idx} (${chunkResp.status})`
              );
            }
            if (!chunkResp.ok) {
              throw new Error(`Chunk ${idx} fetch failed (${chunkResp.status})`);
            }
            const chunkJson = (await chunkResp.json().catch(() => ({}))) as {
              fields?: { data?: { bytesValue?: string } };
            };
            const b64 = chunkJson.fields?.data?.bytesValue;
            if (!b64) {
              throw new MissingMediaChunkError(404, `Empty media chunk ${idx}`);
            }
            return Buffer.from(b64, 'base64');
          } catch (err) {
            if (err instanceof MissingMediaChunkError) {
              throw err;
            }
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
      mediaMissingUntilMs.delete(filename);
      return true;
    } catch (err) {
      if (err instanceof MissingMediaChunkError) {
        mediaMissingUntilMs.set(filename, Date.now() + MISSING_MEDIA_CACHE_TTL_MS);
      } else {
        console.warn('Media hydration from Firestore failed:', err instanceof Error ? err.message : err);
      }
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

  const writes: Array<Record<string, unknown>> = [
    { delete: `${prefix}/mediaFiles/${fileId}` },
  ];
  for (let i = 0; i < Math.min(chunkCount, MAX_PERSISTENT_CHUNKS); i += 1) {
    writes.push({ delete: `${prefix}/mediaFiles/${fileId}/chunks/${i}` });
  }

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
const PRO_SUBSCRIPTIONS_FILE = path.join(UPLOAD_DIR, '.jn-pro-subscriptions.json');

export type ProPlanId = 'free' | 'monthly' | 'yearly' | 'owner';

interface ProPlanCatalogItem {
  id: 'monthly' | 'yearly';
  name: string;
  priceNgn: number;
  durationDays: number;
  savingsLabel: string;
  badge: string;
}

const PRO_PLANS: ProPlanCatalogItem[] = [
  {
    id: 'monthly',
    name: 'JN Pro Monthly',
    priceNgn: 2500,
    durationDays: 30,
    savingsLabel: 'Cancel anytime',
    badge: 'Popular',
  },
  {
    id: 'yearly',
    name: 'JN Pro Yearly',
    priceNgn: 25000,
    durationDays: 365,
    savingsLabel: 'Save ₦5,000 (2 months free)',
    badge: 'Best Value',
  },
];

interface StoredProSubscription {
  uid: string;
  plan: 'monthly' | 'yearly';
  expiresAtMs: number;
  paystackRef: string;
  amountNgn: number;
  paidAtMs: number;
}

const proSubscriptions = new Map<string, StoredProSubscription>();
const redeemedProRefs = new Set<string>();
const inFlightProRefs = new Set<string>();
const dailyTransferTracker = new Map<string, { day: string; total: number }>();

function loadProSubscriptions() {
  try {
    if (!fs.existsSync(PRO_SUBSCRIPTIONS_FILE)) return;
    const raw = fs.readFileSync(PRO_SUBSCRIPTIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      subs?: Record<string, StoredProSubscription>;
      refs?: string[];
    };
    if (parsed.subs && typeof parsed.subs === 'object') {
      for (const [uid, sub] of Object.entries(parsed.subs)) {
        if (sub && typeof sub.expiresAtMs === 'number' && (sub.plan === 'monthly' || sub.plan === 'yearly')) {
          proSubscriptions.set(uid, sub);
          if (sub.paystackRef) redeemedProRefs.add(sub.paystackRef);
        }
      }
    }
    if (Array.isArray(parsed.refs)) {
      for (const r of parsed.refs) {
        if (typeof r === 'string' && r.length >= 6) redeemedProRefs.add(r);
      }
    }
  } catch {
    // Start fresh if store file cannot be parsed
  }
}

function saveProSubscriptions() {
  try {
    const subsObj: Record<string, StoredProSubscription> = {};
    for (const [uid, sub] of proSubscriptions.entries()) {
      subsObj[uid] = sub;
    }
    const payload = JSON.stringify({
      subs: subsObj,
      refs: Array.from(redeemedProRefs).slice(-2000),
    });
    const tmpPath = `${PRO_SUBSCRIPTIONS_FILE}.tmp`;
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, PRO_SUBSCRIPTIONS_FILE);
  } catch {
    // Non-fatal persistence warning
  }
}

loadProSubscriptions();

function isOwnerLiveBypass(email: string | undefined, emailVerified: boolean): boolean {
  return Boolean(emailVerified && (email || '').trim().toLowerCase() === OWNER_LIVE_EMAIL);
}

function getProEntitlement(uid: string, email: string | undefined, emailVerified: boolean) {
  const isOwner = isOwnerLiveBypass(email, emailVerified);
  if (isOwner) {
    return {
      isPro: true,
      isOwner: true,
      plan: 'owner' as ProPlanId,
      expiresAtMs: null as number | null,
      paystackRef: '',
      features: {
        verifiedBadge: true,
        instantLive: true,
        multiLayoutLive: true,
        brandedQrCard: true,
        unlimitedGroupsAndPolls: true,
        highTransferLimit: true,
        adFreeFeed: true,
      },
      limits: {
        dailyBankTransferNgn: 1_000_000,
        maxGroupMembers: 10_000,
        maxGroupsCreated: 10_000,
      },
    };
  }
  const sub = proSubscriptions.get(uid);
  const active = Boolean(sub && sub.expiresAtMs > Date.now());
  return {
    isPro: active,
    isOwner: false,
    plan: (active && sub ? sub.plan : 'free') as ProPlanId,
    expiresAtMs: active && sub ? sub.expiresAtMs : null,
    paystackRef: active && sub ? sub.paystackRef : '',
    features: {
      verifiedBadge: active,
      instantLive: active,
      multiLayoutLive: active,
      brandedQrCard: active,
      unlimitedGroupsAndPolls: active,
      highTransferLimit: active,
      adFreeFeed: active,
    },
    limits: {
      dailyBankTransferNgn: active ? 1_000_000 : 100_000,
      maxGroupMembers: 10_000,
      maxGroupsCreated: 10_000,
    },
  };
}

// --- Advertising & Monetization Engine (Server-Verified & Owner-Controlled) ---
const MONETIZATION_FILE = path.join(UPLOAD_DIR, '.jn-monetization.json');

type AdPackageId = 'starter' | 'growth' | 'business';
type AdStatus = 'active' | 'paused' | 'pending_review' | 'pending_payment' | 'ended';
type AdCtaLabel = 'Learn More' | 'Shop Now' | 'Message Us' | 'Visit Profile' | 'Upgrade to Pro' | 'Start an Ad';

interface AdPackageItem {
  id: AdPackageId;
  name: string;
  priceNgn: number;
  durationDays: number;
  maxImpressions: number;
  description: string;
  badge: string;
}

const AD_PACKAGES: AdPackageItem[] = [
  {
    id: 'starter',
    name: 'Starter Boost',
    priceNgn: 1500,
    durationDays: 3,
    maxImpressions: 2500,
    description: 'Boost a post or offer into the main feed for 3 days.',
    badge: 'Quick Boost',
  },
  {
    id: 'growth',
    name: 'Growth Campaign',
    priceNgn: 5000,
    durationDays: 7,
    maxImpressions: 10000,
    description: 'Weekly sponsored reach across For You and Trending feeds.',
    badge: 'Most Popular',
  },
  {
    id: 'business',
    name: 'Business Spotlight',
    priceNgn: 15000,
    durationDays: 30,
    maxImpressions: 40000,
    description: '30-day priority placement for shops, creators, and brands.',
    badge: 'Best Reach',
  },
];

interface AdCampaign {
  id: string;
  ownerUid: string;
  sponsorName: string;
  sponsorHandle: string;
  sponsorAvatar: string;
  headline: string;
  body: string;
  imageUrl: string;
  ctaLabel: AdCtaLabel;
  targetUrl: string;
  packageId: AdPackageId | 'house';
  sourcePostId?: string;
  amountPaidNgn: number;
  paystackRef: string;
  maxImpressions: number;
  impressions: number;
  clicks: number;
  status: AdStatus;
  isHouseAd: boolean;
  createdAtMs: number;
  expiresAtMs: number;
}

interface PendingAdDraft {
  reference: string;
  ownerUid: string;
  packageId: AdPackageId;
  sponsorName: string;
  sponsorHandle: string;
  sponsorAvatar: string;
  headline: string;
  body: string;
  imageUrl: string;
  ctaLabel: AdCtaLabel;
  targetUrl: string;
  sourcePostId?: string;
  amountNgn: number;
  createdAtMs: number;
}

interface MonetizationSettings {
  adsEnabled: boolean;
  adsFrequency: number;
  adsenseClientId: string;
  adsenseSlotId: string;
  allowSelfServeAds: boolean;
}

const DEFAULT_MONETIZATION_SETTINGS: MonetizationSettings = {
  adsEnabled: true,
  adsFrequency: 3,
  adsenseClientId: '',
  adsenseSlotId: '',
  allowSelfServeAds: true,
};

let monetizationSettings: MonetizationSettings = { ...DEFAULT_MONETIZATION_SETTINGS };
const adCampaigns = new Map<string, AdCampaign>();
const pendingAdDrafts = new Map<string, PendingAdDraft>();
const redeemedAdRefs = new Set<string>();
const inFlightAdRefs = new Set<string>();
const adImpressionDedupe = new Map<string, number>();

const ALLOWED_AD_CTAS = new Set<AdCtaLabel>([
  'Learn More',
  'Shop Now',
  'Message Us',
  'Visit Profile',
  'Upgrade to Pro',
  'Start an Ad',
]);

function isSafeAdTargetUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > 500) return false;
  if (/^app:(pro|ads|friends|wallet|live|pages|reels|messages|feed)$/.test(value)) return true;
  if (/^app:profile:[a-zA-Z0-9_-]{2,128}$/.test(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeAdImageUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (value.length > 1000) return false;
  if (/^\/src\/assets\/images\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(value)) return true;
  if (/^\/api\/media\/[a-zA-Z0-9_.-]+$/.test(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidAdsenseClientId(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed === '' || /^ca-pub-\d{10,20}$/.test(trimmed);
}

function isValidAdsenseSlotId(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed === '' || /^\d{6,16}$/.test(trimmed);
}

function cleanAdText(raw: unknown, maxLen: number): string {
  return String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function seedDefaultHouseAds() {
  const now = Date.now();
  const oneYear = 365 * 86_400_000;
  const housePro: AdCampaign = {
    id: 'house_jn_pro',
    ownerUid: 'house',
    sponsorName: 'JN CONNECT Pro',
    sponsorHandle: 'jnconnect',
    sponsorAvatar: '/icon.svg',
    headline: 'Go Ad-Free & Unlock Verified Pro Features',
    body: 'Remove sponsored posts, go Live instantly without waiting, display a Verified Pro badge, and unlock ₦1,000,000 daily bank transfer limits.',
    imageUrl: '/src/assets/images/ad_business_spotlight_1797938461336.jpg',
    ctaLabel: 'Upgrade to Pro',
    targetUrl: 'app:pro',
    packageId: 'house',
    amountPaidNgn: 0,
    paystackRef: '',
    maxImpressions: 1_000_000,
    impressions: 0,
    clicks: 0,
    status: 'active',
    isHouseAd: true,
    createdAtMs: now,
    expiresAtMs: now + oneYear,
  };
  const houseAdvertise: AdCampaign = {
    id: 'house_advertise_here',
    ownerUid: 'house',
    sponsorName: 'JN CONNECT Ads',
    sponsorHandle: 'jnads',
    sponsorAvatar: '/icon.svg',
    headline: 'Advertise Your Business or Boost a Post Today',
    body: 'Reach real people in Lagos, Abuja, and beyond right inside the feed. Launch a sponsored campaign starting from ₦1,500.',
    imageUrl: '/src/assets/images/feed_rooftop_night_1797938458937.jpg',
    ctaLabel: 'Start an Ad',
    targetUrl: 'app:ads',
    packageId: 'house',
    amountPaidNgn: 0,
    paystackRef: '',
    maxImpressions: 1_000_000,
    impressions: 0,
    clicks: 0,
    status: 'active',
    isHouseAd: true,
    createdAtMs: now - 1000,
    expiresAtMs: now + oneYear,
  };
  adCampaigns.set(housePro.id, housePro);
  adCampaigns.set(houseAdvertise.id, houseAdvertise);
}

function loadMonetizationStore() {
  try {
    if (!fs.existsSync(MONETIZATION_FILE)) {
      seedDefaultHouseAds();
      saveMonetizationStore();
      return;
    }
    const raw = fs.readFileSync(MONETIZATION_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      settings?: Partial<MonetizationSettings>;
      campaigns?: AdCampaign[];
      pending?: PendingAdDraft[];
      redeemedRefs?: string[];
      initialized?: boolean;
    };
    if (parsed.settings && typeof parsed.settings === 'object') {
      const freq = Number(parsed.settings.adsFrequency);
      const clientId = String(parsed.settings.adsenseClientId || '');
      const slotId = String(parsed.settings.adsenseSlotId || '');
      monetizationSettings = {
        adsEnabled: parsed.settings.adsEnabled !== false,
        adsFrequency: Number.isFinite(freq) ? Math.min(8, Math.max(2, Math.round(freq))) : 3,
        adsenseClientId: isValidAdsenseClientId(clientId) ? clientId : '',
        adsenseSlotId: isValidAdsenseSlotId(slotId) ? slotId : '',
        allowSelfServeAds: parsed.settings.allowSelfServeAds !== false,
      };
    }
    if (Array.isArray(parsed.campaigns)) {
      for (const c of parsed.campaigns) {
        if (c && typeof c.id === 'string' && typeof c.headline === 'string') {
          adCampaigns.set(c.id, c);
        }
      }
    }
    if (Array.isArray(parsed.pending)) {
      for (const d of parsed.pending) {
        if (d && typeof d.reference === 'string' && typeof d.ownerUid === 'string') {
          pendingAdDrafts.set(d.reference, d);
        }
      }
    }
    if (Array.isArray(parsed.redeemedRefs)) {
      for (const r of parsed.redeemedRefs) {
        if (typeof r === 'string' && r.length >= 6) redeemedAdRefs.add(r);
      }
    }
    if (!parsed.initialized && adCampaigns.size === 0) {
      seedDefaultHouseAds();
      saveMonetizationStore();
    }
  } catch {
    if (adCampaigns.size === 0) seedDefaultHouseAds();
  }
}

function saveMonetizationStore() {
  try {
    const payload = JSON.stringify({
      initialized: true,
      settings: monetizationSettings,
      campaigns: Array.from(adCampaigns.values()).slice(-500),
      pending: Array.from(pendingAdDrafts.values()).slice(-200),
      redeemedRefs: Array.from(redeemedAdRefs).slice(-2000),
    });
    const tmpPath = `${MONETIZATION_FILE}.tmp`;
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, MONETIZATION_FILE);
  } catch {
    // Non-fatal persistence warning
  }
}

loadMonetizationStore();

// --- Live Coins, Recharge & Virtual Gifts Engine (Server-Verified & Atomic) ---
const LIVE_GIFTS_FILE = path.join(UPLOAD_DIR, '.jn-live-gifts.json');
const LIVE_COIN_VALUE_NGN = 10;
const CREATOR_GIFT_SHARE_RATE = 0.8; // 80% creator, 20% platform fee

interface LiveGiftCatalogItem {
  id: string;
  name: string;
  emoji: string;
  coins: number;
  priceNgn: number;
  tier: 'classic' | 'premium' | 'luxury';
  accent: string;
}

interface CoinRechargePack {
  id: string;
  coins: number;
  bonusCoins: number;
  totalCoins: number;
  priceNgn: number;
  badge: string;
}

const LIVE_GIFTS_CATALOG: LiveGiftCatalogItem[] = [
  { id: 'rose', name: 'Rose', emoji: '🌹', coins: 5, priceNgn: 50, tier: 'classic', accent: 'rose' },
  { id: 'coffee', name: 'Coffee', emoji: '☕', coins: 10, priceNgn: 100, tier: 'classic', accent: 'amber' },
  { id: 'fire', name: 'Fire', emoji: '🔥', coins: 25, priceNgn: 250, tier: 'classic', accent: 'orange' },
  { id: 'applause', name: 'Applause', emoji: '👏', coins: 50, priceNgn: 500, tier: 'classic', accent: 'emerald' },
  { id: 'diamond', name: 'Diamond', emoji: '💎', coins: 100, priceNgn: 1000, tier: 'premium', accent: 'sky' },
  { id: 'sports_car', name: 'Sports Car', emoji: '🏎️', coins: 250, priceNgn: 2500, tier: 'premium', accent: 'indigo' },
  { id: 'crown', name: 'Royal Crown', emoji: '👑', coins: 500, priceNgn: 5000, tier: 'luxury', accent: 'amber' },
  { id: 'rocket', name: 'Rocket', emoji: '🚀', coins: 1000, priceNgn: 10000, tier: 'luxury', accent: 'rose' },
];

const COIN_RECHARGE_PACKS: CoinRechargePack[] = [
  { id: 'pack_50', coins: 50, bonusCoins: 0, totalCoins: 50, priceNgn: 500, badge: '' },
  { id: 'pack_100', coins: 100, bonusCoins: 0, totalCoins: 100, priceNgn: 1000, badge: 'Starter' },
  { id: 'pack_250', coins: 250, bonusCoins: 0, totalCoins: 250, priceNgn: 2500, badge: 'Popular' },
  { id: 'pack_500', coins: 500, bonusCoins: 0, totalCoins: 500, priceNgn: 5000, badge: 'Best Value' },
  { id: 'pack_1000', coins: 1000, bonusCoins: 0, totalCoins: 1000, priceNgn: 10000, badge: 'Creator Pack' },
  { id: 'pack_2500', coins: 2500, bonusCoins: 0, totalCoins: 2500, priceNgn: 25000, badge: 'VIP' },
];

interface LiveCoinWalletRecord {
  uid: string;
  coins: number;
  earnedCoins: number;
  earnedNgn: number;
  totalSentCoins: number;
  totalRechargedCoins: number;
  totalRechargedNgn: number;
  updatedAtMs: number;
}

interface PendingCoinOrder {
  reference: string;
  uid: string;
  packId: string;
  coins: number;
  amountNgn: number;
  createdAtMs: number;
}

interface CoinRechargeRecord {
  id: string;
  uid: string;
  packId: string;
  coins: number;
  amountNgn: number;
  reference: string;
  createdAtMs: number;
}

interface LiveGiftEventRecord {
  id: string;
  streamId: string;
  hostUid: string;
  hostName: string;
  senderUid: string;
  senderName: string;
  senderHandle: string;
  senderAvatar: string;
  giftId: string;
  giftName: string;
  giftEmoji: string;
  giftTier: 'classic' | 'premium' | 'luxury';
  quantity: number;
  coinsTotal: number;
  grossNgn: number;
  creatorNgn: number;
  platformFeeNgn: number;
  createdAtMs: number;
}

const MIN_GIFT_PAYOUT_NGN = 500;

interface LiveGiftPayoutRecord {
  id: string;
  uid: string;
  kind: 'bank_transfer' | 'coin_swap';
  amountNgn: number;
  coinsDebited: number;
  coinsCredited: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  status: 'completed' | 'pending' | 'failed';
  error: string;
  createdAtMs: number;
}

const SAFE_LIVE_ID = /^[a-zA-Z0-9_-]{3,128}$/;

const liveCoinWallets = new Map<string, LiveCoinWalletRecord>();
const pendingCoinOrders = new Map<string, PendingCoinOrder>();
const redeemedCoinRefs = new Set<string>();
const inFlightCoinRefs = new Set<string>();
const inFlightGiftPayoutUids = new Set<string>();
const liveCoinRecharges: CoinRechargeRecord[] = [];
const liveGiftEvents: LiveGiftEventRecord[] = [];
const liveGiftPayouts: LiveGiftPayoutRecord[] = [];

let broadcastLiveGiftToRoom: (streamId: string, payload: Record<string, unknown>) => void = () => {};

function getOrCreateCoinWallet(uid: string): LiveCoinWalletRecord {
  let wallet = liveCoinWallets.get(uid);
  if (!wallet) {
    wallet = {
      uid,
      coins: 0,
      earnedCoins: 0,
      earnedNgn: 0,
      totalSentCoins: 0,
      totalRechargedCoins: 0,
      totalRechargedNgn: 0,
      updatedAtMs: Date.now(),
    };
    liveCoinWallets.set(uid, wallet);
  }
  return wallet;
}

function loadLiveGiftsStore() {
  try {
    if (!fs.existsSync(LIVE_GIFTS_FILE)) return;
    const raw = fs.readFileSync(LIVE_GIFTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      wallets?: LiveCoinWalletRecord[];
      pendingOrders?: PendingCoinOrder[];
      redeemedRefs?: string[];
      recharges?: CoinRechargeRecord[];
      gifts?: LiveGiftEventRecord[];
      payouts?: LiveGiftPayoutRecord[];
    };
    if (Array.isArray(parsed.wallets)) {
      for (const w of parsed.wallets) {
        if (w && typeof w.uid === 'string' && Number.isFinite(w.coins)) {
          liveCoinWallets.set(w.uid, {
            uid: w.uid,
            coins: Math.max(0, Math.floor(Number(w.coins) || 0)),
            earnedCoins: Math.max(0, Math.floor(Number(w.earnedCoins) || 0)),
            earnedNgn: Math.max(0, Number(w.earnedNgn) || 0),
            totalSentCoins: Math.max(0, Math.floor(Number(w.totalSentCoins) || 0)),
            totalRechargedCoins: Math.max(0, Math.floor(Number(w.totalRechargedCoins) || 0)),
            totalRechargedNgn: Math.max(0, Number(w.totalRechargedNgn) || 0),
            updatedAtMs: Number(w.updatedAtMs) || Date.now(),
          });
        }
      }
    }
    if (Array.isArray(parsed.pendingOrders)) {
      for (const o of parsed.pendingOrders) {
        if (o && typeof o.reference === 'string' && typeof o.uid === 'string') {
          pendingCoinOrders.set(o.reference, o);
        }
      }
    }
    if (Array.isArray(parsed.redeemedRefs)) {
      for (const r of parsed.redeemedRefs) {
        if (typeof r === 'string' && r.length >= 6) redeemedCoinRefs.add(r);
      }
    }
    if (Array.isArray(parsed.recharges)) {
      liveCoinRecharges.push(...parsed.recharges.filter((r) => r && typeof r.uid === 'string').slice(-2000));
    }
    if (Array.isArray(parsed.gifts)) {
      liveGiftEvents.push(...parsed.gifts.filter((g) => g && typeof g.streamId === 'string').slice(-5000));
    }
    if (Array.isArray(parsed.payouts)) {
      liveGiftPayouts.push(...parsed.payouts.filter((p) => p && typeof p.uid === 'string').slice(-2000));
    }
  } catch {
    // Non-fatal store load warning
  }
}

function saveLiveGiftsStore() {
  try {
    const payload = JSON.stringify({
      wallets: Array.from(liveCoinWallets.values()).slice(-5000),
      pendingOrders: Array.from(pendingCoinOrders.values()).slice(-1000),
      redeemedRefs: Array.from(redeemedCoinRefs).slice(-5000),
      recharges: liveCoinRecharges.slice(-2000),
      gifts: liveGiftEvents.slice(-5000),
      payouts: liveGiftPayouts.slice(-2000),
    });
    const tmpPath = `${LIVE_GIFTS_FILE}.tmp`;
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, LIVE_GIFTS_FILE);
  } catch {
    // Non-fatal persistence warning
  }
}

function summarizeStreamGifts(streamId: string) {
  const matches = liveGiftEvents.filter((g) => g.streamId === streamId);
  let totalCoins = 0;
  let totalNgn = 0;
  const senderTotals = new Map<
    string,
    { uid: string; name: string; handle: string; avatar: string; coins: number; giftsCount: number }
  >();
  for (const g of matches) {
    totalCoins += g.coinsTotal;
    totalNgn += g.grossNgn;
    const prev = senderTotals.get(g.senderUid);
    if (prev) {
      prev.coins += g.coinsTotal;
      prev.giftsCount += g.quantity;
    } else {
      senderTotals.set(g.senderUid, {
        uid: g.senderUid,
        name: g.senderName,
        handle: g.senderHandle,
        avatar: g.senderAvatar,
        coins: g.coinsTotal,
        giftsCount: g.quantity,
      });
    }
  }
  const topGifters = Array.from(senderTotals.values())
    .sort((a, b) => b.coins - a.coins)
    .slice(0, 10);
  const recentGifts = matches.slice(-15).reverse();
  return { totalCoins, totalNgn, giftsCount: matches.length, topGifters, recentGifts };
}

function computeLiveGiftLeaderboard(range: 'week' | 'all') {
  const cutoffMs = range === 'week' ? Date.now() - 7 * 24 * 60 * 60 * 1000 : 0;
  const filtered = cutoffMs > 0 ? liveGiftEvents.filter((g) => g.createdAtMs >= cutoffMs) : liveGiftEvents;
  const creatorMap = new Map<
    string,
    { uid: string; name: string; handle: string; avatar: string; coins: number; amountNgn: number; giftsCount: number }
  >();
  const gifterMap = new Map<
    string,
    { uid: string; name: string; handle: string; avatar: string; coins: number; amountNgn: number; giftsCount: number }
  >();
  for (const g of filtered) {
    const prevCreator = creatorMap.get(g.hostUid);
    if (prevCreator) {
      prevCreator.coins += g.coinsTotal;
      prevCreator.amountNgn = Number((prevCreator.amountNgn + g.creatorNgn).toFixed(2));
      prevCreator.giftsCount += g.quantity;
    } else {
      creatorMap.set(g.hostUid, {
        uid: g.hostUid,
        name: g.hostName,
        handle: '',
        avatar: '',
        coins: g.coinsTotal,
        amountNgn: Number(g.creatorNgn.toFixed(2)),
        giftsCount: g.quantity,
      });
    }
    const prevGifter = gifterMap.get(g.senderUid);
    if (prevGifter) {
      prevGifter.coins += g.coinsTotal;
      prevGifter.amountNgn = Number((prevGifter.amountNgn + g.grossNgn).toFixed(2));
      prevGifter.giftsCount += g.quantity;
    } else {
      gifterMap.set(g.senderUid, {
        uid: g.senderUid,
        name: g.senderName,
        handle: g.senderHandle,
        avatar: g.senderAvatar,
        coins: g.coinsTotal,
        amountNgn: Number(g.grossNgn.toFixed(2)),
        giftsCount: g.quantity,
      });
    }
  }
  return {
    range,
    topCreators: Array.from(creatorMap.values())
      .sort((a, b) => b.coins - a.coins)
      .slice(0, 15),
    topGifters: Array.from(gifterMap.values())
      .sort((a, b) => b.coins - a.coins)
      .slice(0, 15),
  };
}

loadLiveGiftsStore();

function toPublicAdCampaign(c: AdCampaign) {
  return {
    id: c.id,
    sponsorName: c.sponsorName,
    sponsorHandle: c.sponsorHandle,
    sponsorAvatar: c.sponsorAvatar,
    headline: c.headline,
    body: c.body,
    imageUrl: c.imageUrl,
    ctaLabel: c.ctaLabel,
    targetUrl: c.targetUrl,
    isHouseAd: c.isHouseAd,
    sourcePostId: c.sourcePostId || '',
  };
}

function getActiveDailyTransferTotal(uid: string): number {
  const today = new Date().toISOString().slice(0, 10);
  const entry = dailyTransferTracker.get(uid);
  if (!entry || entry.day !== today) return 0;
  return entry.total;
}

function recordDailyTransferTotal(uid: string, amount: number) {
  const today = new Date().toISOString().slice(0, 10);
  const current = getActiveDailyTransferTotal(uid);
  dailyTransferTracker.set(uid, { day: today, total: Number((current + amount).toFixed(2)) });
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
  ownerBypass = false,
  proBypass = false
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
    proBypass,
    eligible: ownerBypass || proBypass || eligibleByFollowers || eligibleByAge,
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

interface ChatMediaCatalogEntry {
  id: string;
  kind: 'sticker' | 'gif';
  label: string;
  category: string;
  tags: string[];
  emoji: string;
}

const CHAT_STICKER_PACK: ChatMediaCatalogEntry[] = [
  { id: 'love_heart', kind: 'sticker', label: 'Pure Love', category: 'Emotions', tags: ['love', 'heart', 'romance', 'like'], emoji: '❤️' },
  { id: 'fire_hype', kind: 'sticker', label: 'So Lit!', category: 'Reactions', tags: ['fire', 'lit', 'hot', 'hype'], emoji: '🔥' },
  { id: 'laugh_tears', kind: 'sticker', label: 'Haha LOL', category: 'Emotions', tags: ['laugh', 'haha', 'lol', 'funny'], emoji: '😂' },
  { id: 'clap_cheers', kind: 'sticker', label: 'Big Cheers', category: 'Celebrate', tags: ['clap', 'cheers', 'congrats', 'party'], emoji: '👏' },
  { id: 'crown_vip', kind: 'sticker', label: 'Royal VIP', category: 'Status', tags: ['crown', 'king', 'queen', 'vip', 'boss'], emoji: '👑' },
  { id: 'money_naira', kind: 'sticker', label: 'Naira Alert', category: 'Money', tags: ['money', 'naira', 'cash', 'alert', 'wallet'], emoji: '💵' },
  { id: 'thumbs_up', kind: 'sticker', label: 'Approved!', category: 'Reactions', tags: ['ok', 'yes', 'good', 'thumbs', 'like'], emoji: '👍' },
  { id: 'rocket_boost', kind: 'sticker', label: 'To The Moon', category: 'Hype', tags: ['rocket', 'boost', 'fast', 'launch'], emoji: '🚀' },
  { id: 'star_struck', kind: 'sticker', label: 'Superstar', category: 'Celebrate', tags: ['star', 'wow', 'shine', 'amazing'], emoji: '🤩' },
  { id: 'peace_vibe', kind: 'sticker', label: 'Chill Vibe', category: 'Mood', tags: ['peace', 'chill', 'cool', 'vibe'], emoji: '✌️' },
  { id: 'coffee_morning', kind: 'sticker', label: 'Good Morning', category: 'Greetings', tags: ['morning', 'coffee', 'hello', 'gm'], emoji: '☕' },
  { id: 'trophy_win', kind: 'sticker', label: 'Champion', category: 'Celebrate', tags: ['win', 'trophy', 'gg', 'winner'], emoji: '🏆' },
];

const CHAT_GIF_PACK: ChatMediaCatalogEntry[] = [
  { id: 'confetti_party', kind: 'gif', label: 'Party Confetti', category: 'Celebrate', tags: ['party', 'confetti', 'congrats', 'happy', 'birthday'], emoji: '🎉' },
  { id: 'heartbeat_love', kind: 'gif', label: 'Beating Heart', category: 'Love', tags: ['love', 'heart', 'miss', 'kiss', 'romance'], emoji: '💓' },
  { id: 'flame_fire', kind: 'gif', label: 'Blazing Fire', category: 'Hype', tags: ['fire', 'lit', 'hot', 'hype', 'wow'], emoji: '🔥' },
  { id: 'dancing_wave', kind: 'gif', label: 'Music Groove', category: 'Vibe', tags: ['music', 'dance', 'vibe', 'afrobeat', 'party'], emoji: '🎶' },
  { id: 'lol_bounce', kind: 'gif', label: 'LOL Laugh', category: 'Funny', tags: ['lol', 'funny', 'haha', 'joke', 'laugh'], emoji: '🤣' },
  { id: 'money_rain', kind: 'gif', label: 'Naira Rain', category: 'Money', tags: ['money', 'cash', 'naira', 'pay', 'rich'], emoji: '💸' },
  { id: 'clap_ovation', kind: 'gif', label: 'Standing Ovation', category: 'Celebrate', tags: ['clap', 'bravo', 'well done', 'cheers'], emoji: '👏' },
  { id: 'mind_blown', kind: 'gif', label: 'Mind Blown', category: 'Reactions', tags: ['wow', 'shocked', 'amazing', 'crazy'], emoji: '🤯' },
  { id: 'good_morning', kind: 'gif', label: 'Sunny Hello', category: 'Greetings', tags: ['morning', 'hello', 'hi', 'hey', 'sun'], emoji: '☀️' },
  { id: 'gg_victory', kind: 'gif', label: 'Victory Crown', category: 'Celebrate', tags: ['win', 'gg', 'champion', 'crown', 'boss'], emoji: '🏆' },
];

const generatedChatAssetCache = new Map<string, { mimeType: string; data: Buffer }>();

const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32Bytes(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width: number, height: number, rgba: Buffer): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dstStart = y * (stride + 1);
    raw[dstStart] = 0;
    rgba.copy(raw, dstStart + 1, y * stride, y * stride + stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixelRgba(buf: Buffer, width: number, height: number, x: number, y: number, r: number, g: number, b: number, a: number) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(255, Math.max(0, a)) / 255;
  const inv = 1 - alpha;
  const curA = buf[idx + 3] / 255;
  const outA = alpha + curA * inv;
  if (outA <= 0) return;
  buf[idx] = Math.round((r * alpha + buf[idx] * curA * inv) / outA);
  buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * curA * inv) / outA);
  buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * curA * inv) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function drawDisc(buf: Buffer, w: number, h: number, cx: number, cy: number, radius: number, r: number, g: number, b: number, a = 255) {
  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(w - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(h - 1, Math.ceil(cy + radius + 1));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius + 0.75) {
        const aa = dist <= radius - 0.5 ? 1 : Math.max(0, (radius + 0.75 - dist) / 1.25);
        blendPixelRgba(buf, w, h, x, y, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function drawRingRgba(buf: Buffer, w: number, h: number, cx: number, cy: number, radius: number, thickness: number, r: number, g: number, b: number, a = 255) {
  const minX = Math.max(0, Math.floor(cx - radius - thickness - 1));
  const maxX = Math.min(w - 1, Math.ceil(cx + radius + thickness + 1));
  const minY = Math.max(0, Math.floor(cy - radius - thickness - 1));
  const maxY = Math.min(h - 1, Math.ceil(cy + radius + thickness + 1));
  const half = thickness / 2;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dist = Math.abs(Math.hypot(x - cx, y - cy) - radius);
      if (dist <= half + 0.8) {
        const aa = dist <= half - 0.3 ? 1 : Math.max(0, (half + 0.8 - dist) / 1.1);
        blendPixelRgba(buf, w, h, x, y, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function drawSegment(buf: Buffer, w: number, h: number, x0: number, y0: number, x1: number, y1: number, thickness: number, r: number, g: number, b: number, a = 255) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
  const rad = thickness / 2;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    drawDisc(buf, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, r, g, b, a);
  }
}

function drawStar(buf: Buffer, w: number, h: number, cx: number, cy: number, outerR: number, innerR: number, r: number, g: number, b: number, a = 255) {
  const minX = Math.max(0, Math.floor(cx - outerR - 1));
  const maxX = Math.min(w - 1, Math.ceil(cx + outerR + 1));
  const minY = Math.max(0, Math.floor(cy - outerR - 1));
  const maxY = Math.min(h - 1, Math.ceil(cy + outerR + 1));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const diamond = dx / outerR + dy / outerR;
      const cross = Math.min(dx, dy) / innerR + Math.max(dx, dy) / outerR;
      if (cross <= 1.05 || diamond <= 0.65) {
        blendPixelRgba(buf, w, h, x, y, r, g, b, a);
      }
    }
  }
}

function drawHeart(buf: Buffer, w: number, h: number, cx: number, cy: number, scale: number, r: number, g: number, b: number, a = 255) {
  const minX = Math.max(0, Math.floor(cx - scale * 1.4));
  const maxX = Math.min(w - 1, Math.ceil(cx + scale * 1.4));
  const minY = Math.max(0, Math.floor(cy - scale * 1.3));
  const maxY = Math.min(h - 1, Math.ceil(cy + scale * 1.3));
  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      const x = (px - cx) / scale;
      const y = -(py - cy) / scale + 0.12;
      const v = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
      if (v <= 0.04) {
        const edge = v <= -0.02 ? 1 : Math.max(0, (0.04 - v) / 0.06);
        blendPixelRgba(buf, w, h, px, py, r, g, b, Math.round(a * edge));
      }
    }
  }
}

function renderStickerPng(id: string): Buffer {
  const w = 160;
  const h = 160;
  const buf = Buffer.alloc(w * h * 4);
  const bgThemes: Record<string, [[number, number, number], [number, number, number]]> = {
    love_heart: [[255, 228, 236], [244, 63, 94]],
    fire_hype: [[255, 237, 213], [249, 115, 22]],
    laugh_tears: [[254, 249, 195], [234, 179, 8]],
    clap_cheers: [[209, 250, 229], [16, 185, 129]],
    crown_vip: [[30, 41, 59], [15, 23, 42]],
    money_naira: [[6, 78, 59], [5, 150, 105]],
    thumbs_up: [[224, 242, 254], [2, 132, 199]],
    rocket_boost: [[30, 27, 75], [99, 102, 241]],
    star_struck: [[254, 243, 199], [245, 158, 11]],
    peace_vibe: [[237, 233, 254], [124, 58, 237]],
    coffee_morning: [[255, 247, 237], [194, 65, 12]],
    trophy_win: [[254, 249, 195], [202, 138, 4]],
  };
  const [c1, c2] = bgThemes[id] || [[209, 250, 229], [16, 185, 129]];

  // Crisp sticker circular badge with gradient & white sticker border
  drawDisc(buf, w, h, 80, 80, 74, 255, 255, 255, 245);
  for (let y = 8; y < h - 8; y += 1) {
    for (let x = 8; x < w - 8; x += 1) {
      const d = Math.hypot(x - 80, y - 80);
      if (d <= 68) {
        const t = y / h;
        const rr = Math.round(c1[0] * (1 - t) + c2[0] * t);
        const gg = Math.round(c1[1] * (1 - t) + c2[1] * t);
        const bb = Math.round(c1[2] * (1 - t) + c2[2] * t);
        const aa = d <= 66.8 ? 255 : Math.round(((68 - d) / 1.2) * 255);
        blendPixelRgba(buf, w, h, x, y, rr, gg, bb, aa);
      }
    }
  }
  // Gloss highlight arc at top
  drawDisc(buf, w, h, 62, 42, 26, 255, 255, 255, 36);

  if (id === 'love_heart') {
    drawHeart(buf, w, h, 80, 84, 34, 225, 29, 72, 255);
    drawHeart(buf, w, h, 80, 81, 29, 251, 113, 133, 255);
    drawDisc(buf, w, h, 66, 70, 6, 255, 255, 255, 180);
    drawStar(buf, w, h, 118, 44, 11, 3, 255, 255, 255, 240);
  } else if (id === 'fire_hype') {
    drawDisc(buf, w, h, 80, 96, 34, 234, 88, 12, 255);
    drawSegment(buf, w, h, 80, 40, 62, 92, 24, 249, 115, 22, 255);
    drawSegment(buf, w, h, 80, 40, 98, 92, 24, 249, 115, 22, 255);
    drawDisc(buf, w, h, 80, 98, 21, 250, 204, 21, 255);
    drawSegment(buf, w, h, 80, 62, 80, 96, 18, 254, 240, 138, 255);
    drawStar(buf, w, h, 46, 52, 9, 2.5, 254, 240, 138, 230);
    drawStar(buf, w, h, 116, 48, 8, 2.2, 255, 255, 255, 230);
  } else if (id === 'laugh_tears') {
    drawDisc(buf, w, h, 80, 80, 42, 250, 204, 21, 255);
    drawRingRgba(buf, w, h, 80, 80, 42, 3, 202, 138, 4, 255);
    drawSegment(buf, w, h, 56, 68, 68, 63, 4.5, 120, 53, 15, 255);
    drawSegment(buf, w, h, 104, 68, 92, 63, 4.5, 120, 53, 15, 255);
    drawDisc(buf, w, h, 80, 92, 20, 127, 29, 29, 255);
    drawDisc(buf, w, h, 80, 76, 22, 250, 204, 21, 255);
    drawDisc(buf, w, h, 45, 86, 8, 56, 189, 248, 255);
    drawDisc(buf, w, h, 115, 86, 8, 56, 189, 248, 255);
  } else if (id === 'clap_cheers') {
    drawRingRgba(buf, w, h, 80, 80, 48, 4, 255, 255, 255, 180);
    for (let i = 0; i < 8; i += 1) {
      const ang = (i * Math.PI) / 4;
      drawSegment(buf, w, h, 80 + Math.cos(ang) * 32, 80 + Math.sin(ang) * 32, 80 + Math.cos(ang) * 46, 80 + Math.sin(ang) * 46, 4, 254, 240, 138, 240);
    }
    drawDisc(buf, w, h, 72, 86, 17, 251, 191, 36, 255);
    drawDisc(buf, w, h, 88, 82, 17, 245, 158, 11, 255);
    drawStar(buf, w, h, 80, 45, 11, 3, 255, 255, 255, 255);
  } else if (id === 'crown_vip') {
    drawSegment(buf, w, h, 42, 102, 118, 102, 12, 250, 204, 21, 255);
    drawSegment(buf, w, h, 42, 102, 46, 58, 10, 250, 204, 21, 255);
    drawSegment(buf, w, h, 46, 58, 66, 82, 10, 245, 158, 11, 255);
    drawSegment(buf, w, h, 66, 82, 80, 48, 11, 250, 204, 21, 255);
    drawSegment(buf, w, h, 80, 48, 94, 82, 11, 245, 158, 11, 255);
    drawSegment(buf, w, h, 94, 82, 114, 58, 10, 250, 204, 21, 255);
    drawSegment(buf, w, h, 114, 58, 118, 102, 10, 250, 204, 21, 255);
    drawDisc(buf, w, h, 80, 48, 6, 16, 185, 129, 255);
    drawDisc(buf, w, h, 46, 58, 5, 244, 63, 94, 255);
    drawDisc(buf, w, h, 114, 58, 5, 56, 189, 248, 255);
  } else if (id === 'money_naira') {
    drawDisc(buf, w, h, 80, 80, 42, 250, 204, 21, 255);
    drawRingRgba(buf, w, h, 80, 80, 35, 3, 254, 249, 195, 230);
    // Bold Naira symbol (₦)
    drawSegment(buf, w, h, 64, 56, 64, 104, 7, 6, 78, 59, 255);
    drawSegment(buf, w, h, 96, 56, 96, 104, 7, 6, 78, 59, 255);
    drawSegment(buf, w, h, 64, 58, 96, 102, 7, 6, 78, 59, 255);
    drawSegment(buf, w, h, 54, 73, 106, 73, 5, 6, 78, 59, 255);
    drawSegment(buf, w, h, 54, 87, 106, 87, 5, 6, 78, 59, 255);
    drawStar(buf, w, h, 118, 44, 10, 2.5, 255, 255, 255, 240);
  } else if (id === 'thumbs_up') {
    drawSegment(buf, w, h, 48, 76, 48, 106, 18, 255, 255, 255, 240);
    drawDisc(buf, w, h, 84, 88, 24, 250, 204, 21, 255);
    drawSegment(buf, w, h, 82, 46, 80, 76, 15, 250, 204, 21, 255);
    drawStar(buf, w, h, 114, 48, 10, 2.8, 255, 255, 255, 240);
  } else if (id === 'rocket_boost') {
    drawSegment(buf, w, h, 80, 38, 80, 96, 26, 248, 250, 252, 255);
    drawDisc(buf, w, h, 80, 62, 9, 56, 189, 248, 255);
    drawSegment(buf, w, h, 64, 86, 52, 106, 10, 244, 63, 94, 255);
    drawSegment(buf, w, h, 96, 86, 108, 106, 10, 244, 63, 94, 255);
    drawSegment(buf, w, h, 80, 104, 80, 128, 14, 251, 146, 60, 255);
    drawDisc(buf, w, h, 80, 112, 7, 254, 240, 138, 255);
    drawStar(buf, w, h, 46, 46, 7, 2, 255, 255, 255, 220);
    drawStar(buf, w, h, 116, 60, 8, 2, 250, 204, 21, 220);
  } else if (id === 'star_struck') {
    drawStar(buf, w, h, 80, 80, 46, 17, 255, 255, 255, 250);
    drawStar(buf, w, h, 80, 80, 36, 13, 250, 204, 21, 255);
    drawStar(buf, w, h, 46, 48, 9, 2.5, 255, 255, 255, 230);
    drawStar(buf, w, h, 114, 110, 9, 2.5, 255, 255, 255, 230);
  } else if (id === 'peace_vibe') {
    drawRingRgba(buf, w, h, 80, 80, 36, 6, 255, 255, 255, 245);
    drawSegment(buf, w, h, 80, 44, 80, 116, 6, 255, 255, 255, 245);
    drawSegment(buf, w, h, 80, 82, 54, 106, 6, 255, 255, 255, 245);
    drawSegment(buf, w, h, 80, 82, 106, 106, 6, 255, 255, 255, 245);
    drawStar(buf, w, h, 44, 48, 8, 2.5, 167, 243, 208, 240);
  } else if (id === 'coffee_morning') {
    drawDisc(buf, w, h, 78, 94, 24, 255, 255, 255, 250);
    drawRingRgba(buf, w, h, 104, 92, 10, 5, 255, 255, 255, 250);
    drawSegment(buf, w, h, 64, 84, 92, 84, 14, 120, 53, 15, 255);
    drawSegment(buf, w, h, 66, 62, 68, 44, 4.5, 255, 255, 255, 210);
    drawSegment(buf, w, h, 80, 58, 82, 40, 4.5, 255, 255, 255, 210);
    drawSegment(buf, w, h, 94, 62, 96, 46, 4.5, 255, 255, 255, 210);
  } else {
    // trophy_win
    drawDisc(buf, w, h, 80, 68, 24, 255, 255, 255, 245);
    drawRingRgba(buf, w, h, 54, 68, 10, 4, 255, 255, 255, 240);
    drawRingRgba(buf, w, h, 106, 68, 10, 4, 255, 255, 255, 240);
    drawSegment(buf, w, h, 80, 88, 80, 108, 10, 255, 255, 255, 245);
    drawSegment(buf, w, h, 62, 112, 98, 112, 10, 16, 185, 129, 255);
    drawStar(buf, w, h, 80, 66, 11, 3.2, 245, 158, 11, 255);
  }

  return encodeRgbaToPng(w, h, buf);
}

// GIF89a animated encoder using fixed 64-color palette & safe 7-bit dictionary-reset LZW (no code-width boundary bugs)
function encodeFramesToAnimatedGif(width: number, height: number, palette64: Array<[number, number, number]>, framesIndexed: Uint8Array[], delayCs = 9): Buffer {
  const chunks: Buffer[] = [];
  chunks.push(Buffer.from('GIF89a', 'ascii'));

  // Logical Screen Descriptor (64 colors = 2^(5+1), packed = 0xF5 -> GCT flag=1, colorRes=7, sort=0, size=5)
  const lsd = Buffer.alloc(7);
  lsd.writeUInt16LE(width, 0);
  lsd.writeUInt16LE(height, 2);
  lsd[4] = 0xf5;
  lsd[5] = 0;
  lsd[6] = 0;
  chunks.push(lsd);

  // Global Color Table (64 * 3 = 192 bytes)
  const gct = Buffer.alloc(64 * 3);
  for (let i = 0; i < 64; i += 1) {
    const rgb = palette64[i] || [0, 0, 0];
    gct[i * 3] = rgb[0];
    gct[i * 3 + 1] = rgb[1];
    gct[i * 3 + 2] = rgb[2];
  }
  chunks.push(gct);

  // NETSCAPE2.0 looping Application Extension (loop forever = 0)
  chunks.push(
    Buffer.from([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00,
    ])
  );

  for (const pixels of framesIndexed) {
    // Graphic Control Extension
    const gce = Buffer.alloc(8);
    gce[0] = 0x21;
    gce[1] = 0xf9;
    gce[2] = 0x04;
    gce[3] = 0x04; // disposal 1 (do not dispose)
    gce.writeUInt16LE(delayCs, 4);
    gce[6] = 0;
    gce[7] = 0;
    chunks.push(gce);

    // Image Descriptor
    const desc = Buffer.alloc(10);
    desc[0] = 0x2c;
    desc.writeUInt16LE(0, 1);
    desc.writeUInt16LE(0, 3);
    desc.writeUInt16LE(width, 5);
    desc.writeUInt16LE(height, 7);
    desc[9] = 0;
    chunks.push(desc);

    // LZW Image Data (minCodeSize = 6 -> clear = 64, eoi = 65, fixed 7-bit stream resetting before 127)
    chunks.push(Buffer.from([6]));
    const outBytes: number[] = [];
    let bitAcc = 0;
    let bitCount = 0;
    const emit7 = (code: number) => {
      bitAcc |= (code & 0x7f) << bitCount;
      bitCount += 7;
      while (bitCount >= 8) {
        outBytes.push(bitAcc & 0xff);
        bitAcc >>>= 8;
        bitCount -= 8;
      }
    };

    const dict = new Map<number, number>();
    let nextCode = 66;
    emit7(64); // CLEAR
    let prefix = pixels[0] & 0x3f;
    for (let i = 1; i < pixels.length; i += 1) {
      const c = pixels[i] & 0x3f;
      const key = (prefix << 7) | c;
      const existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
      } else {
        emit7(prefix);
        if (nextCode < 126) {
          dict.set(key, nextCode);
          nextCode += 1;
        } else {
          emit7(64);
          dict.clear();
          nextCode = 66;
        }
        prefix = c;
      }
    }
    emit7(prefix);
    emit7(65); // EOI
    if (bitCount > 0) {
      outBytes.push(bitAcc & 0xff);
    }

    for (let pos = 0; pos < outBytes.length; pos += 255) {
      const slice = outBytes.slice(pos, pos + 255);
      chunks.push(Buffer.from([slice.length, ...slice]));
    }
    chunks.push(Buffer.from([0x00]));
  }

  chunks.push(Buffer.from([0x3b]));
  return Buffer.concat(chunks);
}

function renderAnimatedGif(id: string): Buffer {
  const w = 140;
  const h = 140;
  const frameCount = 12;

  // Build 64-color RGB cube (4x4x4 = 64 balanced web-safe palette!)
  const palette64: Array<[number, number, number]> = [];
  for (let r = 0; r < 4; r += 1) {
    for (let g = 0; g < 4; g += 1) {
      for (let b = 0; b < 4; b += 1) {
        palette64.push([r * 85, g * 85, b * 85]);
      }
    }
  }
  const quantizeRgb = (r: number, g: number, b: number): number => {
    const rq = Math.min(3, Math.max(0, Math.round(r / 85)));
    const gq = Math.min(3, Math.max(0, Math.round(g / 85)));
    const bq = Math.min(3, Math.max(0, Math.round(b / 85)));
    return rq * 16 + gq * 4 + bq;
  };

  const frames: Uint8Array[] = [];
  const bgMap: Record<string, [number, number, number]> = {
    confetti_party: [20, 26, 64],
    heartbeat_love: [58, 12, 34],
    flame_fire: [42, 16, 12],
    dancing_wave: [15, 23, 42],
    lol_bounce: [38, 28, 14],
    money_rain: [6, 52, 38],
    clap_ovation: [18, 42, 56],
    mind_blown: [28, 14, 58],
    good_morning: [30, 80, 140],
    gg_victory: [24, 24, 36],
  };
  const bg = bgMap[id] || [15, 23, 42];

  for (let f = 0; f < frameCount; f += 1) {
    const rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      rgba[i * 4] = bg[0];
      rgba[i * 4 + 1] = bg[1];
      rgba[i * 4 + 2] = bg[2];
      rgba[i * 4 + 3] = 255;
    }

    const phase = (f / frameCount) * Math.PI * 2;
    const pulse = Math.sin(phase);

    if (id === 'confetti_party') {
      drawRingRgba(rgba, w, h, 70, 70, 32 + pulse * 10, 4, 250, 204, 21, 230);
      drawStar(rgba, w, h, 70, 70, 24 + pulse * 6, 8, 255, 255, 255, 255);
      const colors: Array<[number, number, number]> = [
        [244, 63, 94], [16, 185, 129], [56, 189, 248], [250, 204, 21], [168, 85, 247],
      ];
      for (let k = 0; k < 14; k += 1) {
        const px = (k * 29 + 18) % 120 + 10;
        const py = ((k * 23 + f * 12) % 130) + 5;
        const col = colors[k % colors.length];
        drawDisc(rgba, w, h, px, py, 4.5, col[0], col[1], col[2], 255);
      }
    } else if (id === 'heartbeat_love') {
      const s = 26 + pulse * 5;
      drawRingRgba(rgba, w, h, 70, 72, 42 + ((f * 3) % 24), 3, 251, 113, 133, 180);
      drawHeart(rgba, w, h, 70, 72, s, 244, 63, 94, 255);
      drawHeart(rgba, w, h, 70, 70, s * 0.78, 251, 113, 133, 255);
      drawStar(rgba, w, h, 30, 34 + pulse * 4, 8, 2.5, 255, 255, 255, 230);
      drawStar(rgba, w, h, 110, 38 - pulse * 4, 8, 2.5, 255, 255, 255, 230);
    } else if (id === 'flame_fire') {
      const sway = Math.sin(phase) * 7;
      drawDisc(rgba, w, h, 70, 88, 32, 234, 88, 12, 255);
      drawSegment(rgba, w, h, 70 + sway, 26, 52, 86, 22, 249, 115, 22, 255);
      drawSegment(rgba, w, h, 70 + sway, 26, 88, 86, 22, 249, 115, 22, 255);
      drawDisc(rgba, w, h, 70, 90, 20, 250, 204, 21, 255);
      drawSegment(rgba, w, h, 70 - sway * 0.6, 52, 70, 90, 14, 254, 240, 138, 255);
      for (let s = 0; s < 6; s += 1) {
        const sy = 100 - ((f * 10 + s * 19) % 85);
        const sx = 42 + ((s * 23) % 58) + Math.sin(phase + s) * 4;
        drawDisc(rgba, w, h, sx, sy, 3, 254, 240, 138, 240);
      }
    } else if (id === 'dancing_wave') {
      const barColors: Array<[number, number, number]> = [
        [16, 185, 129], [56, 189, 248], [168, 85, 247], [244, 63, 94], [250, 204, 21],
      ];
      for (let b = 0; b < 5; b += 1) {
        const barH = 26 + Math.abs(Math.sin(phase + b * 0.9)) * 52;
        const bx = 30 + b * 20;
        const col = barColors[b];
        drawSegment(rgba, w, h, bx, 108, bx, 108 - barH, 12, col[0], col[1], col[2], 255);
      }
      drawStar(rgba, w, h, 70, 26 + pulse * 4, 9, 3, 255, 255, 255, 240);
    } else if (id === 'lol_bounce') {
      const cy = 72 + Math.abs(pulse) * -12;
      drawDisc(rgba, w, h, 70, cy, 36, 250, 204, 21, 255);
      drawSegment(rgba, w, h, 50, cy - 10, 60, cy - 15, 4, 120, 53, 15, 255);
      drawSegment(rgba, w, h, 90, cy - 10, 80, cy - 15, 4, 120, 53, 15, 255);
      drawDisc(rgba, w, h, 70, cy + 12, 16, 153, 27, 27, 255);
      drawDisc(rgba, w, h, 70, cy - 2, 18, 250, 204, 21, 255);
      drawDisc(rgba, w, h, 34, cy + 4, 6, 56, 189, 248, 255);
      drawDisc(rgba, w, h, 106, cy + 4, 6, 56, 189, 248, 255);
    } else if (id === 'money_rain') {
      drawDisc(rgba, w, h, 70, 74, 30 + pulse * 3, 250, 204, 21, 255);
      drawSegment(rgba, w, h, 58, 56, 58, 92, 5, 6, 78, 59, 255);
      drawSegment(rgba, w, h, 82, 56, 82, 92, 5, 6, 78, 59, 255);
      drawSegment(rgba, w, h, 58, 56, 82, 92, 5, 6, 78, 59, 255);
      drawSegment(rgba, w, h, 50, 74, 90, 74, 4, 6, 78, 59, 255);
      for (let c = 0; c < 6; c += 1) {
        const cx = 22 + ((c * 22) % 98);
        const cy = ((c * 24 + f * 12) % 130) + 5;
        drawDisc(rgba, w, h, cx, cy, 5, 250, 204, 21, 255);
      }
    } else if (id === 'clap_ovation') {
      const r1 = 22 + ((f * 4) % 44);
      const r2 = 22 + (((f + 6) * 4) % 44);
      drawRingRgba(rgba, w, h, 70, 70, r1, 4, 16, 185, 129, 255);
      drawRingRgba(rgba, w, h, 70, 70, r2, 4, 250, 204, 21, 255);
      drawDisc(rgba, w, h, 62 - pulse * 5, 72, 14, 251, 191, 36, 255);
      drawDisc(rgba, w, h, 78 + pulse * 5, 72, 14, 245, 158, 11, 255);
    } else if (id === 'mind_blown') {
      drawRingRgba(rgba, w, h, 70, 70, 26 + pulse * 8, 5, 168, 85, 247, 255);
      drawRingRgba(rgba, w, h, 70, 70, 44 - pulse * 6, 4, 56, 189, 248, 255);
      drawStar(rgba, w, h, 70, 70, 28 + Math.abs(pulse) * 12, 8, 250, 204, 21, 255);
      drawStar(rgba, w, h, 70, 70, 16, 5, 255, 255, 255, 255);
    } else if (id === 'good_morning') {
      const sunY = 78 - Math.sin((f / frameCount) * Math.PI) * 28;
      drawDisc(rgba, w, h, 70, sunY, 26, 250, 204, 21, 255);
      for (let r = 0; r < 8; r += 1) {
        const a = (r * Math.PI) / 4 + phase * 0.25;
        drawSegment(rgba, w, h, 70 + Math.cos(a) * 32, sunY + Math.sin(a) * 32, 70 + Math.cos(a) * 42, sunY + Math.sin(a) * 42, 3.5, 254, 240, 138, 240);
      }
      drawSegment(rgba, w, h, 0, 118, 140, 118, 44, 16, 185, 129, 255);
    } else {
      // gg_victory
      drawDisc(rgba, w, h, 70, 62, 22 + pulse * 2, 250, 204, 21, 255);
      drawRingRgba(rgba, w, h, 46, 62, 9, 3.5, 250, 204, 21, 255);
      drawRingRgba(rgba, w, h, 94, 62, 9, 3.5, 250, 204, 21, 255);
      drawSegment(rgba, w, h, 70, 82, 70, 102, 8, 250, 204, 21, 255);
      drawSegment(rgba, w, h, 52, 104, 88, 104, 9, 16, 185, 129, 255);
      drawStar(rgba, w, h, 34, 34 + pulse * 4, 10, 3, 255, 255, 255, 255);
      drawStar(rgba, w, h, 108, 34 - pulse * 4, 10, 3, 255, 255, 255, 255);
    }

    const indexed = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i += 1) {
      indexed[i] = quantizeRgb(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    }
    frames.push(indexed);
  }

  return encodeFramesToAnimatedGif(w, h, palette64, frames, 9);
}

function getOrGenerateChatAsset(kind: string, id: string): { mimeType: string; data: Buffer } | null {
  const safeKind = kind === 'gif' ? 'gif' : kind === 'sticker' ? 'sticker' : null;
  if (!safeKind || !/^[a-z0-9_-]{2,40}$/.test(id)) return null;
  const cacheKey = `${safeKind}:${id}`;
  const cached = generatedChatAssetCache.get(cacheKey);
  if (cached) return cached;

  if (safeKind === 'sticker') {
    if (!CHAT_STICKER_PACK.some((s) => s.id === id)) return null;
    const result = { mimeType: 'image/png', data: renderStickerPng(id) };
    generatedChatAssetCache.set(cacheKey, result);
    return result;
  }

  if (!CHAT_GIF_PACK.some((g) => g.id === id)) return null;
  const result = { mimeType: 'image/gif', data: renderAnimatedGif(id) };
  generatedChatAssetCache.set(cacheKey, result);
  return result;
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

interface PaystackPayoutHealth {
  payoutReady: boolean;
  payoutIssue:
    | 'none'
    | 'unconfigured'
    | 'test_mode'
    | 'no_balance'
    | 'starter_business'
    | 'transfers_disabled'
    | 'check_failed';
  balanceNgn?: number;
  ownerHint: string;
  userMessage: string;
  checkedAt: number;
}

let cachedPayoutHealth: PaystackPayoutHealth | null = null;

function clearPayoutHealthCache() {
  cachedPayoutHealth = null;
}

async function getPaystackPayoutHealth(forceRefresh = false): Promise<PaystackPayoutHealth> {
  const ps = getPaystackConfig();
  if (!ps.secretKey) {
    return {
      payoutReady: false,
      payoutIssue: 'unconfigured',
      ownerHint: 'Configure PAYSTACK_SECRET_KEY in Secrets to enable bank transfers.',
      userMessage: 'Bank transfers are unavailable until Paystack payout credentials are configured.',
      checkedAt: Date.now(),
    };
  }
  if (ps.isTestMode) {
    return {
      payoutReady: true,
      payoutIssue: 'test_mode',
      ownerHint:
        "Paystack Test Mode (sk_test_) is active. Use 'Paystack Test Bank (001)' to test, or switch PAYSTACK_SECRET_KEY to sk_live_ for real bank transfers.",
      userMessage: 'Bank transfers are running in Paystack Test Mode (use Test Bank 001).',
      checkedAt: Date.now(),
    };
  }
  if (!forceRefresh && cachedPayoutHealth && Date.now() - cachedPayoutHealth.checkedAt < 45_000) {
    return cachedPayoutHealth;
  }
  try {
    const resp = await fetch('https://api.paystack.co/balance', {
      method: 'GET',
      headers: { Authorization: `Bearer ${ps.secretKey}` },
    });
    const json = (await resp.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: Array<{ currency?: string; balance?: number }>;
    };
    if (!resp.ok || !json.status || !Array.isArray(json.data)) {
      const msg = (json.message || '').trim();
      const isStarter = /starter|registered business|third party/i.test(msg);
      const isDisabled = /transfer|permission|disable|otp/i.test(msg);
      const result: PaystackPayoutHealth = {
        payoutReady: false,
        payoutIssue: isStarter ? 'starter_business' : isDisabled ? 'transfers_disabled' : 'check_failed',
        ownerHint: msg
          ? `Paystack Payout Check: ${msg}`
          : 'Unable to verify Paystack live payout readiness. Check Paystack Dashboard → Settings → Transfers.',
        userMessage:
          'External bank transfers are temporarily unavailable. Internal JN-to-JN wallet transfers remain instant.',
        checkedAt: Date.now(),
      };
      cachedPayoutHealth = result;
      return result;
    }

    const ngnEntry = json.data.find((d) => String(d.currency || '').toUpperCase() === 'NGN') || json.data[0];
    const balanceNgn = Number((Number(ngnEntry?.balance || 0) / 100).toFixed(2));
    const result: PaystackPayoutHealth =
      balanceNgn <= 0
        ? {
            payoutReady: false,
            payoutIssue: 'no_balance',
            balanceNgn,
            ownerHint:
              'Your Paystack Live Balance is ₦0.00. Paystack sends external bank transfers from your merchant Paystack NGN Balance (deposits settle T+1 business day, or you can top up in Paystack Dashboard → Balance).',
            userMessage:
              'External bank payouts are temporarily paused while settlement balance clears. Instant JN-to-JN wallet transfers are active.',
            checkedAt: Date.now(),
          }
        : {
            payoutReady: true,
            payoutIssue: 'none',
            balanceNgn,
            ownerHint: `Paystack Live payouts ready (Paystack Settlement Balance: ₦${balanceNgn.toLocaleString('en-NG', { minimumFractionDigits: 2 })}).`,
            userMessage: 'Live Nigerian bank transfers (NIBSS NIP) are active for all users.',
            checkedAt: Date.now(),
          };
    cachedPayoutHealth = result;
    return result;
  } catch {
    return {
      payoutReady: true,
      payoutIssue: 'check_failed',
      ownerHint: 'Could not reach Paystack balance check right now; transfers will verify live when submitted.',
      userMessage: 'Live Nigerian bank transfers are active.',
      checkedAt: Date.now(),
    };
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
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const port =
    process.env.NODE_ENV !== 'production' && envPort && nginxPort && envPort === nginxPort
      ? defaultAppPort
      : envPort || defaultAppPort;
  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 300000;
  httpServer.headersTimeout = 65000;

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
      'Permissions-Policy',
      'geolocation=(), payment=(self "https://checkout.paystack.com" "https://js.paystack.co"), usb=()'
    );
    const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || '').split(',')[0].trim().toLowerCase();
    if (forwardedProto === 'https' || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use('/api/wallet/pin', createRateLimiter('wallet_pin', 20, 60_000));
  app.use('/api/wallet/biometric', createRateLimiter('wallet_biometric', 30, 60_000));
  app.use('/api/wallet/process', createRateLimiter('wallet_process', 30, 60_000));
  app.use('/api/wallet/paystack', createRateLimiter('wallet_paystack', 30, 60_000));
  app.use('/api/wallet/bank', createRateLimiter('wallet_bank', 30, 60_000));
  app.use('/api/wallet/bank-receive', createRateLimiter('wallet_bank_recv', 30, 60_000));
  app.use('/api/wallet/transfer', createRateLimiter('wallet_transfer_status', 30, 60_000));
  app.use('/api/subscription', createRateLimiter('subscription', 30, 60_000));
  app.use('/api/ads', createRateLimiter('ads', 120, 60_000));
  app.use('/api/owner', createRateLimiter('owner', 60, 60_000));
  app.use('/api/live/coins', createRateLimiter('live_coins', 45, 60_000));
  app.use('/api/live/gifts', createRateLimiter('live_gifts', 90, 60_000));
  app.use('/api/upload/chunk', createRateLimiter('upload_chunk', 320, 60_000));
  app.use('/api/upload/init', createRateLimiter('upload_init', 40, 60_000));
  app.use('/api/upload/complete', createRateLimiter('upload_complete', 40, 60_000));
  app.use('/api/upload', createRateLimiter('upload_single', 60, 60_000));
  app.use('/api/export', createRateLimiter('export_zip', 15, 60_000));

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
    const entitlement = getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified);
    const docRes = await getFirestoreDoc(`publicProfiles/${authUser.uid}`, authUser.idToken);
    const followersCount = readFirestoreNumber(docRes.fields, 'followersCount') ?? 0;
    const createdAtMs = readFirestoreTimestampMs(docRes.fields, 'createdAt');
    const eligibility = computeLiveEligibility(followersCount, createdAtMs, ownerBypass, entitlement.isPro && !ownerBypass);
    res.json({
      ok: true,
      ...eligibility,
    });
  });

  app.get('/api/wallet/bank/mode', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ps = getPaystackConfig();
    const entitlement = getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified);
    const dailyUsed = getActiveDailyTransferTotal(authUser.uid);
    const forceRefresh = req.query.refresh === '1';
    const health = await getPaystackPayoutHealth(forceRefresh);
    res.json({
      ok: true,
      mode: ps.mode,
      isLive: ps.mode === 'live',
      isTestMode: ps.isTestMode,
      dailyBankTransferLimit: entitlement.limits.dailyBankTransferNgn,
      dailyBankTransferUsed: dailyUsed,
      isPro: entitlement.isPro,
      isOwner: entitlement.isOwner,
      payoutReady: health.payoutReady,
      payoutIssue: health.payoutIssue,
      payoutStatusMessage: entitlement.isOwner ? health.ownerHint : health.userMessage,
      ...(entitlement.isOwner && typeof health.balanceNgn === 'number'
        ? { paystackBalanceNgn: health.balanceNgn }
        : {}),
    });
  });

  app.get('/api/wallet/transfer/status/:reference', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const reference = (req.params.reference || '').trim();
    if (!SAFE_PAYSTACK_REF.test(reference)) {
      res.status(400).json({ ok: false, error: 'Invalid transfer reference.' });
      return;
    }
    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({ ok: false, error: 'Paystack is not configured on the server.' });
      return;
    }
    try {
      const resp = await fetch(
        `https://api.paystack.co/transfer/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${ps.secretKey}` } }
      );
      const json = (await resp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { status?: string; reference?: string; amount?: number; reason?: string; updated_at?: string };
      };
      if (!resp.ok || !json.status || !json.data) {
        res.status(400).json({ ok: false, error: json.message || 'Unable to verify transfer status.' });
        return;
      }
      res.json({
        ok: true,
        reference: json.data.reference || reference,
        status: (json.data.status || 'pending').toLowerCase(),
        amountNgn: typeof json.data.amount === 'number' ? Number((json.data.amount / 100).toFixed(2)) : 0,
        reason: json.data.reason || '',
        updatedAt: json.data.updated_at || '',
        isLive: ps.mode === 'live',
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Could not reach Paystack to verify transfer status.' });
    }
  });

  // JN Pro Subscription Endpoints (Owner nmaju78@gmail.com always unlocked free; others pay via Paystack)
  app.get('/api/subscription/plans', (_req: Request, res: Response) => {
    const ps = getPaystackConfig();
    res.json({
      ok: true,
      currency: 'NGN',
      paymentMode: ps.mode,
      plans: PRO_PLANS,
      featureList: [
        { id: 'verifiedBadge', title: 'Verified Pro Badge', description: 'Emerald verified badge across feed, profile, comments, chat, and Find Friends.' },
        { id: 'instantLive', title: 'Instant Go Live', description: 'Bypass the 2,000-follower and 7-month wait to broadcast live right away.' },
        { id: 'multiLayoutLive', title: 'Multi-Layout Live Broadcasts', description: 'Unlock split-screen, game PiP, and multi-grid layouts during live streams.' },
        { id: 'brandedQrCard', title: 'Custom Branded QR Payment Card', description: 'Unlock signature emerald-obsidian QR payment cards for fast Naira receiving.' },
        { id: 'unlimitedGroupsAndPolls', title: 'Unlimited Group Chats & Live Polls', description: 'Create unlimited groups up to 50 members and post interactive polls.' },
        { id: 'highTransferLimit', title: '₦1,000,000 Daily Bank Transfer Limit', description: 'Upgrade from the ₦100,000 free daily bank payout limit to ₦1,000,000/day.' },
        { id: 'adFreeFeed', title: 'Ad-Free Feed Experience', description: 'Browse posts, reels, and photos cleanly without sponsored ads.' },
      ],
    });
  });

  app.get('/api/subscription/status', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const entitlement = getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified);
    const ps = getPaystackConfig();
    res.json({
      ok: true,
      ...entitlement,
      paymentMode: ps.mode,
      dailyBankTransferUsed: getActiveDailyTransferTotal(authUser.uid),
    });
  });

  app.get('/api/subscription/pro-badges', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const now = Date.now();
    const proUids: string[] = [];
    for (const [uid, sub] of proSubscriptions.entries()) {
      if (sub.expiresAtMs > now) {
        proUids.push(uid);
      }
    }
    if (isOwnerLiveBypass(authUser.email, authUser.emailVerified) && !proUids.includes(authUser.uid)) {
      proUids.push(authUser.uid);
    }
    res.json({
      ok: true,
      ownerEmailHint: 'owner',
      proUids,
      selfIsOwner: isOwnerLiveBypass(authUser.email, authUser.emailVerified),
    });
  });

  app.post('/api/subscription/initialize', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    if (isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(200).json({
        ok: true,
        alreadyOwner: true,
        message: 'As the app owner, JN Pro is already unlocked permanently for free on your account.',
      });
      return;
    }
    const body = (req.body || {}) as { plan?: string; callbackUrl?: string; platform?: string };
    const planItem = PRO_PLANS.find((p) => p.id === body.plan);
    if (!planItem) {
      res.status(400).json({ ok: false, error: 'Select monthly or yearly JN Pro plan.' });
      return;
    }
    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Paystack checkout is not configured on the server yet. Please configure PAYSTACK_SECRET_KEY in Secrets.',
      });
      return;
    }
    const reference = `JNPRO_${planItem.id.toUpperCase()}_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const baseCb = resolveCallbackUrl(body.callbackUrl, req, body.platform);
    let callbackUrl = baseCb;
    try {
      const parsedCb = new URL(baseCb);
      parsedCb.searchParams.set('tab', 'pro');
      parsedCb.searchParams.set('subRef', reference);
      callbackUrl = parsedCb.toString();
    } catch {
      callbackUrl = baseCb;
    }
    try {
      const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ps.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: authUser.email || `${authUser.uid}@jnconnect.app`,
          amount: Math.round(planItem.priceNgn * 100),
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          metadata: {
            uid: authUser.uid,
            plan: planItem.id,
            source: 'jn_pro_subscription',
          },
        }),
      });
      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; reference?: string };
      };
      if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
        res.status(502).json({
          ok: false,
          error: psJson.message || 'Could not start Paystack subscription checkout.',
        });
        return;
      }
      res.json({
        ok: true,
        reference: psJson.data.reference || reference,
        authorizationUrl: psJson.data.authorization_url,
        plan: planItem.id,
        amountNgn: planItem.priceNgn,
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Unable to reach Paystack checkout service.' });
    }
  });

  app.post('/api/subscription/verify', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const body = (req.body || {}) as { reference?: string };
    const reference = (body.reference || '').trim();
    if (!SAFE_PAYSTACK_REF.test(reference)) {
      res.status(400).json({ ok: false, error: 'Enter a valid Paystack subscription reference.' });
      return;
    }
    if (redeemedProRefs.has(reference)) {
      const existing = proSubscriptions.get(authUser.uid);
      if (existing && existing.paystackRef === reference) {
        res.json({ ok: true, alreadyActive: true, ...getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified) });
        return;
      }
      res.status(409).json({ ok: false, error: 'This subscription payment reference was already redeemed.' });
      return;
    }
    if (inFlightProRefs.has(reference)) {
      res.status(409).json({ ok: false, error: 'Verification is already in progress.' });
      return;
    }
    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({ ok: false, error: 'Paystack is not configured on the server.' });
      return;
    }
    inFlightProRefs.add(reference);
    try {
      const psResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${ps.secretKey}` } }
      );
      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          reference?: string;
          metadata?: { uid?: string; plan?: string; source?: string };
        };
      };
      if (!psResp.ok || !psJson.status || !psJson.data) {
        res.status(400).json({ ok: false, error: psJson.message || 'Paystack could not verify this subscription payment.' });
        return;
      }
      const d = psJson.data;
      if (d.status !== 'success') {
        res.status(400).json({ ok: false, error: `Subscription payment status is "${d.status || 'unconfirmed'}".` });
        return;
      }
      if (String(d.currency || '').toUpperCase() !== 'NGN') {
        res.status(400).json({ ok: false, error: 'Subscription must be paid in Nigerian Naira (NGN).' });
        return;
      }
      if (d.metadata?.source !== 'jn_pro_subscription' || String(d.metadata?.uid || '') !== authUser.uid) {
        res.status(403).json({ ok: false, error: 'This payment reference does not belong to your JN Pro subscription.' });
        return;
      }
      const planItem = PRO_PLANS.find((p) => p.id === d.metadata?.plan);
      if (!planItem) {
        res.status(400).json({ ok: false, error: 'Unknown subscription plan on payment record.' });
        return;
      }
      const paidKobo = Number(d.amount || 0);
      if (paidKobo < Math.round(planItem.priceNgn * 100)) {
        res.status(400).json({ ok: false, error: 'Paid amount is lower than the selected JN Pro plan price.' });
        return;
      }
      const now = Date.now();
      const current = proSubscriptions.get(authUser.uid);
      const baseMs = current && current.expiresAtMs > now ? current.expiresAtMs : now;
      const expiresAtMs = baseMs + planItem.durationDays * 86_400_000;
      proSubscriptions.set(authUser.uid, {
        uid: authUser.uid,
        plan: planItem.id,
        expiresAtMs,
        paystackRef: d.reference || reference,
        amountNgn: Number((paidKobo / 100).toFixed(2)),
        paidAtMs: now,
      });
      redeemedProRefs.add(reference);
      if (d.reference) redeemedProRefs.add(d.reference);
      saveProSubscriptions();
      res.json({
        ok: true,
        activated: true,
        ...getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified),
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Unable to verify subscription payment with Paystack right now.' });
    } finally {
      inFlightProRefs.delete(reference);
    }
  });

  // --- Advertising & Monetization Endpoints ---
  app.get('/api/ads/packages', (_req: Request, res: Response) => {
    const ps = getPaystackConfig();
    res.json({
      ok: true,
      currency: 'NGN',
      paymentMode: ps.mode,
      allowSelfServeAds: monetizationSettings.allowSelfServeAds,
      packages: AD_PACKAGES,
    });
  });

  app.get('/api/ads/config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      adsEnabled: monetizationSettings.adsEnabled,
      adsFrequency: monetizationSettings.adsFrequency,
      adsenseClientId: monetizationSettings.adsenseClientId,
      adsenseSlotId: monetizationSettings.adsenseSlotId,
      allowSelfServeAds: monetizationSettings.allowSelfServeAds,
    });
  });

  app.get('/api/ads/feed', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const entitlement = getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified);
    const previewMode = String(req.query.preview || '') === '1' && entitlement.isOwner;
    if (!monetizationSettings.adsEnabled && !previewMode) {
      res.json({
        ok: true,
        adFree: false,
        adsEnabled: false,
        adsFrequency: monetizationSettings.adsFrequency,
        adsenseClientId: monetizationSettings.adsenseClientId,
        adsenseSlotId: monetizationSettings.adsenseSlotId,
        ads: [],
      });
      return;
    }
    if (entitlement.features.adFreeFeed && !previewMode) {
      res.json({
        ok: true,
        adFree: true,
        adsEnabled: monetizationSettings.adsEnabled,
        adsFrequency: monetizationSettings.adsFrequency,
        adsenseClientId: '',
        adsenseSlotId: '',
        ads: [],
      });
      return;
    }
    const now = Date.now();
    const eligible = Array.from(adCampaigns.values())
      .filter(
        (c) =>
          c.status === 'active' &&
          c.expiresAtMs > now &&
          c.impressions < c.maxImpressions &&
          isSafeAdTargetUrl(c.targetUrl) &&
          isSafeAdImageUrl(c.imageUrl)
      )
      .sort((a, b) => {
        if (a.isHouseAd !== b.isHouseAd) return a.isHouseAd ? 1 : -1;
        return b.createdAtMs - a.createdAtMs;
      })
      .slice(0, 12)
      .map(toPublicAdCampaign);

    res.json({
      ok: true,
      adFree: false,
      adsEnabled: monetizationSettings.adsEnabled,
      adsFrequency: monetizationSettings.adsFrequency,
      adsenseClientId: monetizationSettings.adsenseClientId,
      adsenseSlotId: monetizationSettings.adsenseSlotId,
      ads: eligible,
    });
  });

  app.post('/api/ads/:adId/impression', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const adId = String(req.params.adId || '').trim();
    const campaign = adCampaigns.get(adId);
    if (!campaign || campaign.status !== 'active') {
      res.status(404).json({ ok: false });
      return;
    }
    const now = Date.now();
    const dedupeKey = `${authUser.uid}:${adId}`;
    const lastSeen = adImpressionDedupe.get(dedupeKey) || 0;
    if (now - lastSeen >= 60_000) {
      adImpressionDedupe.set(dedupeKey, now);
      if (adImpressionDedupe.size > 5000) {
        for (const [k, t] of adImpressionDedupe.entries()) {
          if (now - t > 120_000) adImpressionDedupe.delete(k);
        }
      }
      campaign.impressions += 1;
      if (!campaign.isHouseAd && campaign.impressions >= campaign.maxImpressions) {
        campaign.status = 'ended';
      }
      saveMonetizationStore();
    }
    res.json({ ok: true });
  });

  app.post('/api/ads/:adId/click', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const adId = String(req.params.adId || '').trim();
    const campaign = adCampaigns.get(adId);
    if (!campaign || campaign.status !== 'active' || !isSafeAdTargetUrl(campaign.targetUrl)) {
      res.status(404).json({ ok: false });
      return;
    }
    campaign.clicks += 1;
    saveMonetizationStore();
    res.json({ ok: true, targetUrl: campaign.targetUrl });
  });

  app.get('/api/ads/mine', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const mine = Array.from(adCampaigns.values())
      .filter((c) => c.ownerUid === authUser.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((c) => ({
        ...c,
        ctr: c.impressions > 0 ? Number(((c.clicks / c.impressions) * 100).toFixed(2)) : 0,
      }));
    res.json({ ok: true, campaigns: mine });
  });

  app.post('/api/ads/initialize', express.json({ limit: '16kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Please sign in first.' });
      return;
    }
    const isOwner = isOwnerLiveBypass(authUser.email, authUser.emailVerified);
    if (!monetizationSettings.allowSelfServeAds && !isOwner) {
      res.status(403).json({ ok: false, error: 'Self-serve advertising is currently paused by the app owner.' });
      return;
    }
    const body = (req.body || {}) as {
      packageId?: string;
      sponsorName?: string;
      sponsorHandle?: string;
      sponsorAvatar?: string;
      headline?: string;
      body?: string;
      imageUrl?: string;
      ctaLabel?: string;
      targetUrl?: string;
      sourcePostId?: string;
      callbackUrl?: string;
      platform?: string;
    };
    const pkg = AD_PACKAGES.find((p) => p.id === body.packageId);
    if (!pkg) {
      res.status(400).json({ ok: false, error: 'Choose Starter Boost, Growth Campaign, or Business Spotlight.' });
      return;
    }
    const headline = cleanAdText(body.headline, 90);
    const adBody = cleanAdText(body.body, 280);
    const sponsorName = cleanAdText(body.sponsorName, 50) || 'Sponsored Creator';
    const sponsorHandle = cleanAdText(body.sponsorHandle, 28).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'sponsor';
    const sponsorAvatarRaw = String(body.sponsorAvatar || '').trim();
    const sponsorAvatar = sponsorAvatarRaw && isSafeAdImageUrl(sponsorAvatarRaw) ? sponsorAvatarRaw : '/icon.svg';
    const imageUrl = String(body.imageUrl || '').trim();
    const ctaLabelRaw = cleanAdText(body.ctaLabel, 24) as AdCtaLabel;
    const ctaLabel: AdCtaLabel = ALLOWED_AD_CTAS.has(ctaLabelRaw) ? ctaLabelRaw : 'Learn More';
    const targetUrl = String(body.targetUrl || '').trim();
    const sourcePostId = cleanAdText(body.sourcePostId, 128).replace(/[^a-zA-Z0-9_-]/g, '');

    if (headline.length < 4) {
      res.status(400).json({ ok: false, error: 'Ad headline must be at least 4 characters.' });
      return;
    }
    if (adBody.length < 8) {
      res.status(400).json({ ok: false, error: 'Ad description must be at least 8 characters.' });
      return;
    }
    if (!isSafeAdTargetUrl(targetUrl)) {
      res.status(400).json({ ok: false, error: 'Enter a valid https:// destination link or in-app destination.' });
      return;
    }
    if (!isSafeAdImageUrl(imageUrl)) {
      res.status(400).json({ ok: false, error: 'Ad image must be an https:// image URL or uploaded app media.' });
      return;
    }

    if (isOwner) {
      const now = Date.now();
      const id = `ad_owner_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const campaign: AdCampaign = {
        id,
        ownerUid: authUser.uid,
        sponsorName,
        sponsorHandle,
        sponsorAvatar,
        headline,
        body: adBody,
        imageUrl,
        ctaLabel,
        targetUrl,
        packageId: pkg.id,
        sourcePostId: sourcePostId || undefined,
        amountPaidNgn: 0,
        paystackRef: '',
        maxImpressions: pkg.maxImpressions,
        impressions: 0,
        clicks: 0,
        status: 'active',
        isHouseAd: true,
        createdAtMs: now,
        expiresAtMs: now + pkg.durationDays * 86_400_000,
      };
      adCampaigns.set(id, campaign);
      saveMonetizationStore();
      res.json({
        ok: true,
        publishedFree: true,
        message: 'As the app owner, your campaign is live immediately at no cost.',
        campaign,
      });
      return;
    }

    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Paystack checkout is not configured yet. Set PAYSTACK_SECRET_KEY in Secrets to accept ad payments.',
      });
      return;
    }

    const reference = `JNAD_${pkg.id.toUpperCase()}_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const baseCb = resolveCallbackUrl(body.callbackUrl, req, body.platform);
    let callbackUrl = baseCb;
    try {
      const parsedCb = new URL(baseCb);
      parsedCb.searchParams.set('tab', 'pro');
      parsedCb.searchParams.set('adRef', reference);
      callbackUrl = parsedCb.toString();
    } catch {
      callbackUrl = baseCb;
    }

    pendingAdDrafts.set(reference, {
      reference,
      ownerUid: authUser.uid,
      packageId: pkg.id,
      sponsorName,
      sponsorHandle,
      sponsorAvatar,
      headline,
      body: adBody,
      imageUrl,
      ctaLabel,
      targetUrl,
      sourcePostId: sourcePostId || undefined,
      amountNgn: pkg.priceNgn,
      createdAtMs: Date.now(),
    });
    saveMonetizationStore();

    try {
      const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ps.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: authUser.email || `${authUser.uid}@jnconnect.app`,
          amount: Math.round(pkg.priceNgn * 100),
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          metadata: {
            uid: authUser.uid,
            packageId: pkg.id,
            source: 'jn_ad_campaign',
          },
        }),
      });
      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; reference?: string };
      };
      if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
        pendingAdDrafts.delete(reference);
        saveMonetizationStore();
        res.status(502).json({
          ok: false,
          error: psJson.message || 'Could not initialize Paystack ad payment.',
        });
        return;
      }
      res.json({
        ok: true,
        reference: psJson.data.reference || reference,
        authorizationUrl: psJson.data.authorization_url,
        amountNgn: pkg.priceNgn,
      });
    } catch {
      pendingAdDrafts.delete(reference);
      saveMonetizationStore();
      res.status(502).json({ ok: false, error: 'Unable to reach Paystack checkout service.' });
    }
  });

  app.post('/api/ads/verify', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const body = (req.body || {}) as { reference?: string };
    const reference = String(body.reference || '').trim();
    if (!SAFE_PAYSTACK_REF.test(reference)) {
      res.status(400).json({ ok: false, error: 'Enter a valid Paystack ad payment reference.' });
      return;
    }
    if (redeemedAdRefs.has(reference)) {
      const existing = Array.from(adCampaigns.values()).find(
        (c) => c.paystackRef === reference && c.ownerUid === authUser.uid
      );
      if (existing) {
        res.json({ ok: true, alreadyActive: true, campaign: existing });
        return;
      }
      res.status(409).json({ ok: false, error: 'This ad payment reference was already redeemed.' });
      return;
    }
    if (inFlightAdRefs.has(reference)) {
      res.status(409).json({ ok: false, error: 'Verification is already in progress.' });
      return;
    }
    const ps = getPaystackConfig();
    if (!ps.secretKey) {
      res.status(503).json({ ok: false, error: 'Paystack is not configured on the server.' });
      return;
    }
    inFlightAdRefs.add(reference);
    try {
      const psResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${ps.secretKey}` } }
      );
      const psJson = (await psResp.json().catch(() => ({}))) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          reference?: string;
          metadata?: { uid?: string; packageId?: string; source?: string };
        };
      };
      if (!psResp.ok || !psJson.status || !psJson.data) {
        res.status(400).json({ ok: false, error: psJson.message || 'Paystack could not verify this ad payment.' });
        return;
      }
      const d = psJson.data;
      if (d.status !== 'success') {
        res.status(400).json({ ok: false, error: `Ad payment status is "${d.status || 'unconfirmed'}".` });
        return;
      }
      if (String(d.currency || '').toUpperCase() !== 'NGN') {
        res.status(400).json({ ok: false, error: 'Ad campaigns must be paid in Nigerian Naira (NGN).' });
        return;
      }
      if (d.metadata?.source !== 'jn_ad_campaign' || String(d.metadata?.uid || '') !== authUser.uid) {
        res.status(403).json({ ok: false, error: 'This payment reference does not belong to your ad campaign.' });
        return;
      }
      const pkg = AD_PACKAGES.find((p) => p.id === d.metadata?.packageId);
      if (!pkg) {
        res.status(400).json({ ok: false, error: 'Unknown ad package on payment record.' });
        return;
      }
      const paidKobo = Number(d.amount || 0);
      if (paidKobo < Math.round(pkg.priceNgn * 100)) {
        res.status(400).json({ ok: false, error: 'Paid amount is below the selected ad package price.' });
        return;
      }
      const draft = pendingAdDrafts.get(reference) || pendingAdDrafts.get(d.reference || '');
      const now = Date.now();
      const id = `ad_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const campaign: AdCampaign = {
        id,
        ownerUid: authUser.uid,
        sponsorName: draft?.sponsorName || 'Sponsored Advertiser',
        sponsorHandle: draft?.sponsorHandle || 'sponsor',
        sponsorAvatar: draft?.sponsorAvatar || '/icon.svg',
        headline: draft?.headline || `${pkg.name} Campaign`,
        body: draft?.body || 'Promoted on JN CONNECT.',
        imageUrl: draft?.imageUrl || '',
        ctaLabel: draft?.ctaLabel || 'Learn More',
        targetUrl: draft?.targetUrl || 'app:feed',
        packageId: pkg.id,
        sourcePostId: draft?.sourcePostId,
        amountPaidNgn: Number((paidKobo / 100).toFixed(2)),
        paystackRef: d.reference || reference,
        maxImpressions: pkg.maxImpressions,
        impressions: 0,
        clicks: 0,
        status: 'active',
        isHouseAd: false,
        createdAtMs: now,
        expiresAtMs: now + pkg.durationDays * 86_400_000,
      };
      adCampaigns.set(id, campaign);
      pendingAdDrafts.delete(reference);
      if (d.reference) pendingAdDrafts.delete(d.reference);
      redeemedAdRefs.add(reference);
      if (d.reference) redeemedAdRefs.add(d.reference);
      saveMonetizationStore();
      res.json({ ok: true, activated: true, campaign });
    } catch {
      res.status(502).json({ ok: false, error: 'Unable to verify ad payment with Paystack right now.' });
    } finally {
      inFlightAdRefs.delete(reference);
    }
  });

  // --- Owner-Only Revenue & Ad Manager Endpoints (nmaju78@gmail.com only) ---
  app.get('/api/owner/revenue-dashboard', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    if (!isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(403).json({ ok: false, error: 'Owner access required.' });
      return;
    }
    const now = Date.now();
    const subs = Array.from(proSubscriptions.values());
    const activeSubs = subs.filter((s) => s.expiresAtMs > now);
    const subscriptionRevenueNgn = subs.reduce((sum, s) => sum + Number(s.amountNgn || 0), 0);
    const monthlySubsCount = activeSubs.filter((s) => s.plan === 'monthly').length;
    const yearlySubsCount = activeSubs.filter((s) => s.plan === 'yearly').length;
    const mrrEstimateNgn = monthlySubsCount * 2500 + Math.round((yearlySubsCount * 25000) / 12);

    const campaigns = Array.from(adCampaigns.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const adRevenueNgn = campaigns.reduce((sum, c) => sum + Number(c.amountPaidNgn || 0), 0);
    const activeAdsCount = campaigns.filter((c) => c.status === 'active' && c.expiresAtMs > now).length;
    const totalImpressions = campaigns.reduce((sum, c) => sum + Number(c.impressions || 0), 0);
    const totalClicks = campaigns.reduce((sum, c) => sum + Number(c.clicks || 0), 0);
    const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;

    const totalGiftFeeRevenueNgn = Number(
      liveGiftEvents.reduce((sum, g) => sum + Number(g.platformFeeNgn || 0), 0).toFixed(2)
    );
    const totalGiftsCoins = liveGiftEvents.reduce((sum, g) => sum + Number(g.coinsTotal || 0), 0);

    const recentTransactions = [
      ...subs.map((s) => ({
        id: `sub_${s.paystackRef || s.uid}`,
        kind: 'subscription' as const,
        label: `JN Pro ${s.plan === 'yearly' ? 'Yearly' : 'Monthly'}`,
        amountNgn: Number(s.amountNgn || 0),
        reference: s.paystackRef || '',
        createdAtMs: s.paidAtMs || 0,
      })),
      ...campaigns
        .filter((c) => c.amountPaidNgn > 0)
        .map((c) => ({
          id: `ad_${c.id}`,
          kind: 'advertising' as const,
          label: `Ad: ${c.sponsorName} (${c.packageId})`,
          amountNgn: Number(c.amountPaidNgn || 0),
          reference: c.paystackRef || '',
          createdAtMs: c.createdAtMs || 0,
        })),
      ...liveGiftEvents.slice(-20).map((g) => ({
        id: `gift_${g.id}`,
        kind: 'live_gift' as const,
        label: `Gift fee: ${g.giftEmoji} ${g.giftName} ×${g.quantity}`,
        amountNgn: Number(g.platformFeeNgn || 0),
        reference: g.id,
        createdAtMs: g.createdAtMs || 0,
      })),
    ]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 25);

    const ps = getPaystackConfig();
    res.json({
      ok: true,
      paymentMode: ps.mode,
      summary: {
        totalRevenueNgn: Number((subscriptionRevenueNgn + adRevenueNgn + totalGiftFeeRevenueNgn).toFixed(2)),
        subscriptionRevenueNgn,
        adRevenueNgn,
        liveGiftFeeRevenueNgn: totalGiftFeeRevenueNgn,
        totalGiftsCoins,
        activeSubscribers: activeSubs.length,
        monthlySubscribers: monthlySubsCount,
        yearlySubscribers: yearlySubsCount,
        mrrEstimateNgn,
        activeAdsCount,
        totalImpressions,
        totalClicks,
        avgCtr,
      },
      settings: monetizationSettings,
      campaigns: campaigns.map((c) => ({
        ...c,
        ctr: c.impressions > 0 ? Number(((c.clicks / c.impressions) * 100).toFixed(2)) : 0,
      })),
      recentTransactions,
    });
  });

  // --- Live Gifts & Coin Recharge API (Paystack-Verified, Atomic) ---
  app.get('/api/live/gifts/catalog', (_req: Request, res: Response) => {
    const ps = getPaystackConfig();
    res.json({
      ok: true,
      coinValueNgn: LIVE_COIN_VALUE_NGN,
      creatorSharePercent: Math.round(CREATOR_GIFT_SHARE_RATE * 100),
      paymentMode: ps.mode,
      gifts: LIVE_GIFTS_CATALOG,
      packs: COIN_RECHARGE_PACKS,
    });
  });

  app.get('/api/live/coins/balance', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const wallet = getOrCreateCoinWallet(authUser.uid);
    const recharges = liveCoinRecharges
      .filter((r) => r.uid === authUser.uid)
      .slice(-15)
      .reverse();
    const payouts = liveGiftPayouts
      .filter((p) => p.uid === authUser.uid)
      .slice(-15)
      .reverse();
    const recentSent = liveGiftEvents
      .filter((g) => g.senderUid === authUser.uid)
      .slice(-10)
      .reverse();
    const recentReceived = liveGiftEvents
      .filter((g) => g.hostUid === authUser.uid)
      .slice(-10)
      .reverse();
    res.json({
      ok: true,
      wallet,
      recharges,
      payouts,
      recentSent,
      recentReceived,
      minBankPayoutNgn: MIN_GIFT_PAYOUT_NGN,
      paymentMode: getPaystackConfig().mode,
    });
  });

  app.get('/api/live/gifts/leaderboard', (req: Request, res: Response) => {
    const rawRange = String(req.query.range || 'week').toLowerCase();
    const range: 'week' | 'all' = rawRange === 'all' ? 'all' : 'week';
    res.json({ ok: true, ...computeLiveGiftLeaderboard(range) });
  });

  // Instant atomic conversion of creator gift earnings (earnedNgn) into Live Coins
  app.post(
    '/api/live/coins/convert',
    express.json({ limit: '8kb' }),
    stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      if (inFlightGiftPayoutUids.has(authUser.uid)) {
        res.status(409).json({ ok: false, error: 'Another cash-out request is already processing.' });
        return;
      }
      const body = (req.body || {}) as { amountNgn?: number };
      const rawAmount = Number(body.amountNgn);
      const amountNgn = Number.isFinite(rawAmount) ? Math.floor(rawAmount) : 0;
      const convertibleCoins = Math.floor(amountNgn / LIVE_COIN_VALUE_NGN);
      const exactNgn = convertibleCoins * LIVE_COIN_VALUE_NGN;

      if (convertibleCoins < 1 || exactNgn < LIVE_COIN_VALUE_NGN) {
        res.status(400).json({
          ok: false,
          error: `Enter at least ₦${LIVE_COIN_VALUE_NGN} to convert into Live Coins.`,
        });
        return;
      }

      inFlightGiftPayoutUids.add(authUser.uid);
      try {
        const wallet = getOrCreateCoinWallet(authUser.uid);
        if (wallet.earnedNgn < exactNgn) {
          res.status(400).json({
            ok: false,
            error: `Insufficient gift earnings. You have ₦${Math.floor(wallet.earnedNgn).toLocaleString('en-NG')} available.`,
          });
          return;
        }
        const prevEarnedNgn = Math.max(wallet.earnedNgn, exactNgn);
        const coinsDebited = Math.min(
          wallet.earnedCoins,
          Math.max(0, Math.round(wallet.earnedCoins * (exactNgn / prevEarnedNgn)))
        );
        const now = Date.now();
        wallet.earnedNgn = Number(Math.max(0, wallet.earnedNgn - exactNgn).toFixed(2));
        wallet.earnedCoins = Math.max(0, wallet.earnedCoins - coinsDebited);
        wallet.coins += convertibleCoins;
        wallet.updatedAtMs = now;

        const payout: LiveGiftPayoutRecord = {
          id: `gsw_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          uid: authUser.uid,
          kind: 'coin_swap',
          amountNgn: exactNgn,
          coinsDebited,
          coinsCredited: convertibleCoins,
          bankCode: '',
          bankName: 'JN Live Coins',
          accountNumber: '',
          accountName: '',
          reference: `JNSWAP_${now.toString(36).toUpperCase()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          status: 'completed',
          error: '',
          createdAtMs: now,
        };
        liveGiftPayouts.push(payout);
        saveLiveGiftsStore();

        res.json({
          ok: true,
          payout,
          wallet,
          convertedNgn: exactNgn,
          creditedCoins: convertibleCoins,
        });
      } finally {
        inFlightGiftPayoutUids.delete(authUser.uid);
      }
    }
  );

  // Real Nigerian bank payout of creator gift earnings via Paystack Transfer API
  app.post(
    '/api/live/coins/withdraw',
    express.json({ limit: '8kb' }),
    stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      if (inFlightGiftPayoutUids.has(authUser.uid)) {
        res.status(409).json({ ok: false, error: 'Another withdrawal is already processing. Please wait.' });
        return;
      }
      const body = (req.body || {}) as {
        amountNgn?: number;
        bankCode?: string;
        bankName?: string;
        accountNumber?: string;
        accountName?: string;
      };
      const rawAmount = Number(body.amountNgn);
      const amountNgn = Number.isFinite(rawAmount) ? Math.floor(rawAmount) : 0;
      const bankCode = String(body.bankCode || '').trim();
      const bankName = cleanAdText(body.bankName, 60) || 'Nigerian Bank';
      const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');
      const accountName = cleanAdText(body.accountName, 80);

      if (amountNgn < MIN_GIFT_PAYOUT_NGN) {
        res.status(400).json({
          ok: false,
          error: `Minimum bank withdrawal is ₦${MIN_GIFT_PAYOUT_NGN.toLocaleString('en-NG')}.`,
        });
        return;
      }
      if (amountNgn > 500_000) {
        res.status(400).json({
          ok: false,
          error: 'Maximum single gift withdrawal is ₦500,000.',
        });
        return;
      }
      if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
        res.status(400).json({ ok: false, error: 'Select a valid Nigerian bank.' });
        return;
      }
      if (!/^\d{10}$/.test(accountNumber)) {
        res.status(400).json({ ok: false, error: 'Enter a valid 10-digit NUBAN account number.' });
        return;
      }
      if (accountName.length < 2) {
        res.status(400).json({ ok: false, error: 'Verify the bank account name before withdrawing.' });
        return;
      }

      const ps = getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({
          ok: false,
          error: 'Paystack bank payouts are not configured on the server yet.',
        });
        return;
      }

      inFlightGiftPayoutUids.add(authUser.uid);
      const wallet = getOrCreateCoinWallet(authUser.uid);
      if (wallet.earnedNgn < amountNgn) {
        inFlightGiftPayoutUids.delete(authUser.uid);
        res.status(400).json({
          ok: false,
          error: `Insufficient gift earnings. You have ₦${Math.floor(wallet.earnedNgn).toLocaleString('en-NG')} available.`,
        });
        return;
      }

      // Debit-before-network atomic reservation to prevent double-withdrawal
      const prevEarnedNgn = Math.max(wallet.earnedNgn, amountNgn);
      const coinsReserved = Math.min(
        wallet.earnedCoins,
        Math.max(0, Math.round(wallet.earnedCoins * (amountNgn / prevEarnedNgn)))
      );
      const now = Date.now();
      const reference = `JNPO_${now.toString(36).toUpperCase()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      wallet.earnedNgn = Number(Math.max(0, wallet.earnedNgn - amountNgn).toFixed(2));
      wallet.earnedCoins = Math.max(0, wallet.earnedCoins - coinsReserved);
      wallet.updatedAtMs = now;

      const payoutRecord: LiveGiftPayoutRecord = {
        id: `gpo_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        uid: authUser.uid,
        kind: 'bank_transfer',
        amountNgn,
        coinsDebited: coinsReserved,
        coinsCredited: 0,
        bankCode,
        bankName,
        accountNumber,
        accountName,
        reference,
        status: 'pending',
        error: '',
        createdAtMs: now,
      };
      liveGiftPayouts.push(payoutRecord);
      saveLiveGiftsStore();

      const refundReservation = (reason: string) => {
        wallet.earnedNgn = Number((wallet.earnedNgn + amountNgn).toFixed(2));
        wallet.earnedCoins += coinsReserved;
        wallet.updatedAtMs = Date.now();
        payoutRecord.status = 'failed';
        payoutRecord.error = reason.slice(0, 220);
        saveLiveGiftsStore();
      };

      try {
        const recResp = await fetch('https://api.paystack.co/transferrecipient', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'nuban',
            name: accountName,
            account_number: accountNumber,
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
          const msg = recJson.message || 'Could not verify bank payout recipient with Paystack.';
          refundReservation(msg);
          res.status(400).json({ ok: false, error: msg, wallet, payout: payoutRecord });
          return;
        }
        const resolvedName = recJson.data.details?.account_name || accountName;
        payoutRecord.accountName = cleanAdText(resolvedName, 80) || accountName;

        const trfResp = await fetch('https://api.paystack.co/transfer', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            source: 'balance',
            amount: Math.round(amountNgn * 100),
            recipient: recJson.data.recipient_code,
            reason: `JN Connect creator gift payout (${reference})`,
            reference,
          }),
        });
        const trfJson = (await trfResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; reference?: string };
        };
        const trfStatus = String(trfJson.data?.status || '').toLowerCase();
        const accepted = new Set(['success', 'pending', 'received']);
        if (!trfResp.ok || !trfJson.status || !accepted.has(trfStatus)) {
          const msg =
            trfStatus === 'otp'
              ? 'Paystack Transfer OTP is enabled. Disable transfer OTP in Paystack Dashboard Settings -> Preferences to enable instant payouts.'
              : trfJson.message || `Paystack transfer could not be completed (${trfStatus || 'unconfirmed'}). Earnings were restored.`;
          refundReservation(msg);
          res.status(402).json({ ok: false, error: msg, wallet, payout: payoutRecord });
          return;
        }

        payoutRecord.reference = trfJson.data?.reference || reference;
        payoutRecord.status = trfStatus === 'success' ? 'completed' : 'pending';
        saveLiveGiftsStore();

        res.json({
          ok: true,
          payout: payoutRecord,
          wallet,
        });
      } catch {
        const msg = 'Network error reaching Paystack payout service. Your earnings were restored.';
        refundReservation(msg);
        res.status(502).json({ ok: false, error: msg, wallet, payout: payoutRecord });
      } finally {
        inFlightGiftPayoutUids.delete(authUser.uid);
      }
    }
  );

  app.post(
    '/api/live/coins/recharge/initialize',
    express.json({ limit: '8kb' }),
    stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const body = (req.body || {}) as { packId?: string; callbackUrl?: string; platform?: string };
      const packId = String(body.packId || '').trim();
      const pack = COIN_RECHARGE_PACKS.find((p) => p.id === packId);
      if (!pack) {
        res.status(400).json({ ok: false, error: 'Select a valid coin recharge pack.' });
        return;
      }
      const ps = getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({
          ok: false,
          error: 'Paystack checkout is not configured on the server yet.',
        });
        return;
      }

      const reference = `JNC_${pack.totalCoins}_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const baseCb = resolveCallbackUrl(body.callbackUrl, req, body.platform);
      let callbackUrl = baseCb;
      try {
        const parsedCb = new URL(baseCb);
        parsedCb.searchParams.set('tab', 'live');
        parsedCb.searchParams.set('coinRef', reference);
        callbackUrl = parsedCb.toString();
      } catch {
        callbackUrl = baseCb;
      }

      pendingCoinOrders.set(reference, {
        reference,
        uid: authUser.uid,
        packId: pack.id,
        coins: pack.totalCoins,
        amountNgn: pack.priceNgn,
        createdAtMs: Date.now(),
      });
      saveLiveGiftsStore();

      try {
        const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: authUser.email || `${authUser.uid}@jnconnect.app`,
            amount: Math.round(pack.priceNgn * 100),
            currency: 'NGN',
            reference,
            callback_url: callbackUrl,
            metadata: {
              uid: authUser.uid,
              packId: pack.id,
              coins: pack.totalCoins,
              source: 'jn_live_coins',
            },
          }),
        });
        const psJson = (await psResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string; reference?: string };
        };
        if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
          pendingCoinOrders.delete(reference);
          saveLiveGiftsStore();
          res.status(502).json({
            ok: false,
            error: psJson.message || 'Could not initialize Paystack coin recharge.',
          });
          return;
        }
        res.json({
          ok: true,
          reference: psJson.data.reference || reference,
          authorizationUrl: psJson.data.authorization_url,
          coins: pack.totalCoins,
          amountNgn: pack.priceNgn,
        });
      } catch {
        pendingCoinOrders.delete(reference);
        saveLiveGiftsStore();
        res.status(502).json({ ok: false, error: 'Unable to reach Paystack checkout service.' });
      }
    }
  );

  app.post(
    '/api/live/coins/recharge/verify',
    express.json({ limit: '8kb' }),
    stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const body = (req.body || {}) as { reference?: string };
      const reference = String(body.reference || '').trim();
      if (!SAFE_PAYSTACK_REF.test(reference)) {
        res.status(400).json({ ok: false, error: 'Enter a valid Paystack coin recharge reference.' });
        return;
      }
      if (redeemedCoinRefs.has(reference)) {
        const existing = liveCoinRecharges.find(
          (r) => r.reference === reference && r.uid === authUser.uid
        );
        if (existing) {
          res.json({
            ok: true,
            alreadyCredited: true,
            creditedCoins: existing.coins,
            wallet: getOrCreateCoinWallet(authUser.uid),
          });
          return;
        }
        res.status(409).json({ ok: false, error: 'This recharge reference was already redeemed.' });
        return;
      }
      if (inFlightCoinRefs.has(reference)) {
        res.status(409).json({ ok: false, error: 'Verification is already in progress.' });
        return;
      }
      const ps = getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({ ok: false, error: 'Paystack is not configured on the server.' });
        return;
      }

      inFlightCoinRefs.add(reference);
      try {
        const psResp = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          { headers: { Authorization: `Bearer ${ps.secretKey}` } }
        );
        const psJson = (await psResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: {
            status?: string;
            amount?: number;
            currency?: string;
            reference?: string;
            metadata?: { uid?: string; packId?: string; source?: string };
          };
        };
        if (!psResp.ok || !psJson.status || !psJson.data) {
          res.status(400).json({ ok: false, error: psJson.message || 'Paystack could not verify this recharge.' });
          return;
        }
        const d = psJson.data;
        if (d.status !== 'success') {
          res.status(400).json({ ok: false, error: `Recharge status is "${d.status || 'unconfirmed'}".` });
          return;
        }
        if (String(d.currency || '').toUpperCase() !== 'NGN') {
          res.status(400).json({ ok: false, error: 'Coin recharges must be paid in Nigerian Naira (NGN).' });
          return;
        }
        if (d.metadata?.source !== 'jn_live_coins' || String(d.metadata?.uid || '') !== authUser.uid) {
          res.status(403).json({ ok: false, error: 'This payment reference does not belong to your coin recharge.' });
          return;
        }
        const pack = COIN_RECHARGE_PACKS.find((p) => p.id === d.metadata?.packId);
        if (!pack) {
          res.status(400).json({ ok: false, error: 'Unknown coin pack on payment record.' });
          return;
        }
        const paidKobo = Number(d.amount || 0);
        if (paidKobo < Math.round(pack.priceNgn * 100)) {
          res.status(400).json({ ok: false, error: 'Paid amount is below the selected coin pack price.' });
          return;
        }
        const finalRef = d.reference || reference;
        if (redeemedCoinRefs.has(finalRef)) {
          res.status(409).json({ ok: false, error: 'This recharge reference was already redeemed.' });
          return;
        }

        const now = Date.now();
        const wallet = getOrCreateCoinWallet(authUser.uid);
        wallet.coins += pack.totalCoins;
        wallet.totalRechargedCoins += pack.totalCoins;
        wallet.totalRechargedNgn = Number((wallet.totalRechargedNgn + paidKobo / 100).toFixed(2));
        wallet.updatedAtMs = now;

        const record: CoinRechargeRecord = {
          id: `rcg_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          uid: authUser.uid,
          packId: pack.id,
          coins: pack.totalCoins,
          amountNgn: Number((paidKobo / 100).toFixed(2)),
          reference: finalRef,
          createdAtMs: now,
        };
        liveCoinRecharges.push(record);
        redeemedCoinRefs.add(reference);
        redeemedCoinRefs.add(finalRef);
        pendingCoinOrders.delete(reference);
        pendingCoinOrders.delete(finalRef);
        saveLiveGiftsStore();

        res.json({
          ok: true,
          creditedCoins: pack.totalCoins,
          amountNgn: record.amountNgn,
          wallet,
          recharge: record,
        });
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to verify coin recharge with Paystack right now.' });
      } finally {
        inFlightCoinRefs.delete(reference);
      }
    }
  );

  app.get('/api/live/gifts/stream/:streamId', (req: Request, res: Response) => {
    const streamId = String(req.params.streamId || '').trim();
    if (!SAFE_LIVE_ID.test(streamId)) {
      res.status(400).json({ ok: false, error: 'Invalid live stream ID.' });
      return;
    }
    res.json({ ok: true, streamId, ...summarizeStreamGifts(streamId) });
  });

  app.post(
    '/api/live/gifts/send',
    express.json({ limit: '8kb' }),
    stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const body = (req.body || {}) as {
        streamId?: string;
        hostUid?: string;
        hostName?: string;
        giftId?: string;
        quantity?: number;
        senderName?: string;
        senderHandle?: string;
        senderAvatar?: string;
      };
      const streamId = String(body.streamId || '').trim();
      const hostUid = String(body.hostUid || '').trim();
      const giftId = String(body.giftId || '').trim();
      const qtyRaw = Number(body.quantity ?? 1);
      const quantity = Number.isInteger(qtyRaw) ? Math.min(20, Math.max(1, qtyRaw)) : 1;

      if (!SAFE_LIVE_ID.test(streamId) || !SAFE_LIVE_ID.test(hostUid)) {
        res.status(400).json({ ok: false, error: 'Invalid live room details.' });
        return;
      }
      if (hostUid === authUser.uid) {
        res.status(400).json({ ok: false, error: 'You cannot send a gift to your own broadcast.' });
        return;
      }
      const gift = LIVE_GIFTS_CATALOG.find((g) => g.id === giftId);
      if (!gift) {
        res.status(400).json({ ok: false, error: 'Selected gift does not exist.' });
        return;
      }

      const coinsTotal = gift.coins * quantity;
      const senderWallet = getOrCreateCoinWallet(authUser.uid);
      if (senderWallet.coins < coinsTotal) {
        res.status(400).json({
          ok: false,
          code: 'INSUFFICIENT_COINS',
          error: `You need ${coinsTotal.toLocaleString()} coins to send ${quantity > 1 ? `${quantity}× ` : ''}${gift.name}. Please recharge first.`,
          balance: senderWallet.coins,
          required: coinsTotal,
        });
        return;
      }

      const grossNgn = coinsTotal * LIVE_COIN_VALUE_NGN;
      const creatorNgn = Number((grossNgn * CREATOR_GIFT_SHARE_RATE).toFixed(2));
      const platformFeeNgn = Number((grossNgn - creatorNgn).toFixed(2));
      const now = Date.now();

      const safeSenderName = cleanAdText(body.senderName, 60) || 'Viewer';
      const safeSenderHandle =
        cleanAdText(body.senderHandle, 30).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'viewer';
      const rawAvatar = String(body.senderAvatar || '').trim();
      const safeSenderAvatar =
        rawAvatar.length <= 500 &&
        (rawAvatar.startsWith('https://') || rawAvatar.startsWith('/api/media/') || rawAvatar === '/icon.svg')
          ? rawAvatar
          : '';
      const safeHostName = cleanAdText(body.hostName, 60) || 'Creator';

      // Atomic balance update
      senderWallet.coins -= coinsTotal;
      senderWallet.totalSentCoins += coinsTotal;
      senderWallet.updatedAtMs = now;

      const hostWallet = getOrCreateCoinWallet(hostUid);
      hostWallet.earnedCoins += Math.round(coinsTotal * CREATOR_GIFT_SHARE_RATE);
      hostWallet.earnedNgn = Number((hostWallet.earnedNgn + creatorNgn).toFixed(2));
      hostWallet.updatedAtMs = now;

      const event: LiveGiftEventRecord = {
        id: `lg_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        streamId,
        hostUid,
        hostName: safeHostName,
        senderUid: authUser.uid,
        senderName: safeSenderName,
        senderHandle: safeSenderHandle,
        senderAvatar: safeSenderAvatar,
        giftId: gift.id,
        giftName: gift.name,
        giftEmoji: gift.emoji,
        giftTier: gift.tier,
        quantity,
        coinsTotal,
        grossNgn,
        creatorNgn,
        platformFeeNgn,
        createdAtMs: now,
      };
      liveGiftEvents.push(event);
      saveLiveGiftsStore();

      // Server-authoritative WebSocket broadcast so animations cannot be spoofed
      broadcastLiveGiftToRoom(streamId, {
        type: 'gift',
        gift: event,
      });

      res.json({
        ok: true,
        gift: event,
        wallet: senderWallet,
        summary: summarizeStreamGifts(streamId),
      });
    }
  );

  app.post('/api/owner/ads', express.json({ limit: '16kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser || !isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(403).json({ ok: false, error: 'Owner access required.' });
      return;
    }
    const body = (req.body || {}) as {
      sponsorName?: string;
      sponsorHandle?: string;
      headline?: string;
      body?: string;
      imageUrl?: string;
      ctaLabel?: string;
      targetUrl?: string;
      durationDays?: number;
      maxImpressions?: number;
      directPaymentNgn?: number;
      isHouseAd?: boolean;
    };
    const headline = cleanAdText(body.headline, 90);
    const adBody = cleanAdText(body.body, 280);
    const sponsorName = cleanAdText(body.sponsorName, 50);
    const sponsorHandle = cleanAdText(body.sponsorHandle, 28).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'sponsor';
    const imageUrl = String(body.imageUrl || '').trim();
    const targetUrl = String(body.targetUrl || '').trim();
    const ctaRaw = cleanAdText(body.ctaLabel, 24) as AdCtaLabel;
    const ctaLabel: AdCtaLabel = ALLOWED_AD_CTAS.has(ctaRaw) ? ctaRaw : 'Learn More';

    if (sponsorName.length < 2 || headline.length < 4 || adBody.length < 8) {
      res.status(400).json({ ok: false, error: 'Sponsor name, headline, and description are required.' });
      return;
    }
    if (!isSafeAdTargetUrl(targetUrl)) {
      res.status(400).json({ ok: false, error: 'Enter a valid https:// destination URL or app link.' });
      return;
    }
    if (!isSafeAdImageUrl(imageUrl)) {
      res.status(400).json({ ok: false, error: 'Image URL must use https:// or an app media path.' });
      return;
    }
    const days = Math.min(365, Math.max(1, Math.round(Number(body.durationDays || 30))));
    const maxImpressions = Math.min(2_000_000, Math.max(100, Math.round(Number(body.maxImpressions || 25000))));
    const amountPaidNgn = Math.max(0, Math.min(100_000_000, Number(body.directPaymentNgn || 0)));
    const now = Date.now();
    const id = `ad_direct_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const campaign: AdCampaign = {
      id,
      ownerUid: authUser.uid,
      sponsorName,
      sponsorHandle,
      sponsorAvatar: '/icon.svg',
      headline,
      body: adBody,
      imageUrl,
      ctaLabel,
      targetUrl,
      packageId: 'house',
      amountPaidNgn,
      paystackRef: amountPaidNgn > 0 ? 'DIRECT_OWNER' : '',
      maxImpressions,
      impressions: 0,
      clicks: 0,
      status: 'active',
      isHouseAd: Boolean(body.isHouseAd && amountPaidNgn === 0),
      createdAtMs: now,
      expiresAtMs: now + days * 86_400_000,
    };
    adCampaigns.set(id, campaign);
    saveMonetizationStore();
    res.json({ ok: true, campaign });
  });

  app.patch('/api/owner/ads/:adId', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser || !isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(403).json({ ok: false, error: 'Owner access required.' });
      return;
    }
    const adId = String(req.params.adId || '').trim();
    const campaign = adCampaigns.get(adId);
    if (!campaign) {
      res.status(404).json({ ok: false, error: 'Ad campaign not found.' });
      return;
    }
    const body = (req.body || {}) as { status?: string };
    if (body.status && ['active', 'paused', 'ended'].includes(body.status)) {
      campaign.status = body.status as AdStatus;
    }
    saveMonetizationStore();
    res.json({ ok: true, campaign });
  });

  app.delete('/api/owner/ads/:adId', async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser || !isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(403).json({ ok: false, error: 'Owner access required.' });
      return;
    }
    const adId = String(req.params.adId || '').trim();
    if (!adCampaigns.has(adId)) {
      res.status(404).json({ ok: false, error: 'Ad campaign not found.' });
      return;
    }
    adCampaigns.delete(adId);
    saveMonetizationStore();
    res.json({ ok: true });
  });

  app.patch('/api/owner/monetization-settings', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser || !isOwnerLiveBypass(authUser.email, authUser.emailVerified)) {
      res.status(403).json({ ok: false, error: 'Owner access required.' });
      return;
    }
    const body = (req.body || {}) as Partial<MonetizationSettings>;
    if (typeof body.adsEnabled === 'boolean') {
      monetizationSettings.adsEnabled = body.adsEnabled;
    }
    if (typeof body.allowSelfServeAds === 'boolean') {
      monetizationSettings.allowSelfServeAds = body.allowSelfServeAds;
    }
    if (body.adsFrequency !== undefined) {
      const f = Math.round(Number(body.adsFrequency));
      if (!Number.isFinite(f) || f < 2 || f > 8) {
        res.status(400).json({ ok: false, error: 'Ad frequency must be between 2 and 8 posts.' });
        return;
      }
      monetizationSettings.adsFrequency = f;
    }
    if (body.adsenseClientId !== undefined) {
      const c = String(body.adsenseClientId || '').trim();
      if (!isValidAdsenseClientId(c)) {
        res.status(400).json({ ok: false, error: 'Google AdSense Publisher ID must look like ca-pub-1234567890123456.' });
        return;
      }
      monetizationSettings.adsenseClientId = c;
    }
    if (body.adsenseSlotId !== undefined) {
      const s = String(body.adsenseSlotId || '').trim();
      if (!isValidAdsenseSlotId(s)) {
        res.status(400).json({ ok: false, error: 'Google AdSense Slot ID must contain 6 to 16 digits.' });
        return;
      }
      monetizationSettings.adsenseSlotId = s;
    }
    saveMonetizationStore();
    res.json({ ok: true, settings: monetizationSettings });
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

  // Built-in Messenger Stickers & Animated GIFs (zero external API keys required)
  app.get('/api/chat/stickers', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const list = CHAT_STICKER_PACK.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.includes(q))
    ).map((item) => ({
      ...item,
      url: `/api/chat/asset/sticker/${item.id}`,
    }));
    res.json({ ok: true, items: list });
  });

  app.get('/api/chat/gifs', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const list = CHAT_GIF_PACK.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.includes(q))
    ).map((item) => ({
      ...item,
      url: `/api/chat/asset/gif/${item.id}`,
    }));
    res.json({ ok: true, items: list });
  });

  app.get('/api/chat/asset/:kind/:id', (req: Request, res: Response) => {
    const kind = (req.params.kind || '').trim().toLowerCase();
    const id = (req.params.id || '').replace(/\.(png|gif)$/i, '').trim().toLowerCase();
    const asset = getOrGenerateChatAsset(kind, id);
    if (!asset) {
      res.status(404).json({ error: 'Chat media asset not found.' });
      return;
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.data.length));
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).end(asset.data);
  });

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
  app.post('/api/wallet/bank/resolve', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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
  app.post('/api/wallet/bank-receive/account', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
    );
    res.setHeader('Cache-Control', 'no-store');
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
  app.post('/api/wallet/pin/set', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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

    const secResult = await loadUserSecuritySettings(authUser.uid, authUser.idToken);
    if (!secResult.ok) {
      res.status(secResult.status).json({
        error: secResult.error,
        quotaExceeded: secResult.quotaExceeded,
      });
      return;
    }

    const storedPinHash = secResult.security.pinHash;
    const authoritativeExistingHash =
      storedPinHash || (secResult.notFound ? existingPinHash || '' : '');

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
    updateCachedUserSecurity(authUser.uid, { pinHash });
    res.status(200).json({
      pinHash,
      pinUpdatedAt: new Date().toISOString(),
    });
  });

  // Verify 4-digit Wallet PIN against stored scrypt hash
  app.post('/api/wallet/pin/verify', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { pin, pinHash } = (req.body || {}) as { pin?: string; pinHash?: string };
    const secResult = await loadUserSecuritySettings(authUser.uid, authUser.idToken, {
      allowCacheFreshMs: 5 * 60_000,
    });
    if (!secResult.ok) {
      res.status(secResult.status).json({
        error: secResult.error,
        quotaExceeded: secResult.quotaExceeded,
      });
      return;
    }

    const authoritativePinHash = !secResult.notFound
      ? secResult.security.pinHash
      : pinHash || '';

    const check = checkAndVerifyUserPin(authUser.uid, pin, authoritativePinHash);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    res.status(200).json({ valid: true });
  });

  // Reset/recover a forgotten 4-digit Wallet PIN after fresh Firebase Auth verification (auth_time <= 5 min)
  app.post('/api/wallet/pin/recover', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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
    updateCachedUserSecurity(authUser.uid, { pinHash });
    res.status(200).json({
      ok: true,
      pinHash,
      pinUpdatedAt: new Date().toISOString(),
    });
  });

  // Issue single-use challenge for WebAuthn (Touch ID / Face ID / Windows Hello) or Android Keystore ECDSA
  app.post('/api/wallet/biometric/challenge', express.json({ limit: '8kb' }), stripPrototypePollution, async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required for biometric challenge.' });
      return;
    }
    const challenge = crypto.randomBytes(32).toString('base64url');
    const rpId = normalizeRequestRpId(req);
    const expiresAt = Date.now() + BIOMETRIC_CHALLENGE_TTL_MS;
    biometricChallenges.set(authUser.uid, { challenge, rpId, expiresAt });
    res.status(200).json({
      ok: true,
      challenge,
      rpId,
      expiresAt,
    });
  });

  // Validate & authorize registering an EC P-256 biometric public key (WebAuthn or Android BiometricPrompt)
  app.post('/api/wallet/biometric/register', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to enroll Fingerprint or Face ID.' });
      return;
    }

    const body = (req.body || {}) as {
      credentialId?: string;
      publicKey?: string;
      biometricType?: string;
      biometricLabel?: string;
      pin?: string;
    };

    const credentialId = typeof body.credentialId === 'string' ? body.credentialId.trim() : '';
    const biometricType = body.biometricType === 'android_ecdsa' ? 'android_ecdsa' : body.biometricType === 'webauthn' ? 'webauthn' : '';
    const biometricLabel = typeof body.biometricLabel === 'string' && body.biometricLabel.trim()
      ? body.biometricLabel.trim().slice(0, 60)
      : biometricType === 'android_ecdsa'
      ? 'Device Fingerprint / Face Unlock'
      : 'Passkey Touch ID / Face ID';

    if (!credentialId || credentialId.length > 512) {
      res.status(400).json({ error: 'Invalid biometric credential identifier.' });
      return;
    }
    if (!biometricType) {
      res.status(400).json({ error: 'Unsupported biometric authenticator type.' });
      return;
    }

    const parsedKey = extractEcP256SpkiPublicKey(body.publicKey || '');
    if (!parsedKey) {
      res.status(400).json({ error: 'Biometric public key must be a valid EC P-256 SPKI key.' });
      return;
    }

    const secResult = await loadUserSecuritySettings(authUser.uid, authUser.idToken);
    if (!secResult.ok) {
      res.status(secResult.status).json({
        error: secResult.error,
        quotaExceeded: secResult.quotaExceeded,
      });
      return;
    }

    const storedPinHash = secResult.security.pinHash;
    const authTimeSec = getIdTokenAuthTimeSec(authUser.idToken);
    const isFreshLogin = authTimeSec !== null && Math.floor(Date.now() / 1000) - authTimeSec <= 300;

    if (storedPinHash && !body.pin && !isFreshLogin) {
      res.status(403).json({ error: 'Enter your 4-digit Wallet PIN or re-authenticate to enable Fingerprint / Face ID.' });
      return;
    }
    if (storedPinHash && body.pin) {
      const pinCheck = checkAndVerifyUserPin(authUser.uid, body.pin, storedPinHash);
      if (!pinCheck.ok) {
        res.status(pinCheck.status).json({ error: pinCheck.error });
        return;
      }
    } else if (!storedPinHash && !isFreshLogin) {
      res.status(403).json({ error: 'Set your 4-digit Wallet PIN or sign in freshly before enabling Fingerprint / Face ID.' });
      return;
    }

    updateCachedUserSecurity(authUser.uid, {
      biometricCredentialId: credentialId,
      biometricPublicKey: parsedKey.normalizedBase64Url,
      biometricType,
    });

    res.status(200).json({
      ok: true,
      biometricCredentialId: credentialId,
      biometricPublicKey: parsedKey.normalizedBase64Url,
      biometricType,
      biometricLabel,
      biometricEnrolledAt: new Date().toISOString(),
    });
  });

  // Verify cryptographic signature from Fingerprint / Face ID and issue single-use 90s HMAC biometricToken
  app.post('/api/wallet/biometric/verify', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const challengeEntry = biometricChallenges.get(authUser.uid);
    biometricChallenges.delete(authUser.uid);
    if (!challengeEntry || challengeEntry.expiresAt <= Date.now()) {
      res.status(400).json({ error: 'Biometric challenge expired. Please try Fingerprint / Face ID again.' });
      return;
    }

    const secResult = await loadUserSecuritySettings(authUser.uid, authUser.idToken, {
      allowCacheFreshMs: 5 * 60_000,
    });
    if (!secResult.ok) {
      res.status(secResult.status).json({
        error: secResult.error,
        quotaExceeded: secResult.quotaExceeded,
      });
      return;
    }
    if (secResult.notFound) {
      res.status(400).json({ error: 'Fingerprint / Face ID is not enrolled for this wallet yet.' });
      return;
    }

    const storedPubKeyB64 = secResult.security.biometricPublicKey;
    const storedType = secResult.security.biometricType;
    const storedCredId = secResult.security.biometricCredentialId;
    if (!storedPubKeyB64 || !storedType || !storedCredId) {
      res.status(400).json({ error: 'Fingerprint / Face ID is not configured. Enable it in Wallet Security Settings first.' });
      return;
    }

    const parsedKey = extractEcP256SpkiPublicKey(storedPubKeyB64);
    if (!parsedKey) {
      res.status(400).json({ error: 'Stored biometric key is invalid. Re-enroll Fingerprint / Face ID in Settings.' });
      return;
    }

    const body = (req.body || {}) as {
      credentialId?: string;
      signature?: string;
      authenticatorData?: string;
      clientDataJSON?: string;
    };

    if (body.credentialId && body.credentialId.trim() !== storedCredId) {
      res.status(403).json({ error: 'Biometric credential does not match this wallet.' });
      return;
    }

    if (storedType === 'android_ecdsa') {
      const ok = verifyAndroidEcdsaSignature(parsedKey.key, challengeEntry.challenge, body.signature || '');
      if (!ok) {
        res.status(403).json({ error: 'Biometric signature verification failed.' });
        return;
      }
    } else if (storedType === 'webauthn') {
      const check = verifyWebAuthnAssertion(
        parsedKey.key,
        challengeEntry.challenge,
        challengeEntry.rpId,
        body.authenticatorData || '',
        body.clientDataJSON || '',
        body.signature || ''
      );
      if (!check.ok) {
        res.status(403).json({ error: check.error });
        return;
      }
    } else {
      res.status(400).json({ error: 'Unsupported stored biometric authenticator type.' });
      return;
    }

    const issued = issueBiometricToken(authUser.uid);
    res.status(200).json({
      ok: true,
      valid: true,
      biometricToken: issued.token,
      expiresAt: issued.expiresAt,
    });
  });

  // Step 1 for Wallet Funding: Initialize real Paystack NGN checkout (does NOT modify balance)
  app.post('/api/wallet/paystack/initialize', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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
  app.post('/api/wallet/paystack/verify', express.json({ limit: '16kb' }), stripPrototypePollution, async (req, res) => {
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
          customer?: {
            email?: string;
          };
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
      if (!data.metadata?.uid) {
        const paystackEmail = (data.customer?.email || '').trim().toLowerCase();
        const expectedAuthEmail = (authUser.email || '').trim().toLowerCase();
        const expectedSyntheticEmail = `${authUser.uid}@jnconnect.app`.toLowerCase();
        if (
          !paystackEmail ||
          (paystackEmail !== expectedAuthEmail && paystackEmail !== expectedSyntheticEmail)
        ) {
          res.status(403).json({
            ok: false,
            verified: false,
            gatewayStatus: 'failed',
            reference,
            error: 'This Paystack payment reference does not match your verified account.',
          });
          return;
        }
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
  app.post('/api/wallet/process', express.json({ limit: '32kb' }), stripPrototypePollution, async (req, res) => {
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
      biometricToken?: string;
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
      provider?: string;
      targetIdentifier?: string;
      packageName?: string;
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
    if (
      existingTxDoc.status === 'quota_exceeded' ||
      walletDoc.status === 'quota_exceeded' ||
      settingsDoc.status === 'quota_exceeded'
    ) {
      res.status(503).json({
        gatewayStatus: 'failed',
        quotaExceeded: true,
        error:
          'Database daily read limit reached (resets tomorrow at midnight Pacific). Wallet transfers and bill payments are paused until quota resets or the database plan is upgraded. Wallet balance was not changed.',
      });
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
        error: 'Wallet security is not configured yet. Set up your 4-digit PIN or Fingerprint / Face ID in Settings first.',
      });
      return;
    }

    const authoritativePinHash = readFirestoreString(settingsDoc.fields, 'pinHash');
    updateCachedUserSecurity(uid, {
      pinHash: authoritativePinHash,
      biometricCredentialId: readFirestoreString(settingsDoc.fields, 'biometricCredentialId'),
      biometricPublicKey: readFirestoreString(settingsDoc.fields, 'biometricPublicKey'),
      biometricType: readFirestoreString(settingsDoc.fields, 'biometricType'),
    });
    // Outgoing payments require EITHER a verified single-use cryptographic biometricToken OR Wallet PIN check
    if (body.biometricToken) {
      const bioCheck = verifyAndConsumeBiometricToken(uid, body.biometricToken);
      if (!bioCheck.ok) {
        res.status(bioCheck.status).json({ gatewayStatus: 'failed', error: bioCheck.error });
        return;
      }
    } else {
      const pinCheck = checkAndVerifyUserPin(uid, body.pin, authoritativePinHash);
      if (!pinCheck.ok) {
        res.status(pinCheck.status).json({ gatewayStatus: 'failed', error: pinCheck.error });
        return;
      }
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

        const entitlement = getProEntitlement(uid, authUser.email, authUser.emailVerified);
        const dailyUsed = getActiveDailyTransferTotal(uid);
        const dailyLimit = entitlement.limits.dailyBankTransferNgn;
        if (dailyUsed + amount > dailyLimit) {
          res.status(403).json({
            gatewayStatus: 'failed',
            error: entitlement.isPro
              ? `Daily bank transfer limit of ${formatNaira(dailyLimit)} reached.`
              : `Free accounts can transfer up to ${formatNaira(dailyLimit)} per day to banks. Upgrade to JN Pro for a ₦1,000,000 daily bank transfer limit.`,
          });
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
          clearPayoutHealthCache();
          const gwStatus = transferStatus === 'otp' ? 'pending' : 'failed';
          const trfMsg = (trfJson.message || '').trim();
          const otpHint =
            transferStatus === 'otp'
              ? "Paystack Transfer OTP is enabled on the Paystack account. Turn off 'Confirm transfers before sending (OTP)' in Paystack Dashboard → Settings → Preferences to allow instant bank transfers."
              : '';
          const starterHint =
            /starter|third party|registered business/i.test(trfMsg)
              ? 'Paystack Starter Businesses cannot send external bank payouts for users. Upgrade to a Registered Business in Paystack Dashboard to enable bank transfers.'
              : '';
          const balanceHint =
            /balance is not enough|insufficient|not enough/i.test(trfMsg)
              ? 'Paystack merchant NGN payout balance is currently too low for this bank transfer (your JN Wallet balance was NOT deducted). Card/bank deposits settle T+1 business day, or top up your Paystack Balance in Paystack Dashboard.'
              : '';
          const testModeHint =
            ps.isTestMode && /starter|third party|insufficient|balance|disabled/i.test(trfMsg)
              ? ' (Paystack Test Mode active — live payouts require a registered Paystack business & Live Secret Key sk_live_).'
              : '';
          res.status(402).json({
            gatewayStatus: gwStatus,
            error:
              otpHint ||
              starterHint ||
              balanceHint ||
              (trfMsg
                ? `${trfMsg}${testModeHint}`
                : `Paystack transfer status is ${transferStatus || 'unconfirmed'}. Wallet balance was not changed.`),
          });
          return;
        }

        clearPayoutHealthCache();
        recordDailyTransferTotal(uid, amount);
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
      } else if (txType === 'bill_pay') {
        const provider = (body.provider || 'JN Market Escrow').trim().slice(0, 80);
        if (amount < 100 || amount > 1_000_000) {
          res.status(400).json({ gatewayStatus: 'failed', error: 'Escrow payment must be between ₦100 and ₦1,000,000.' });
          return;
        }
        const targetId = (body.targetIdentifier || 'escrow_order').trim().slice(0, 80);
        const pkgName = (body.packageName || provider).trim().slice(0, 100);
        result = {
          ok: true,
          sandboxMode: false,
          reference: `JN-ESC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          idempotencyKey,
          provider,
          title: (cleanNote || `${provider} Payment`).slice(0, 120),
          counterpartyName: provider.slice(0, 80),
          counterpartyHandle: 'jn_escrow',
          targetIdentifier: targetId,
          packageName: pkgName,
          tokenCode: '',
          note: cleanNote || 'Protected JN Market Escrow hold',
          amount: Number(amount.toFixed(2)),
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
  app.post('/api/upload/init', express.json({ limit: '64kb' }), stripPrototypePollution, async (req, res) => {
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
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; img-src 'self'; sandbox");
    const wantsDownload = req.query.download === '1' || req.query.download === 'true';
    if (wantsDownload) {
      const rawName = typeof req.query.name === 'string' ? req.query.name : '';
      const safeBase = rawName
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || path.basename(filename, path.extname(filename));
      const safeExt = ext ? `.${ext}` : '';
      res.setHeader('Content-Disposition', `attachment; filename="${safeBase}${safeExt}"`);
      res.setHeader('Cache-Control', 'private, no-transform');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }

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
    'JN connect',
  ]);
  const ZIP_EXCLUDED_FILES = new Set([
    'keystore.properties',
    'local.properties',
    'google-services.json',
    '.DS_Store',
    'Thumbs.db',
    'desktop.ini',
  ]);

  function shouldSkipZipEntry(fullPath: string, name: string, isDir: boolean): boolean {
    if (path.resolve(fullPath) === UPLOAD_DIR) return true;
    if (isDir) {
      if (ZIP_EXCLUDED_DIRS.has(name) || name === 'aistudio') return true;
      if (/^(pk|sk)_(live|test)_/i.test(name)) return true;
      return false;
    }
    if (ZIP_EXCLUDED_FILES.has(name)) return true;
    if (/^\.jn-.*\.json$/i.test(name)) return true;
    if (name.startsWith('.env') && name !== '.env.example') return true;
    if (/\.(jks|keystore|p12|log|zip|apk|aab)$/i.test(name)) return true;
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
      const hasNonAscii = /[^\x20-\x7e]/.test(entry.name);
      const flags = hasNonAscii ? 0x0800 : 0;
      const crc = zlib.crc32(entry.data) >>> 0;
      const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
      const useDeflate = compressed.length < entry.data.length;
      const payload = useDeflate ? compressed : entry.data;
      const method = useDeflate ? 8 : 0;

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4); // version needed (PKZIP 2.0)
      localHeader.writeUInt16LE(flags, 6);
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
      centralHeader.writeUInt16LE(20, 4); // MS-DOS + PKZIP 2.0 for universal Android/Windows/Linux extractor support
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(flags, 8);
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
      centralHeader.writeUInt32LE(0x20, 38); // DOS archive bit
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

  const SAFE_EXPORT_TICKET = /^[0-9a-f]{64}$/;

  app.post('/api/export/project-zip-ticket', express.json({ limit: '16kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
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
      expiresAt: Date.now() + 3 * 60 * 1000,
      usesLeft: 2,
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
      if (!SAFE_EXPORT_TICKET.test(rawTicket)) {
        res.status(401).json({ error: 'Invalid or expired download ticket.' });
        return;
      }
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

  // =========================================================================
  // Background Push Notifications (Web Push RFC 8291/8292 + Android Inbox)
  // =========================================================================
  const normalizeEnvValue = (raw: string | undefined): string => {
    const trimmed = (raw || '').trim();
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      return trimmed.slice(1, -1).trim();
    }
    return trimmed;
  };
  const envVapidPublic = normalizeEnvValue(process.env.VAPID_PUBLIC_KEY);
  const envVapidPrivate = normalizeEnvValue(process.env.VAPID_PRIVATE_KEY);
  const envVapidSubject = normalizeEnvValue(process.env.VAPID_SUBJECT) || 'mailto:nmaju78@gmail.com';
  const vapidSubject = /^(mailto:|https:\/\/)/i.test(envVapidSubject)
    ? envVapidSubject
    : 'mailto:nmaju78@gmail.com';

  const VAPID_KEYS_FILE = path.join(UPLOAD_DIR, '.jn-vapid-keys.json');
  const PUSH_STATE_FILE = path.join(UPLOAD_DIR, '.jn-push-state.json');

  let vapidPersistent = false;
  let vapidKeys: { publicKey: string; privateKey: string } | null = null;
  if (envVapidPublic && envVapidPrivate) {
    try {
      webPush.setVapidDetails(vapidSubject, envVapidPublic, envVapidPrivate);
      vapidKeys = { publicKey: envVapidPublic, privateKey: envVapidPrivate };
      vapidPersistent = true;
    } catch {
      console.warn(
        '[push] Configured VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are invalid (expected URL-safe base64 65-byte public key and 32-byte private key). Falling back to persisted/generated keys.'
      );
    }
  }
  if (!vapidKeys) {
    try {
      if (fs.existsSync(VAPID_KEYS_FILE)) {
        const stored = JSON.parse(fs.readFileSync(VAPID_KEYS_FILE, 'utf-8')) as {
          publicKey?: string;
          privateKey?: string;
        };
        if (stored.publicKey && stored.privateKey) {
          webPush.setVapidDetails(vapidSubject, stored.publicKey, stored.privateKey);
          vapidKeys = { publicKey: stored.publicKey, privateKey: stored.privateKey };
          vapidPersistent = true;
        }
      }
    } catch {
      vapidKeys = null;
    }
  }
  if (!vapidKeys) {
    const generated = webPush.generateVAPIDKeys();
    webPush.setVapidDetails(vapidSubject, generated.publicKey, generated.privateKey);
    vapidKeys = generated;
    try {
      fs.writeFileSync(
        VAPID_KEYS_FILE,
        JSON.stringify({ publicKey: generated.publicKey, privateKey: generated.privateKey }),
        { mode: 0o600 }
      );
      vapidPersistent = true;
    } catch {
      vapidPersistent = false;
    }
  }

  type PushAlertType = 'message' | 'call' | 'payment' | 'like' | 'comment' | 'live' | 'system';

  interface StoredWebPushSub {
    id: string;
    uid: string;
    endpoint: string;
    keys: { p256dh: string; auth: string };
    platform: 'web' | 'android_pwa' | 'ios_pwa';
    prefs: {
      notifyLikes: boolean;
      notifyComments: boolean;
      notifyMessages: boolean;
      notifyPayments: boolean;
    };
    updatedAtMs: number;
  }

  interface PendingAndroidAlert {
    id: string;
    type: PushAlertType;
    title: string;
    body: string;
    url: string;
    createdAtMs: number;
  }

  interface AndroidDeviceTokenRecord {
    id: string;
    uid: string;
    tokenHashHex: string;
    prefs: {
      notifyLikes: boolean;
      notifyComments: boolean;
      notifyMessages: boolean;
      notifyPayments: boolean;
    };
    updatedAtMs: number;
  }

  const webPushSubsByUid = new Map<string, Map<string, StoredWebPushSub>>();
  const pendingAlertsByUid = new Map<string, PendingAndroidAlert[]>();
  const androidTokensByHash = new Map<string, AndroidDeviceTokenRecord>();
  const androidTokenHashesByUid = new Map<string, Set<string>>();
  const pushRateLimits = new Map<string, number[]>();

  try {
    if (fs.existsSync(PUSH_STATE_FILE)) {
      const rawPush = JSON.parse(fs.readFileSync(PUSH_STATE_FILE, 'utf-8')) as {
        webPushSubs?: Array<StoredWebPushSub>;
        pendingAlerts?: Record<string, PendingAndroidAlert[]>;
        androidTokens?: Array<AndroidDeviceTokenRecord>;
      };
      if (Array.isArray(rawPush.webPushSubs)) {
        for (const sub of rawPush.webPushSubs) {
          if (!sub?.uid || !sub?.id || !sub?.endpoint) continue;
          let map = webPushSubsByUid.get(sub.uid);
          if (!map) {
            map = new Map<string, StoredWebPushSub>();
            webPushSubsByUid.set(sub.uid, map);
          }
          map.set(sub.id, sub);
        }
      }
      if (rawPush.pendingAlerts && typeof rawPush.pendingAlerts === 'object') {
        for (const [targetUid, arr] of Object.entries(rawPush.pendingAlerts)) {
          if (Array.isArray(arr) && arr.length > 0) {
            pendingAlertsByUid.set(targetUid, arr.slice(-25));
          }
        }
      }
      if (Array.isArray(rawPush.androidTokens)) {
        for (const rec of rawPush.androidTokens) {
          if (!rec?.uid || !rec?.tokenHashHex) continue;
          androidTokensByHash.set(rec.tokenHashHex, rec);
          let set = androidTokenHashesByUid.get(rec.uid);
          if (!set) {
            set = new Set<string>();
            androidTokenHashesByUid.set(rec.uid, set);
          }
          set.add(rec.tokenHashHex);
        }
      }
    }
  } catch {
    // Start with empty push maps if disk cache cannot be read
  }

  let pushSaveTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleSavePushState() {
    if (pushSaveTimer) return;
    pushSaveTimer = setTimeout(() => {
      pushSaveTimer = null;
      try {
        const webPushSubs: StoredWebPushSub[] = [];
        for (const userMap of webPushSubsByUid.values()) {
          for (const sub of userMap.values()) {
            webPushSubs.push(sub);
          }
        }
        const pendingAlerts: Record<string, PendingAndroidAlert[]> = {};
        for (const [u, arr] of pendingAlertsByUid.entries()) {
          if (arr.length > 0) pendingAlerts[u] = arr.slice(-25);
        }
        const androidTokens = Array.from(androidTokensByHash.values());
        fs.writeFileSync(
          PUSH_STATE_FILE,
          JSON.stringify({ webPushSubs, pendingAlerts, androidTokens }),
          { mode: 0o600 }
        );
      } catch {
        // Non-fatal disk persistence warning
      }
    }, 500);
    pushSaveTimer.unref?.();
  }

  function isSafePushEndpoint(rawUrl: string): boolean {
    if (!rawUrl || rawUrl.length > 1024) return false;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return false;
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('[fc') ||
      host.startsWith('[fd') ||
      host.startsWith('[fe80')
    ) {
      return false;
    }
    return true;
  }

  function sanitizeRelativeAppUrl(raw: unknown): string {
    if (typeof raw !== 'string') return '/';
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.length > 200) return '/';
    if (/[\r\n<>"]/.test(trimmed)) return '/';
    return trimmed;
  }

  function allowsAlertType(
    prefs: { notifyLikes: boolean; notifyComments: boolean; notifyMessages: boolean; notifyPayments: boolean },
    type: PushAlertType
  ): boolean {
    switch (type) {
      case 'like':
        return prefs.notifyLikes;
      case 'comment':
        return prefs.notifyComments;
      case 'message':
      case 'call':
        return prefs.notifyMessages;
      case 'payment':
        return prefs.notifyPayments;
      default:
        return true;
    }
  }

  function checkPushRateLimit(uid: string, maxPerMin = 40): boolean {
    const now = Date.now();
    const arr = (pushRateLimits.get(uid) || []).filter((t) => now - t < 60_000);
    if (arr.length >= maxPerMin) {
      pushRateLimits.set(uid, arr);
      return false;
    }
    arr.push(now);
    pushRateLimits.set(uid, arr);
    return true;
  }

  function hashPollToken(token: string): string {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  }

  function findAndroidTokenRecord(rawToken: string): AndroidDeviceTokenRecord | null {
    if (!/^jnp_[a-f0-9]{64}$/.test(rawToken)) return null;
    const candidateHash = hashPollToken(rawToken);
    const candidateBuf = Buffer.from(candidateHash, 'hex');
    for (const [storedHash, rec] of androidTokensByHash.entries()) {
      const storedBuf = Buffer.from(storedHash, 'hex');
      if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
        return rec;
      }
    }
    return null;
  }

  async function dispatchBackgroundAlert(
    targetUid: string,
    alert: { type: PushAlertType; title: string; body: string; url: string; tag?: string }
  ): Promise<{ webDelivered: number; androidQueued: boolean }> {
    const safeTitle = String(alert.title || 'JN CONNECT').trim().slice(0, 80) || 'JN CONNECT';
    const safeBody = String(alert.body || '').trim().slice(0, 200);
    const safeUrl = sanitizeRelativeAppUrl(alert.url);
    const safeTag = typeof alert.tag === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(alert.tag)
      ? alert.tag
      : `jn-${alert.type}`;
    const alertId = `nt_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;

    // Queue for native Android WorkManager background polling (respects user prefs)
    let androidQueued = false;
    const tokenHashes = androidTokenHashesByUid.get(targetUid);
    if (tokenHashes && tokenHashes.size > 0) {
      let allowForAnyAndroidDevice = false;
      for (const h of tokenHashes) {
        const rec = androidTokensByHash.get(h);
        if (rec && allowsAlertType(rec.prefs, alert.type)) {
          allowForAnyAndroidDevice = true;
          break;
        }
      }
      if (allowForAnyAndroidDevice) {
        const queue = pendingAlertsByUid.get(targetUid) || [];
        queue.push({
          id: alertId,
          type: alert.type,
          title: safeTitle,
          body: safeBody,
          url: safeUrl,
          createdAtMs: Date.now(),
        });
        while (queue.length > 25) queue.shift();
        pendingAlertsByUid.set(targetUid, queue);
        androidQueued = true;
        scheduleSavePushState();
      }
    }

    // Fan out encrypted Web Push payloads to all registered browser/PWA endpoints
    let webDelivered = 0;
    const userSubs = webPushSubsByUid.get(targetUid);
    if (userSubs && userSubs.size > 0) {
      const payload = JSON.stringify({
        id: alertId,
        type: alert.type,
        title: safeTitle,
        body: safeBody,
        url: safeUrl,
        tag: safeTag,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        createdAtMs: Date.now(),
      });
      const deliveries = Array.from(userSubs.entries()).map(async ([subId, sub]) => {
        if (!allowsAlertType(sub.prefs, alert.type)) return;
        try {
          await webPush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            payload,
            { TTL: alert.type === 'call' ? 60 : 86400, urgency: alert.type === 'call' || alert.type === 'message' || alert.type === 'payment' ? 'high' : 'normal' }
          );
          webDelivered += 1;
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            userSubs.delete(subId);
            scheduleSavePushState();
          }
        }
      });
      await Promise.allSettled(deliveries);
      if (userSubs.size === 0) {
        webPushSubsByUid.delete(targetUid);
        scheduleSavePushState();
      }
    }

    return { webDelivered, androidQueued };
  }

  // Expose public VAPID key (never private key)
  app.get('/api/push/public-key', (_req: Request, res: Response) => {
    res.status(200).json({
      publicKey: vapidKeys!.publicKey,
      persistent: vapidPersistent,
    });
  });

  // Register or refresh a Web Push subscription for the signed-in user
  app.post('/api/push/subscribe', express.json({ limit: '16kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as {
      subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
      platform?: unknown;
      prefs?: Partial<{ notifyLikes: unknown; notifyComments: unknown; notifyMessages: unknown; notifyPayments: unknown }>;
    };
    const endpoint = typeof body?.subscription?.endpoint === 'string' ? body.subscription.endpoint.trim() : '';
    const p256dh = typeof body?.subscription?.keys?.p256dh === 'string' ? body.subscription.keys.p256dh.trim() : '';
    const authKey = typeof body?.subscription?.keys?.auth === 'string' ? body.subscription.keys.auth.trim() : '';
    if (!isSafePushEndpoint(endpoint) || p256dh.length < 20 || p256dh.length > 256 || authKey.length < 10 || authKey.length > 128) {
      res.status(400).json({ error: 'Invalid push subscription details.' });
      return;
    }
    const platform: 'web' | 'android_pwa' | 'ios_pwa' =
      body?.platform === 'android_pwa' || body?.platform === 'ios_pwa' ? body.platform : 'web';
    const subId = 'wp_' + crypto.createHash('sha256').update(`${authUser.uid}:${endpoint}`, 'utf8').digest('hex').slice(0, 28);
    const prefs = {
      notifyLikes: body?.prefs?.notifyLikes !== false,
      notifyComments: body?.prefs?.notifyComments !== false,
      notifyMessages: body?.prefs?.notifyMessages !== false,
      notifyPayments: body?.prefs?.notifyPayments !== false,
    };

    let userSubs = webPushSubsByUid.get(authUser.uid);
    if (!userSubs) {
      userSubs = new Map<string, StoredWebPushSub>();
      webPushSubsByUid.set(authUser.uid, userSubs);
    }
    // Bound max devices per user to prevent unbounded memory growth
    if (userSubs.size >= 12 && !userSubs.has(subId)) {
      const oldestKey = userSubs.keys().next().value;
      if (oldestKey) userSubs.delete(oldestKey);
    }
    userSubs.set(subId, {
      id: subId,
      uid: authUser.uid,
      endpoint,
      keys: { p256dh, auth: authKey },
      platform,
      prefs,
      updatedAtMs: Date.now(),
    });
    scheduleSavePushState();

    res.status(200).json({ ok: true, id: subId });
  });

  // Unsubscribe a Web Push endpoint
  app.delete('/api/push/subscribe', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as { endpoint?: unknown };
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    const userSubs = webPushSubsByUid.get(authUser.uid);
    if (userSubs) {
      if (endpoint) {
        const subId = 'wp_' + crypto.createHash('sha256').update(`${authUser.uid}:${endpoint}`, 'utf8').digest('hex').slice(0, 28);
        userSubs.delete(subId);
      } else {
        userSubs.clear();
      }
      if (userSubs.size === 0) webPushSubsByUid.delete(authUser.uid);
      scheduleSavePushState();
    }
    res.status(200).json({ ok: true });
  });

  // Register a native Android device for background WorkManager notification delivery
  app.post('/api/push/register-android', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as {
      deviceId?: unknown;
      prefs?: Partial<{ notifyLikes: unknown; notifyComments: unknown; notifyMessages: unknown; notifyPayments: unknown }>;
    };
    const rawDeviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : 'default';
    const deviceId = /^[a-zA-Z0-9_-]{3,64}$/.test(rawDeviceId) ? rawDeviceId : 'default';
    const prefs = {
      notifyLikes: body?.prefs?.notifyLikes !== false,
      notifyComments: body?.prefs?.notifyComments !== false,
      notifyMessages: body?.prefs?.notifyMessages !== false,
      notifyPayments: body?.prefs?.notifyPayments !== false,
    };

    const existingHashes = androidTokenHashesByUid.get(authUser.uid) || new Set<string>();
    for (const h of Array.from(existingHashes)) {
      const rec = androidTokensByHash.get(h);
      if (rec && rec.id === deviceId) {
        androidTokensByHash.delete(h);
        existingHashes.delete(h);
      }
    }
    const pollToken = `jnp_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHashHex = hashPollToken(pollToken);
    androidTokensByHash.set(tokenHashHex, {
      id: deviceId,
      uid: authUser.uid,
      tokenHashHex,
      prefs,
      updatedAtMs: Date.now(),
    });
    existingHashes.add(tokenHashHex);
    while (existingHashes.size > 6) {
      const oldest = existingHashes.values().next().value;
      if (oldest) {
        existingHashes.delete(oldest);
        androidTokensByHash.delete(oldest);
      }
    }
    androidTokenHashesByUid.set(authUser.uid, existingHashes);
    scheduleSavePushState();

    res.status(200).json({ ok: true, pollToken, deviceId });
  });

  // Update notification preferences for existing registered Web/Android devices
  app.post('/api/push/preferences', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as Partial<{ notifyLikes: unknown; notifyComments: unknown; notifyMessages: unknown; notifyPayments: unknown }>;
    const prefs = {
      notifyLikes: body?.notifyLikes !== false,
      notifyComments: body?.notifyComments !== false,
      notifyMessages: body?.notifyMessages !== false,
      notifyPayments: body?.notifyPayments !== false,
    };
    const userSubs = webPushSubsByUid.get(authUser.uid);
    if (userSubs) {
      for (const sub of userSubs.values()) {
        sub.prefs = prefs;
        sub.updatedAtMs = Date.now();
      }
    }
    const hashes = androidTokenHashesByUid.get(authUser.uid);
    if (hashes) {
      for (const h of hashes) {
        const rec = androidTokensByHash.get(h);
        if (rec) {
          rec.prefs = prefs;
          rec.updatedAtMs = Date.now();
        }
      }
    }
    scheduleSavePushState();
    res.status(200).json({ ok: true });
  });

  // Revoke Android background poll token on sign-out or disabling alerts
  app.post('/api/push/unregister-android', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const hashes = androidTokenHashesByUid.get(authUser.uid);
    if (hashes) {
      for (const h of hashes) {
        androidTokensByHash.delete(h);
      }
      androidTokenHashesByUid.delete(authUser.uid);
      scheduleSavePushState();
    }
    res.status(200).json({ ok: true });
  });

  // Fetch & optionally acknowledge pending alerts for native Android background worker
  app.get('/api/notifications/pending', async (req: Request, res: Response) => {
    const header = (req.headers.authorization || '').trim();
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    let uid: string | null = null;
    if (bearer.startsWith('jnp_')) {
      const rec = findAndroidTokenRecord(bearer);
      uid = rec ? rec.uid : null;
    } else if (bearer) {
      const authUser = await verifyFirebaseAuth(header);
      uid = authUser ? authUser.uid : null;
    }
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ackParam = typeof req.query.ack === 'string' ? req.query.ack.trim() : '';
    let queue = pendingAlertsByUid.get(uid) || [];
    if (ackParam) {
      const ackSet = new Set(ackParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50));
      queue = queue.filter((a) => !ackSet.has(a.id));
      pendingAlertsByUid.set(uid, queue);
      scheduleSavePushState();
    }
    const alerts = queue.slice(0, 15);
    res.status(200).json({ ok: true, alerts });
  });

  // Send a test background notification to the signed-in user's registered devices
  app.post('/api/push/test', express.json({ limit: '4kb' }), async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkPushRateLimit(`test:${authUser.uid}`, 10)) {
      res.status(429).json({ error: 'Please wait a moment before sending another test alert.' });
      return;
    }
    const result = await dispatchBackgroundAlert(authUser.uid, {
      type: 'system',
      title: 'JN CONNECT Notifications Ready',
      body: 'You will now get alerts for messages, calls, payments, and activity even when the app is closed.',
      url: '/?tab=settings',
      tag: 'jn-test',
    });
    res.status(200).json({ ok: true, ...result });
  });

  // Send a validated background notification to another member (messages, payments, likes, comments, live)
  app.post('/api/push/send', express.json({ limit: '8kb' }), stripPrototypePollution, async (req: Request, res: Response) => {
    const authUser = await verifyFirebaseAuth(extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkPushRateLimit(authUser.uid, 40)) {
      res.status(429).json({ error: 'Notification rate limit exceeded.' });
      return;
    }
    const body = req.body as {
      targetUid?: unknown;
      type?: unknown;
      title?: unknown;
      body?: unknown;
      url?: unknown;
      tag?: unknown;
    };
    const targetUid = typeof body?.targetUid === 'string' ? body.targetUid.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid) || targetUid === authUser.uid) {
      res.status(400).json({ error: 'Invalid target user.' });
      return;
    }
    const allowedTypes = new Set<PushAlertType>(['message', 'call', 'payment', 'like', 'comment', 'live']);
    const type: PushAlertType =
      typeof body?.type === 'string' && allowedTypes.has(body.type as PushAlertType)
        ? (body.type as PushAlertType)
        : 'message';
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 80) : 'JN CONNECT';
    const messageBody = typeof body?.body === 'string' ? body.body.trim().slice(0, 200) : '';
    if (!title || !messageBody) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }
    const result = await dispatchBackgroundAlert(targetUid, {
      type,
      title,
      body: messageBody,
      url: sanitizeRelativeAppUrl(body?.url),
      tag: typeof body?.tag === 'string' ? body.tag : undefined,
    });
    res.status(200).json({ ok: true, ...result });
  });

  registerCommunityRoutes(app, {
    uploadDir: UPLOAD_DIR,
    extractFirebaseAuthHeader,
    verifyFirebaseAuth,
    stripPrototypePollution,
    getPaystackConfig,
    getFirestoreDoc: (docPath, idToken) =>
      getFirestoreDoc(docPath, idToken) as Promise<{
        status: 'found' | 'not_found' | 'forbidden' | 'quota_exceeded' | 'error';
        fields: Record<string, unknown> | null;
      }>,
    readFirestoreString: (fields, key) =>
      readFirestoreString(fields as Record<string, FirestoreRestValue> | null, key),
    readFirestoreNumber: (fields, key) =>
      readFirestoreNumber(fields as Record<string, FirestoreRestValue> | null, key),
    readFirestoreBoolean: (fields, key) => {
      const val = (fields as Record<string, FirestoreRestValue> | null)?.[key]?.booleanValue;
      return typeof val === 'boolean' ? val : null;
    },
    getOrCreateCoinWallet,
    saveLiveGiftsStore,
    coinValueNgn: LIVE_COIN_VALUE_NGN,
    creatorGiftShareRate: CREATOR_GIFT_SHARE_RATE,
    dispatchBackgroundAlert: async (targetUid, payload) => {
      const result = await dispatchBackgroundAlert(targetUid, {
        ...payload,
        url: payload.url || '/',
      });
      const sent = result.webDelivered + (result.androidQueued ? 1 : 0);
      return { sent, failed: 0, removed: 0, total: sent };
    },
  });

  registerAiRoutes(app, {
    extractFirebaseAuthHeader,
    verifyFirebaseAuth,
    stripPrototypePollution,
    uploadDir: UPLOAD_DIR,
    hydrateMedia: hydrateMediaFromFirestore,
    persistMedia: persistMediaToFirestore,
  });

  // Return JSON 404 for unmatched /api routes instead of SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Always return JSON errors for /api routes without leaking internal 5xx details
  app.use('/api', (err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json({ error: 'Request payload exceeded server size limit.' });
      return;
    }
    const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = status >= 500 ? 'Internal server error.' : (err.message || 'Invalid request.');
    res.status(status).json({ error: message });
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

  type WsLiveLayoutMode = 'solo' | 'split' | 'game_pip' | 'multi_grid';
  type WsLiveBroadcastSource = 'camera' | 'game_screen' | 'camera_plus_game';

  const normalizeWsLayoutMode = (raw: unknown): WsLiveLayoutMode => {
    const val = typeof raw === 'string' ? raw : '';
    return val === 'split' || val === 'game_pip' || val === 'multi_grid' ? val : 'solo';
  };

  const normalizeWsBroadcastSource = (raw: unknown): WsLiveBroadcastSource => {
    const val = typeof raw === 'string' ? raw : '';
    return val === 'game_screen' || val === 'camera_plus_game' ? val : 'camera';
  };

  interface LiveHostPeer {
    clientId: string;
    uid: string;
    ws: WebSocket;
    videoEnabled: boolean;
    audioEnabled: boolean;
    layoutMode: WsLiveLayoutMode;
    broadcastSource: WsLiveBroadcastSource;
    gameTitle: string;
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
  const liveWss = new WebSocketServer({ noServer: true, maxPayload: 350 * 1024 });
  const SAFE_WS_FRAME_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;

  const safeWsSend = (ws: WebSocket, payload: Record<string, unknown>) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  broadcastLiveGiftToRoom = (streamId: string, payload: Record<string, unknown>) => {
    const room = liveRooms.get(streamId);
    if (!room) return;
    if (room.host) safeWsSend(room.host.ws, payload);
    for (const viewer of room.viewers.values()) {
      safeWsSend(viewer.ws, payload);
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
      layoutMode: room.host?.layoutMode ?? 'solo',
      broadcastSource: room.host?.broadcastSource ?? 'camera',
      gameTitle: room.host?.gameTitle ?? '',
    };
    if (room.host) safeWsSend(room.host.ws, payload);
    for (const viewer of room.viewers.values()) {
      safeWsSend(viewer.ws, payload);
    }
  };

  const chatWss = new WebSocketServer({ noServer: true, maxPayload: 300 * 1024 });
  const chatOnlineSockets = new Map<string, Set<WebSocket>>();
  const chatLastSeenByUid = new Map<string, number>();

  const getPresenceSnapshot = () => {
    const onlineUids = Array.from(chatOnlineSockets.keys());
    const lastSeenByUid: Record<string, number> = {};
    for (const [uid, ts] of chatLastSeenByUid.entries()) {
      if (!chatOnlineSockets.has(uid)) {
        lastSeenByUid[uid] = ts;
      }
    }
    return { onlineUids, lastSeenByUid };
  };

  const broadcastChatPresence = () => {
    const payload = { type: 'presence', ...getPresenceSnapshot() };
    for (const sockets of chatOnlineSockets.values()) {
      for (const client of sockets) {
        safeWsSend(client, payload);
      }
    }
  };

  const pingInterval = setInterval(() => {
    for (const client of liveWss.clients) {
      if (client.readyState === client.OPEN) {
        client.ping();
      }
    }
    for (const client of chatWss.clients) {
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
    let msgWindowStart = Date.now();
    let msgCountInWindow = 0;

    ws.on('message', async (raw) => {
      const now = Date.now();
      if (now - msgWindowStart > 2000) {
        msgWindowStart = now;
        msgCountInWindow = 0;
      }
      msgCountInWindow += 1;
      if (msgCountInWindow > 40) {
        return;
      }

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

        const streamDoc = await getFirestoreDoc(`liveStreams/${streamId}`, authUser.idToken);
        if (streamDoc.status !== 'found' || !streamDoc.fields) {
          safeWsSend(ws, { type: 'error', message: 'Live broadcast session not found or unavailable.' });
          ws.close();
          return;
        }
        const streamStatus = readFirestoreString(streamDoc.fields, 'status');
        const streamHostUid = readFirestoreString(streamDoc.fields, 'hostUid');
        if (streamStatus !== 'live') {
          safeWsSend(ws, { type: 'error', message: 'This live broadcast has already ended.' });
          ws.close();
          return;
        }

        if (role === 'host') {
          if (streamHostUid !== authUser.uid) {
            safeWsSend(ws, {
              type: 'error',
              message: 'Only the creator of this live room can broadcast as host.',
            });
            ws.close();
            return;
          }
          const ownerBypass = isOwnerLiveBypass(authUser.email, authUser.emailVerified);
          const entitlement = getProEntitlement(authUser.uid, authUser.email, authUser.emailVerified);
          const profDoc = await getFirestoreDoc(`publicProfiles/${authUser.uid}`, authUser.idToken);
          const followersCount = readFirestoreNumber(profDoc.fields, 'followersCount') ?? 0;
          const createdAtMs = readFirestoreTimestampMs(profDoc.fields, 'createdAt');
          const eligibility = computeLiveEligibility(followersCount, createdAtMs, ownerBypass, entitlement.isPro && !ownerBypass);
          if (!eligibility.eligible) {
            safeWsSend(ws, {
              type: 'error',
              message: 'Going Live requires JN Pro, 2,000+ followers/friends, or a 7-month-old account.',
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
          const layoutMode = normalizeWsLayoutMode(msg.layoutMode);
          const broadcastSource = normalizeWsBroadcastSource(msg.broadcastSource);
          const gameTitle = typeof msg.gameTitle === 'string' ? msg.gameTitle.trim().slice(0, 60) : '';
          room.host = {
            clientId,
            uid: authUser.uid,
            ws,
            videoEnabled,
            audioEnabled,
            layoutMode,
            broadcastSource,
            gameTitle,
          };
          safeWsSend(ws, {
            type: 'joined',
            clientId,
            role: 'host',
            streamId,
            layoutMode,
            broadcastSource,
            gameTitle,
          });
          for (const viewer of room.viewers.values()) {
            safeWsSend(viewer.ws, {
              type: 'host-online',
              videoEnabled,
              audioEnabled,
              layoutMode,
              broadcastSource,
              gameTitle,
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
            layoutMode: room.host?.layoutMode ?? 'solo',
            broadcastSource: room.host?.broadcastSource ?? 'camera',
            gameTitle: room.host?.gameTitle ?? '',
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
      } else if (type === 'host-layout' && joinedRole === 'host' && room.host) {
        room.host.layoutMode = normalizeWsLayoutMode(msg.layoutMode);
        room.host.broadcastSource = normalizeWsBroadcastSource(msg.broadcastSource);
        room.host.gameTitle = typeof msg.gameTitle === 'string' ? msg.gameTitle.trim().slice(0, 60) : '';
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, {
            type: 'host-layout',
            layoutMode: room.host.layoutMode,
            broadcastSource: room.host.broadcastSource,
            gameTitle: room.host.gameTitle,
          });
        }
        broadcastLiveRoomState(joinedStreamId);
      } else if (type === 'live-frame') {
        const slot = msg.slot === 'game' ? 'game' : msg.slot === 'guest' ? 'guest' : 'cam';
        if ((slot === 'cam' || slot === 'game') && joinedRole !== 'host') {
          return;
        }
        const frameData = typeof msg.data === 'string' ? msg.data : '';
        if (!frameData || frameData.length > 240_000 || !SAFE_WS_FRAME_REGEX.test(frameData)) return;
        const senderName = typeof msg.senderName === 'string' ? msg.senderName.trim().slice(0, 60) : '';
        const payload = {
          type: 'live-frame',
          senderUid: joinedUid,
          senderClientId: clientId,
          senderName,
          slot,
          data: frameData,
        };
        if (room.host && room.host.ws !== ws) {
          safeWsSend(room.host.ws, payload);
        }
        for (const viewer of room.viewers.values()) {
          if (viewer.ws !== ws) {
            safeWsSend(viewer.ws, payload);
          }
        }
      } else if (type === 'reaction') {
        const emoji = typeof msg.emoji === 'string' ? msg.emoji.slice(0, 8) : '❤️';
        const senderName = typeof msg.senderName === 'string' ? msg.senderName.slice(0, 40) : '';
        const payload = { type: 'reaction', emoji, senderName };
        if (room.host) safeWsSend(room.host.ws, payload);
        for (const viewer of room.viewers.values()) {
          safeWsSend(viewer.ws, payload);
        }
      } else if (type === 'gift') {
        // Gifts are broadcast strictly by POST /api/live/gifts/send after payment/balance check.
        return;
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

  interface PendingCallInviteRecord {
    callId: string;
    fromUid: string;
    targetUid: string;
    payload: Record<string, unknown>;
    expiresAtMs: number;
    unavailableTimer: NodeJS.Timeout;
  }

  const pendingCallInvitesByTarget = new Map<string, Map<string, PendingCallInviteRecord>>();

  const clearPendingCallInvite = (targetUid: string, callId: string) => {
    const map = pendingCallInvitesByTarget.get(targetUid);
    if (!map) return;
    const rec = map.get(callId);
    if (rec) {
      clearTimeout(rec.unavailableTimer);
      map.delete(callId);
    }
    if (map.size === 0) pendingCallInvitesByTarget.delete(targetUid);
  };

  // Keep WebSockets alive through reverse proxies (Cloud Run / nginx idle timeout)
  const wsAliveMap = new WeakMap<WebSocket, boolean>();
  const wsHeartbeatTimer = setInterval(() => {
    for (const sockets of chatOnlineSockets.values()) {
      for (const client of sockets) {
        if (wsAliveMap.get(client) === false) {
          client.terminate();
          continue;
        }
        wsAliveMap.set(client, false);
        try {
          client.ping();
        } catch {
          client.terminate();
        }
      }
    }
  }, 25_000);
  wsHeartbeatTimer.unref?.();

  chatWss.on('connection', (ws: WebSocket) => {
    let authedUid = '';
    let msgWindowStart = Date.now();
    let msgCountInWindow = 0;
    wsAliveMap.set(ws, true);
    ws.on('pong', () => {
      wsAliveMap.set(ws, true);
    });

    ws.on('message', async (raw) => {
      wsAliveMap.set(ws, true);
      const now = Date.now();
      if (now - msgWindowStart > 2000) {
        msgWindowStart = now;
        msgCountInWindow = 0;
      }
      msgCountInWindow += 1;
      if (msgCountInWindow > 120) {
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        safeWsSend(ws, { type: 'pong', ts: now });
        return;
      }

      if (type === 'auth') {
        const idToken = typeof msg.idToken === 'string' ? msg.idToken.trim() : '';
        if (!idToken) {
          safeWsSend(ws, { type: 'error', message: 'Missing auth token.' });
          ws.close();
          return;
        }
        const authUser = await verifyFirebaseAuth(idToken);
        if (!authUser) {
          safeWsSend(ws, { type: 'error', message: 'Authentication expired.' });
          ws.close();
          return;
        }
        if (authedUid && authedUid !== authUser.uid) {
          const prevSet = chatOnlineSockets.get(authedUid);
          prevSet?.delete(ws);
          if (prevSet && prevSet.size === 0) chatOnlineSockets.delete(authedUid);
        }
        authedUid = authUser.uid;
        let userSockets = chatOnlineSockets.get(authedUid);
        const wasOffline = !userSockets || userSockets.size === 0;
        if (!userSockets) {
          userSockets = new Set<WebSocket>();
          chatOnlineSockets.set(authedUid, userSockets);
        }
        userSockets.add(ws);
        chatLastSeenByUid.set(authedUid, Date.now());
        safeWsSend(ws, {
          type: 'auth-ok',
          uid: authedUid,
          ...getPresenceSnapshot(),
        });
        if (wasOffline) {
          broadcastChatPresence();
        }
        // Deliver any queued call invites that arrived while reconnecting
        const queuedCalls = pendingCallInvitesByTarget.get(authedUid);
        if (queuedCalls && queuedCalls.size > 0) {
          for (const [cid, rec] of Array.from(queuedCalls.entries())) {
            if (rec.expiresAtMs > Date.now()) {
              safeWsSend(ws, rec.payload);
            }
            clearPendingCallInvite(authedUid, cid);
          }
        }
        return;
      }

      if (!authedUid) return;

      if (type === 'typing' || type === 'read') {
        const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
        const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId.trim() : '';
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid) || !/^[a-zA-Z0-9_-]{3,260}$/.test(conversationId)) return;
        const targetSockets = chatOnlineSockets.get(targetUid);
        if (!targetSockets || targetSockets.size === 0) return;

        const outbound =
          type === 'typing'
            ? {
                type: 'typing',
                conversationId,
                uid: authedUid,
                isTyping: Boolean(msg.isTyping),
              }
            : {
                type: 'read',
                conversationId,
                uid: authedUid,
                readAtMs: Date.now(),
              };

        for (const peerWs of targetSockets) {
          safeWsSend(peerWs, outbound);
        }
        return;
      }

      // 1:1 Messenger Audio & Video Call signaling + adaptive media fallback relay
      const callTypes = new Set([
        'call-invite',
        'call-accept',
        'call-decline',
        'call-busy',
        'call-end',
        'call-offer',
        'call-answer',
        'call-ice',
        'call-media-state',
        'call-frame',
        'call-audio',
      ]);
      if (callTypes.has(type)) {
        const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
        const callId = typeof msg.callId === 'string' ? msg.callId.trim() : '';
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid) || !/^[a-zA-Z0-9_-]{6,80}$/.test(callId)) return;
        if (targetUid === authedUid) return;

        // Normalize BOTH Web and Android field names so cross-platform calls always match
        const normalizedMode = msg.callMode === 'video' || msg.mode === 'video' ? 'video' : 'audio';
        const normalizedCallerName =
          typeof msg.callerName === 'string' && msg.callerName.trim()
            ? msg.callerName.trim().slice(0, 60)
            : typeof msg.fromName === 'string' && msg.fromName.trim()
            ? msg.fromName.trim().slice(0, 60)
            : 'JN Member';
        const normalizedCallerHandle =
          typeof msg.callerHandle === 'string' && msg.callerHandle.trim()
            ? msg.callerHandle.trim().slice(0, 30)
            : typeof msg.fromHandle === 'string' && msg.fromHandle.trim()
            ? msg.fromHandle.trim().slice(0, 30)
            : '';
        const normalizedCallerAvatar =
          typeof msg.callerAvatar === 'string' && msg.callerAvatar.trim()
            ? msg.callerAvatar.trim().slice(0, 500)
            : typeof msg.fromAvatar === 'string' && msg.fromAvatar.trim()
            ? msg.fromAvatar.trim().slice(0, 500)
            : '';

        let outbound: Record<string, unknown> | null = null;
        if (type === 'call-invite') {
          const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId.trim().slice(0, 260) : '';
          outbound = {
            type: 'call-invite',
            callId,
            fromUid: authedUid,
            callMode: normalizedMode,
            mode: normalizedMode,
            conversationId,
            callerName: normalizedCallerName,
            fromName: normalizedCallerName,
            callerHandle: normalizedCallerHandle,
            fromHandle: normalizedCallerHandle,
            callerAvatar: normalizedCallerAvatar,
            fromAvatar: normalizedCallerAvatar,
          };
        } else if (type === 'call-accept') {
          clearPendingCallInvite(authedUid, callId);
          outbound = {
            type: 'call-accept',
            callId,
            fromUid: authedUid,
            callMode: normalizedMode,
            mode: normalizedMode,
          };
        } else if (type === 'call-decline' || type === 'call-busy' || type === 'call-end') {
          clearPendingCallInvite(targetUid, callId);
          clearPendingCallInvite(authedUid, callId);
          outbound = {
            type,
            callId,
            fromUid: authedUid,
            reason: typeof msg.reason === 'string' ? msg.reason.trim().slice(0, 40) : '',
          };
        } else if (type === 'call-offer' || type === 'call-answer') {
          outbound = {
            type,
            callId,
            fromUid: authedUid,
            sdp: msg.sdp,
          };
        } else if (type === 'call-ice') {
          outbound = {
            type: 'call-ice',
            callId,
            fromUid: authedUid,
            candidate: msg.candidate,
          };
        } else if (type === 'call-media-state') {
          const audioOn = msg.audioEnabled !== undefined ? msg.audioEnabled !== false : msg.micOn !== false;
          const videoOn = msg.videoEnabled !== undefined ? Boolean(msg.videoEnabled) : Boolean(msg.cameraOn);
          outbound = {
            type: 'call-media-state',
            callId,
            fromUid: authedUid,
            audioEnabled: audioOn,
            micOn: audioOn,
            videoEnabled: videoOn,
            cameraOn: videoOn,
          };
        } else if (type === 'call-frame') {
          const frameData = typeof msg.data === 'string' ? msg.data : '';
          if (!frameData || frameData.length > 240_000 || !SAFE_WS_FRAME_REGEX.test(frameData)) return;
          outbound = {
            type: 'call-frame',
            callId,
            fromUid: authedUid,
            data: frameData,
          };
        } else if (type === 'call-audio') {
          const pcmB64 = typeof msg.data === 'string' ? msg.data : '';
          const sampleRate = msg.sampleRate === 16000 ? 16000 : 8000;
          if (!pcmB64 || pcmB64.length > 48_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(pcmB64)) return;
          outbound = {
            type: 'call-audio',
            callId,
            fromUid: authedUid,
            data: pcmB64,
            sampleRate,
          };
        }

        const targetSockets = chatOnlineSockets.get(targetUid);
        if (!targetSockets || targetSockets.size === 0) {
          if (type === 'call-invite' && outbound) {
            void dispatchBackgroundAlert(targetUid, {
              type: 'call',
              title: normalizedMode === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
              body: `${normalizedCallerName} is calling you on JN CONNECT.`,
              url: '/?tab=messages',
              tag: `call-${callId.slice(0, 32)}`,
            });
            // Grace queue for 15s so backgrounded/reconnecting peers still receive the ring
            clearPendingCallInvite(targetUid, callId);
            const callerUidSnapshot = authedUid;
            const unavailableTimer = setTimeout(() => {
              const currentMap = pendingCallInvitesByTarget.get(targetUid);
              if (!currentMap || !currentMap.has(callId)) return;
              clearPendingCallInvite(targetUid, callId);
              const callerSockets = chatOnlineSockets.get(callerUidSnapshot);
              if (callerSockets) {
                for (const cws of callerSockets) {
                  safeWsSend(cws, {
                    type: 'call-unavailable',
                    callId,
                    targetUid,
                    reason: 'offline',
                  });
                }
              }
            }, 15_000);
            unavailableTimer.unref?.();
            let targetMap = pendingCallInvitesByTarget.get(targetUid);
            if (!targetMap) {
              targetMap = new Map();
              pendingCallInvitesByTarget.set(targetUid, targetMap);
            }
            targetMap.set(callId, {
              callId,
              fromUid: authedUid,
              targetUid,
              payload: outbound,
              expiresAtMs: Date.now() + 20_000,
              unavailableTimer,
            });
          }
          return;
        }

        if (outbound) {
          if (type === 'call-invite') {
            // Also wake callee's other devices via background push in case tab is hidden
            void dispatchBackgroundAlert(targetUid, {
              type: 'call',
              title: normalizedMode === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
              body: `${normalizedCallerName} is calling you on JN CONNECT.`,
              url: '/?tab=messages',
              tag: `call-${callId.slice(0, 32)}`,
            });
          }
          for (const peerWs of targetSockets) {
            safeWsSend(peerWs, outbound);
          }
        }
      }
    });

    ws.on('close', () => {
      if (!authedUid) return;
      const userSockets = chatOnlineSockets.get(authedUid);
      if (!userSockets) return;
      userSockets.delete(ws);
      if (userSockets.size === 0) {
        chatOnlineSockets.delete(authedUid);
        chatLastSeenByUid.set(authedUid, Date.now());
        broadcastChatPresence();
      }
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath !== '/ws/live' && reqPath !== '/ws/chat') {
      socket.destroy();
      return;
    }
    if (!isAllowedWsOrigin(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (reqPath === '/ws/live') {
      liveWss.handleUpgrade(req, socket, head, (ws) => {
        liveWss.emit('connection', ws, req);
      });
    } else {
      chatWss.handleUpgrade(req, socket, head, (ws) => {
        chatWss.emit('connection', ws, req);
      });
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
