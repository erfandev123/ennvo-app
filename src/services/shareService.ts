/**
 * Ennvo Web Share Service
 * Uses Web Share API with Clipboard API fallback.
 */
export type SharePayload = {
  title?: string;
  text?: string;
  url?: string;
};

export type ShareResult = 'web' | 'copied' | false;

export const shareContent = async (payload: SharePayload): Promise<ShareResult> => {
  const title = payload.title || 'Ennvo';
  const text = payload.text || '';
  const url = payload.url || '';
  const combined = [text, url].filter(Boolean).join(' ').trim();

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'web';
    } catch (e: any) {
      if (e && e.name === 'AbortError') return 'web';
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && combined) {
    try {
      await navigator.clipboard.writeText(combined);
      return 'copied';
    } catch {
      // Clipboard blocked or unavailable
    }
  }

  return false;
};
