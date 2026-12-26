import crypto from 'node:crypto';

const g = globalThis;

const ADMIN_STAFF_EMAILS = new Set([
  'darkerfanx@gmail.com',
  'erfanalltime@gmail.com',
]);

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://ennvo.vercel.app',
  'https://ennvo-app.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

function setAdminCors(req, res) {
  const origin = String(req.headers.origin || '').trim();
  const envOrigins = String(process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origin && (DEFAULT_ALLOWED_ORIGINS.has(origin) || envOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function createEmptyTelemetryStore() {
  return {
    totals: {
      webOpens: 0,
      androidOpens: 0,
      logins: 0,
      signups: 0,
      pageViews: 0,
      clicks: 0,
      searches: 0,
      mediaPlays: 0,
      songPlays: 0,
    },
    daily: {},
    hourly: [],
    pages: {},
    recentEvents: [],
    updatedAt: new Date().toISOString(),
  };
}

function buildTelemetrySummary(store) {
  const todayKey = new Date().toISOString().slice(0, 10);
  const today = store.daily?.[todayKey] || {
    webOpens: 0,
    androidOpens: 0,
    logins: 0,
    signups: 0,
    views: 0,
    clicks: 0,
  };
  return {
    totals: store.totals,
    today,
    daily: store.daily || {},
    hourly: store.hourly || [],
    pages: store.pages || {},
    recentEvents: (store.recentEvents || []).slice(0, 80),
    updatedAt: store.updatedAt || new Date().toISOString(),
  };
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input) {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function timingSafeStringEqual(a, b) {
  const ab = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function signAdminToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  return `${header}.${body}.${sig}`;
}

function verifyAdminToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  try {
    const parsedHeader = JSON.parse(base64UrlDecode(header));
    if (parsedHeader?.alg !== 'HS256') return null;
  } catch {
    return null;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  if (!timingSafeStringEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(body));
    if (!payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

if (!g.__ennvoTelemetryStore) {
  g.__ennvoTelemetryStore = createEmptyTelemetryStore();
}
if (!g.__ennvoAdminSecret) {
  g.__ennvoAdminSecret = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
}
if (!g.__ennvoAdminLoginAttempts) {
  g.__ennvoAdminLoginAttempts = new Map();
}

const WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyDhDRjiwHb5aeC8YJ6-JQDmxlSAVKZQzd0';

async function verifyFirebaseIdTokenRest(idToken) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json().catch(() => ({}));
  const user = data?.users?.[0];
  if (!user?.localId || !user?.email || user.emailVerified !== true) return null;
  return { uid: user.localId, email: String(user.email).toLowerCase() };
}

function extractRoute(req) {
  if (Array.isArray(req.query?.slug) && req.query.slug.length > 0) {
    return req.query.slug.join('/').replace(/^\/+|\/+$/g, '');
  }
  if (typeof req.query?.slug === 'string' && req.query.slug.trim()) {
    return req.query.slug.replace(/^\/+|\/+$/g, '');
  }
  const urlPath = String(req.url || '').split('?')[0];
  return urlPath.replace(/^\/api\/admin\/?/, '').replace(/^\/+|\/+$/g, '');
}

export default async function handler(req, res) {
  setAdminCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const route = extractRoute(req);
  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    body = {};
  }

  const envPasscode = (process.env.ADMIN_MASTER_PASSCODE || '').trim();

  if (route === 'auth/status' && req.method === 'GET') {
    return res.status(200).json({
      configured: envPasscode.length >= 6,
      bootstrapRequired: false,
      authModes: ['firebase_staff', ...(envPasscode.length >= 6 ? ['passcode'] : [])],
    });
  }

  if (route === 'auth/login' && req.method === 'POST') {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    const now = Date.now();
    const attempt = g.__ennvoAdminLoginAttempts.get(ip);
    if (attempt && attempt.lockedUntil > now) {
      const secs = Math.ceil((attempt.lockedUntil - now) / 1000);
      return res.status(429).json({ error: `Too many failed attempts. Try again in ${secs}s.` });
    }

    if (body.firebaseIdToken) {
      const fbUser = await verifyFirebaseIdTokenRest(String(body.firebaseIdToken).trim());
      if (!fbUser || !ADMIN_STAFF_EMAILS.has(fbUser.email)) {
        return res.status(403).json({ error: 'Authorized verified staff Google/Firebase login required.' });
      }
      g.__ennvoAdminLoginAttempts.delete(ip);
      const token = signAdminToken(
        { sub: fbUser.uid, email: fbUser.email, role: 'superadmin', mode: 'firebase' },
        g.__ennvoAdminSecret
      );
      return res.status(200).json({
        ok: true,
        token,
        session: { uid: fbUser.uid, email: fbUser.email, role: 'superadmin', mode: 'firebase' },
      });
    }

    const candidate = String(body.passcode || '').trim();
    if (!candidate) {
      return res.status(400).json({ error: 'Passcode is required.' });
    }
    if (envPasscode.length < 6) {
      return res.status(428).json({
        error: 'ADMIN_MASTER_PASSCODE is not configured on Vercel. Sign in with an authorized Google staff account or set ADMIN_MASTER_PASSCODE in Vercel Environment Variables.',
      });
    }
    if (timingSafeStringEqual(candidate, envPasscode)) {
      g.__ennvoAdminLoginAttempts.delete(ip);
      const token = signAdminToken(
        { sub: 'admin-root', email: 'admin@ennvo.app', role: 'superadmin', mode: 'passcode' },
        g.__ennvoAdminSecret
      );
      return res.status(200).json({
        ok: true,
        token,
        session: { email: 'admin@ennvo.app', role: 'superadmin', mode: 'passcode' },
      });
    }
    const nextCount = (attempt?.count || 0) + 1;
    if (nextCount >= 5) {
      g.__ennvoAdminLoginAttempts.set(ip, { count: nextCount, lockedUntil: now + 60_000 });
      return res.status(429).json({ error: 'Too many invalid attempts. Locked for 60 seconds.' });
    }
    g.__ennvoAdminLoginAttempts.set(ip, { count: nextCount, lockedUntil: 0 });
    return res.status(401).json({
      error: `Invalid admin passcode (${5 - nextCount} attempts remaining).`,
      attemptsRemaining: 5 - nextCount,
    });
  }

  if (route === 'auth/setup' && req.method === 'POST') {
    if (envPasscode.length >= 6) {
      return res.status(409).json({ error: 'Admin passcode is already configured. Please sign in.' });
    }
    return res.status(428).json({
      error: 'On Vercel, set ADMIN_MASTER_PASSCODE in Environment Variables or sign in directly with an authorized verified Google staff account.',
    });
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifyAdminToken(bearer, g.__ennvoAdminSecret);
  if (!session) {
    return res.status(401).json({ error: 'Admin authorization required' });
  }

  if (route === 'auth/verify') {
    return res.status(200).json({ ok: true, session });
  }
  if (route === 'auth/change-passcode' && req.method === 'POST') {
    return res.status(400).json({
      error: 'To change the master passcode on Vercel, update ADMIN_MASTER_PASSCODE in Vercel Project Settings -> Environment Variables and redeploy.',
    });
  }
  if (route === 'telemetry') {
    if (req.method === 'POST') {
      g.__ennvoTelemetryStore = createEmptyTelemetryStore();
      return res.status(200).json({ ok: true });
    }
    return res.status(200).json(buildTelemetrySummary(g.__ennvoTelemetryStore));
  }
  if (route === 'telemetry/reset' && req.method === 'POST') {
    g.__ennvoTelemetryStore = createEmptyTelemetryStore();
    return res.status(200).json({ ok: true });
  }
  if (route === 'uploads') {
    return res.status(200).json({
      r2Configured: Boolean(process.env.CLOUDFLARE_R2_ACCESS_KEY_ID),
      bucket: process.env.CLOUDFLARE_R2_BUCKET_NAME || null,
      count: 0,
      totalBytes: 0,
      recentFiles: [],
    });
  }
  if (route === 'clear-uploads') {
    return res.status(200).json({ success: true, removedEntries: 0 });
  }
  if (route === 'search-trends') {
    return res.status(200).json({ ok: true, trends: [] });
  }
  if (route === 'r2-objects') {
    return res.status(200).json({ ok: true, objects: [], configured: Boolean(process.env.CLOUDFLARE_R2_ACCESS_KEY_ID) });
  }
  return res.status(404).json({ error: `Unknown admin route: ${route}` });
}
