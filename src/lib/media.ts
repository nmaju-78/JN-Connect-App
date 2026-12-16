import { auth, db } from '../firebase';
import { Bytes, deleteDoc, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { VALIDATION } from './validation';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|3gp|3g2|mkv|ogv|mpeg|mpg|avi|wmv|flv|ts|mts|m2ts)$/i;
const AUDIO_EXT_REGEX = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i;

export const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_AUDIO_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_GIF_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const FIRESTORE_MEDIA_CHUNK_BYTES = 512 * 1024;

export function isImageFile(file: File): boolean {
  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (!mime || mime === 'application/octet-stream') {
    return IMAGE_EXT_REGEX.test(file.name);
  }
  return false;
}

export function isVideoFile(file: File): boolean {
  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (mime.startsWith('video/')) return true;
  if (!mime || mime === 'application/octet-stream' || mime === 'application/mp4') {
    return VIDEO_EXT_REGEX.test(file.name);
  }
  return false;
}

export function isAudioFile(file: File): boolean {
  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (mime.startsWith('audio/')) return true;
  if (!mime || mime === 'application/octet-stream') {
    return AUDIO_EXT_REGEX.test(file.name);
  }
  return false;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const bitmapUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => {
      URL.revokeObjectURL(bitmapUrl);
      reject(
        new Error(
          'Could not read this photo format in the browser. Try JPEG, PNG, or WebP from your gallery.'
        )
      );
    };
    el.src = bitmapUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(bitmapUrl),
  };
}

/**
 * Compresses an image file on an offscreen canvas so it renders crisply on mobile
 * (preserving EXIF orientation) and stays safely below Firestore document bounds (<480KB).
 * Animated GIFs up to 15 MB are uploaded chunked via the media server so animation is preserved.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1080,
  maxCharLength = 420000,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!isImageFile(file)) {
    throw new Error('Please choose a valid photo (JPEG, PNG, WebP, or GIF) from your gallery.');
  }

  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (mime === 'image/gif' || /\.gif$/i.test(file.name)) {
    if (file.size <= 280 * 1024) {
      onProgress?.(50);
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl && dataUrl.length <= maxCharLength) {
        onProgress?.(100);
        return dataUrl;
      }
    }
    if (file.size <= MAX_GIF_UPLOAD_BYTES && auth.currentUser) {
      return uploadChunkedMediaFile(file, 'image', onProgress, signal);
    }
  }

  onProgress?.(15);
  const source = await decodeImageSource(file);
  try {
    onProgress?.(45);
    const scale = Math.min(1, maxDimension / Math.max(source.width, source.height, 1));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is unavailable on this device.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    source.draw(ctx, width, height);

    onProgress?.(72);
    for (const quality of [0.85, 0.72, 0.58, 0.44]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxCharLength && dataUrl.length <= VALIDATION.MEDIA_URL_MAX) {
        onProgress?.(100);
        return dataUrl;
      }
    }

    for (const shrink of [0.6, 0.38]) {
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = Math.max(1, Math.round(width * shrink));
      smallCanvas.height = Math.max(1, Math.round(height * shrink));
      const smallCtx = smallCanvas.getContext('2d');
      if (!smallCtx) throw new Error('Image processing is unavailable on this device.');
      smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      const candidate = smallCanvas.toDataURL('image/jpeg', 0.58);
      if (candidate.length <= maxCharLength && candidate.length <= VALIDATION.MEDIA_URL_MAX) {
        onProgress?.(100);
        return candidate;
      }
    }

    throw new Error('Photo is still too large after compression. Please select a smaller image.');
  } finally {
    source.cleanup();
  }
}

class HttpUploadError extends Error {
  status: number;
  receivedBytes?: number;
  constructor(status: number, message: string, receivedBytes?: number) {
    super(message);
    this.status = status;
    this.receivedBytes = receivedBytes;
  }
}

function uploadChunkWithXhr(
  url: string,
  chunk: Blob,
  idToken: string,
  offset: number,
  onChunkProgress: (loadedBytes: number) => void,
  signal?: AbortSignal
): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.timeout = 45000;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-Firebase-Auth', idToken);
    xhr.setRequestHeader('X-Chunk-Offset', String(offset));

    const onAbort = () => {
      xhr.abort();
      reject(new Error('Upload cancelled.'));
    };
    if (signal) {
      if (signal.aborted) {
        reject(new Error('Upload cancelled.'));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onChunkProgress(evt.loaded);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        onChunkProgress(chunk.size);
        let receivedBytes: number | undefined;
        try {
          const parsed = JSON.parse(xhr.responseText) as { receivedBytes?: number };
          if (typeof parsed.receivedBytes === 'number') receivedBytes = parsed.receivedBytes;
        } catch {
          // Ignore non-JSON ack
        }
        resolve(receivedBytes);
      } else {
        let message = `Upload failed (HTTP ${xhr.status}).`;
        let receivedBytes: number | undefined;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string; receivedBytes?: number };
          if (parsed.error) message = parsed.error;
          if (typeof parsed.receivedBytes === 'number') receivedBytes = parsed.receivedBytes;
        } catch {
          // Keep status message
        }
        reject(new HttpUploadError(xhr.status, message, receivedBytes));
      }
    };

    xhr.ontimeout = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new HttpUploadError(408, 'Upload chunk timed out. Retrying...'));
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new HttpUploadError(0, 'Network error while uploading media. Check your connection and retry.'));
    };

    xhr.onabort = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Upload cancelled.'));
    };

    xhr.send(chunk);
  });
}

async function uploadChunkWithFetch(
  url: string,
  chunk: Blob,
  idToken: string,
  offset: number,
  signal?: AbortSignal
): Promise<number | undefined> {
  const resp = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Firebase-Auth': idToken,
      'X-Chunk-Offset': String(offset),
    },
    body: chunk,
    signal,
  });

  if (!resp.ok) {
    let message = `Upload failed (HTTP ${resp.status}).`;
    let receivedBytes: number | undefined;
    try {
      const parsed = (await resp.json()) as { error?: string; receivedBytes?: number };
      if (parsed.error) message = parsed.error;
      if (typeof parsed.receivedBytes === 'number') receivedBytes = parsed.receivedBytes;
    } catch {
      // Keep HTTP status fallback
    }
    throw new HttpUploadError(resp.status, message, receivedBytes);
  }

  const okBody = (await resp.json().catch(() => ({}))) as { receivedBytes?: number };
  return typeof okBody.receivedBytes === 'number' ? okBody.receivedBytes : undefined;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Upload cancelled.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Upload cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function ensureMediaPersistedFromClient(
  mediaUrl: string,
  fallbackFile?: File,
  fallbackMimeType?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !mediaUrl.startsWith('/api/media/')) return;
  const filename = mediaUrl.slice('/api/media/'.length).split('?')[0];
  if (!filename || filename.includes('/')) return;
  const fileId = filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!fileId) return;

  try {
    const existing = await getDoc(doc(db, 'mediaFiles', fileId));
    if (existing.exists()) return;
  } catch {
    // Proceed to write backup
  }

  let bytesBuffer: ArrayBuffer | null = null;
  let mimeType = fallbackMimeType || 'application/octet-stream';
  try {
    const resp = await fetch(mediaUrl, { method: 'GET' });
    if (resp.ok) {
      bytesBuffer = await resp.arrayBuffer();
      mimeType = resp.headers.get('content-type') || mimeType;
    }
  } catch {
    // Fallback to raw local file if server disk read fails
  }

  if ((!bytesBuffer || bytesBuffer.byteLength === 0) && fallbackFile) {
    bytesBuffer = await fallbackFile.arrayBuffer();
    mimeType = fallbackFile.type || mimeType;
  }

  if (!bytesBuffer || bytesBuffer.byteLength === 0 || bytesBuffer.byteLength > MAX_VIDEO_SIZE_BYTES) {
    return;
  }

  const allBytes = new Uint8Array(bytesBuffer);
  const chunkCount = Math.ceil(allBytes.length / FIRESTORE_MEDIA_CHUNK_BYTES);
  if (chunkCount < 1 || chunkCount > 210) return;

  const firstBatch = writeBatch(db);
  firstBatch.set(doc(db, 'mediaFiles', fileId), {
    id: fileId,
    ownerUid: user.uid,
    filename: filename.slice(0, 160),
    mimeType: mimeType.slice(0, 64),
    size: allBytes.length,
    chunkCount,
    visibility: 'public',
    createdAt: serverTimestamp(),
  });
  const firstLimit = Math.min(chunkCount, 3);
  for (let i = 0; i < firstLimit; i += 1) {
    const start = i * FIRESTORE_MEDIA_CHUNK_BYTES;
    const slice = allBytes.subarray(start, Math.min(start + FIRESTORE_MEDIA_CHUNK_BYTES, allBytes.length));
    firstBatch.set(doc(db, 'mediaFiles', fileId, 'chunks', String(i)), {
      fileId,
      chunkIndex: i,
      ownerUid: user.uid,
      data: Bytes.fromUint8Array(slice),
    });
  }
  await firstBatch.commit();

  try {
    for (let startIdx = firstLimit; startIdx < chunkCount; startIdx += 4) {
      const endIdx = Math.min(chunkCount, startIdx + 4);
      const batch = writeBatch(db);
      for (let i = startIdx; i < endIdx; i += 1) {
        const start = i * FIRESTORE_MEDIA_CHUNK_BYTES;
        const slice = allBytes.subarray(start, Math.min(start + FIRESTORE_MEDIA_CHUNK_BYTES, allBytes.length));
        batch.set(doc(db, 'mediaFiles', fileId, 'chunks', String(i)), {
          fileId,
          chunkIndex: i,
          ownerUid: user.uid,
          data: Bytes.fromUint8Array(slice),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    await deleteDoc(doc(db, 'mediaFiles', fileId)).catch(() => undefined);
    throw err;
  }
}

async function uploadChunkedMediaFile(
  file: File,
  kind: 'video' | 'image' | 'audio',
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading media.');
  }

  let idToken = await user.getIdToken();
  onProgress?.(2);

  const fallbackMime =
    kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/jpeg';
  const safeMime = file.type && file.type.includes('/') ? file.type : fallbackMime;
  const fallbackExt = kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'jpg';
  const safeName = file.name || `${kind}_${Date.now()}.${fallbackExt}`;

  let initResp = await fetch('/api/upload/init', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Firebase-Auth': idToken,
    },
    body: JSON.stringify({
      filename: safeName,
      mimeType: safeMime,
      totalSize: file.size,
    }),
    signal,
  });

  if (initResp.status === 401) {
    idToken = await user.getIdToken(true);
    initResp = await fetch('/api/upload/init', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Firebase-Auth': idToken,
      },
      body: JSON.stringify({
        filename: safeName,
        mimeType: safeMime,
        totalSize: file.size,
      }),
      signal,
    });
  }

  if (!initResp.ok) {
    const errBody = (await initResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Could not start ${kind} upload (HTTP ${initResp.status}).`);
  }

  const { uploadId, maxChunkBytes } = (await initResp.json()) as {
    uploadId: string;
    maxChunkBytes: number;
  };
  let chunkSize = Math.min(Math.max(maxChunkBytes || 512 * 1024, 128 * 1024), 512 * 1024);
  let finalizeStarted = false;

  try {
    let offset = 0;
    let adaptiveShrinks = 0;

    while (offset < file.size) {
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }

      const slice = file.slice(offset, Math.min(offset + chunkSize, file.size));
      let chunkDone = false;
      let shrinkAndRetrySlice = false;
      let lastChunkErr: unknown = null;

      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (signal?.aborted) throw new Error('Upload cancelled.');
        try {
          const chunkUrl = `/api/upload/chunk/${encodeURIComponent(uploadId)}`;
          let serverReceived: number | undefined;
          try {
            serverReceived = await uploadChunkWithXhr(
              chunkUrl,
              slice,
              idToken,
              offset,
              (chunkLoaded) => {
                const totalLoaded = Math.min(file.size, offset + chunkLoaded);
                const pct = Math.min(96, Math.max(3, Math.round((totalLoaded / file.size) * 94) + 2));
                onProgress?.(pct);
              },
              signal
            );
          } catch (xhrErr) {
            if (xhrErr instanceof HttpUploadError && xhrErr.status === 0) {
              serverReceived = await uploadChunkWithFetch(chunkUrl, slice, idToken, offset, signal);
              onProgress?.(Math.min(96, Math.max(3, Math.round(((offset + slice.size) / file.size) * 94) + 2)));
            } else {
              throw xhrErr;
            }
          }

          if (typeof serverReceived === 'number' && serverReceived >= offset) {
            offset = Math.min(file.size, serverReceived);
          } else {
            offset += slice.size;
          }
          chunkDone = true;
          break;
        } catch (err) {
          lastChunkErr = err;
          if (signal?.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
            throw err;
          }
          if (err instanceof HttpUploadError) {
            if (err.status === 401 && attempt < 3) {
              idToken = await user.getIdToken(true);
              continue;
            }
            if (err.status === 409 && typeof err.receivedBytes === 'number' && err.receivedBytes >= 0) {
              offset = Math.min(file.size, err.receivedBytes);
              shrinkAndRetrySlice = true;
              break;
            }
            if ((err.status === 413 || err.status === 408 || err.status === 0) && chunkSize > 128 * 1024 && adaptiveShrinks < 4) {
              chunkSize = Math.max(128 * 1024, Math.floor(chunkSize / 2));
              adaptiveShrinks += 1;
              shrinkAndRetrySlice = true;
              await sleep(350, signal);
              break;
            }
            if ((err.status === 0 || err.status === 408 || err.status >= 500 || err.status === 429) && attempt < 3) {
              await sleep(650 * (attempt + 1), signal);
              continue;
            }
          }
          throw err;
        }
      }

      if (shrinkAndRetrySlice) {
        continue;
      }
      if (!chunkDone) {
        throw lastChunkErr instanceof Error ? lastChunkErr : new Error('Failed to upload media chunk.');
      }
    }

    finalizeStarted = true;
    onProgress?.(97);

    let completeResp = await fetch(`/api/upload/complete/${encodeURIComponent(uploadId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Firebase-Auth': idToken,
      },
      signal,
    });

    if (completeResp.status === 401) {
      idToken = await user.getIdToken(true);
      completeResp = await fetch(`/api/upload/complete/${encodeURIComponent(uploadId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Firebase-Auth': idToken,
        },
        signal,
      });
    }

    if (!completeResp.ok && completeResp.status !== 202) {
      const errBody = (await completeResp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Failed to finalize uploaded ${kind}.`);
    }

    let result = (await completeResp.json().catch(() => ({}))) as {
      url?: string;
      mimeType?: string;
      persisted?: boolean;
      processing?: boolean;
      status?: string;
      error?: string;
    };

    // If video transcoding exceeds 8s, poll status until complete (avoids 60s reverse-proxy timeout)
    if (completeResp.status === 202 || result.processing || !result.url) {
      for (let poll = 0; poll < 160; poll += 1) {
        await sleep(1500, signal);
        onProgress?.(poll % 2 === 0 ? 98 : 99);

        let statusResp = await fetch(`/api/upload/status/${encodeURIComponent(uploadId)}`, {
          method: 'GET',
          credentials: 'include',
          headers: { 'X-Firebase-Auth': idToken },
          signal,
        });

        if (statusResp.status === 401) {
          idToken = await user.getIdToken(true);
          statusResp = await fetch(`/api/upload/status/${encodeURIComponent(uploadId)}`, {
            method: 'GET',
            credentials: 'include',
            headers: { 'X-Firebase-Auth': idToken },
            signal,
          });
        }

        const statusBody = (await statusResp.json().catch(() => ({}))) as {
          processing?: boolean;
          status?: string;
          url?: string;
          mimeType?: string;
          persisted?: boolean;
          error?: string;
        };

        if (statusResp.status === 200 && statusBody.url) {
          result = statusBody;
          break;
        }
        if (statusResp.status !== 202) {
          throw new Error(statusBody.error || `Failed to optimize uploaded ${kind}.`);
        }
      }
    }

    if (!result.url) {
      throw new Error(`Video processing took too long. Please try a shorter clip.`);
    }

    if (result.persisted !== true) {
      await ensureMediaPersistedFromClient(result.url, file, result.mimeType || safeMime).catch(() => undefined);
    }

    onProgress?.(100);
    return result.url;
  } catch (err) {
    if (!finalizeStarted) {
      void fetch(`/api/upload/abort/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Firebase-Auth': idToken },
      }).catch(() => undefined);
    }
    throw err;
  }
}

/**
 * Uploads a video file in resilient 512 KB chunks with live progress callbacks, adaptive chunk sizing,
 * automatic chunk retry, and async transcode polling for mobile gallery formats up to 100 MB.
 */
export async function uploadVideoFile(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!isVideoFile(file)) {
    throw new Error('Supported video formats: MP4, MOV, WebM, M4V, 3GP, MKV, or AVI.');
  }
  if (file.size === 0) {
    throw new Error('The selected video file is empty.');
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error('Video must be 100 MB or smaller. Please trim the clip and try again.');
  }
  return uploadChunkedMediaFile(file, 'video', onProgress, signal);
}

export async function uploadAudioFile(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!isAudioFile(file)) {
    throw new Error('Supported audio formats: MP3, M4A, AAC, WAV, OGG, FLAC, or Opus.');
  }
  if (file.size === 0) {
    throw new Error('The selected audio file is empty.');
  }
  if (file.size > MAX_AUDIO_SIZE_BYTES) {
    throw new Error('Audio track must be 25 MB or smaller.');
  }
  return uploadChunkedMediaFile(file, 'audio', onProgress, signal);
}

/**
 * Compresses standard photos to fast inline data URLs and falls back to chunked server upload
 * for HEIC/high-res photos that cannot be compressed cleanly in-browser.
 */
export async function preparePhotoForPost(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!isImageFile(file)) {
    throw new Error('Please choose a valid photo (JPEG, PNG, WebP, HEIC, or GIF) from your gallery.');
  }
  if (file.size === 0) {
    throw new Error('The selected photo file appears to be empty.');
  }
  try {
    return await compressImageToDataUrl(file, 1080, 420000, onProgress, signal);
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
      throw err;
    }
    if (file.size <= MAX_GIF_UPLOAD_BYTES && auth.currentUser) {
      return uploadChunkedMediaFile(file, 'image', onProgress, signal);
    }
    throw err;
  }
}

export async function hydrateMediaFromFirestoreToBlobUrl(mediaUrl: string): Promise<string | null> {
  if (!mediaUrl.startsWith('/api/media/')) return null;
  const filename = mediaUrl.slice('/api/media/'.length).split('?')[0];
  if (!filename || filename.includes('/')) return null;
  const fileId = filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!fileId) return null;

  try {
    const manifestSnap = await getDoc(doc(db, 'mediaFiles', fileId));
    if (!manifestSnap.exists()) return null;
    const manifest = manifestSnap.data() as { chunkCount?: number; mimeType?: string };
    const chunkCount = Math.floor(manifest.chunkCount || 0);
    if (chunkCount < 1 || chunkCount > 210) return null;

    const parts: Uint8Array[] = [];
    for (let start = 0; start < chunkCount; start += 6) {
      const end = Math.min(chunkCount, start + 6);
      const batchParts = await Promise.all(
        Array.from({ length: end - start }, async (_unused, offsetIdx) => {
          const idx = start + offsetIdx;
          const chunkSnap = await getDoc(doc(db, 'mediaFiles', fileId, 'chunks', String(idx)));
          if (!chunkSnap.exists()) {
            throw new Error(`Missing chunk ${idx}`);
          }
          const chunkData = chunkSnap.data() as { data?: Bytes | Uint8Array };
          if (chunkData.data instanceof Bytes) {
            return chunkData.data.toUint8Array();
          }
          if (chunkData.data instanceof Uint8Array) {
            return chunkData.data;
          }
          throw new Error(`Invalid chunk ${idx}`);
        })
      );
      parts.push(...batchParts);
    }
    const blobParts: BlobPart[] = parts.map((p) => p.slice().buffer);
    const blob = new Blob(blobParts, { type: manifest.mimeType || 'video/mp4' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function deleteUploadedMedia(
  mediaUrl: string,
  ownerId: string,
  ownerType: 'post' | 'story' = 'post'
): Promise<void> {
  if (!mediaUrl.startsWith('/api/media/') || !ownerId) return;
  const filename = mediaUrl.slice('/api/media/'.length).split('?')[0];
  if (!filename || filename.includes('/')) return;
  const user = auth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    const paramName = ownerType === 'story' ? 'storyId' : 'postId';
    await fetch(
      `/api/media/${encodeURIComponent(filename)}?${paramName}=${encodeURIComponent(ownerId)}`,
      {
        method: 'DELETE',
        headers: {
          'X-Firebase-Auth': idToken,
        },
      }
    );
  } catch {
    // Best-effort file cleanup; deletion continues
  }
}
