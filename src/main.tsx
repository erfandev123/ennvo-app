import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initAppLinks } from './services/appLinks';
import {
  applyDocumentTheme,
  getStoredThemePreference,
  resolveEffectiveTheme,
} from './utils/theme';

/* ------------------------------------------------------------------ *
 * 1. Theme first, before anything paints (respects OS/Browser dark mode)
 * ------------------------------------------------------------------ */
if (typeof window !== 'undefined') {
  try {
    applyDocumentTheme(resolveEffectiveTheme(getStoredThemePreference()));
  } catch (e) {}
}

/* ------------------------------------------------------------------ *
 * 1b. Lite mode for low-end phones
 *     Backdrop blur and permanent GPU layers are the biggest source of
 *     dropped frames on 1-2 GB devices. The layout stays identical, only
 *     the expensive compositing is skipped. A user can force it in the
 *     settings via localStorage 'ennvo_lite' = 'on' | 'off'.
 * ------------------------------------------------------------------ */
if (typeof window !== 'undefined') {
  try {
    const forced = localStorage.getItem('ennvo_lite');
    const nav = navigator as any;
    const isMobileViewport = window.innerWidth < 768;
    const lowEnd =
      isMobileViewport &&
      ((typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) ||
        (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4));
    const lite = forced === 'on' || (forced !== 'off' && lowEnd);
    if (lite) document.documentElement.classList.add('ennvo-lite');
  } catch (e) {}
}

/* ------------------------------------------------------------------ *
 * 2. External app links (tel:, mailto:, whatsapp:, browser, deep links)
 *    Installed before React so the very first tap is routed correctly.
 * ------------------------------------------------------------------ */
initAppLinks();

/* ------------------------------------------------------------------ *
 * 3. Catch internal Firestore stream assertion errors gracefully
 * ------------------------------------------------------------------ */
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (event.message && (event.message.includes('INTERNAL ASSERTION FAILED') || event.message.includes('Unexpected state'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      console.warn('Caught non-fatal Firestore internal assertion error:', event.message);
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || String(event.reason || '');
    if (reason.includes('INTERNAL ASSERTION FAILED') || reason.includes('Unexpected state')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      console.warn('Caught non-fatal Firestore unhandled promise rejection:', reason);
    }
  });
}

/* ------------------------------------------------------------------ *
 * 4. Startup prefetch - the first screen and the next tab begin
 *    downloading in parallel with the first paint instead of after it.
 * ------------------------------------------------------------------ */
const idle = (fn: () => void) => {
  const ric = (window as any).requestIdleCallback;
  if (typeof ric === 'function') ric(fn, { timeout: 1500 });
  else setTimeout(fn, 350);
};

const warmUp = () => {
  const conn = (navigator as any)?.connection;
  const slow = !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')));

  // Warm the exact chunk of the active entry route in parallel with auth/mount.
  // Note: pageKey 'home' renders Reels.tsx and 'reels' (/feed) renders Home.tsx.
  const first = (typeof window !== 'undefined' ? window.location.pathname : '')
    .replace(/^\/+/, '')
    .split(/[/?#]/)[0]
    .toLowerCase();
  const startOnFeed = first === 'feed' || first === 'reels';
  const startOnPhotoLab = first === 'photo-lab' || first === 'photolab' || first === 'photos';
  const startOnSongLab = first === 'song-lab' || first === 'songlab' || first === 'music';

  if (startOnFeed) import('./pages/Home').catch(() => {});
  else if (startOnPhotoLab) import('./pages/PhotoLab').catch(() => {});
  else if (startOnSongLab) import('./pages/SongLab').catch(() => {});
  else import('./pages/Reels').catch(() => {});

  if (slow) return;

  idle(() => {
    if (!startOnFeed) import('./pages/Home').catch(() => {});
    if (startOnFeed || startOnPhotoLab || startOnSongLab) import('./pages/Reels').catch(() => {});
    import('./pages/Messages').catch(() => {});
  });
};

warmUp();

/* ------------------------------------------------------------------ *
 * 5. Mount
 * ------------------------------------------------------------------ */
const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<App />);
}

/* ------------------------------------------------------------------ *
 * 6. Service worker for fast web caching and offline support
 * ------------------------------------------------------------------ */
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    idle(() => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service Worker registration notice:', err);
      });
    });
  });
}
