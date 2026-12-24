import { hydrateMediaFromFirestoreToBlobUrl } from './media';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/3gpp': '3gp',
};

const VALID_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'webm', 'mov', 'm4v', '3gp']);
const MAX_IN_MEMORY_BLOB_BYTES = 25 * 1024 * 1024;

function isInvalidMediaContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.includes('text/html') ||
    lower.includes('application/json') ||
    lower.includes('text/plain')
  );
}

function inferExtension(url: string, mimeType: string | undefined, mediaType: 'photo' | 'video'): string {
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && MIME_TO_EXT[cleanMime]) {
    return MIME_TO_EXT[cleanMime];
  }
  const pathPart = url.split('?')[0].split('#')[0];
  const match = pathPart.match(/\.([a-z0-9]{2,5})$/i);
  if (match && VALID_EXTS.has(match[1].toLowerCase())) {
    return match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  }
  return mediaType === 'video' ? 'mp4' : 'jpg';
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(5, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const isBase64 = header.includes(';base64');
    const mimeType = header.split(';')[0].trim() || 'application/octet-stream';
    if (isBase64) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(body)], { type: mimeType });
  } catch {
    return null;
  }
}

function triggerAnchorDownload(href: string, filename: string, openInNewTab = false): void {
  const a = document.createElement('a');
  a.href = href;
  if (openInNewTab) {
    a.target = '_blank';
  } else {
    a.download = filename;
  }
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function buildDirectServerDownloadUrl(cleanUrl: string, safeBase: string): string | null {
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(cleanUrl, origin);
    if (!parsed.pathname.startsWith('/api/media/')) return null;
    parsed.searchParams.set('download', '1');
    parsed.searchParams.set('name', safeBase);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * Downloads an image or video reliably across web & mobile browsers:
 * - Converts data: URIs into Blob object URLs so large photos don't fail
 * - Streams large /api/media/* files via Content-Disposition: attachment (?download=1)
 * - Rejects HTML/JSON error pages so broken URLs never save fake files
 * - Falls back to Firestore chunk hydration when /api/media/* returns 404
 */
export async function downloadMediaFile(
  url: string,
  filenameBase: string,
  mediaType: 'photo' | 'video'
): Promise<{ ok: boolean; fallback?: boolean; error?: string }> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) {
    return { ok: false, error: 'Media link is unavailable.' };
  }

  const safeBase =
    (filenameBase || 'jn-connect')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'jn-connect';

  const makeFilename = (mime?: string) => `${safeBase}.${inferExtension(cleanUrl, mime, mediaType)}`;

  // 1. data: URIs — convert to Blob URL for reliable downloads (especially on mobile WebViews)
  if (cleanUrl.startsWith('data:')) {
    const blob = dataUrlToBlob(cleanUrl);
    if (!blob || blob.size === 0) {
      return { ok: false, error: 'Could not read this media file to save.' };
    }
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, makeFilename(blob.type));
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
    return { ok: true };
  }

  // 2. Existing blob: URIs
  if (cleanUrl.startsWith('blob:')) {
    triggerAnchorDownload(cleanUrl, makeFilename());
    return { ok: true };
  }

  const isSameOrigin =
    cleanUrl.startsWith('/') ||
    (typeof window !== 'undefined' && cleanUrl.startsWith(window.location.origin));
  const isApiMedia = cleanUrl.includes('/api/media/');

  // 3. Same-origin /api/media/* — check HEAD first so large videos stream straight via Content-Disposition
  if (isSameOrigin && isApiMedia) {
    try {
      const headResp = await fetch(cleanUrl, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' });
      const headType = headResp.headers.get('content-type') || '';
      const headLen = Number.parseInt(headResp.headers.get('content-length') || '0', 10);
      if (headResp.ok && !isInvalidMediaContentType(headType)) {
        const directUrl = buildDirectServerDownloadUrl(cleanUrl, safeBase);
        if (directUrl && headLen > MAX_IN_MEMORY_BLOB_BYTES) {
          triggerAnchorDownload(directUrl, makeFilename(headType));
          return { ok: true };
        }
        const getResp = await fetch(cleanUrl, { mode: 'same-origin', credentials: 'same-origin' });
        const getType = getResp.headers.get('content-type') || headType;
        if (getResp.ok && !isInvalidMediaContentType(getType)) {
          const blob = await getResp.blob();
          if (blob.size > 0) {
            const objectUrl = URL.createObjectURL(blob);
            triggerAnchorDownload(objectUrl, makeFilename(blob.type || getType));
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 20_000);
            return { ok: true };
          }
        }
        // Fallback to direct attachment stream if blob read failed
        if (directUrl) {
          triggerAnchorDownload(directUrl, makeFilename(headType));
          return { ok: true };
        }
      }
    } catch {
      // Fall through to Firestore chunk hydration below
    }

    // Fallback: hydrate from Firestore mediaFiles chunks if the server lost the file on disk
    try {
      const relativeApiPath = cleanUrl.startsWith('/')
        ? cleanUrl
        : new URL(cleanUrl).pathname;
      const hydratedBlobUrl = await hydrateMediaFromFirestoreToBlobUrl(relativeApiPath);
      if (hydratedBlobUrl) {
        triggerAnchorDownload(hydratedBlobUrl, makeFilename());
        window.setTimeout(() => URL.revokeObjectURL(hydratedBlobUrl), 20_000);
        return { ok: true };
      }
    } catch {
      // Continue to explicit error return
    }

    return {
      ok: false,
      error: `This ${mediaType === 'video' ? 'video' : 'image'} is no longer available to download.`,
    };
  }

  // 4. Other same-origin assets (bundled Vite images/videos) or CORS-enabled external URLs
  try {
    const response = await fetch(cleanUrl, {
      mode: isSameOrigin ? 'same-origin' : 'cors',
      credentials: isSameOrigin ? 'same-origin' : 'omit',
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || isInvalidMediaContentType(contentType)) {
      return {
        ok: false,
        error: `This ${mediaType === 'video' ? 'video' : 'image'} could not be found on the server.`,
      };
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      return {
        ok: false,
        error: 'The downloaded file was empty.',
      };
    }
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, makeFilename(blob.type || contentType));
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 20_000);
    return { ok: true };
  } catch {
    if (!isSameOrigin) {
      return {
        ok: false,
        error: `This external ${mediaType === 'video' ? 'video' : 'image'} blocked direct downloads. Long-press or save it directly from its link.`,
      };
    }
    return {
      ok: false,
      error: `Could not download this ${mediaType === 'video' ? 'video' : 'image'}. Please check your connection and try again.`,
    };
  }
}
