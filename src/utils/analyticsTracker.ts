/**
 * Ennvo Zero-Lag Micro-Telemetry Client
 * Batches Web Opens, Android App Opens, Logins, Page Views, Clicks, and Media actions
 * off the main render thread and flushes via sendBeacon / keepalive fetch.
 */
import type { TelemetryEventInput, TelemetryEventType, TelemetryPlatform } from './adminTelemetry';

const DEVICE_ID_KEY = 'ennvo_telemetry_device_v1';
const SESSION_OPEN_SENT_KEY = 'ennvo_session_open_v1';
const QUEUE_FLUSH_MS = 6500;
const MAX_BATCH_SIZE = 20;

let eventQueue: TelemetryEventInput[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let initialized = false;
let currentPageName = 'home';

export function detectClientPlatform(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  hasCapacitorNative = typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.()),
  innerWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
): TelemetryPlatform {
  const ua = String(userAgent || '').toLowerCase();
  if (hasCapacitorNative || ua.includes('ennvoapp') || (ua.includes('android') && ua.includes('; wv)'))) {
    return 'android_app';
  }
  if (innerWidth < 768 || /android|iphone|ipad|ipod|mobile/.test(ua)) {
    return 'web_mobile';
  }
  return 'web_desktop';
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `mem_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function describeClickTarget(target: EventTarget | null): string | null {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) return null;
  const interactive = target.closest('button, a, [role="button"], [data-track], input[type="submit"]');
  if (!interactive) return null;

  const explicit = interactive.getAttribute('data-track');
  if (explicit) return explicit.slice(0, 64);

  const aria = interactive.getAttribute('aria-label') || interactive.getAttribute('title');
  if (aria && aria.trim()) return aria.trim().slice(0, 64);

  const text = (interactive.textContent || '').replace(/\s+/g, ' ').trim();
  if (text && text.length <= 48) return text;

  const id = interactive.getAttribute('id');
  if (id) return `#${id.slice(0, 48)}`;

  return interactive.tagName.toLowerCase();
}

function getTrackUrl(): string {
  if (typeof window === 'undefined') return '/api/telemetry/track';
  try {
    const customBase = localStorage.getItem('ennvo_backend_url');
    if (customBase && customBase.startsWith('http')) {
      return `${customBase.replace(/\/+$/, '')}/api/telemetry/track`;
    }
  } catch {}
  return '/api/telemetry/track';
}

export function flushTelemetry(useBeacon = false): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (eventQueue.length === 0) return;

  const batch = eventQueue.splice(0, MAX_BATCH_SIZE);
  const body = JSON.stringify({ events: batch });
  const url = getTrackUrl();

  try {
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const ok = navigator.sendBeacon(url, blob);
      if (ok) {
        if (eventQueue.length > 0) flushTelemetry(true);
        return;
      }
    }
  } catch {}

  if (typeof fetch === 'function') {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  }

  if (eventQueue.length > 0) {
    scheduleFlush();
  }
}

function scheduleFlush(): void {
  if (flushTimer || typeof window === 'undefined') return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushTelemetry(false);
  }, QUEUE_FLUSH_MS);
}

export function trackEvent(
  type: TelemetryEventType,
  details?: { page?: string; target?: string; label?: string; uid?: string; meta?: string; immediate?: boolean }
): void {
  if (typeof window === 'undefined') return;
  const page = details?.page || currentPageName;
  if (page === 'admin') return; // Keep admin internal clicks separate from consumer metrics

  eventQueue.push({
    type,
    platform: detectClientPlatform(),
    page,
    target: details?.target,
    label: details?.label,
    uid: details?.uid,
    meta: details?.meta,
    deviceId: getOrCreateDeviceId(),
    ts: Date.now(),
  });

  if (eventQueue.length >= MAX_BATCH_SIZE || details?.immediate) {
    flushTelemetry(false);
  } else {
    scheduleFlush();
  }
}

export function trackPageView(page: string, uid?: string): void {
  currentPageName = page || 'home';
  if (currentPageName === 'admin') return;
  trackEvent('page_view', { page: currentPageName, target: currentPageName, uid });
}

export function trackAuthLogin(method: string, uid?: string): void {
  trackEvent('auth_login', { page: currentPageName, target: `login:${method}`, uid, immediate: true });
}

export function trackAuthSignup(method: string, uid?: string): void {
  trackEvent('auth_signup', { page: currentPageName, target: `signup:${method}`, uid, immediate: true });
}

export function initTelemetryTracker(initialPage = 'home'): () => void {
  if (typeof window === 'undefined') return () => {};
  currentPageName = initialPage;
  if (initialized) return () => {};
  initialized = true;

  // Track launch/open once per browser tab session
  try {
    if (!sessionStorage.getItem(SESSION_OPEN_SENT_KEY)) {
      sessionStorage.setItem(SESSION_OPEN_SENT_KEY, '1');
      trackEvent('app_open', { page: initialPage, target: detectClientPlatform(), immediate: true });
    }
  } catch {
    trackEvent('app_open', { page: initialPage, target: detectClientPlatform(), immediate: true });
  }

  let lastClickTs = 0;
  const onDocumentClick = (e: MouseEvent) => {
    const now = Date.now();
    if (now - lastClickTs < 140) return; // Ignore bounce double-fires
    lastClickTs = now;
    const label = describeClickTarget(e.target);
    if (!label) return;
    trackEvent('ui_click', { page: currentPageName, target: label });
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flushTelemetry(true);
    }
  };

  const onPageHide = () => {
    flushTelemetry(true);
  };

  document.addEventListener('click', onDocumentClick, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  return () => {
    initialized = false;
    document.removeEventListener('click', onDocumentClick, { capture: true });
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    flushTelemetry(true);
  };
}
