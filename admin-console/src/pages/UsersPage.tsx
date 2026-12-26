import React, { useState, useEffect } from 'react';
import {
  Search,
  ShieldCheck,
  ShieldBan,
  Trash2,
  Eye,
  UserCheck,
  X,
  Edit3,
  Bell,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  fetchUsersList,
  banUserAction,
  unbanUserAction,
  verifyUserAction,
  sendUserPasswordReset,
  editUserAction,
  deleteUserCascadeAction,
  sendDirectUserNotification,
  fetchUserInspectDetails,
  formatAdminError,
} from '../services/adminService';
import { Language, i18n } from '../i18n';
import { VerifiedBadge } from '../../../src/components/VerifiedBadge';
import { useAdminFeedback } from '../components/AdminFeedback';

export const UsersPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [inspectData, setInspectData] = useState<any | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [noticeTarget, setNoticeTarget] = useState<any | null>(null);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [actionModal, setActionModal] = useState<{
    type: 'ban' | 'suspend' | 'unban' | 'verify' | 'resetPw' | 'delete';
    user: any;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [suspendDays, setSuspendDays] = useState(7);
  const [submitting, setSubmitting] = useState(false);

  // Edit user form state
  const [editForm, setEditForm] = useState({
    name: '',
    username: '',
    bio: '',
    location: '',
    role: 'user',
    accountType: 'personal' as 'personal' | 'business',
    status: 'active',
    isVerified: false,
    reason: '',
  });

  // Direct notice form state
  const [noticeForm, setNoticeForm] = useState({
    title: 'Ennvo Official Notice',
    body: '',
    deepLink: '',
    reason: 'Admin direct user outreach',
  });

  const t = i18n[lang];
  const { notify, askConfirm } = useAdminFeedback();

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await fetchUsersList({ searchQuery: search, statusFilter, roleFilter });
      setUsers(res.users);
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedUser?.uid) {
      setInspectData(null);
      return;
    }
    let mounted = true;
    setInspectLoading(true);
    fetchUserInspectDetails(selectedUser.uid)
      .then((res) => {
        if (mounted) setInspectData(res);
      })
      .catch(() => {
        if (mounted) setInspectData(null);
      })
      .finally(() => {
        if (mounted) setInspectLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [selectedUser?.uid]);

  useEffect(() => {
    loadUsers();
  }, [statusFilter, roleFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadUsers();
  };

  const openEditModal = (u: any) => {
    setEditingUser(u);
    setEditForm({
      name: u.name || '',
      username: u.username || '',
      bio: u.bio || '',
      location: u.location || '',
      role: u.role || (u.isAdmin ? 'admin' : 'user'),
      accountType: u.accountType === 'business' ? 'business' : 'personal',
      status: u.status || 'active',
      isVerified: Boolean(u.isVerified || u.verified),
      reason: '',
    });
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editForm.reason.trim()) return;
    setSubmitting(true);
    try {
      await editUserAction(
        editingUser.uid,
        {
          name: editForm.name,
          username: editForm.username,
          bio: editForm.bio,
          location: editForm.location,
          role: editForm.role,
          accountType: editForm.accountType,
          status: editForm.status,
          isVerified: editForm.isVerified,
        },
        editForm.reason.trim()
      );
      notify(`Updated @${editForm.username || editingUser.username}`, 'success');
      setEditingUser(null);
      await loadUsers();
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTarget || !noticeForm.body.trim()) return;
    setSubmitting(true);
    try {
      await sendDirectUserNotification({
        targetUid: noticeTarget.uid,
        title: noticeForm.title.trim() || 'Ennvo Official',
        body: noticeForm.body.trim(),
        deepLink: noticeForm.deepLink.trim(),
        reason: noticeForm.reason.trim() || 'Direct admin notice',
      });
      notify(`Direct notice sent to @${noticeTarget.username || noticeTarget.name}`, 'success');
      setNoticeTarget(null);
      setNoticeForm({ title: 'Ennvo Official Notice', body: '', deepLink: '', reason: 'Admin direct user outreach' });
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteAction = async () => {
    if (!actionModal || !reason.trim()) return;
    setSubmitting(true);
    const { type, user } = actionModal;

    try {
      if (type === 'ban') {
        await banUserAction(user.uid, true, 0, reason);
        notify(`Banned @${user.username}`, 'success');
      } else if (type === 'suspend') {
        await banUserAction(user.uid, false, suspendDays, reason);
        notify(`Suspended @${user.username} for ${suspendDays}d`, 'success');
      } else if (type === 'unban') {
        await unbanUserAction(user.uid, reason);
        notify(`Restored @${user.username}`, 'success');
      } else if (type === 'verify') {
        const nextVerify = !user.isVerified && !user.verified;
        await verifyUserAction(user.uid, nextVerify, reason);
        notify(nextVerify ? `Verified @${user.username}` : `Unverified @${user.username}`, 'success');
      } else if (type === 'resetPw') {
        await sendUserPasswordReset(user.email, reason);
        notify(`Password reset email sent to ${user.email}`, 'success');
      } else if (type === 'delete') {
        await deleteUserCascadeAction(user.uid, reason);
        notify(`Deleted @${user.username} and associated content`, 'success');
      }
      setActionModal(null);
      setReason('');
      await loadUsers();
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkAction = async (kind: 'verify' | 'suspend' | 'unban' | 'delete') => {
    const uids = Array.from(selectedUids);
    if (uids.length === 0) return;

    const confirmRes = await askConfirm({
      title: `Bulk ${kind.toUpperCase()} (${uids.length} accounts)`,
      description:
        kind === 'delete'
          ? 'Permanently delete selected accounts and cascade their posts, stories, and subcollections?'
          : `Apply "${kind}" across ${uids.length} selected accounts?`,
      confirmLabel: `Apply to ${uids.length}`,
      danger: kind === 'delete' || kind === 'suspend',
      requireReason: true,
    });
    if (!confirmRes.confirmed) return;

    setSubmitting(true);
    let ok = 0;
    for (const uid of uids) {
      try {
        if (kind === 'verify') await verifyUserAction(uid, true, confirmRes.reason);
        else if (kind === 'suspend') await banUserAction(uid, false, 7, confirmRes.reason);
        else if (kind === 'unban') await unbanUserAction(uid, confirmRes.reason);
        else if (kind === 'delete') await deleteUserCascadeAction(uid, confirmRes.reason);
        ok += 1;
      } catch {}
    }
    setSubmitting(false);
    setSelectedUids(new Set());
    notify(`Bulk ${kind} completed for ${ok}/${uids.length} users`, ok > 0 ? 'success' : 'error');
    await loadUsers();
  };

  const toggleSelectUser = (uid: string) => {
    const next = new Set(selectedUids);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    setSelectedUids(next);
  };

  return (
    <div className="space-y-5">
      {/* Header + Filters */}
      <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="relative w-full lg:w-96">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, @username, email, phone, UID..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-black/30 text-sm rounded-xl border border-slate-200 dark:border-white/10 focus:outline-none focus:border-sky-500 text-slate-900 dark:text-white"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-black/30 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="suspended">Suspended</option>
              <option value="banned">Banned</option>
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-black/30 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Roles</option>
              <option value="user">Standard Users</option>
              <option value="admin">Admins</option>
              <option value="superadmin">Super Admins</option>
              <option value="moderator">Moderators</option>
            </select>

            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedUids.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60">
            <span className="text-xs font-bold text-sky-900 dark:text-sky-200">
              {selectedUids.size} account(s) selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkAction('verify')}
                className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer"
              >
                Bulk Verify
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkAction('suspend')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
              >
                Bulk Suspend (7d)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkAction('unban')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Bulk Restore
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkAction('delete')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Bulk Delete
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={users.length > 0 && selectedUids.size === users.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedUids(new Set(users.map((u) => u.uid)));
                      else setSelectedUids(new Set());
                    }}
                    className="rounded text-sky-600"
                  />
                </th>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Followers</th>
                <th className="py-3 px-4">Posts</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-slate-700 dark:text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {t.loading}
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {t.noData}
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isBanned = u.status === 'banned';
                  const isSuspended = u.status === 'suspended';
                  const isVerified = u.isVerified || u.verified;

                  return (
                    <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={selectedUids.has(u.uid)}
                          onChange={() => toggleSelectUser(u.uid)}
                          className="rounded text-sky-600"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={u.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name || 'User')}`}
                            alt={u.name}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/10"
                          />
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                              <span>{u.name || 'Unnamed'}</span>
                              {isVerified && <VerifiedBadge className="w-3.5 h-3.5" />}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              @{u.username || 'user'} • {u.email || 'No email'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                            isBanned
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                              : isSuspended
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {u.status || 'active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {u.role || (u.isAdmin ? 'admin' : 'user')}
                      </td>
                      <td className="py-3 px-4 font-semibold">{u.followersCount ?? 0}</td>
                      <td className="py-3 px-4 font-semibold">{u.postsCount ?? 0}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedUser(u)}
                            title="Inspect Profile"
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-slate-500 hover:text-sky-600 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Edit User"
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-slate-500 hover:text-indigo-600 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setNoticeTarget(u)}
                            title="Send Direct Notice"
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-slate-500 hover:text-amber-500 cursor-pointer"
                          >
                            <Bell className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setActionModal({ type: 'verify', user: u })}
                            title={isVerified ? 'Remove verification' : 'Verify'}
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-slate-500 hover:text-sky-500 cursor-pointer"
                          >
                            <ShieldCheck className="w-4 h-4" />
                          </button>

                          {isBanned || isSuspended ? (
                            <button
                              type="button"
                              onClick={() => setActionModal({ type: 'unban', user: u })}
                              title="Restore User"
                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-emerald-600 cursor-pointer"
                            >
                              <UserCheck className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActionModal({ type: 'suspend', user: u })}
                              title="Suspend"
                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-amber-500 cursor-pointer"
                            >
                              <ShieldBan className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setActionModal({ type: 'delete', user: u })}
                            title="Delete Account + Content"
                            className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-3">
                <img
                  src={selectedUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedUser.name || 'User')}`}
                  alt=""
                  className="w-12 h-12 rounded-full object-cover"
                />
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    {selectedUser.name}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">
                    @{selectedUser.username} • {selectedUser.uid}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedUser(null)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 bg-slate-50 dark:bg-black/30 p-3.5 rounded-xl text-xs">
              <div>Email: <span className="font-semibold text-slate-900 dark:text-white">{selectedUser.email || 'N/A'}</span></div>
              <div>Status: <span className="font-semibold text-sky-600 dark:text-sky-400">{selectedUser.status || 'active'}</span></div>
              <div>Role: <span className="font-semibold">{selectedUser.role || 'user'}</span></div>
              <div>Account Type: <span className="font-semibold">{selectedUser.accountType || 'personal'}</span></div>
              <div>Location: <span className="font-semibold">{selectedUser.location || 'Not set'}</span></div>
              <div>FCM Tokens: <span className="font-semibold">{selectedUser.fcmTokens?.length || 0}</span></div>
            </div>

            {selectedUser.bio && (
              <div className="p-3 bg-slate-50 dark:bg-black/30 rounded-xl text-xs">
                <span className="text-slate-400 block mb-1">Bio</span>
                <p className="text-slate-700 dark:text-slate-300">{selectedUser.bio}</p>
              </div>
            )}

            {/* Real Firestore Activity Breakdown */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Real Account Content &amp; Safety Snapshot
              </div>
              {inspectLoading ? (
                <div className="text-xs text-slate-400 py-3">Loading live Firestore records...</div>
              ) : inspectData ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{inspectData.posts.length}</div>
                      <div className="text-[10px] text-slate-500">Posts</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{inspectData.reels.length}</div>
                      <div className="text-[10px] text-slate-500">Reels</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{inspectData.stories.length}</div>
                      <div className="text-[10px] text-slate-500">Stories</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-sky-600 dark:text-sky-400 tabular-nums">{inspectData.photoLabUploads.length}</div>
                      <div className="text-[10px] text-slate-500">Photo Lab</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">{inspectData.songLabUploads.length}</div>
                      <div className="text-[10px] text-slate-500">Song Lab</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                      <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{inspectData.reportsAgainst.length}</div>
                      <div className="text-[10px] text-slate-500">Reports</div>
                    </div>
                  </div>
                  {(inspectData.posts.length > 0 || inspectData.reels.length > 0) && (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {[...inspectData.posts, ...inspectData.reels].slice(0, 6).map((p: any) => (
                        <div key={p.id} className="p-2 rounded-xl bg-slate-50 dark:bg-black/30 text-[11px] flex items-center justify-between gap-2">
                          <span className="truncate text-slate-700 dark:text-slate-200">{p.text || `[${p.type || 'post'}] ${p.id}`}</span>
                          <span className="text-[10px] uppercase font-bold text-slate-400 shrink-0">{p.status || 'published'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-2">No extended records returned.</div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  openEditModal(selectedUser);
                  setSelectedUser(null);
                }}
                className="px-3 py-2 bg-sky-600 text-white rounded-xl text-xs font-bold hover:bg-sky-700 cursor-pointer flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNoticeTarget(selectedUser);
                  setSelectedUser(null);
                }}
                className="px-3 py-2 bg-amber-500 text-white rounded-xl text-xs font-bold hover:bg-amber-600 cursor-pointer flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Direct Notice</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionModal({ type: 'resetPw', user: selectedUser });
                  setSelectedUser(null);
                }}
                className="px-3 py-2 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Reset Password</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionModal({ type: 'ban', user: selectedUser });
                  setSelectedUser(null);
                }}
                className="px-3 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Ban Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditUser}
            className="w-full max-w-lg bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit User @{editingUser.username}
              </h3>
              <button type="button" onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Display Name</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Username</label>
                <input
                  type="text"
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  <option value="user">user</option>
                  <option value="moderator">moderator</option>
                  <option value="support">support</option>
                  <option value="admin">admin</option>
                  <option value="superadmin">superadmin</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Account Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  <option value="active">active</option>
                  <option value="suspended">suspended</option>
                  <option value="banned">banned</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Account Type</label>
                <select
                  value={editForm.accountType}
                  onChange={(e) => setEditForm({ ...editForm, accountType: e.target.value as any })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  <option value="personal">Personal</option>
                  <option value="business">Business</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Location</label>
                <input
                  type="text"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-slate-500 font-semibold mb-1">Bio</label>
              <textarea
                value={editForm.bio}
                onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-16 resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.isVerified}
                onChange={(e) => setEditForm({ ...editForm, isVerified: e.target.checked })}
                className="rounded text-sky-600"
              />
              <span>Verified Creator / Official Badge</span>
            </label>

            <div className="text-xs">
              <label className="block text-slate-500 font-semibold mb-1">Mandatory Audit Reason</label>
              <input
                type="text"
                required
                value={editForm.reason}
                onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                placeholder="Reason for editing account attributes..."
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !editForm.reason.trim()}
                className="px-4 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save User Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct User Notice Modal */}
      {noticeTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendNotice}
            className="w-full max-w-md bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Direct Notice to @{noticeTarget.username || noticeTarget.name}
              </h3>
              <button type="button" onClick={() => setNoticeTarget(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Notice Title</label>
                <input
                  type="text"
                  required
                  value={noticeForm.title}
                  onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Message</label>
                <textarea
                  required
                  value={noticeForm.body}
                  onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })}
                  placeholder="Write direct message to appear in user's notifications inbox..."
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-24 resize-none"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Optional Action URL</label>
                <input
                  type="text"
                  value={noticeForm.deepLink}
                  onChange={(e) => setNoticeForm({ ...noticeForm, deepLink: e.target.value })}
                  placeholder="/help or https://ennvo.vercel.app"
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setNoticeTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !noticeForm.body.trim()}
                className="px-4 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                {submitting ? 'Sending...' : 'Send Notice'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Action Execution Dialog */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Confirm {actionModal.type.toUpperCase()} for @{actionModal.user.username}
            </h3>

            {actionModal.type === 'suspend' && (
              <div>
                <label className="text-xs text-slate-500 block mb-1">Suspension Period</label>
                <select
                  value={suspendDays}
                  onChange={(e) => setSuspendDays(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs font-semibold text-slate-900 dark:text-white border border-slate-200 dark:border-white/10"
                >
                  <option value={1}>1 Day</option>
                  <option value={3}>3 Days</option>
                  <option value={7}>7 Days (Standard)</option>
                  <option value={30}>30 Days</option>
                </select>
              </div>
            )}

            <div>
              <label className="text-xs text-slate-500 block mb-1 font-semibold">
                Mandatory Audit Reason
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain the administrative justification..."
                className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl text-xs text-slate-900 dark:text-white border border-slate-200 dark:border-white/10 h-24 resize-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setActionModal(null);
                  setReason('');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!reason.trim() || submitting}
                onClick={handleExecuteAction}
                className={`px-4 py-2 text-xs font-bold disabled:opacity-50 text-white rounded-xl cursor-pointer ${
                  actionModal.type === 'delete' || actionModal.type === 'ban'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {submitting ? 'Executing...' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
