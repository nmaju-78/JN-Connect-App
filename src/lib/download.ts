/**
 * Triggers a clean browser download for an image or video URL (same-origin, data URI, or CORS-enabled).
 * Falls back to a new-tab download hint if cross-origin CORS blocks blob fetch.
 */
export async function downloadMediaFile(
  url: string,
  filenameBase: string,
  mediaType: 'photo' | 'video'
): Promise<{ ok: boolean; fallback?: boolean; error?: string }> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return { ok: false, error: 'Media URL is unavailable.' };

  const safeBase =
    (filenameBase || 'jn-connect')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'jn-connect';

  const inferExt = () => {
    if (cleanUrl.startsWith('data:image/png')) return 'png';
    if (cleanUrl.startsWith('data:image/webp')) return 'webp';
    if (cleanUrl.startsWith('data:image/gif')) return 'gif';
    if (cleanUrl.startsWith('data:video/webm')) return 'webm';
    const pathPart = cleanUrl.split('?')[0].split('#')[0];
    const match = pathPart.match(/\.([a-z0-9]{2,5})$/i);
    if (match && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v'].includes(match[1].toLowerCase())) {
      return match[1].toLowerCase();
    }
    return mediaType === 'video' ? 'mp4' : 'jpg';
  };

  const filename = `${safeBase}.${inferExt()}`;

  const triggerAnchor = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  try {
    if (cleanUrl.startsWith('data:') || cleanUrl.startsWith('blob:')) {
      triggerAnchor(cleanUrl);
      return { ok: true };
    }

    // Same-origin relative uploads (e.g. /uploads/...) can download directly via fetch->blob
    const isSameOrigin =
      cleanUrl.startsWith('/') ||
      (typeof window !== 'undefined' && cleanUrl.startsWith(window.location.origin));

    const response = await fetch(cleanUrl, {
      mode: isSameOrigin ? 'same-origin' : 'cors',
      credentials: isSameOrigin ? 'same-origin' : 'omit',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchor(objectUrl);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
    return { ok: true };
  } catch {
    // Fallback for cross-origin media where CORS headers forbid blob reads
    try {
      triggerAnchor(cleanUrl);
      return { ok: true, fallback: true };
    } catch {
      return { ok: false, error: 'Could not download this media file. Try long-pressing or saving directly.' };
    }
  }
}
