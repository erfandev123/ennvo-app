import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPasscodeScrypt,
  verifyPasscodeScrypt,
  signAdminToken,
  verifyAdminToken,
  sanitizeTelemetryBatch,
  applyTelemetryEvents,
  buildTelemetrySummary,
  createEmptyTelemetryStore,
} from './adminTelemetry';
import { detectClientPlatform } from './analyticsTracker';

test('scrypt passcode hashing and verification roundtrip', () => {
  const { salt, hash } = hashPasscodeScrypt('EnnvoStrong#2026');
  assert.ok(salt.length >= 16);
  assert.ok(hash.length >= 64);
  assert.equal(verifyPasscodeScrypt('EnnvoStrong#2026', salt, hash), true);
  assert.equal(verifyPasscodeScrypt('wrong-passcode', salt, hash), false);
});

test('admin bearer token signing, verification, tampering, and expiry', () => {
  const secret = 'test-signing-secret-xyz';
  const token = signAdminToken(
    {
      sub: 'admin_1',
      email: 'erfanalltime@gmail.com',
      role: 'superadmin',
      mode: 'firebase',
    },
    secret,
    60_000
  );

  const decoded = verifyAdminToken(token, secret);
  assert.ok(decoded);
  assert.equal(decoded?.email, 'erfanalltime@gmail.com');
  assert.equal(decoded?.role, 'superadmin');

  // Tampered signature must fail
  const [body, sig] = token.split('.');
  const tampered = `${body}.${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifyAdminToken(tampered, secret), null);

  // Wrong secret must fail
  assert.equal(verifyAdminToken(token, 'other-secret'), null);

  // Expired token must fail
  const expired = signAdminToken(
    { sub: 'admin_1', email: 'erfanalltime@gmail.com', role: 'superadmin', mode: 'passcode' },
    secret,
    -1000
  );
  assert.equal(verifyAdminToken(expired, secret), null);
});

test('sanitizeTelemetryBatch drops unsafe input and normalizes control characters', () => {
  const batch = sanitizeTelemetryBatch([
    null,
    { type: 'invalid_event', platform: 'web_desktop' },
    {
      type: 'ui_click',
      platform: 'android_app',
      page: 'feed<script>',
      target: 'Like\nButton\t<img src=x>',
      deviceId: 'dev_android_1',
      ts: Date.now(),
    },
    {
      type: 'app_open',
      platform: 'unknown_os',
      page: 'home',
      deviceId: 'dev_web_1',
      ts: Date.now(),
    },
  ]);

  assert.equal(batch.length, 2);
  assert.equal(batch[0].type, 'ui_click');
  assert.equal(batch[0].platform, 'android_app');
  assert.ok(!batch[0].page?.includes('<'));
  assert.ok(!batch[0].target?.includes('<'));
  assert.equal(batch[1].platform, 'web_desktop');
});

test('applyTelemetryEvents and buildTelemetrySummary aggregate web, android, logins, clicks, and views', () => {
  const now = Date.now();
  const store = createEmptyTelemetryStore();
  applyTelemetryEvents(store, [
    { type: 'app_open', platform: 'web_desktop', page: 'landing', deviceId: 'web_a', ts: now },
    { type: 'app_open', platform: 'web_mobile', page: 'feed', deviceId: 'web_b', ts: now },
    { type: 'app_open', platform: 'android_app', page: 'feed', deviceId: 'and_1', ts: now },
    { type: 'auth_login', platform: 'web_desktop', page: 'login', deviceId: 'web_a', ts: now },
    { type: 'auth_signup', platform: 'android_app', page: 'signup', deviceId: 'and_1', ts: now },
    { type: 'page_view', platform: 'web_desktop', page: 'song_lab', ts: now },
    { type: 'page_view', platform: 'web_desktop', page: 'photo_lab', ts: now },
    { type: 'ui_click', platform: 'web_desktop', page: 'feed', target: 'Like Post', ts: now },
    { type: 'ui_click', platform: 'android_app', page: 'feed', target: 'Like Post', ts: now },
  ]);

  const summary = buildTelemetrySummary(store, now);
  assert.equal(summary.totals.webOpens, 2);
  assert.equal(summary.totals.androidOpens, 1);
  assert.equal(summary.totals.logins, 1);
  assert.equal(summary.totals.signups, 1);
  assert.equal(summary.totals.pageViews, 2);
  assert.equal(summary.totals.clicks, 2);
  assert.equal(summary.today.uniqueWebDevices, 2);
  assert.equal(summary.today.uniqueAndroidDevices, 1);
  assert.equal(summary.topClicks[0].name, 'Like Post');
  assert.equal(summary.topClicks[0].count, 2);
});

test('detectClientPlatform accurately distinguishes Android APK, Mobile Web, and Desktop Web', () => {
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36', false, 412),
    'android_app'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', true, 1280),
    'android_app'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', false, 390),
    'web_mobile'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0', false, 1440),
    'web_desktop'
  );
});
