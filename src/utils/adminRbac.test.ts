import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROLE_PERMISSIONS,
  canAssignRole,
  hasRolePermission,
  sanitizeSafeUrl,
  toSafeSlug,
} from './adminRbac';

test('hasRolePermission enforces least-privilege permissions per role', () => {
  assert.equal(hasRolePermission('superadmin', 'roles.manage'), true);
  assert.equal(hasRolePermission('moderator', 'posts.remove'), true);
  assert.equal(hasRolePermission('moderator', 'roles.manage'), false);
  assert.equal(hasRolePermission('analyst', 'users.suspend'), false);
  assert.equal(hasRolePermission('analyst', 'analytics.read'), true);
  assert.equal(hasRolePermission('finance_manager', 'payments.review'), true);
  assert.equal(hasRolePermission('finance_manager', 'website.publish'), false);
  assert.equal(hasRolePermission('website_manager', 'website.publish'), true);
  assert.equal(hasRolePermission('support', 'payments.refund'), false);
  assert.equal(hasRolePermission(undefined, 'users.read'), false);
});

test('canAssignRole blocks privilege escalation', () => {
  assert.equal(canAssignRole('superadmin', 'superadmin'), true);
  assert.equal(canAssignRole('admin', 'moderator'), true);
  assert.equal(canAssignRole('admin', 'superadmin'), false);
  assert.equal(canAssignRole('admin', 'platform_admin'), false);
  assert.equal(canAssignRole('moderator', 'admin'), false);
  assert.equal(canAssignRole('analyst', 'support'), false);
  assert.ok(DEFAULT_ROLE_PERMISSIONS.superadmin.includes('backups.manage'));
});

test('sanitizeSafeUrl rejects javascript/data/protocol-relative URLs and preserves safe links', () => {
  assert.equal(sanitizeSafeUrl('https://ennvo.vercel.app/blog'), 'https://ennvo.vercel.app/blog');
  assert.equal(sanitizeSafeUrl('/about'), '/about');
  assert.equal(sanitizeSafeUrl('//evil.example/x'), '');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeSafeUrl('mailto:support@ennvo.app', false), '');
  assert.equal(sanitizeSafeUrl('mailto:support@ennvo.app', true), 'mailto:support@ennvo.app');
});

test('toSafeSlug normalizes CMS blog slugs cleanly', () => {
  assert.equal(toSafeSlug('Hello Ennvo World! 2026'), 'hello-ennvo-world-2026');
  assert.equal(toSafeSlug('  --Test___Slug!!  '), 'testslug');
});
