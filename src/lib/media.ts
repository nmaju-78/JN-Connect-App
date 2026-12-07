import { auth } from '../firebase';
import { VALIDATION } from './validation';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|3gp|3g2|mkv|ogv|mpeg|mpg)$/i;

export const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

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

/**
 * Compresses an image file on an offscreen canvas so it renders crisply on mobile
 * and stays safely below Firestore document size bounds (<480KB).
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1080,
  maxCharLength = 420000,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (!isImageFile(file)) {
    throw new Error('Please choose a valid photo (JPEG, PNG, or WebP) from your gallery.');
  }

  onProgress?.(15);
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            'Could not read this photo format in the browser. Try JPEG or PNG, or adjust camera format to Most Compatible.'
          )
        );
      el.src = bitmapUrl;
    });

    onProgress?.(45);
    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is unavailable on this device.');
    ctx.drawImage(img, 0, 0, width, height);

    onProgress?.(75);
    for (const quality of [0.85, 0.72, 0.58, 0.44]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxCharLength && dataUrl.length <= VALIDATION.MEDIA_URL_MAX) {
        onProgress?.(100);
        return dataUrl;
      }
    }

    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.6));
    smallCanvas.height = Math.max(1, Math.round(height * 0.6));
    const smallCtx = smallCanvas.getContext('2d');
    if (!smallCtx) throw new Error('Image processing is unavailable on this device.');
    smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    const fallbackUrl = smallCanvas.toDataURL('image/jpeg', 0.6);
    if (fallbackUrl.length > maxCharLength) {
      throw new Error('Photo is still too large after compression. Please select a smaller image.');
    }
    onProgress?.(100);
    return fallbackUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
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
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);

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
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error while uploading video. Check your connection and retry.'));
    };

    xhr.onabort = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Upload cancelled.'));
    };

    xhr.send(chunk);
  });
}

/**
 * Uploads a video file in 4 MB chunks with live progress callbacks, supporting mobile gallery formats up to 100 MB.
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

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading videos.');
  }
  const idToken = await user.getIdToken();
  onProgress?.(2);

  // Step 1: Initialize chunked upload session
  const initResp = await fetch('/api/upload/init', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type,
      totalSize: file.size,
    }),
    signal,
  });

  if (!initResp.ok) {
    const errBody = (await initResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Could not start video upload.');
  }

  const { uploadId, maxChunkBytes } = (await initResp.json()) as {
    uploadId: string;
    maxChunkBytes: number;
  };
  const chunkSize = maxChunkBytes || 4 * 1024 * 1024;

  try {
    // Step 2: Upload chunks sequentially with real-time progress
    let uploadedSoFar = 0;
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      if (signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      const slice = file.slice(offset, Math.min(offset + chunkSize, file.size));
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
      uploadedSoFar += slice.size;
    }

    // Step 3: Finalize file assembly
    const completeResp = await fetch(`/api/upload/complete/${encodeURIComponent(uploadId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal,
    });

    if (!completeResp.ok) {
      const errBody = (await completeResp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Failed to finalize uploaded video.');
    }

    const result = (await completeResp.json()) as { url: string };
    onProgress?.(100);
    return result.url;
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message.includes('cancelled'))) {
      void fetch(`/api/upload/abort/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => undefined);
    }
    throw err;
  }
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
          Authorization: `Bearer ${idToken}`,
        },
      }
    );
  } catch {
    // Best-effort file cleanup; post deletion continues
  }
}
