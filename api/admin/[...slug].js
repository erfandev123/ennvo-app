import crypto from 'node:crypto';

const g = globalThis;

const ADMIN_STAFF_EMAILS = new Set([
  'darkerfanx@gmail.com',
  'erfanalltime@gmail.com',
  'admin@ennvo.app',
]);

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

const WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || 'AIzaSyDhDRjiwHb5aeC8YJ6-JQDmxlSAVKZQzd0';

async function verifyFirebaseIdTokenRest(idToken) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json().catch(() => ({}));
  const user = data?.users?.[0];
  if (!user?.localId || !user?.email) return null;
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
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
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
    if (body.firebaseIdToken) {
      const fbUser = await verifyFirebaseIdTokenRest(String(body.firebaseIdToken).trim());
      if (!fbUser || !ADMIN_STAFF_EMAILS.has(fbUser.email)) {
        return res.status(403).json({ error: 'Authorized staff Google/Firebase login required.' });
      }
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
    return res.status(401).json({ error: 'Invalid admin passcode.' });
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
