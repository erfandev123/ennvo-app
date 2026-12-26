/**
 * Granular Role-Based Access Control (RBAC), Privilege-Escalation Guards
 * & Safe URL Sanitization shared across Ennvo Admin Console & Backend.
 */

export type EnnvoAdminRole =
  | 'superadmin'
  | 'platform_admin'
  | 'admin'
  | 'user_manager'
  | 'moderator'
  | 'support'
  | 'finance_manager'
  | 'website_manager'
  | 'notification_manager'
  | 'analyst';

export const ADMIN_PERMISSIONS = [
  'users.read',
  'users.update',
  'users.suspend',
  'users.restore',
  'users.delete',
  'users.verify',
  'posts.read',
  'posts.remove',
  'posts.restore',
  'posts.feature',
  'reels.read',
  'reels.remove',
  'reels.feature',
  'comments.read',
  'comments.remove',
  'reports.read',
  'reports.resolve',
  'notifications.create',
  'notifications.send',
  'subscriptions.read',
  'subscriptions.manage',
  'payments.read',
  'payments.review',
  'payments.refund',
  'website.read',
  'website.edit',
  'website.publish',
  'analytics.read',
  'algorithm.manage',
  'admins.manage',
  'roles.manage',
  'settings.read',
  'settings.update',
  'backups.manage',
  'audit.read',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export interface RoleDefinition {
  id: EnnvoAdminRole;
  label: string;
  description: string;
  rank: number; // Higher rank cannot be edited/assigned by lower rank
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  { id: 'superadmin', label: 'Super Admin', description: 'Unrestricted platform & security control', rank: 100 },
  { id: 'platform_admin', label: 'Platform Admin', description: 'Operations, settings, flags & moderation', rank: 85 },
  { id: 'admin', label: 'Admin', description: 'Users, content, labs, notices & reports', rank: 75 },
  { id: 'user_manager', label: 'User Manager', description: 'Accounts, suspensions & verification', rank: 55 },
  { id: 'moderator', label: 'Content Moderator', description: 'Posts, reels, comments & reports', rank: 50 },
  { id: 'finance_manager', label: 'Finance Manager', description: 'Plans, subscriptions & payment reviews', rank: 50 },
  { id: 'website_manager', label: 'Website Manager', description: 'Public CMS pages, blog & SEO', rank: 45 },
  { id: 'notification_manager', label: 'Notification Manager', description: 'Notices, popups & broadcasts', rank: 45 },
  { id: 'support', label: 'Support Agent', description: 'Tickets, verification & user care', rank: 35 },
  { id: 'analyst', label: 'Analytics Viewer', description: 'Read-only metrics, telemetry & audit', rank: 20 },
];

export const ROLE_RANK_MAP: Record<EnnvoAdminRole, number> = Object.fromEntries(
  ROLE_DEFINITIONS.map((r) => [r.id, r.rank])
) as Record<EnnvoAdminRole, number>;

export const DEFAULT_ROLE_PERMISSIONS: Record<EnnvoAdminRole, AdminPermission[]> = {
  superadmin: [...ADMIN_PERMISSIONS],
  platform_admin: ADMIN_PERMISSIONS.filter((p) => p !== 'roles.manage' && p !== 'admins.manage'),
  admin: [
    'users.read', 'users.update', 'users.suspend', 'users.restore', 'users.verify',
    'posts.read', 'posts.remove', 'posts.restore', 'posts.feature',
    'reels.read', 'reels.remove', 'reels.feature',
    'comments.read', 'comments.remove',
    'reports.read', 'reports.resolve',
    'notifications.create', 'notifications.send',
    'analytics.read', 'algorithm.manage',
    'settings.read', 'audit.read',
  ],
  user_manager: [
    'users.read', 'users.update', 'users.suspend', 'users.restore', 'users.verify',
    'reports.read', 'analytics.read',
  ],
  moderator: [
    'users.read',
    'posts.read', 'posts.remove', 'posts.restore', 'posts.feature',
    'reels.read', 'reels.remove', 'reels.feature',
    'comments.read', 'comments.remove',
    'reports.read', 'reports.resolve',
  ],
  finance_manager: [
    'users.read',
    'subscriptions.read', 'subscriptions.manage',
    'payments.read', 'payments.review', 'payments.refund',
    'analytics.read', 'audit.read',
  ],
  website_manager: [
    'website.read', 'website.edit', 'website.publish',
    'analytics.read',
  ],
  notification_manager: [
    'users.read',
    'notifications.create', 'notifications.send',
    'analytics.read',
  ],
  support: [
    'users.read', 'users.verify',
    'reports.read',
    'posts.read', 'comments.read',
  ],
  analyst: [
    'analytics.read', 'users.read', 'posts.read', 'reels.read', 'audit.read',
  ],
};

export function hasRolePermission(
  role: EnnvoAdminRole | string | undefined,
  permission: AdminPermission,
  matrix: Record<string, string[]> = DEFAULT_ROLE_PERMISSIONS
): boolean {
  if (!role) return false;
  if (role === 'superadmin') return true;
  const list = matrix[role] || DEFAULT_ROLE_PERMISSIONS[role as EnnvoAdminRole] || [];
  return list.includes(permission);
}

/**
 * Prevents privilege escalation: an actor may only grant or modify roles
 * strictly lower than their own rank (except superadmin who may manage all).
 */
export function canAssignRole(
  actorRole: EnnvoAdminRole | string | undefined,
  targetRole: EnnvoAdminRole | string
): boolean {
  if (!actorRole) return false;
  if (actorRole === 'superadmin') return true;
  const actorRank = ROLE_RANK_MAP[actorRole as EnnvoAdminRole] ?? 0;
  const targetRank = ROLE_RANK_MAP[targetRole as EnnvoAdminRole] ?? 999;
  return actorRank > targetRank;
}

/**
 * Rejects unsafe URL schemes (javascript:, data:, vbscript:) for CMS links & images.
 * Allows https:, http:, mailto:, and relative site paths (/about, /blog/...).
 */
export function sanitizeSafeUrl(raw: string | undefined | null, allowMailto = false): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const parsed = new URL(value);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:') return parsed.toString();
    if (allowMailto && protocol === 'mailto:') return parsed.toString();
    return '';
  } catch {
    return '';
  }
}

/**
 * Converts freeform text into a clean, safe URL slug for Blog CMS.
 */
export function toSafeSlug(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}
