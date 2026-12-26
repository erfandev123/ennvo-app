/**
 * Ennvo Admin Service Layer
 * Authenticated Admin APIs, Real-Time Micro-Telemetry, Full Firestore CRUD, Global Notices, & RBAC.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  addDoc,
  serverTimestamp,
  collectionGroup,
  onSnapshot,
} from 'firebase/firestore';
import { db, auth } from '../../../src/firebase';
import { getApiEndpoint } from '../../../src/utils';
import { sendPasswordResetEmail } from 'firebase/auth';
import type {
  AdminLogItem,
  AdminSession,
  AdminStaffMember,
  BlogPostItem,
  CmsPageItem,
  ConfigSnapshotItem,
  LiveStats,
  PaymentReviewItem,
  ReportItem,
  SubscriptionPlan,
  SubscriptionRecord,
} from '../types';
import type { TelemetrySummary } from '../../../src/utils/adminTelemetry';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_RANKING_CONFIG,
  type GlobalPlatformNotice,
  type MaintenanceConfig,
  type PlatformSettingsConfig,
  type RankingAlgorithmConfig,
  type SongLabHomeConfig,
} from '../../../src/services/appConfigService';
import { analyzeContentForSearchIndex } from '../../../src/services/searchIndexService';
import { DEFAULT_ROLE_PERMISSIONS, sanitizeSafeUrl, toSafeSlug } from '../../../src/utils/adminRbac';

export function formatAdminError(err: any): string {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (code.includes('permission-denied') || /missing or insufficient permissions/i.test(msg)) {
    const email = auth.currentUser?.email;
    return email
      ? `Permission denied for ${email}. Apply the Ennvo Firestore Rules in Firebase Console (click "Permissions & Rules" in the top bar).`
      : 'Permission denied: Please click "Connect Staff Google" in the top bar to authenticate with Firebase Admin privileges.';
  }
  return msg || 'Operation failed';
}

// Ephemeral in-memory admin session token (never stored in localStorage or sessionStorage)
let adminBearerToken: string | null = null;
let currentAdminSession: AdminSession | null = null;

export const setAdminAuthSession = (token: string | null, session: AdminSession | null) => {
  adminBearerToken = token;
  currentAdminSession = session;
};

export const getAdminAuthSession = () => ({ token: adminBearerToken, session: currentAdminSession });

async function adminApiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers || {});
  if (adminBearerToken) {
    headers.set('Authorization', `Bearer ${adminBearerToken}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(getApiEndpoint(path), { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const fetchAdminAuthStatus = async (): Promise<{
  configured: boolean;
  bootstrapRequired: boolean;
  authModes: string[];
}> => {
  try {
    const res = await fetch(getApiEndpoint('/api/admin/auth/status'));
    if (!res.ok) throw new Error('status failed');
    return await res.json();
  } catch {
    return { configured: true, bootstrapRequired: false, authModes: ['firebase_staff', 'passcode'] };
  }
};

export const setupAdminMasterPasscode = async (passcode: string) => {
  const res = await adminApiFetch('/api/admin/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  setAdminAuthSession(res.token, res.session);
  return res;
};

export const loginAdminWithPasscode = async (passcode: string) => {
  const res = await adminApiFetch('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  setAdminAuthSession(res.token, res.session);
  return res;
};

export const loginAdminWithFirebase = async (firebaseIdToken: string) => {
  const res = await adminApiFetch('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ firebaseIdToken }),
  });
  setAdminAuthSession(res.token, res.session);
  return res;
};

export const verifyCurrentAdminSession = async (): Promise<boolean> => {
  if (!adminBearerToken) return false;
  try {
    const res = await adminApiFetch('/api/admin/auth/verify');
    return Boolean(res?.ok);
  } catch {
    setAdminAuthSession(null, null);
    return false;
  }
};

export const changeAdminPasscodeAction = async (currentPasscode: string, nextPasscode: string) => {
  return adminApiFetch('/api/admin/auth/change-passcode', {
    method: 'POST',
    body: JSON.stringify({ currentPasscode, nextPasscode }),
  });
};

export const fetchTelemetrySummary = async (): Promise<TelemetrySummary | null> => {
  try {
    return await adminApiFetch('/api/admin/telemetry');
  } catch {
    return null;
  }
};

export const resetTelemetryAction = async (reason: string) => {
  await adminApiFetch('/api/admin/telemetry/reset', { method: 'POST' });
  await logAdminAction({
    action: 'telemetry_counters_reset',
    targetType: 'telemetry',
    targetId: 'all',
    reason,
  });
};

function toMillisSafe(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

export const logAdminAction = async (params: {
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  beforeValue?: any;
  afterValue?: any;
}) => {
  const user = auth.currentUser;
  try {
    await addDoc(collection(db, 'adminLogs'), {
      adminUid: user?.uid || currentAdminSession?.uid || 'system',
      adminEmail: user?.email || currentAdminSession?.email || 'admin@ennvo.app',
      adminRole: currentAdminSession?.role || 'superadmin',
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      beforeValue: params.beforeValue || null,
      afterValue: params.afterValue || null,
      reason: params.reason,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      timestamp: serverTimestamp(),
    });
  } catch (e) {
    console.warn('[AdminService] Audit log write notice:', e);
  }
};

// 1. Dashboard Live Stats (Real Firestore + Server Upload Metrics + Top Creators)
export const fetchLiveStats = async (): Promise<LiveStats> => {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const startOfToday = now - dayMs;
  const startOfWeek = now - 7 * dayMs;
  const startOfMonth = now - 30 * dayMs;

  const [usersSnap, postsSnap, storiesSnap, convsSnap, callsSnap, reportsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(500))).catch(() => ({ docs: [], size: 0 } as any)),
    getDocs(query(collection(db, 'posts'), limit(500))).catch(() => ({ docs: [], size: 0 } as any)),
    getDocs(query(collection(db, 'stories'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
    getDocs(query(collection(db, 'conversations'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
    getDocs(query(collection(db, 'calls'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
    getDocs(query(collection(db, 'reports'), where('status', '==', 'open'), limit(200))).catch(() => ({ docs: [], size: 0 } as any)),
  ]);

  const users = usersSnap.docs.map((d: any) => ({ uid: d.id, ...d.data() }));
  const posts = postsSnap.docs.map((d: any) => d.data());
  const stories = storiesSnap.docs.map((d: any) => d.data());
  const convs = convsSnap.docs.map((d: any) => d.data());
  const calls = callsSnap.docs.map((d: any) => d.data());

  let storageUsedBytes = 0;
  try {
    const json = await adminApiFetch('/api/admin/uploads');
    storageUsedBytes = Number(json.totalBytes || 0);
  } catch {
    // non-fatal
  }

  const newToday = users.filter((u: any) => toMillisSafe(u.createdAt) >= startOfToday).length;
  const activeNow = users.filter(
    (u: any) => u.isOnline || now - toMillisSafe(u.lastActive || u.lastSeen) < 10 * 60 * 1000
  ).length;
  const dau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfToday).length;
  const wau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfWeek).length;
  const mau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfMonth).length;
  const bannedUsers = users.filter((u: any) => u.status === 'banned' || u.status === 'suspended').length;

  const reelsCount = posts.filter((p: any) => p.type === 'reel').length;
  const totalComments = posts.reduce((acc: number, p: any) => acc + Number(p.commentsCount || 0), 0);
  const recentConvs = convs.filter((c: any) => toMillisSafe(c.updatedAt || c.lastMessageTime) >= startOfToday).length;
  const recentCalls = calls.filter((c: any) => toMillisSafe(c.createdAt) >= startOfToday).length;

  const buckets = Array.from({ length: 7 }, (_, i) => {
    const dayDate = new Date(now - (6 - i) * dayMs);
    const label = dayDate.toLocaleDateString(undefined, { weekday: 'short' });
    return { start: dayDate.setHours(0, 0, 0, 0), end: dayDate.setHours(23, 59, 59, 999), label, value: 0 };
  });

  const tallyTimestamp = (ts: number) => {
    if (!ts) return;
    for (const b of buckets) {
      if (ts >= b.start && ts <= b.end) {
        b.value += 1;
        break;
      }
    }
  };
  users.forEach((u: any) => tallyTimestamp(toMillisSafe(u.createdAt)));
  posts.forEach((p: any) => tallyTimestamp(toMillisSafe(p.createdAt)));
  stories.forEach((s: any) => tallyTimestamp(toMillisSafe(s.createdAt)));
  calls.forEach((c: any) => tallyTimestamp(toMillisSafe(c.createdAt)));

  const topCreators = [...users]
    .sort((a: any, b: any) => Number(b.followersCount || 0) - Number(a.followersCount || 0))
    .slice(0, 6)
    .map((u: any) => ({
      uid: u.uid,
      name: u.name || 'User',
      username: u.username || 'user',
      avatar: u.avatar,
      followersCount: Number(u.followersCount || 0),
      postsCount: Number(u.postsCount || 0),
      isVerified: Boolean(u.isVerified || u.verified),
    }));

  return {
    totalUsers: usersSnap.size,
    newToday,
    activeNow,
    dau,
    wau,
    mau,
    postsToday: postsSnap.size,
    reelsToday: reelsCount,
    storiesCount: storiesSnap.size,
    commentsToday: totalComments,
    messagesToday: recentConvs,
    callsToday: recentCalls > 0 ? recentCalls : callsSnap.size,
    openReports: reportsSnap.size,
    bannedUsers,
    storageUsedBytes,
    trendSeries: buckets.map((b) => ({ label: b.label, value: b.value })),
    topCreators,
  };
};

// 2. Users Management (Full CRUD + Bulk + Direct Notice + Cascade Delete)
export const fetchUsersList = async (params: {
  searchQuery?: string;
  statusFilter?: string;
  roleFilter?: string;
  pageSize?: number;
}) => {
  let q = query(collection(db, 'users'), limit(params.pageSize || 100));

  if (params.statusFilter && params.statusFilter !== 'all') {
    q = query(collection(db, 'users'), where('status', '==', params.statusFilter), limit(params.pageSize || 100));
  }

  const snapshot = await getDocs(q);
  let users = snapshot.docs.map((d) => ({ uid: d.id, ...d.data() } as any));

  if (params.roleFilter && params.roleFilter !== 'all') {
    users = users.filter((u) => (u.role || (u.isAdmin ? 'admin' : 'user')) === params.roleFilter);
  }

  if (params.searchQuery && params.searchQuery.trim().length > 0) {
    const s = params.searchQuery.toLowerCase().trim();
    users = users.filter(
      (u) =>
        (u.name && String(u.name).toLowerCase().includes(s)) ||
        (u.username && String(u.username).toLowerCase().includes(s)) ||
        (u.email && String(u.email).toLowerCase().includes(s)) ||
        (u.uid && String(u.uid).toLowerCase().includes(s)) ||
        (u.mobileNumber && String(u.mobileNumber).toLowerCase().includes(s))
    );
  }

  return {
    users,
    lastVisible: snapshot.docs[snapshot.docs.length - 1],
  };
};

export const editUserAction = async (
  targetUid: string,
  updates: {
    name?: string;
    username?: string;
    bio?: string;
    role?: string;
    accountType?: 'personal' | 'business';
    isVerified?: boolean;
    status?: string;
    location?: string;
  },
  reason: string
) => {
  const userRef = doc(db, 'users', targetUid);
  const snap = await getDoc(userRef);
  const before = snap.data();

  const patch: Record<string, any> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) patch.name = updates.name.trim();
  if (updates.username !== undefined) patch.username = updates.username.trim().toLowerCase();
  if (updates.bio !== undefined) patch.bio = updates.bio;
  if (updates.location !== undefined) patch.location = updates.location.trim();
  if (updates.accountType !== undefined) patch.accountType = updates.accountType;
  if (updates.role !== undefined) {
    patch.role = updates.role;
    patch.isAdmin = ['superadmin', 'admin'].includes(updates.role);
  }
  if (updates.isVerified !== undefined) {
    patch.isVerified = updates.isVerified;
    patch.verified = updates.isVerified;
    patch.verificationStatus = updates.isVerified ? 'verified' : 'none';
  }
  if (updates.status !== undefined) {
    patch.status = updates.status;
    if (updates.status === 'active') {
      patch.bannedUntil = null;
      patch.banReason = null;
    }
  }

  await updateDoc(userRef, patch);

  await logAdminAction({
    action: 'user_edited',
    targetType: 'user',
    targetId: targetUid,
    beforeValue: {
      name: before?.name,
      username: before?.username,
      role: before?.role,
      isVerified: before?.isVerified,
      status: before?.status,
    },
    afterValue: patch,
    reason,
  });
};

export const banUserAction = async (targetUid: string, isPermanent: boolean, durationDays: number, reason: string) => {
  const userRef = doc(db, 'users', targetUid);
  const snap = await getDoc(userRef);
  const before = snap.data();

  const bannedUntil = isPermanent || !durationDays ? null : Date.now() + durationDays * 24 * 60 * 60 * 1000;

  const update = {
    status: isPermanent ? 'banned' : 'suspended',
    bannedUntil,
    banReason: reason,
  };

  await updateDoc(userRef, update);

  await logAdminAction({
    action: isPermanent ? 'user_banned' : 'user_suspended',
    targetType: 'user',
    targetId: targetUid,
    beforeValue: { status: before?.status },
    afterValue: update,
    reason,
  });
};

export const unbanUserAction = async (targetUid: string, reason: string) => {
  const userRef = doc(db, 'users', targetUid);
  await updateDoc(userRef, {
    status: 'active',
    bannedUntil: null,
    banReason: null,
  });

  await logAdminAction({
    action: 'user_unbanned',
    targetType: 'user',
    targetId: targetUid,
    afterValue: { status: 'active' },
    reason,
  });
};

export const verifyUserAction = async (targetUid: string, verify: boolean, reason: string) => {
  const userRef = doc(db, 'users', targetUid);
  await updateDoc(userRef, {
    isVerified: verify,
    verified: verify,
    verificationStatus: verify ? 'verified' : 'none',
  });

  await logAdminAction({
    action: verify ? 'user_verified' : 'user_unverified',
    targetType: 'user',
    targetId: targetUid,
    afterValue: { isVerified: verify },
    reason,
  });
};

export const deleteUserCascadeAction = async (targetUid: string, reason: string) => {
  const userRef = doc(db, 'users', targetUid);
  const beforeSnap = await getDoc(userRef);
  const before = beforeSnap.data();

  const [postsSnap, storiesSnap] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('authorId', '==', targetUid), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'stories'), where('authorId', '==', targetUid), limit(50))).catch(() => null),
  ]);

  if (postsSnap) {
    await Promise.allSettled(postsSnap.docs.map((d) => deleteDoc(d.ref)));
  }
  if (storiesSnap) {
    await Promise.allSettled(storiesSnap.docs.map((d) => deleteDoc(d.ref)));
  }

  for (const sub of ['notifications', 'followers', 'following', 'savedPosts', 'savedSongs']) {
    const subSnap = await getDocs(query(collection(db, 'users', targetUid, sub), limit(100))).catch(() => null);
    if (subSnap) {
      await Promise.allSettled(subSnap.docs.map((d) => deleteDoc(d.ref)));
    }
  }

  await deleteDoc(userRef);

  await logAdminAction({
    action: 'user_deleted_cascade',
    targetType: 'user',
    targetId: targetUid,
    beforeValue: { email: before?.email, username: before?.username },
    reason,
  });
};

export const sendUserPasswordReset = async (email: string, reason: string) => {
  if (!email) throw new Error('User has no associated email address');
  await sendPasswordResetEmail(auth, email);

  await logAdminAction({
    action: 'password_reset_sent',
    targetType: 'user_auth',
    targetId: email,
    reason,
  });
};

export const sendDirectUserNotification = async (params: {
  targetUid: string;
  title: string;
  body: string;
  deepLink?: string;
  reason?: string;
}) => {
  await addDoc(collection(db, 'notifications', params.targetUid, 'items'), {
    type: 'system',
    actorId: 'ennvo_admin',
    actorName: params.title || 'Ennvo Official',
    actorAvatar: '/icon-192.png?v=8',
    targetId: params.targetUid,
    content: params.body,
    url: params.deepLink || '',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  if (params.reason) {
    await logAdminAction({
      action: 'direct_user_notice_sent',
      targetType: 'user',
      targetId: params.targetUid,
      afterValue: { title: params.title, body: params.body },
      reason: params.reason,
    });
  }
};

// 3. Content Moderation (Posts, Reels, Stories, Comments + Edit + Bulk)
export const fetchContentList = async (type: 'post' | 'reel' | 'all', pageSize = 100) => {
  try {
    let q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(pageSize));
    if (type !== 'all') {
      q = query(collection(db, 'posts'), where('type', '==', type), limit(pageSize));
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => toMillisSafe(b.createdAt) - toMillisSafe(a.createdAt));
  } catch {
    let q = query(collection(db, 'posts'), limit(pageSize));
    if (type !== 'all') {
      q = query(collection(db, 'posts'), where('type', '==', type), limit(pageSize));
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => toMillisSafe(b.createdAt) - toMillisSafe(a.createdAt));
  }
};

export const editContentAction = async (
  postId: string,
  updates: { text?: string; privacy?: string; category?: string },
  reason: string
) => {
  const postRef = doc(db, 'posts', postId);
  const snap = await getDoc(postRef);
  const before = snap.data();

  const patch: Record<string, any> = {};
  if (updates.text !== undefined) patch.text = updates.text;
  if (updates.privacy !== undefined) patch.privacy = updates.privacy;
  if (updates.category !== undefined) patch.category = updates.category;

  await updateDoc(postRef, patch);

  await logAdminAction({
    action: 'content_edited',
    targetType: 'post',
    targetId: postId,
    beforeValue: { text: before?.text, privacy: before?.privacy },
    afterValue: patch,
    reason,
  });
};

export const fetchStoriesAdminList = async (pageSize = 60) => {
  try {
    const snap = await getDocs(query(collection(db, 'stories'), orderBy('createdAt', 'desc'), limit(pageSize)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    const snap = await getDocs(query(collection(db, 'stories'), limit(pageSize)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
};

export const deleteStoryAdminAction = async (storyId: string, reason: string) => {
  const storyRef = doc(db, 'stories', storyId);
  const snap = await getDoc(storyRef);
  const before = snap.data();

  if (before?.mediaUrl && !String(before.mediaUrl).startsWith('data:')) {
    try {
      await fetch(getApiEndpoint('/api/delete-r2'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: before.mediaUrl }),
      });
    } catch {}
  }
  await deleteDoc(storyRef);

  await logAdminAction({
    action: 'story_deleted',
    targetType: 'story',
    targetId: storyId,
    beforeValue: before,
    reason,
  });
};

export const fetchCommentsAdminList = async (pageSize = 80) => {
  try {
    const snap = await getDocs(query(collectionGroup(db, 'comments'), limit(pageSize)));
    return snap.docs.map((d) => ({
      id: d.id,
      postId: d.ref.parent.parent?.id || '',
      ...d.data(),
    }));
  } catch {
    return [];
  }
};

export const deleteCommentAdminAction = async (postId: string, commentId: string, reason: string) => {
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);
  const snap = await getDoc(commentRef);
  const before = snap.data();
  await deleteDoc(commentRef);

  await logAdminAction({
    action: 'comment_deleted',
    targetType: 'comment',
    targetId: `${postId}/${commentId}`,
    beforeValue: before,
    reason,
  });
};

export const moderateContentAction = async (
  postId: string,
  action: 'hide' | 'restore' | 'delete' | 'pin' | 'feature' | 'sensitive' | 'promote',
  reason: string
) => {
  const postRef = doc(db, 'posts', postId);
  const snap = await getDoc(postRef);
  const before = snap.data();

  if (action === 'delete') {
    if (Array.isArray(before?.media)) {
      await Promise.allSettled(
        before.media
          .filter((url: string) => typeof url === 'string' && !url.startsWith('data:'))
          .map((url: string) =>
            fetch(getApiEndpoint('/api/delete-r2'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileUrl: url }),
            })
          )
      );
    }
    await deleteDoc(postRef);
  } else if (action === 'hide') {
    await updateDoc(postRef, { status: 'hidden' });
  } else if (action === 'restore') {
    await updateDoc(postRef, { status: 'published' });
  } else if (action === 'pin') {
    await updateDoc(postRef, { isPinned: !before?.isPinned });
  } else if (action === 'feature') {
    await updateDoc(postRef, { isFeatured: !before?.isFeatured });
  } else if (action === 'sensitive') {
    await updateDoc(postRef, { isSensitive: !before?.isSensitive });
  } else if (action === 'promote') {
    const nextPromoted = !before?.isPromoted;
    await updateDoc(postRef, {
      isPromoted: nextPromoted,
      promotedAt: nextPromoted ? new Date().toISOString() : null,
      isPinned: nextPromoted,
    });
  }

  await logAdminAction({
    action: `content_${action}`,
    targetType: 'post',
    targetId: postId,
    beforeValue: before,
    reason,
  });
};

// 4. Reports Queue & Quick Enforcement
export const fetchReportsList = async (statusFilter = 'open', limitCount = 80) => {
  let q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(limitCount));
  if (statusFilter !== 'all') {
    q = query(collection(db, 'reports'), where('status', '==', statusFilter), limit(limitCount));
  }
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ReportItem));
};

export const resolveReportAction = async (
  reportId: string,
  decision: 'resolved' | 'dismissed',
  actionTaken: string,
  reason: string,
  reportMeta?: ReportItem
) => {
  const reportRef = doc(db, 'reports', reportId);
  await updateDoc(reportRef, {
    status: decision,
    resolution: actionTaken,
    resolvedAt: serverTimestamp(),
  });

  // Apply linked enforcement when requested
  if (decision === 'resolved' && reportMeta?.targetId) {
    if (actionTaken === 'content_hidden' && (reportMeta.targetType === 'post' || reportMeta.targetType === 'reel')) {
      await updateDoc(doc(db, 'posts', reportMeta.targetId), { status: 'hidden' }).catch(() => {});
    } else if (actionTaken === 'user_suspended' && reportMeta.targetType === 'user') {
      await banUserAction(reportMeta.targetId, false, 7, reason).catch(() => {});
    } else if (actionTaken === 'user_banned' && reportMeta.targetType === 'user') {
      await banUserAction(reportMeta.targetId, true, 0, reason).catch(() => {});
    }
  }

  await logAdminAction({
    action: `report_${decision}`,
    targetType: 'report',
    targetId: reportId,
    afterValue: { decision, actionTaken },
    reason,
  });
};

// 5. Global Platform Notice & Notification Dispatch
export const fetchGlobalNotice = async (): Promise<GlobalPlatformNotice | null> => {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'notices'));
    return snap.exists() ? (snap.data() as GlobalPlatformNotice) : null;
  } catch {
    return null;
  }
};

export const publishGlobalNotice = async (notice: GlobalPlatformNotice, reason: string) => {
  await setDoc(
    doc(db, 'appConfig', 'notices'),
    {
      ...notice,
      updatedAt: Date.now(),
    },
    { merge: true }
  );

  await logAdminAction({
    action: notice.enabled ? 'global_notice_published' : 'global_notice_disabled',
    targetType: 'appConfig',
    targetId: 'notices',
    afterValue: notice,
    reason,
  });
};

export const dispatchPlatformNotificationBroadcast = async (params: {
  audience: 'all' | 'verified' | 'single';
  targetUid?: string;
  title: string;
  body: string;
  deepLink?: string;
  reason: string;
}): Promise<{ deliveredCount: number }> => {
  let targetUids: string[] = [];

  if (params.audience === 'single') {
    if (!params.targetUid?.trim()) throw new Error('Target UID is required');
    targetUids = [params.targetUid.trim()];
  } else {
    const snap = await getDocs(query(collection(db, 'users'), limit(300)));
    targetUids = snap.docs
      .filter((d) => {
        const data = d.data();
        if (data.status === 'banned') return false;
        if (params.audience === 'verified') return Boolean(data.isVerified || data.verified);
        return true;
      })
      .map((d) => d.id);
  }

  let deliveredCount = 0;
  for (let i = 0; i < targetUids.length; i += 25) {
    const slice = targetUids.slice(i, i + 25);
    const results = await Promise.allSettled(
      slice.map((uid) =>
        addDoc(collection(db, 'notifications', uid, 'items'), {
          type: 'system',
          actorId: 'ennvo_admin',
          actorName: params.title,
          actorAvatar: '/icon-192.png?v=8',
          targetId: uid,
          content: params.body,
          url: params.deepLink || '',
          isRead: false,
          createdAt: serverTimestamp(),
        })
      )
    );
    deliveredCount += results.filter((r) => r.status === 'fulfilled').length;
  }

  await logAdminAction({
    action: 'admin_notification_broadcast',
    targetType: 'notifications',
    targetId: params.audience === 'single' ? params.targetUid || 'single' : params.audience,
    afterValue: { title: params.title, body: params.body, deliveredCount },
    reason: params.reason,
  });

  return { deliveredCount };
};

// 6. Staff RBAC & Help FAQs (Firestore-Persisted)
export const fetchStaffDirectory = async (): Promise<AdminStaffMember[]> => {
  const snap = await getDocs(collection(db, 'adminStaff')).catch(() => null);
  if (!snap || snap.empty) {
    return [
      { id: 'staff_erfan', email: 'erfanalltime@gmail.com', name: 'Erfan Sarker', role: 'superadmin', status: 'active', twoFactorEnforced: true },
      { id: 'staff_dark', email: 'darkerfanx@gmail.com', name: 'Operations Lead', role: 'superadmin', status: 'active', twoFactorEnforced: true },
    ];
  }
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
};

export const upsertStaffMember = async (member: AdminStaffMember, reason: string) => {
  const id = member.id || member.email.toLowerCase().replace(/[^a-z0-9]/g, '_');
  await setDoc(
    doc(db, 'adminStaff', id),
    {
      ...member,
      id,
      email: member.email.toLowerCase().trim(),
      addedAt: member.addedAt || serverTimestamp(),
    },
    { merge: true }
  );

  // Sync user doc role if an account with that email exists
  try {
    const userQ = query(collection(db, 'users'), where('email', '==', member.email.toLowerCase().trim()), limit(1));
    const userSnap = await getDocs(userQ);
    if (!userSnap.empty) {
      await updateDoc(userSnap.docs[0].ref, {
        role: member.role,
        isAdmin: member.role === 'superadmin' || member.role === 'admin',
      });
    }
  } catch {}

  await logAdminAction({
    action: 'staff_role_updated',
    targetType: 'adminStaff',
    targetId: member.email,
    afterValue: { role: member.role, status: member.status },
    reason,
  });
};

export const removeStaffMember = async (id: string, email: string, reason: string) => {
  await deleteDoc(doc(db, 'adminStaff', id));
  await logAdminAction({
    action: 'staff_removed',
    targetType: 'adminStaff',
    targetId: email,
    reason,
  });
};

export const fetchVerificationQueue = async () => {
  const [pendingUsersSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('verificationStatus', '==', 'pending'), limit(50))).catch(() => null),
  ]);
  const users = pendingUsersSnap
    ? pendingUsersSnap.docs.map((d) => ({ uid: d.id, ...d.data() } as any))
    : [];
  return users;
};

export const fetchHelpFaqs = async () => {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'helpFaqs'));
    if (snap.exists() && Array.isArray(snap.data()?.items)) {
      return snap.data().items;
    }
  } catch {}
  return null;
};

export const saveHelpFaqs = async (items: any[], reason: string) => {
  await setDoc(doc(db, 'appConfig', 'helpFaqs'), { items, updatedAt: Date.now() }, { merge: true });
  await logAdminAction({
    action: 'help_faqs_updated',
    targetType: 'appConfig',
    targetId: 'helpFaqs',
    afterValue: { count: items.length },
    reason,
  });
};

// 7. Remote App Config (appConfig/android) + R2 Health
export const fetchAppConfig = async () => {
  const docRef = doc(db, 'appConfig', 'android');
  const snap = await getDoc(docRef);
  return snap.exists() ? snap.data() : null;
};

export const updateAppConfigAction = async (newConfig: any, reason: string) => {
  const docRef = doc(db, 'appConfig', 'android');
  const snap = await getDoc(docRef);
  const before = snap.data();

  await setDoc(docRef, newConfig, { merge: true });

  await logAdminAction({
    action: 'app_config_updated',
    targetType: 'appConfig',
    targetId: 'android',
    beforeValue: before,
    afterValue: newConfig,
    reason,
  });
};

export const fetchR2Status = async () => {
  try {
    const res = await fetch(getApiEndpoint('/api/r2-status'));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

export const fetchServerUploads = async () => {
  try {
    const data = await adminApiFetch('/api/admin/uploads');
    return {
      files: data.recentFiles || data.files || [],
      totalBytes: Number(data.totalBytes || 0),
      count: Number(data.count || 0),
    };
  } catch {
    return { files: [], totalBytes: 0, count: 0 };
  }
};

export const clearServerUploadsAction = async (reason: string) => {
  const data = await adminApiFetch('/api/admin/clear-uploads', { method: 'POST' });
  await logAdminAction({
    action: 'server_uploads_cleared',
    targetType: 'storage',
    targetId: 'local_uploads',
    afterValue: data,
    reason,
  });
  return data;
};

// 8. Fresh Platform Data Reset
export const resetPlatformDataAction = async (reason: string) => {
  const summary: Record<string, { deleted: number; failed: number }> = {
    posts: { deleted: 0, failed: 0 },
    stories: { deleted: 0, failed: 0 },
    conversations: { deleted: 0, failed: 0 },
    calls: { deleted: 0, failed: 0 },
    reports: { deleted: 0, failed: 0 },
    users: { deleted: 0, failed: 0 },
    uploads: { deleted: 0, failed: 0 },
  };

  const wipeCollectionDocs = async (colName: string, subcollections: string[] = []) => {
    const snap = await getDocs(query(collection(db, colName), limit(250))).catch(() => null);
    if (!snap) return;
    for (const d of snap.docs) {
      for (const sub of subcollections) {
        const subSnap = await getDocs(query(collection(db, colName, d.id, sub), limit(150))).catch(() => null);
        if (subSnap) {
          for (const sd of subSnap.docs) {
            await deleteDoc(sd.ref).catch(() => {});
          }
        }
      }
      try {
        await deleteDoc(d.ref);
        summary[colName].deleted += 1;
      } catch {
        summary[colName].failed += 1;
      }
    }
  };

  await wipeCollectionDocs('posts', ['comments', 'likes', 'reposts']);
  await wipeCollectionDocs('stories', ['viewers']);
  await wipeCollectionDocs('conversations', ['messages']);
  await wipeCollectionDocs('calls', ['callerCandidates', 'calleeCandidates']);
  await wipeCollectionDocs('reports');
  await wipeCollectionDocs('users', ['notifications', 'followers', 'following', 'savedPosts', 'savedSongs']);

  try {
    const json = await adminApiFetch('/api/admin/clear-uploads', { method: 'POST' });
    summary.uploads.deleted = Number(json.removedEntries || json.deletedCount || 0);
  } catch {
    summary.uploads.failed += 1;
  }

  await logAdminAction({
    action: 'platform_fresh_reset',
    targetType: 'database',
    targetId: 'all_collections',
    afterValue: summary,
    reason,
  });

  return summary;
};

// 9. Audit Trail
export const fetchAuditLogs = async (limitCount = 120) => {
  try {
    const q = query(collection(db, 'adminLogs'), orderBy('timestamp', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminLogItem));
  } catch {
    const snap = await getDocs(query(collection(db, 'adminLogs'), limit(limitCount)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as AdminLogItem))
      .sort((a, b) => toMillisSafe(b.timestamp) - toMillisSafe(a.timestamp));
  }
};

// 10. Real-Time Overview Subscription (onSnapshot across live Firestore collections)
export const subscribeLiveStats = (
  onUpdate: (stats: LiveStats) => void,
  onError?: (err: any) => void
) => {
  let users: any[] = [];
  let posts: any[] = [];
  let stories: any[] = [];
  let convs: any[] = [];
  let calls: any[] = [];
  let openReports = 0;
  let storageUsedBytes = 0;

  const emit = () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const startOfToday = now - dayMs;
    const startOfWeek = now - 7 * dayMs;
    const startOfMonth = now - 30 * dayMs;

    const newToday = users.filter((u) => toMillisSafe(u.createdAt) >= startOfToday).length;
    const activeNow = users.filter(
      (u) => u.isOnline || now - toMillisSafe(u.lastActive || u.lastSeen) < 10 * 60 * 1000
    ).length;
    const dau = users.filter((u) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfToday).length;
    const wau = users.filter((u) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfWeek).length;
    const mau = users.filter((u) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfMonth).length;
    const bannedUsers = users.filter((u) => u.status === 'banned' || u.status === 'suspended').length;
    const reelsCount = posts.filter((p) => p.type === 'reel').length;
    const totalComments = posts.reduce((acc, p) => acc + Number(p.commentsCount || 0), 0);
    const recentConvs = convs.filter((c) => toMillisSafe(c.updatedAt || c.lastMessageTime) >= startOfToday).length;
    const recentCalls = calls.filter((c) => toMillisSafe(c.createdAt) >= startOfToday).length;

    const buckets = Array.from({ length: 7 }, (_, i) => {
      const dayDate = new Date(now - (6 - i) * dayMs);
      const label = dayDate.toLocaleDateString(undefined, { weekday: 'short' });
      return { start: dayDate.setHours(0, 0, 0, 0), end: dayDate.setHours(23, 59, 59, 999), label, value: 0 };
    });
    const tally = (ts: number) => {
      if (!ts) return;
      for (const b of buckets) {
        if (ts >= b.start && ts <= b.end) {
          b.value += 1;
          break;
        }
      }
    };
    users.forEach((u) => tally(toMillisSafe(u.createdAt)));
    posts.forEach((p) => tally(toMillisSafe(p.createdAt)));
    stories.forEach((s) => tally(toMillisSafe(s.createdAt)));
    calls.forEach((c) => tally(toMillisSafe(c.createdAt)));

    const topCreators = [...users]
      .sort((a, b) => Number(b.followersCount || 0) - Number(a.followersCount || 0))
      .slice(0, 6)
      .map((u) => ({
        uid: u.uid,
        name: u.name || 'User',
        username: u.username || 'user',
        avatar: u.avatar,
        followersCount: Number(u.followersCount || 0),
        postsCount: Number(u.postsCount || 0),
        isVerified: Boolean(u.isVerified || u.verified),
      }));

    onUpdate({
      totalUsers: users.length,
      newToday,
      activeNow,
      dau,
      wau,
      mau,
      postsToday: posts.length,
      reelsToday: reelsCount,
      storiesCount: stories.length,
      commentsToday: totalComments,
      messagesToday: recentConvs,
      callsToday: recentCalls > 0 ? recentCalls : calls.length,
      openReports,
      bannedUsers,
      storageUsedBytes,
      trendSeries: buckets.map((b) => ({ label: b.label, value: b.value })),
      topCreators,
    });
  };

  adminApiFetch('/api/admin/uploads')
    .then((json) => {
      storageUsedBytes = Number(json.totalBytes || 0);
      emit();
    })
    .catch(() => {});

  const handleErr = (e: any) => {
    onError?.(e);
  };

  const unsubs = [
    onSnapshot(query(collection(db, 'users'), limit(500)), (snap) => {
      users = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
      emit();
    }, handleErr),
    onSnapshot(query(collection(db, 'posts'), limit(500)), (snap) => {
      posts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    }, handleErr),
    onSnapshot(query(collection(db, 'stories'), limit(300)), (snap) => {
      stories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    }, () => {}),
    onSnapshot(query(collection(db, 'conversations'), limit(300)), (snap) => {
      convs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    }, () => {}),
    onSnapshot(query(collection(db, 'calls'), limit(300)), (snap) => {
      calls = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    }, () => {}),
    onSnapshot(query(collection(db, 'reports'), where('status', '==', 'open'), limit(200)), (snap) => {
      openReports = snap.size;
      emit();
    }, () => {}),
  ];

  return () => unsubs.forEach((fn) => fn());
};

// 11. Deep Real User Inspector
export const fetchUserInspectDetails = async (uid: string) => {
  const [userSnap, postsSnap, storiesSnap, photoLabSnap, songLabSnap, reportsSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid)).catch(() => null),
    getDocs(query(collection(db, 'posts'), where('authorId', '==', uid), limit(30))).catch(() => null),
    getDocs(query(collection(db, 'stories'), where('authorId', '==', uid), limit(20))).catch(() => null),
    getDocs(query(collection(db, 'photo_lab_items'), where('uploadedByUid', '==', uid), limit(20))).catch(() => null),
    getDocs(query(collection(db, 'song_lab_tracks'), where('uploadedByUid', '==', uid), limit(20))).catch(() => null),
    getDocs(query(collection(db, 'reports'), where('targetId', '==', uid), limit(20))).catch(() => null),
  ]);

  const posts = postsSnap ? postsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any)) : [];
  return {
    profile: userSnap?.exists() ? { uid: userSnap.id, ...userSnap.data() } : null,
    posts: posts.filter((p) => p.type !== 'reel'),
    reels: posts.filter((p) => p.type === 'reel'),
    stories: storiesSnap ? storiesSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any)) : [],
    photoLabUploads: photoLabSnap ? photoLabSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any)) : [],
    songLabUploads: songLabSnap ? songLabSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any)) : [],
    reportsAgainst: reportsSnap ? reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any)) : [],
  };
};

// 12. Multi-Notice Library (Banner + Startup Popup Modal Manager)
export const fetchNoticesLibrary = async (): Promise<{
  active: GlobalPlatformNotice | null;
  items: GlobalPlatformNotice[];
}> => {
  const snap = await getDoc(doc(db, 'appConfig', 'notices'));
  if (!snap.exists()) return { active: null, items: [] };
  const data = snap.data() as any;
  const items: GlobalPlatformNotice[] = Array.isArray(data.items) ? data.items : [];
  const active: GlobalPlatformNotice | null = data.enabled && data.message
    ? {
        id: String(data.id || 'notice'),
        enabled: true,
        title: String(data.title || ''),
        message: String(data.message || ''),
        severity: data.severity || 'info',
        displayType: data.displayType || 'modal',
        targetPlatform: data.targetPlatform || 'all',
        actionLabel: data.actionLabel || '',
        actionUrl: data.actionUrl || '',
        imageUrl: data.imageUrl || '',
        badgeText: data.badgeText || '',
        showEveryOpen: Boolean(data.showEveryOpen),
        updatedAt: data.updatedAt,
      }
    : null;
  return { active, items };
};

export const saveNoticesLibrary = async (
  items: GlobalPlatformNotice[],
  activeNotice: GlobalPlatformNotice | null,
  reason: string
) => {
  const payload = activeNotice
    ? {
        ...activeNotice,
        enabled: true,
        items,
        updatedAt: Date.now(),
      }
    : {
        enabled: false,
        id: '',
        title: '',
        message: '',
        items,
        updatedAt: Date.now(),
      };
  await setDoc(doc(db, 'appConfig', 'notices'), payload, { merge: false });
  await logAdminAction({
    action: activeNotice ? 'global_popup_notice_active' : 'global_notice_library_updated',
    targetType: 'appConfig',
    targetId: 'notices',
    afterValue: { activeTitle: activeNotice?.title || null, savedCount: items.length },
    reason,
  });
};

// 13. Song Lab & Photo Lab Admin Curation + Home Song Picker
export const fetchAdminSongLabTracks = async () => {
  const snap = await getDocs(query(collection(db, 'song_lab_tracks'), limit(100)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
};

export const deleteAdminSongLabTrack = async (id: string, audioUrl?: string, reason = 'Admin removed track') => {
  if (audioUrl && !audioUrl.startsWith('data:') && !audioUrl.startsWith('/')) {
    fetch(getApiEndpoint('/api/delete-r2'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileUrl: audioUrl }),
    }).catch(() => {});
  }
  await deleteDoc(doc(db, 'song_lab_tracks', id));
  await logAdminAction({
    action: 'song_lab_track_deleted',
    targetType: 'song_lab_tracks',
    targetId: id,
    reason,
  });
};

export const fetchSongLabHomeConfig = async (): Promise<SongLabHomeConfig> => {
  const snap = await getDoc(doc(db, 'appConfig', 'songLab'));
  if (!snap.exists()) return { featuredSongIds: [], featuredTracks: [], heroLabel: 'Admin Pick' };
  const d = snap.data() as any;
  return {
    featuredSongIds: Array.isArray(d.featuredSongIds) ? d.featuredSongIds : [],
    featuredTracks: Array.isArray(d.featuredTracks) ? d.featuredTracks : [],
    heroLabel: d.heroLabel || 'Admin Pick',
    updatedAt: d.updatedAt,
  };
};

export const saveSongLabHomeConfig = async (config: SongLabHomeConfig, reason: string) => {
  await setDoc(
    doc(db, 'appConfig', 'songLab'),
    { ...config, updatedAt: Date.now() },
    { merge: true }
  );
  await logAdminAction({
    action: 'song_lab_home_picks_updated',
    targetType: 'appConfig',
    targetId: 'songLab',
    afterValue: { count: config.featuredSongIds.length, heroLabel: config.heroLabel },
    reason,
  });
};

export interface AdminCuratedFeedConfig {
  enabled: boolean;
  injectEveryNPosts: number;
  curatedFeedPosts: Array<{
    id: string;
    title: string;
    mediaType: 'image' | 'video';
    imageUrl: string;
    thumbUrl: string;
    videoUrl?: string;
    videoHlsUrl?: string;
    category?: string;
    authorName?: string;
  }>;
  curatedStories: Array<{
    id: string;
    title: string;
    mediaType: 'image' | 'video';
    imageUrl: string;
    thumbUrl: string;
    videoUrl?: string;
    videoHlsUrl?: string;
    category?: string;
    authorName?: string;
  }>;
  updatedAt?: number;
}

export const fetchCuratedFeedConfig = async (): Promise<AdminCuratedFeedConfig> => {
  const snap = await getDoc(doc(db, 'appConfig', 'curatedFeed'));
  if (!snap.exists()) {
    return { enabled: true, injectEveryNPosts: 4, curatedFeedPosts: [], curatedStories: [] };
  }
  const d = snap.data() as any;
  return {
    enabled: d.enabled !== false,
    injectEveryNPosts: Math.max(2, Math.min(12, Number(d.injectEveryNPosts) || 4)),
    curatedFeedPosts: Array.isArray(d.curatedFeedPosts) ? d.curatedFeedPosts : [],
    curatedStories: Array.isArray(d.curatedStories) ? d.curatedStories : [],
    updatedAt: d.updatedAt,
  };
};

export const saveCuratedFeedConfig = async (config: AdminCuratedFeedConfig, reason: string) => {
  await setDoc(
    doc(db, 'appConfig', 'curatedFeed'),
    { ...config, updatedAt: Date.now() },
    { merge: true }
  );
  await logAdminAction({
    action: 'curated_feed_updated',
    targetType: 'appConfig',
    targetId: 'curatedFeed',
    afterValue: {
      enabled: config.enabled,
      injectEveryNPosts: config.injectEveryNPosts,
      feedPostsCount: config.curatedFeedPosts.length,
      storiesCount: config.curatedStories.length,
    },
    reason,
  });
};

export const fetchAdminPhotoLabItems = async () => {
  const snap = await getDocs(query(collection(db, 'photo_lab_items'), limit(100)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as any))
    .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
};

export const updateAdminPhotoLabItem = async (id: string, patch: Record<string, any>, reason: string) => {
  await updateDoc(doc(db, 'photo_lab_items', id), patch);
  await logAdminAction({
    action: 'photo_lab_item_updated',
    targetType: 'photo_lab_items',
    targetId: id,
    afterValue: patch,
    reason,
  });
};

export const deleteAdminPhotoLabItem = async (id: string, mediaUrl?: string, reason = 'Admin removed Photo Lab item') => {
  if (mediaUrl && !mediaUrl.startsWith('data:') && !mediaUrl.startsWith('/')) {
    fetch(getApiEndpoint('/api/delete-r2'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileUrl: mediaUrl }),
    }).catch(() => {});
  }
  await deleteDoc(doc(db, 'photo_lab_items', id));
  await logAdminAction({
    action: 'photo_lab_item_deleted',
    targetType: 'photo_lab_items',
    targetId: id,
    reason,
  });
};

export const runBatchContentOcrIndex = async (collectionName: 'posts' | 'photo_lab_items' | 'song_lab_tracks') => {
  const snap = await getDocs(query(collection(db, collectionName), limit(50)));
  let indexed = 0;
  for (const d of snap.docs) {
    const data = d.data() as any;
    const imageUrl =
      collectionName === 'posts'
        ? (Array.isArray(data.media) ? data.media.find((u: string) => typeof u === 'string' && /^https?:\/\//i.test(u) && !u.includes('.mp4')) : undefined)
        : collectionName === 'photo_lab_items'
        ? (!data.isVideo ? data.url : data.thumbUrl)
        : data.coverUrl;
    const res = await analyzeContentForSearchIndex({
      title: data.title || '',
      text: data.text || data.description || data.artist || '',
      category: data.category || '',
      imageUrl: typeof imageUrl === 'string' && imageUrl.startsWith('http') ? imageUrl : undefined,
      mediaType: collectionName === 'song_lab_tracks' ? 'audio' : collectionName === 'photo_lab_items' ? (data.isVideo ? 'video' : 'image') : 'post',
    });
    await updateDoc(d.ref, {
      ocrText: res.ocrText,
      autoTags: res.autoTags,
      detectedCategory: res.detectedCategory,
      searchKeywords: res.searchKeywords,
    });
    indexed += 1;
  }
  return { indexed, total: snap.size };
};

// 14. Real Cloudflare R2 Bucket Objects + Search Trends Admin
export const fetchR2ObjectsAdmin = async (limit = 120) => {
  return adminApiFetch(`/api/admin/r2-objects?limit=${limit}`);
};

export const fetchAdminSearchTrends = async () => {
  return adminApiFetch('/api/admin/search-trends');
};

export const deleteAdminSearchTrend = async (term?: string) => {
  const qs = term ? `?term=${encodeURIComponent(term)}` : '';
  return adminApiFetch(`/api/admin/search-trends${qs}`, { method: 'DELETE' });
};

// 15. Real-Time Algorithm & Ranking Center + Live Queues & Audit Subscriptions

export const subscribeRankingConfig = (
  onUpdate: (cfg: RankingAlgorithmConfig) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    doc(db, 'appConfig', 'ranking'),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Partial<RankingAlgorithmConfig>;
        onUpdate({
          ...DEFAULT_RANKING_CONFIG,
          ...d,
          boostList: Array.isArray(d.boostList) ? d.boostList : [],
          downrankList: Array.isArray(d.downrankList) ? d.downrankList : [],
        });
      } else {
        onUpdate({ ...DEFAULT_RANKING_CONFIG });
      }
    },
    (err) => onError?.(err)
  );
};

export const saveRankingConfig = async (config: RankingAlgorithmConfig, reason: string) => {
  await setDoc(
    doc(db, 'appConfig', 'ranking'),
    { ...config, updatedAt: Date.now() },
    { merge: true }
  );
  await logAdminAction({
    action: 'ranking_algorithm_updated',
    targetType: 'appConfig',
    targetId: 'ranking',
    afterValue: {
      presetName: config.presetName,
      recencyWeight: config.recencyWeight,
      likesWeight: config.likesWeight,
      commentsWeight: config.commentsWeight,
      sharesWeight: config.sharesWeight,
      affinityWeight: config.affinityWeight,
      boostCount: config.boostList.length,
      downrankCount: config.downrankList.length,
    },
    reason,
  });
};

export const subscribeAuditLogs = (
  limitCount: number,
  onUpdate: (logs: AdminLogItem[]) => void,
  onError?: (err: any) => void
) => {
  let active = true;
  let unsubFallback: (() => void) | null = null;
  const q = query(collection(db, 'adminLogs'), orderBy('timestamp', 'desc'), limit(limitCount));
  const unsubMain = onSnapshot(
    q,
    (snap) => {
      if (!active) return;
      onUpdate(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminLogItem)));
    },
    (err) => {
      if (!active) return;
      const fallbackQ = query(collection(db, 'adminLogs'), limit(limitCount));
      unsubFallback = onSnapshot(
        fallbackQ,
        (snap2) => {
          if (!active) return;
          const rows = snap2.docs.map((d) => ({ id: d.id, ...d.data() } as AdminLogItem));
          rows.sort((a, b) => {
            const ta = a.timestamp?.toMillis ? a.timestamp.toMillis() : Number(a.timestamp || 0);
            const tb = b.timestamp?.toMillis ? b.timestamp.toMillis() : Number(b.timestamp || 0);
            return tb - ta;
          });
          onUpdate(rows);
        },
        (err2) => onError?.(err2 || err)
      );
    }
  );
  return () => {
    active = false;
    unsubMain();
    unsubFallback?.();
  };
};

export const subscribeLiveQueueCounts = (
  onUpdate: (counts: { openReports: number; pendingVerifications: number; pendingTickets: number }) => void
) => {
  let openReports = 0;
  let pendingVerifications = 0;
  let pendingTickets = 0;
  const emit = () => onUpdate({ openReports, pendingVerifications, pendingTickets });

  const u1 = onSnapshot(
    collection(db, 'reports'),
    (snap) => {
      openReports = snap.docs.filter((d) => {
        const s = d.data()?.status;
        return !s || s === 'open' || s === 'investigating';
      }).length;
      emit();
    },
    () => {}
  );
  const u2 = onSnapshot(
    collection(db, 'verification_requests'),
    (snap) => {
      pendingVerifications = snap.docs.filter((d) => !d.data()?.status || d.data()?.status === 'pending').length;
      emit();
    },
    () => {}
  );
  const u3 = onSnapshot(
    collection(db, 'supportTickets'),
    (snap) => {
      pendingTickets = snap.docs.filter((d) => !d.data()?.status || d.data()?.status === 'open').length;
      emit();
    },
    () => {}
  );

  return () => {
    u1();
    u2();
    u3();
  };
};

export const subscribePostsForSimulator = (
  limitCount: number,
  onUpdate: (items: any[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    query(collection(db, 'posts'), limit(limitCount)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const fetchOcrCoverageStats = async () => {
  const [pSnap, plSnap, slSnap] = await Promise.all([
    getDocs(query(collection(db, 'posts'), limit(80))).catch(() => null),
    getDocs(query(collection(db, 'photo_lab_items'), limit(80))).catch(() => null),
    getDocs(query(collection(db, 'song_lab_tracks'), limit(80))).catch(() => null),
  ]);
  const calc = (snap: any) => {
    if (!snap) return { total: 0, indexed: 0 };
    const total = snap.size;
    const indexed = snap.docs.filter((d: any) => {
      const kw = d.data()?.searchKeywords;
      return Array.isArray(kw) && kw.length > 0;
    }).length;
    return { total, indexed };
  };
  return {
    posts: calc(pSnap),
    photoLab: calc(plSnap),
    songLab: calc(slSnap),
  };
};

// =========================================================================
// 16. Monetization (Plans, Subscriptions, Verified Payment Reviews)
// =========================================================================

export const subscribeSubscriptionPlans = (
  onUpdate: (plans: SubscriptionPlan[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    collection(db, 'subscriptionPlans'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as SubscriptionPlan));
      items.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const upsertSubscriptionPlan = async (plan: SubscriptionPlan, reason: string) => {
  const id = plan.id || toSafeSlug(plan.name) || `plan_${Date.now()}`;
  const payload = {
    ...plan,
    id,
    name: String(plan.name || '').trim(),
    price: Math.max(0, Number(plan.price || 0)),
    currency: String(plan.currency || 'USD').toUpperCase().slice(0, 6),
    durationDays: Math.max(1, Number(plan.durationDays || 30)),
    benefits: (plan.benefits || []).map((b) => String(b).trim()).filter(Boolean),
    updatedAt: Date.now(),
  };
  await setDoc(doc(db, 'subscriptionPlans', id), payload, { merge: true });
  await logAdminAction({
    action: 'subscription_plan_saved',
    targetType: 'subscriptionPlans',
    targetId: id,
    afterValue: payload,
    reason,
  });
};

export const deleteSubscriptionPlan = async (id: string, reason: string) => {
  await deleteDoc(doc(db, 'subscriptionPlans', id));
  await logAdminAction({
    action: 'subscription_plan_deleted',
    targetType: 'subscriptionPlans',
    targetId: id,
    reason,
  });
};

export const subscribeSubscriptions = (
  onUpdate: (records: SubscriptionRecord[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    query(collection(db, 'subscriptionRecords'), limit(120)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as SubscriptionRecord));
      items.sort((a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const grantOrUpdateSubscription = async (
  record: {
    userId: string;
    userEmail?: string;
    userName?: string;
    planId: string;
    planName: string;
    durationDays: number;
    status: 'active' | 'expired' | 'revoked';
  },
  reason: string
) => {
  const now = Date.now();
  const expiresAt =
    record.status === 'active'
      ? now + Math.max(1, record.durationDays) * 24 * 60 * 60 * 1000
      : now;
  const adminEmail = currentAdminSession?.email || auth.currentUser?.email || 'admin';
  const payload: SubscriptionRecord = {
    id: record.userId,
    userId: record.userId,
    userEmail: record.userEmail || '',
    userName: record.userName || '',
    planId: record.planId,
    planName: record.planName,
    status: record.status,
    startedAt: now,
    expiresAt,
    updatedBy: adminEmail,
  };
  await setDoc(doc(db, 'subscriptionRecords', record.userId), payload, { merge: true });
  await setDoc(
    doc(db, 'users', record.userId),
    {
      isPremium: record.status === 'active',
      premiumPlan: record.status === 'active' ? record.planId : '',
      premiumPlanName: record.status === 'active' ? record.planName : '',
      premiumExpiresAt: record.status === 'active' ? expiresAt : null,
    },
    { merge: true }
  );
  await logAdminAction({
    action: `subscription_${record.status}`,
    targetType: 'subscriptionRecords',
    targetId: record.userId,
    afterValue: { planId: record.planId, status: record.status, expiresAt },
    reason,
  });
};

export const subscribePaymentReviews = (
  onUpdate: (items: PaymentReviewItem[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    query(collection(db, 'paymentReviews'), limit(120)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as PaymentReviewItem));
      items.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const resolvePaymentReview = async (
  item: PaymentReviewItem,
  decision: 'approved' | 'rejected' | 'refunded',
  reason: string
) => {
  const adminEmail = currentAdminSession?.email || auth.currentUser?.email || 'admin';
  await updateDoc(doc(db, 'paymentReviews', item.id), {
    status: decision,
    reason,
    reviewedAt: Date.now(),
    reviewedBy: adminEmail,
  });
  if (decision === 'approved') {
    await grantOrUpdateSubscription(
      {
        userId: item.userId,
        userEmail: item.userEmail,
        userName: item.userName,
        planId: item.planId,
        planName: item.planName,
        durationDays: 30,
        status: 'active',
      },
      `Payment ${item.referenceId || item.id} approved: ${reason}`
    );
  } else if (decision === 'refunded') {
    await grantOrUpdateSubscription(
      {
        userId: item.userId,
        userEmail: item.userEmail,
        userName: item.userName,
        planId: item.planId,
        planName: item.planName,
        durationDays: 0,
        status: 'revoked',
      },
      `Payment refunded: ${reason}`
    );
  }
  await logAdminAction({
    action: `payment_${decision}`,
    targetType: 'paymentReviews',
    targetId: item.id,
    afterValue: { decision, amount: item.amount, currency: item.currency, referenceId: item.referenceId },
    reason,
  });
};

// =========================================================================
// 17. Website CMS & Blog Management (with Safe URL Sanitization & Revisions)
// =========================================================================

export const subscribeCmsPages = (
  onUpdate: (pages: CmsPageItem[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    collection(db, 'cmsPages'),
    (snap) => {
      onUpdate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as CmsPageItem)));
    },
    (err) => onError?.(err)
  );
};

export const saveCmsPage = async (page: CmsPageItem, reason: string) => {
  const adminEmail = currentAdminSession?.email || auth.currentUser?.email || 'admin';
  const safeCtaUrl = sanitizeSafeUrl(page.ctaUrl);
  const existingRevs = Array.isArray(page.revisions) ? page.revisions : [];
  const nextRevs = [
    {
      savedAt: Date.now(),
      savedBy: adminEmail,
      title: page.title,
      heroTitle: page.heroTitle,
      heroSubtitle: page.heroSubtitle,
    },
    ...existingRevs,
  ].slice(0, 10);

  const payload: CmsPageItem = {
    ...page,
    ctaUrl: safeCtaUrl,
    updatedAt: Date.now(),
    updatedBy: adminEmail,
    revisions: nextRevs,
  };
  await setDoc(doc(db, 'cmsPages', page.id), payload, { merge: true });
  await logAdminAction({
    action: page.status === 'published' ? 'cms_page_published' : 'cms_page_draft_saved',
    targetType: 'cmsPages',
    targetId: page.id,
    afterValue: { title: page.title, status: page.status, slug: page.slug },
    reason,
  });
};

export const subscribeBlogPosts = (
  onUpdate: (posts: BlogPostItem[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    query(collection(db, 'blogPosts'), limit(100)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as BlogPostItem));
      items.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const saveBlogPost = async (post: Partial<BlogPostItem> & { title: string }, reason: string) => {
  const now = Date.now();
  const slug = toSafeSlug(post.slug || post.title) || `post-${now}`;
  const id = post.id || slug;
  const wordCount = String(post.body || '').trim().split(/\s+/).filter(Boolean).length;
  const payload: BlogPostItem = {
    id,
    title: String(post.title).trim(),
    slug,
    excerpt: String(post.excerpt || '').trim(),
    body: String(post.body || ''),
    category: String(post.category || 'Announcements').trim(),
    tags: Array.isArray(post.tags) ? post.tags.map((t) => t.trim()).filter(Boolean) : [],
    coverUrl: sanitizeSafeUrl(post.coverUrl),
    author: String(post.author || 'Ennvo Team').trim(),
    seoTitle: String(post.seoTitle || post.title).trim(),
    metaDescription: String(post.metaDescription || post.excerpt || '').trim(),
    readingTimeMin: Math.max(1, Math.ceil(wordCount / 200)),
    status: post.status || 'draft',
    createdAt: post.createdAt || now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'blogPosts', id), payload, { merge: true });
  await logAdminAction({
    action: payload.status === 'published' ? 'blog_post_published' : 'blog_post_saved',
    targetType: 'blogPosts',
    targetId: id,
    afterValue: { title: payload.title, slug: payload.slug, status: payload.status },
    reason,
  });
};

export const deleteBlogPost = async (id: string, reason: string) => {
  await deleteDoc(doc(db, 'blogPosts', id));
  await logAdminAction({
    action: 'blog_post_deleted',
    targetType: 'blogPosts',
    targetId: id,
    reason,
  });
};

// =========================================================================
// 18. Platform Settings, Scoped Maintenance & Configuration Backups
// =========================================================================

export const subscribePlatformSettings = (
  onUpdate: (cfg: PlatformSettingsConfig) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    doc(db, 'appConfig', 'platform'),
    (snap) => {
      if (snap.exists()) {
        onUpdate({ ...DEFAULT_PLATFORM_SETTINGS, ...(snap.data() as any) });
      } else {
        onUpdate({ ...DEFAULT_PLATFORM_SETTINGS });
      }
    },
    (err) => onError?.(err)
  );
};

export const savePlatformSettings = async (settings: PlatformSettingsConfig, reason: string) => {
  const safeUrl = sanitizeSafeUrl(settings.websiteUrl) || 'https://ennvo.vercel.app';
  const payload: PlatformSettingsConfig = {
    ...settings,
    websiteUrl: safeUrl,
    maxImageSizeMb: Math.max(1, Math.min(100, Number(settings.maxImageSizeMb || 15))),
    maxVideoSizeMb: Math.max(5, Math.min(1024, Number(settings.maxVideoSizeMb || 120))),
    maxReelDurationSec: Math.max(10, Math.min(600, Number(settings.maxReelDurationSec || 120))),
    autoFlagThreshold: Math.max(1, Math.min(100, Number(settings.autoFlagThreshold || 5))),
    updatedAt: Date.now(),
  };
  await setDoc(doc(db, 'appConfig', 'platform'), payload, { merge: true });
  await logAdminAction({
    action: 'platform_settings_updated',
    targetType: 'appConfig',
    targetId: 'platform',
    afterValue: payload,
    reason,
  });
};

export const subscribeMaintenanceConfig = (
  onUpdate: (cfg: MaintenanceConfig) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    doc(db, 'appConfig', 'android'),
    (snap) => {
      const m = snap.exists() ? (snap.data() as any)?.maintenance : null;
      onUpdate({
        enabled: Boolean(m?.enabled),
        scope: m?.scope || 'full',
        title: m?.title || 'Ennvo Under Maintenance',
        message: m?.message || 'We are performing scheduled upgrades. Please check back shortly!',
        estimatedEndAt: m?.estimatedEndAt || '',
        allowAdminAccess: m?.allowAdminAccess !== false,
      });
    },
    (err) => onError?.(err)
  );
};

export const saveMaintenanceConfig = async (cfg: MaintenanceConfig, reason: string) => {
  await setDoc(doc(db, 'appConfig', 'android'), { maintenance: cfg }, { merge: true });
  await logAdminAction({
    action: cfg.enabled ? 'maintenance_enabled' : 'maintenance_disabled',
    targetType: 'appConfig',
    targetId: 'android.maintenance',
    afterValue: cfg,
    reason,
  });
};

export const subscribeConfigSnapshots = (
  onUpdate: (items: ConfigSnapshotItem[]) => void,
  onError?: (err: any) => void
) => {
  return onSnapshot(
    query(collection(db, 'configSnapshots'), limit(40)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as ConfigSnapshotItem));
      items.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
};

export const createConfigSnapshot = async (label: string) => {
  const keys = ['android', 'flags', 'ranking', 'notices', 'platform', 'songLab', 'rbac'];
  const sections: Record<string, any> = {};
  await Promise.all(
    keys.map(async (k) => {
      const s = await getDoc(doc(db, 'appConfig', k)).catch(() => null);
      if (s?.exists()) sections[k] = s.data();
    })
  );
  const id = `snap_${Date.now()}`;
  const adminEmail = currentAdminSession?.email || auth.currentUser?.email || 'admin';
  const payload: ConfigSnapshotItem = {
    id,
    label: label.trim() || `Snapshot ${new Date().toLocaleString()}`,
    createdAt: Date.now(),
    createdBy: adminEmail,
    sections,
  };
  await setDoc(doc(db, 'configSnapshots', id), payload);
  await logAdminAction({
    action: 'config_snapshot_created',
    targetType: 'configSnapshots',
    targetId: id,
    afterValue: { label: payload.label, sectionCount: Object.keys(sections).length },
    reason: `Created configuration backup snapshot: ${payload.label}`,
  });
  return payload;
};

export const restoreConfigSnapshot = async (snapshot: ConfigSnapshotItem, reason: string) => {
  const entries = Object.entries(snapshot.sections || {});
  for (const [key, value] of entries) {
    if (['android', 'flags', 'ranking', 'notices', 'platform', 'songLab', 'rbac'].includes(key) && value && typeof value === 'object') {
      await setDoc(doc(db, 'appConfig', key), value, { merge: false });
    }
  }
  await logAdminAction({
    action: 'config_snapshot_restored',
    targetType: 'configSnapshots',
    targetId: snapshot.id,
    afterValue: { restoredSections: entries.map(([k]) => k) },
    reason,
  });
};

export const fetchRbacMatrix = async (): Promise<Record<string, string[]>> => {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'rbac'));
    if (snap.exists() && snap.data()?.matrix) {
      return { ...DEFAULT_ROLE_PERMISSIONS, ...(snap.data()?.matrix as Record<string, string[]>) };
    }
  } catch {}
  return { ...DEFAULT_ROLE_PERMISSIONS };
};

export const saveRbacMatrix = async (matrix: Record<string, string[]>, reason: string) => {
  await setDoc(doc(db, 'appConfig', 'rbac'), { matrix, updatedAt: Date.now() }, { merge: true });
  await logAdminAction({
    action: 'rbac_matrix_updated',
    targetType: 'appConfig',
    targetId: 'rbac',
    afterValue: { rolesUpdated: Object.keys(matrix).length },
    reason,
  });
};

// ============================================================================
// 19. Global Admin Search & Real Dashboard Activity Feeds
// ============================================================================
export interface GlobalSearchResult {
  id: string;
  category: 'user' | 'post' | 'report' | 'ticket' | 'blog' | 'staff';
  title: string;
  subtitle: string;
  targetTab:
    | 'users'
    | 'content'
    | 'reports'
    | 'support'
    | 'cms'
    | 'staff';
}

export const runGlobalAdminSearch = async (rawQuery: string): Promise<GlobalSearchResult[]> => {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const results: GlobalSearchResult[] = [];
  const tasks = await Promise.allSettled([
    getDocs(query(collection(db, 'users'), limit(40))),
    getDocs(query(collection(db, 'posts'), limit(40))),
    getDocs(query(collection(db, 'reports'), limit(30))),
    getDocs(query(collection(db, 'supportTickets'), limit(30))),
    getDocs(query(collection(db, 'blogPosts'), limit(30))),
    getDocs(query(collection(db, 'adminStaff'), limit(25))),
  ]);

  const [usersRes, postsRes, reportsRes, ticketsRes, blogsRes, staffRes] = tasks;

  if (usersRes.status === 'fulfilled') {
    usersRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.name || ''} ${data.username || ''} ${data.email || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `user-${d.id}`,
          category: 'user',
          title: data.name || data.username || d.id,
          subtitle: `@${data.username || 'user'} · ${data.isVerified ? 'Verified' : data.status || 'Active'}`,
          targetTab: 'users',
        });
      }
    });
  }

  if (postsRes.status === 'fulfilled') {
    postsRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.caption || ''} ${data.title || ''} ${data.authorName || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `post-${d.id}`,
          category: 'post',
          title: (data.caption || data.title || `${data.type || 'Post'} #${d.id.slice(0, 6)}`).slice(0, 60),
          subtitle: `${data.authorName || 'Creator'} · ${data.type || 'post'}`,
          targetTab: 'content',
        });
      }
    });
  }

  if (reportsRes.status === 'fulfilled') {
    reportsRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.reason || ''} ${data.targetId || ''} ${data.status || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `report-${d.id}`,
          category: 'report',
          title: data.reason || `Report ${d.id.slice(0, 6)}`,
          subtitle: `${data.targetType || 'item'} · ${data.status || 'open'}`,
          targetTab: 'reports',
        });
      }
    });
  }

  if (ticketsRes.status === 'fulfilled') {
    ticketsRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.subject || ''} ${data.email || ''} ${data.status || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `ticket-${d.id}`,
          category: 'ticket',
          title: data.subject || `Ticket ${d.id.slice(0, 6)}`,
          subtitle: `${data.email || 'User'} · ${data.status || 'open'}`,
          targetTab: 'support',
        });
      }
    });
  }

  if (blogsRes.status === 'fulfilled') {
    blogsRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.title || ''} ${data.slug || ''} ${data.category || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `blog-${d.id}`,
          category: 'blog',
          title: data.title || data.slug || d.id,
          subtitle: `${data.category || 'Journal'} · ${data.status || 'draft'}`,
          targetTab: 'cms',
        });
      }
    });
  }

  if (staffRes.status === 'fulfilled') {
    staffRes.value.docs.forEach((d) => {
      const data = d.data() as any;
      const hay = `${d.id} ${data.email || ''} ${data.role || ''} ${data.name || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `staff-${d.id}`,
          category: 'staff',
          title: data.name || data.email || d.id,
          subtitle: `${data.role || 'admin'} · ${data.status || 'active'}`,
          targetTab: 'staff',
        });
      }
    });
  }

  return results.slice(0, 18);
};

export interface DashboardExtraFeeds {
  recentUsers: Array<{ uid: string; name: string; username: string; avatar?: string; createdAt?: number }>;
  pendingReports: Array<{ id: string; reason: string; targetType: string; createdAt?: number }>;
  pendingPayments: number;
  recentLogs: Array<{ id: string; action: string; adminEmail?: string; targetType?: string; timestamp?: number }>;
}

export const fetchDashboardExtraFeeds = async (): Promise<DashboardExtraFeeds> => {
  const [usersRes, reportsRes, paymentsRes, logsRes] = await Promise.allSettled([
    getDocs(query(collection(db, 'users'), limit(30))),
    getDocs(query(collection(db, 'reports'), where('status', '==', 'open'), limit(8))),
    getDocs(query(collection(db, 'paymentReviews'), where('status', '==', 'pending'), limit(50))),
    getDocs(query(collection(db, 'adminLogs'), orderBy('timestamp', 'desc'), limit(6))),
  ]);

  const toMs = (v: any): number => {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    if (typeof v?.toMillis === 'function') return v.toMillis();
    if (v?.seconds) return v.seconds * 1000;
    return 0;
  };

  const recentUsers =
    usersRes.status === 'fulfilled'
      ? usersRes.value.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              uid: d.id,
              name: data.name || data.displayName || data.username || 'User',
              username: data.username || 'user',
              avatar: data.avatar || data.photoURL || '',
              createdAt: toMs(data.createdAt),
            };
          })
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 5)
      : [];

  const pendingReports =
    reportsRes.status === 'fulfilled'
      ? reportsRes.value.docs.slice(0, 5).map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            reason: data.reason || 'Reported content',
            targetType: data.targetType || 'item',
            createdAt: toMs(data.createdAt),
          };
        })
      : [];

  const pendingPayments = paymentsRes.status === 'fulfilled' ? paymentsRes.value.size : 0;

  const recentLogs =
    logsRes.status === 'fulfilled'
      ? logsRes.value.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            action: String(data.action || 'admin_action'),
            adminEmail: data.adminEmail || data.adminId || 'staff',
            targetType: data.targetType || '',
            timestamp: toMs(data.timestamp),
          };
        })
      : [];

  return { recentUsers, pendingReports, pendingPayments, recentLogs };
};


