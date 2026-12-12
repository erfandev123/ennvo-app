/**
 * Ennvo Web Link Router
 * Routes internal Ennvo links inside the SPA, opens static pages (/about, /help, /blog/*)
 * as full pages, and opens external URLs safely in the browser.
 */
import { openFromLink } from './deepLinkService';
import { isStaticPagePath } from '../utils/staticRoutes';

export { isStaticPagePath };

const APP_HOSTS = new Set<string>([
  'ennvo.vercel.app',
  'www.ennvo.vercel.app',
  'ennvo.app',
  'www.ennvo.app',
  'ennvo-6c01c.web.app',
  'ennvo-6c01c.firebaseapp.com',
]);

const APP_SCHEMES = /^(tel|telprompt|mailto|sms|smsto|mms|whatsapp|geo|maps):/i;

const currentOrigin = (): string => {
  try {
    return window.location.origin;
  } catch {
    return '';
  }
};

export const isAppUrl = (rawUrl: string): boolean => {
  try {
    const url = new URL(rawUrl, window.location.href);
    if (url.protocol === 'ennvo:') return true;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (APP_HOSTS.has(url.hostname.toLowerCase())) return true;
    if (currentOrigin() && url.origin === currentOrigin()) return true;
    return false;
  } catch {
    return false;
  }
};

const toAppRoute = (rawUrl: string): string => {
  const trimmed = rawUrl.trim();
  if (/^ennvo:\/\//i.test(trimmed)) {
    const rest = trimmed.replace(/^ennvo:\/\//i, '');
    return '/' + rest.replace(/^\/+/, '');
  }
  try {
    const url = new URL(trimmed, window.location.href);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return trimmed;
  }
};

const rawWindowOpen =
  typeof window !== 'undefined' && typeof window.open === 'function'
    ? window.open.bind(window)
    : null;

export const openExternalUrl = (rawUrl: string): void => {
  if (!rawUrl) return;
  const url = rawUrl.trim();
  if (!url) return;

  try {
    if (/^https?:/i.test(url) && rawWindowOpen) {
      const w = rawWindowOpen(url, '_blank', 'noopener,noreferrer');
      if (!w) window.location.assign(url);
    } else {
      window.location.assign(url);
    }
  } catch {
    try {
      window.location.assign(url);
    } catch {
      // ignore
    }
  }
};

export const openInApp = (rawUrl: string): void => {
  const route = toAppRoute(rawUrl);
  openFromLink(route).catch(() => {});
};

export const routeUrl = (rawUrl: string): boolean => {
  const url = (rawUrl || '').trim();
  if (!url || url.startsWith('#') || /^javascript:/i.test(url)) return false;

  if (APP_SCHEMES.test(url)) {
    openExternalUrl(url);
    return true;
  }

  try {
    const parsed = new URL(url, window.location.href);
    if (/^https?:$/i.test(parsed.protocol) && isStaticPagePath(parsed.pathname)) {
      const target = parsed.pathname.endsWith('.html') ? parsed.pathname : `${parsed.pathname.replace(/\/+$/, '')}.html`;
      window.location.assign(`${target}${parsed.search}${parsed.hash}`);
      return true;
    }
  } catch {
    // ignore invalid URL
  }

  if (/^ennvo:/i.test(url) || isAppUrl(url)) {
    openInApp(url);
    return true;
  }

  if (/^https?:/i.test(url)) {
    openExternalUrl(url);
    return true;
  }

  return false;
};

export type SharePayload = {
  title?: string;
  text?: string;
  url?: string;
};

export { shareContent } from './shareService';

let installed = false;

export const initAppLinks = (): void => {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const anchor = target && (target.closest ? (target.closest('a[href]') as HTMLAnchorElement | null) : null);
      if (!anchor) return;
      if (anchor.hasAttribute('download')) return;

      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;

      if (anchor.target === '_blank' || anchor.dataset.external === 'true') {
        return; // Let the browser open external _blank links naturally
      }

      try {
        const parsed = new URL(href, window.location.href);
        if (/^https?:$/i.test(parsed.protocol) && isStaticPagePath(parsed.pathname)) {
          event.preventDefault();
          routeUrl(href);
          return;
        }
      } catch {
        // ignore
      }

      if (!APP_SCHEMES.test(href) && /^https?:/i.test(href) && isAppUrl(href)) {
        try {
          const parsed = new URL(href, window.location.href);
          if (parsed.origin !== currentOrigin() || parsed.pathname !== window.location.pathname) {
            event.preventDefault();
            openInApp(href);
            return;
          }
          return;
        } catch {
          return;
        }
      }

      if (/^ennvo:/i.test(href)) {
        event.preventDefault();
        openInApp(href);
      }
    },
    true
  );
};

export const openUrl = openExternalUrl;
