import {
  applyTelemetryEvents,
  createEmptyTelemetryStore,
  sanitizeTelemetryBatch,
} from '../../src/utils/adminTelemetry';

// Vercel warm-instance telemetry store (paired with Firestore appTelemetry/summary on client admin)
const g = globalThis;
if (!g.__ennvoTelemetryStore) {
  g.__ennvoTelemetryStore = createEmptyTelemetryStore();
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const cleaned = sanitizeTelemetryBatch(body.events);
  if (cleaned.length > 0) {
    applyTelemetryEvents(g.__ennvoTelemetryStore, cleaned);
  }
  return res.status(202).json({ ok: true, accepted: cleaned.length });
}
