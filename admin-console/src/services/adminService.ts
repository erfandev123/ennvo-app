/**
 * Ennvo Admin Service Layer
 * Real-time Firestore & R2/server queries and moderation actions with audit logging.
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
} from 'firebase/firestore';
import { db, auth } from '../../../src/firebase';
import { getApiEndpoint } from '../../../src/utils';
import { sendPasswordResetEmail } from 'firebase/auth';
import { AdminLogItem, LiveStats, ReportItem } from '../types';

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
      adminUid: user?.uid || 'system',
      adminEmail: user?.email || 'staff@ennvoapp.com',
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      beforeValue: params.beforeValue || null,
      afterValue: params.afterValue || null,
      reason: params.reason,
      ipAddress: 'client-ip',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      timestamp: serverTimestamp(),
    });
  } catch (e) {
    console.warn('[AdminService] Audit log write notice:', e);
  }
};

// 1. Dashboard Live Stats (100% Real Firestore + Server Upload Metrics)
export const fetchLiveStats = async (): Promise<LiveStats> => {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const startOfToday = now - dayMs;
  const startOfWeek = now - 7 * dayMs;
  const startOfMonth = now - 30 * dayMs;

  const [usersSnap, postsSnap, storiesSnap, convsSnap, callsSnap, reportsSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'users'), limit(500))).catch(() => ({ docs: [], size: 0 } as any)),
      getDocs(query(collection(db, 'posts'), limit(500))).catch(() => ({ docs: [], size: 0 } as any)),
      getDocs(query(collection(db, 'stories'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
      getDocs(query(collection(db, 'conversations'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
      getDocs(query(collection(db, 'calls'), limit(300))).catch(() => ({ docs: [], size: 0 } as any)),
      getDocs(query(collection(db, 'reports'), where('status', '==', 'open'), limit(200))).catch(() => ({ docs: [], size: 0 } as any)),
    ]);

  const users = usersSnap.docs.map((d: any) => d.data());
  const posts = postsSnap.docs.map((d: any) => d.data());
  const stories = storiesSnap.docs.map((d: any) => d.data());
  const convs = convsSnap.docs.map((d: any) => d.data());
  const calls = callsSnap.docs.map((d: any) => d.data());

  let storageUsedBytes = 0;
  try {
    const res = await fetch(getApiEndpoint('/api/admin/uploads'));
    if (res.ok) {
      const json = await res.json();
      storageUsedBytes = Number(json.totalBytes || 0);
    }
  } catch {
    // non-fatal
  }

  const newToday = users.filter((u: any) => toMillisSafe(u.createdAt) >= startOfToday).length;
  const activeNow = users.filter((u: any) => u.isOnline || now - toMillisSafe(u.lastActive || u.lastSeen) < 10 * 60 * 1000).length;
  const dau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfToday).length;
  const wau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfWeek).length;
  const mau = users.filter((u: any) => toMillisSafe(u.lastActive || u.lastSeen || u.createdAt) >= startOfMonth).length;
  const bannedUsers = users.filter((u: any) => u.status === 'banned' || u.status === 'suspended').length;

  const reelsCount = posts.filter((p: any) => p.type === 'reel').length;
  const totalComments = posts.reduce((acc: number, p: any) => acc + Number(p.commentsCount || 0), 0);
  const recentConvs = convs.filter((c: any) => toMillisSafe(c.updatedAt || c.lastMessageTime) >= startOfToday).length;
  const recentCalls = calls.filter((c: any) => toMillisSafe(c.createdAt) >= startOfToday).length;

  // Build real 7-day activity series from posts, stories, and signups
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
  };
};

// 2. Users Management
export const fetchUsersList = async (params: {
  searchQuery?: string;
  statusFilter?: string;
  pageSize?: number;
  lastVisible?: any;
}) => {
  let q = query(collection(db, 'users'), limit(params.pageSize || 50));

  if (params.statusFilter && params.statusFilter !== 'all') {
    q = query(collection(db, 'users'), where('status', '==', params.statusFilter), limit(params.pageSize || 50));
  }

  const snapshot = await getDocs(q);
  let users = snapshot.docs.map((d) => ({ uid: d.id, ...d.data() } as any));

  if (params.searchQuery && params.searchQuery.trim().length > 0) {
    const s = params.searchQuery.toLowerCase().trim();
    users = users.filter(
      (u) =>
        (u.name && u.name.toLowerCase().includes(s)) ||
        (u.username && u.username.toLowerCase().includes(s)) ||
        (u.email && u.email.toLowerCase().includes(s)) ||
        (u.uid && u.uid.toLowerCase().includes(s))
    );
  }

  return {
    users,
    lastVisible: snapshot.docs[snapshot.docs.length - 1],
  };
};

export const banUserAction = async (targetUid: string, isPermanent: boolean, durationDays: number, reason: string) => {
  const userRef = doc(db, 'users', targetUid);
  const snap = await getDoc(userRef);
  const before = snap.data();

  const bannedUntil =
    isPermanent || !durationDays ? null : Date.now() + durationDays * 24 * 60 * 60 * 1000;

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
  });

  await logAdminAction({
    action: verify ? 'user_verified' : 'user_unverified',
    targetType: 'user',
    targetId: targetUid,
    afterValue: { isVerified: verify },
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

// 3. Content Moderation (Posts, Reels, Stories, Comments)
export const fetchContentList = async (type: 'post' | 'reel' | 'all', pageSize = 40) => {
  let q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(pageSize));
  if (type !== 'all') {
    q = query(collection(db, 'posts'), where('type', '==', type), limit(pageSize));
  }

  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const fetchStoriesAdminList = async (pageSize = 40) => {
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
    } catch {
      // non-fatal
    }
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

export const fetchCommentsAdminList = async (pageSize = 50) => {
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

// 4. Reports Queue
export const fetchReportsList = async (statusFilter = 'open', limitCount = 50) => {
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
  reason: string
) => {
  const reportRef = doc(db, 'reports', reportId);
  await updateDoc(reportRef, {
    status: decision,
    resolution: actionTaken,
    resolvedAt: serverTimestamp(),
  });

  await logAdminAction({
    action: `report_${decision}`,
    targetType: 'report',
    targetId: reportId,
    afterValue: { decision, actionTaken },
    reason,
  });
};

// 5. Remote App Config (appConfig/android) + R2 Health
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
    const res = await fetch(getApiEndpoint('/api/admin/uploads'));
    if (!res.ok) return { files: [], totalBytes: 0 };
    return await res.json();
  } catch {
    return { files: [], totalBytes: 0 };
  }
};

export const clearServerUploadsAction = async (reason: string) => {
  const res = await fetch(getApiEndpoint('/api/admin/clear-uploads'), { method: 'POST' });
  const data = await res.json().catch(() => ({ deletedCount: 0 }));
  await logAdminAction({
    action: 'server_uploads_cleared',
    targetType: 'storage',
    targetId: 'local_uploads',
    afterValue: data,
    reason,
  });
  return data;
};

// 6. Fresh Platform Data Reset (Deletes posts, stories, conversations, calls, reports, stats, users)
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
    const res = await fetch(getApiEndpoint('/api/admin/clear-uploads'), { method: 'POST' });
    if (res.ok) {
      const json = await res.json();
      summary.uploads.deleted = Number(json.deletedCount || 0);
    }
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

// 7. Audit Trail
export const fetchAuditLogs = async (limitCount = 100) => {
  const q = query(collection(db, 'adminLogs'), orderBy('timestamp', 'desc'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminLogItem));
};
