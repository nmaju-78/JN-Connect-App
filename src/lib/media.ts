import { auth } from '../firebase';
import { VALIDATION } from './validation';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|3gp|3g2|mkv|ogv|mpeg|mpg)$/i;

export const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_GIF_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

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
  if (!mime || mime === 'application/octet-stream') {
    return VIDEO_EXT_REGEX.test(file.name);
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
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function uploadChunkWithXhr(
  url: string,
  chunk: Blob,
  idToken: string,
  onChunkProgress: (loadedBytes: number) => void,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-Firebase-Auth', idToken);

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
        resolve();
      } else {
        let message = `Upload failed (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string };
          if (parsed.error) message = parsed.error;
        } catch {
          // Keep status message
        }
        reject(new HttpUploadError(xhr.status, message));
      }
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

async function uploadChunkedMediaFile(
  file: File,
  kind: 'video' | 'image',
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading media.');
  }

  let idToken = await user.getIdToken();
  onProgress?.(2);

  const fallbackMime = kind === 'video' ? 'video/mp4' : 'image/jpeg';
  const safeMime = file.type && file.type.includes('/') ? file.type : fallbackMime;
  const safeName = file.name || `${kind}_${Date.now()}.${kind === 'video' ? 'mp4' : 'jpg'}`;

  let initResp = await fetch('/api/upload/init', {
    method: 'POST',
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
    throw new Error(errBody.error || `Could not start ${kind} upload.`);
  }

  const { uploadId, maxChunkBytes } = (await initResp.json()) as {
    uploadId: string;
    maxChunkBytes: number;
  };
  const chunkSize = maxChunkBytes || 4 * 1024 * 1024;

  try {
    let uploadedSoFar = 0;
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      const slice = file.slice(offset, Math.min(offset + chunkSize, file.size));
      let chunkDone = false;
      let lastChunkErr: unknown = null;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (signal?.aborted) throw new Error('Upload cancelled.');
        try {
          await uploadChunkWithXhr(
            `/api/upload/chunk/${encodeURIComponent(uploadId)}`,
            slice,
            idToken,
            (chunkLoaded) => {
              const totalLoaded = Math.min(file.size, uploadedSoFar + chunkLoaded);
              const pct = Math.min(96, Math.max(3, Math.round((totalLoaded / file.size) * 94) + 2));
              onProgress?.(pct);
            },
            signal
          );
          chunkDone = true;
          break;
        } catch (err) {
          lastChunkErr = err;
          if (signal?.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
            throw err;
          }
          if (err instanceof HttpUploadError) {
            if (err.status === 401 && attempt < 2) {
              idToken = await user.getIdToken(true);
              continue;
            }
            if ((err.status === 0 || err.status >= 500 || err.status === 429) && attempt < 2) {
              await sleep(700 * (attempt + 1), signal);
              continue;
            }
          }
          throw err;
        }
      }

      if (!chunkDone) {
        throw lastChunkErr instanceof Error ? lastChunkErr : new Error('Failed to upload media chunk.');
      }
      uploadedSoFar += slice.size;
    }

    let completeResp = await fetch(`/api/upload/complete/${encodeURIComponent(uploadId)}`, {
      method: 'POST',
      headers: {
        'X-Firebase-Auth': idToken,
      },
      signal,
    });

    if (completeResp.status === 401) {
      idToken = await user.getIdToken(true);
      completeResp = await fetch(`/api/upload/complete/${encodeURIComponent(uploadId)}`, {
        method: 'POST',
        headers: {
          'X-Firebase-Auth': idToken,
        },
        signal,
      });
    }

    if (!completeResp.ok) {
      const errBody = (await completeResp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Failed to finalize uploaded ${kind}.`);
    }

    const result = (await completeResp.json()) as { url: string };
    onProgress?.(100);
    return result.url;
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
      void fetch(`/api/upload/abort/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        headers: { 'X-Firebase-Auth': idToken },
      }).catch(() => undefined);
    }
    throw err;
  }
}

/**
 * Uploads a video file in 4 MB chunks with live progress callbacks and automatic chunk retry,
 * supporting mobile gallery formats up to 100 MB.
 */
export async function uploadVideoFile(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!isVideoFile(file)) {
    throw new Error('Supported video formats: MP4, MOV, WebM, M4V, 3GP, or MKV.');
  }
  if (file.size === 0) {
    throw new Error('The selected video file is empty.');
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error('Video must be 100 MB or smaller. Please trim the clip and try again.');
  }
  return uploadChunkedMediaFile(file, 'video', onProgress, signal);
}

export async function deleteUploadedMedia(mediaUrl: string, postId: string): Promise<void> {
  if (!mediaUrl.startsWith('/api/media/') || !postId) return;
  const filename = mediaUrl.slice('/api/media/'.length).split('?')[0];
  if (!filename || filename.includes('/')) return;
  const user = auth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    await fetch(
      `/api/media/${encodeURIComponent(filename)}?postId=${encodeURIComponent(postId)}`,
      {
        method: 'DELETE',
        headers: {
          'X-Firebase-Auth': `Bearer ${idToken}`,
        },
      }
    );
  } catch {
    // Best-effort file cleanup; post deletion continues
  }
}
