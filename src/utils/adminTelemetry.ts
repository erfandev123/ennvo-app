import crypto from 'node:crypto';

export type TelemetryPlatform = 'web_desktop' | 'web_mobile' | 'android_app';

export type TelemetryEventType =
  | 'app_open'
  | 'auth_login'
  | 'auth_signup'
  | 'page_view'
  | 'ui_click'
  | 'media_play'
  | 'search_query'
  | 'photo_lab_view'
  | 'song_lab_play';

export interface TelemetryEventInput {
  type: TelemetryEventType;
  platform: TelemetryPlatform;
  page?: string;
  target?: string;
  label?: string;
  deviceId?: string;
  uid?: string;
  meta?: string;
  ts?: number;
}

export interface TelemetryHourlyPoint {
  hour: string;
  opens: number;
  logins: number;
  clicks: number;
  views: number;
}

export interface TelemetryDailyPoint {
  date: string;
  webOpens: number;
  androidOpens: number;
  logins: number;
  views: number;
  clicks: number;
}

export interface TelemetrySummary {
  updatedAt: number;
  totals: {
    webOpens: number;
    androidOpens: number;
    logins: number;
    signups: number;
    pageViews: number;
    clicks: number;
    searches: number;
    mediaPlays: number;
    photoLabViews: number;
    songLabPlays: number;
  };
  today: {
    date: string;
    webOpens: number;
    androidOpens: number;
    uniqueWebDevices: number;
    uniqueAndroidDevices: number;
    logins: number;
    signups: number;
    pageViews: number;
    clicks: number;
    searches: number;
    mediaPlays: number;
    photoLabViews: number;
    songLabPlays: number;
  };
  platforms: {
    web_desktop: number;
    web_mobile: number;
    android_app: number;
  };
  topPages: Array<{ name: string; count: number }>;
  topClicks: Array<{ name: string; count: number }>;
  hourly: TelemetryHourlyPoint[];
  daily: TelemetryDailyPoint[];
  recentEvents: Array<{
    id: string;
    type: TelemetryEventType;
    platform: TelemetryPlatform;
    page: string;
    target: string;
    ts: number;
  }>;
}

export interface AdminTokenPayload {
  sub: string;
  email: string;
  role: 'superadmin' | 'admin' | 'moderator' | 'support' | 'analyst';
  mode: 'passcode' | 'firebase';
  iat: number;
  exp: number;
}

export const ADMIN_STAFF_EMAILS = new Set([
  'darkerfanx@gmail.com',
  'erfanalltime@gmail.com',
]);

export function hashPasscodeScrypt(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPasscodeScrypt(passcode: string, salt: string, expectedHash: string): boolean {
  if (!passcode || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signAdminToken(payload: Omit<AdminTokenPayload, 'iat' | 'exp'>, secret: string, ttlMs = 8 * 60 * 60 * 1000): string {
  const now = Date.now();
  const fullPayload: AdminTokenPayload = {
    ...payload,
    iat: now,
    exp: now + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAdminToken(token: string, secret: string): AdminTokenPayload | null {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

const VALID_PLATFORMS = new Set<TelemetryPlatform>(['web_desktop', 'web_mobile', 'android_app']);
const VALID_EVENT_TYPES = new Set<TelemetryEventType>([
  'app_open',
  'auth_login',
  'auth_signup',
  'page_view',
  'ui_click',
  'media_play',
  'search_query',
  'photo_lab_view',
  'song_lab_play',
]);

export function sanitizeTelemetryText(input: unknown, maxLen = 80): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeTelemetryBatch(rawEvents: unknown): TelemetryEventInput[] {
  if (!Array.isArray(rawEvents)) return [];
  const cleaned: TelemetryEventInput[] = [];
  for (const raw of rawEvents.slice(0, 35)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const type = String(item.type || '').trim() as TelemetryEventType;
    if (!VALID_EVENT_TYPES.has(type)) continue;
    const rawPlatform = String(item.platform || 'web_desktop').trim() as TelemetryPlatform;
    const platform: TelemetryPlatform = VALID_PLATFORMS.has(rawPlatform) ? rawPlatform : 'web_desktop';
    const rawTs = typeof item.ts === 'number' && Number.isFinite(item.ts) ? item.ts : Date.now();
    cleaned.push({
      type,
      platform,
      page: sanitizeTelemetryText(item.page, 48) || 'home',
      target: sanitizeTelemetryText(item.target, 72),
      label: sanitizeTelemetryText(item.label, 72),
      deviceId: sanitizeTelemetryText(item.deviceId, 64),
      uid: sanitizeTelemetryText(item.uid, 64),
      meta: sanitizeTelemetryText(item.meta, 80),
      ts: rawTs > 1700000000000 && rawTs < Date.now() + 3600_000 ? rawTs : Date.now(),
    });
  }
  return cleaned;
}

export interface PersistedTelemetryStore {
  updatedAt: number;
  totals: TelemetrySummary['totals'];
  platforms: TelemetrySummary['platforms'];
  pageCounts: Record<string, number>;
  clickCounts: Record<string, number>;
  dailyMap: Record<
    string,
    {
      webOpens: number;
      androidOpens: number;
      logins: number;
      signups: number;
      pageViews: number;
      clicks: number;
      searches: number;
      mediaPlays: number;
      photoLabViews: number;
      songLabPlays: number;
      webDevices: string[];
      androidDevices: string[];
    }
  >;
  hourlyMap: Record<string, { opens: number; logins: number; clicks: number; views: number }>;
  recentEvents: TelemetrySummary['recentEvents'];
}

export function createEmptyTelemetryStore(): PersistedTelemetryStore {
  return {
    updatedAt: Date.now(),
    totals: {
      webOpens: 0,
      androidOpens: 0,
      logins: 0,
      signups: 0,
      pageViews: 0,
      clicks: 0,
      searches: 0,
      mediaPlays: 0,
      photoLabViews: 0,
      songLabPlays: 0,
    },
    platforms: {
      web_desktop: 0,
      web_mobile: 0,
      android_app: 0,
    },
    pageCounts: {},
    clickCounts: {},
    dailyMap: {},
    hourlyMap: {},
    recentEvents: [],
  };
}

function getDateKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function getHourKey(ts: number): string {
  const d = new Date(ts);
  return `${d.toISOString().slice(0, 10)}T${String(d.getUTCHours()).padStart(2, '0')}`;
}

export function applyTelemetryEvents(store: PersistedTelemetryStore, events: TelemetryEventInput[]): PersistedTelemetryStore {
  for (const ev of events) {
    const ts = ev.ts || Date.now();
    const dayKey = getDateKey(ts);
    const hourKey = getHourKey(ts);

    if (!store.dailyMap[dayKey]) {
      store.dailyMap[dayKey] = {
        webOpens: 0,
        androidOpens: 0,
        logins: 0,
        signups: 0,
        pageViews: 0,
        clicks: 0,
        searches: 0,
        mediaPlays: 0,
        photoLabViews: 0,
        songLabPlays: 0,
        webDevices: [],
        androidDevices: [],
      };
    }
    if (!store.hourlyMap[hourKey]) {
      store.hourlyMap[hourKey] = { opens: 0, logins: 0, clicks: 0, views: 0 };
    }

    const day = store.dailyMap[dayKey];
    const hour = store.hourlyMap[hourKey];
    const isAndroid = ev.platform === 'android_app';

    if (ev.type === 'app_open') {
      store.platforms[ev.platform] = (store.platforms[ev.platform] || 0) + 1;
      hour.opens += 1;
      if (isAndroid) {
        store.totals.androidOpens += 1;
        day.androidOpens += 1;
        if (ev.deviceId && !day.androidDevices.includes(ev.deviceId) && day.androidDevices.length < 5000) {
          day.androidDevices.push(ev.deviceId);
        }
      } else {
        store.totals.webOpens += 1;
        day.webOpens += 1;
        if (ev.deviceId && !day.webDevices.includes(ev.deviceId) && day.webDevices.length < 5000) {
          day.webDevices.push(ev.deviceId);
        }
      }
    } else if (ev.type === 'auth_login') {
      store.totals.logins += 1;
      day.logins += 1;
      hour.logins += 1;
    } else if (ev.type === 'auth_signup') {
      store.totals.signups += 1;
      day.signups += 1;
    } else if (ev.type === 'page_view') {
      store.totals.pageViews += 1;
      day.pageViews += 1;
      hour.views += 1;
      const pageKey = ev.page || 'home';
      store.pageCounts[pageKey] = (store.pageCounts[pageKey] || 0) + 1;
    } else if (ev.type === 'ui_click') {
      store.totals.clicks += 1;
      day.clicks += 1;
      hour.clicks += 1;
      const clickKey = ev.target || ev.label || 'button';
      store.clickCounts[clickKey] = (store.clickCounts[clickKey] || 0) + 1;
    } else if (ev.type === 'search_query') {
      store.totals.searches += 1;
      day.searches += 1;
    } else if (ev.type === 'media_play') {
      store.totals.mediaPlays += 1;
      day.mediaPlays += 1;
    } else if (ev.type === 'photo_lab_view') {
      store.totals.photoLabViews += 1;
      day.photoLabViews += 1;
    } else if (ev.type === 'song_lab_play') {
      store.totals.songLabPlays += 1;
      day.songLabPlays += 1;
    }

    store.recentEvents.unshift({
      id: `${ts}-${Math.random().toString(36).slice(2, 7)}`,
      type: ev.type,
      platform: ev.platform,
      page: ev.page || 'home',
      target: ev.target || ev.label || ev.meta || ev.type,
      ts,
    });
  }

  store.recentEvents = store.recentEvents.slice(0, 80);

  // Prune daily buckets older than 35 days and hourly buckets older than 48h
  const dayKeys = Object.keys(store.dailyMap).sort();
  if (dayKeys.length > 35) {
    for (const oldKey of dayKeys.slice(0, dayKeys.length - 35)) {
      delete store.dailyMap[oldKey];
    }
  }
  const hourKeys = Object.keys(store.hourlyMap).sort();
  if (hourKeys.length > 48) {
    for (const oldKey of hourKeys.slice(0, hourKeys.length - 48)) {
      delete store.hourlyMap[oldKey];
    }
  }

  store.updatedAt = Date.now();
  return store;
}

export function buildTelemetrySummary(store: PersistedTelemetryStore, now = Date.now()): TelemetrySummary {
  const todayKey = getDateKey(now);
  const todayRaw = store.dailyMap[todayKey];

  const daily: TelemetryDailyPoint[] = [];
  for (let i = 13; i >= 0; i--) {
    const dKey = getDateKey(now - i * 24 * 60 * 60 * 1000);
    const entry = store.dailyMap[dKey];
    daily.push({
      date: dKey,
      webOpens: entry?.webOpens || 0,
      androidOpens: entry?.androidOpens || 0,
      logins: entry?.logins || 0,
      views: entry?.pageViews || 0,
      clicks: entry?.clicks || 0,
    });
  }

  const hourly: TelemetryHourlyPoint[] = [];
  for (let i = 11; i >= 0; i--) {
    const t = now - i * 60 * 60 * 1000;
    const hKey = getHourKey(t);
    const entry = store.hourlyMap[hKey];
    hourly.push({
      hour: `${hKey.slice(11)}:00`,
      opens: entry?.opens || 0,
      logins: entry?.logins || 0,
      clicks: entry?.clicks || 0,
      views: entry?.views || 0,
    });
  }

  const topPages = Object.entries(store.pageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  const topClicks = Object.entries(store.clickCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count }));

  return {
    updatedAt: store.updatedAt,
    totals: { ...store.totals },
    today: {
      date: todayKey,
      webOpens: todayRaw?.webOpens || 0,
      androidOpens: todayRaw?.androidOpens || 0,
      uniqueWebDevices: todayRaw?.webDevices?.length || 0,
      uniqueAndroidDevices: todayRaw?.androidDevices?.length || 0,
      logins: todayRaw?.logins || 0,
      signups: todayRaw?.signups || 0,
      pageViews: todayRaw?.pageViews || 0,
      clicks: todayRaw?.clicks || 0,
      searches: todayRaw?.searches || 0,
      mediaPlays: todayRaw?.mediaPlays || 0,
      photoLabViews: todayRaw?.photoLabViews || 0,
      songLabPlays: todayRaw?.songLabPlays || 0,
    },
    platforms: { ...store.platforms },
    topPages,
    topClicks,
    hourly,
    daily,
    recentEvents: store.recentEvents.slice(0, 40),
  };
}
