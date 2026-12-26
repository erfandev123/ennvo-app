import crypto from 'node:crypto';
import {
  ADMIN_STAFF_EMAILS,
  buildTelemetrySummary,
  createEmptyTelemetryStore,
  signAdminToken,
  timingSafeStringEqual,
  verifyAdminToken,
} from '../../src/utils/adminTelemetry';

const g = globalThis;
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

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  const segments = Array.isArray(req.query.slug) ? req.query.slug : [req.query.slug].filter(Boolean);
  const route = segments.join('/');
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const envPasscode = (process.env.ADMIN_MASTER_PASSCODE || '').trim();

  if (route === 'auth/status' && req.method === 'GET') {
    return res.json({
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
      return res.json({ ok: true, token, session: { uid: fbUser.uid, email: fbUser.email, role: 'superadmin', mode: 'firebase' } });
    }
    const candidate = String(body.passcode || '').trim();
    if (envPasscode.length >= 6 && timingSafeStringEqual(candidate, envPasscode)) {
      const token = signAdminToken(
        { sub: 'admin-root', email: 'admin@ennvo.app', role: 'superadmin', mode: 'passcode' },
        g.__ennvoAdminSecret
      );
      return res.json({ ok: true, token, session: { email: 'admin@ennvo.app', role: 'superadmin', mode: 'passcode' } });
    }
    return res.status(401).json({ error: 'Invalid credentials or ADMIN_MASTER_PASSCODE not set on Vercel.' });
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifyAdminToken(bearer, g.__ennvoAdminSecret);
  if (!session) {
    return res.status(401).json({ error: 'Admin authorization required' });
  }

  if (route === 'auth/verify') {
    return res.json({ ok: true, session });
  }
  if (route === 'telemetry') {
    if (req.method === 'POST') {
      g.__ennvoTelemetryStore = createEmptyTelemetryStore();
      return res.json({ ok: true });
    }
    return res.json(buildTelemetrySummary(g.__ennvoTelemetryStore));
  }
  if (route === 'uploads') {
    return res.json({ r2Configured: Boolean(process.env.CLOUDFLARE_R2_ACCESS_KEY_ID), bucket: process.env.CLOUDFLARE_R2_BUCKET_NAME || null, count: 0, totalBytes: 0, recentFiles: [] });
  }
  if (route === 'clear-uploads') {
    return res.json({ success: true, removedEntries: 0 });
  }
  return res.status(404).json({ error: 'Unknown admin route' });
}
