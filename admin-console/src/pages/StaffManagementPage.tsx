import React, { useEffect, useState } from 'react';
import { UserPlus, Lock, Trash2, KeyRound, ShieldCheck, Save } from 'lucide-react';
import { Language, i18n } from '../i18n';
import {
  fetchStaffDirectory,
  upsertStaffMember,
  removeStaffMember,
  changeAdminPasscodeAction,
  fetchRbacMatrix,
  saveRbacMatrix,
  formatAdminError,
} from '../services/adminService';
import type { AdminRole, AdminStaffMember } from '../types';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_DEFINITIONS,
  type AdminPermission,
} from '../../../src/utils/adminRbac';
import { useAdminFeedback } from '../components/AdminFeedback';

export const StaffManagementPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify, askConfirm } = useAdminFeedback();
  const [section, setSection] = useState<'team' | 'matrix'>('team');
  const [staffList, setStaffList] = useState<AdminStaffMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('moderator');
  const [inviteName, setInviteName] = useState('');
  const [savingInvite, setSavingInvite] = useState(false);

  // Admin Passcode Rotation State
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [nextPasscode, setNextPasscode] = useState('');
  const [rotatingPasscode, setRotatingPasscode] = useState(false);

  // Granular RBAC Matrix State
  const [matrix, setMatrix] = useState<Record<string, string[]>>({ ...DEFAULT_ROLE_PERMISSIONS });
  const [selectedRole, setSelectedRole] = useState<AdminRole>('moderator');
  const [savingMatrix, setSavingMatrix] = useState(false);

  const t = i18n[lang];

  const loadAll = async () => {
    setLoading(true);
    try {
      const [list, mat] = await Promise.all([fetchStaffDirectory(), fetchRbacMatrix()]);
      setStaffList(list);
      setMatrix(mat);
    } catch (e: any) {
      notify(e?.message || 'Failed to load staff directory', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setSavingInvite(true);
    try {
      const member: AdminStaffMember = {
        id: inviteEmail.toLowerCase().replace(/[^a-z0-9]/g, '_'),
        email: inviteEmail.toLowerCase().trim(),
        name: inviteName.trim() || 'Ennvo Staff',
        role: inviteRole,
        status: 'active',
        twoFactorEnforced: true,
      };
      await upsertStaffMember(member, `Added staff member ${member.email} as ${member.role}`);
      notify(`Added ${member.email} (${member.role})`, 'success');
      setInviteEmail('');
      setInviteName('');
      await loadAll();
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingInvite(false);
    }
  };

  const handleChangeRole = async (member: AdminStaffMember, newRole: AdminRole) => {
    try {
      await upsertStaffMember({ ...member, role: newRole }, `Updated role to ${newRole}`);
      setStaffList((prev) => prev.map((s) => (s.id === member.id ? { ...s, role: newRole } : s)));
      notify(`Updated ${member.email} to ${newRole}`, 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleRemove = async (member: AdminStaffMember) => {
    const res = await askConfirm({
      title: `Remove ${member.email}?`,
      description: 'Revoke this member from the Firestore staff directory.',
      confirmLabel: 'Remove Staff',
      danger: true,
      requireReason: true,
      defaultReason: 'Staff access revoked',
    });
    if (!res.confirmed) return;

    try {
      await removeStaffMember(member.id, member.email, res.reason);
      setStaffList((prev) => prev.filter((s) => s.id !== member.id));
      notify(`Removed ${member.email}`, 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleRotatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nextPasscode.trim().length < 6) {
      notify('New passcode must be at least 6 characters', 'error');
      return;
    }
    setRotatingPasscode(true);
    try {
      await changeAdminPasscodeAction(currentPasscode.trim(), nextPasscode.trim());
      setCurrentPasscode('');
      setNextPasscode('');
      notify('Master console passcode updated & hashed on server', 'success');
    } catch (err: any) {
      notify(err?.message || 'Failed to update passcode', 'error');
    } finally {
      setRotatingPasscode(false);
    }
  };

  const togglePermission = (role: AdminRole, perm: AdminPermission) => {
    if (role === 'superadmin') return;
    setMatrix((prev) => {
      const current = new Set(prev[role] || DEFAULT_ROLE_PERMISSIONS[role] || []);
      if (current.has(perm)) current.delete(perm);
      else current.add(perm);
      return { ...prev, [role]: Array.from(current) };
    });
  };

  const handleSaveMatrix = async () => {
    setSavingMatrix(true);
    try {
      await saveRbacMatrix(matrix, 'Updated granular role permissions matrix');
      notify('RBAC permissions matrix saved to Firestore', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingMatrix(false);
    }
  };

  const rolePerms = new Set(matrix[selectedRole] || DEFAULT_ROLE_PERMISSIONS[selectedRole] || []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
            {t.staff}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Manage staff assignments, 10-role granular permissions matrix, and server passcode rotation.
          </p>
        </div>

        <div className="inline-flex bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] p-1 rounded-lg text-xs font-medium self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('team')}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              section === 'team' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Team &amp; Security
          </button>
          <button
            type="button"
            onClick={() => setSection('matrix')}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              section === 'matrix' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Permissions Matrix ({ADMIN_PERMISSIONS.length})
          </button>
        </div>
      </div>

      {section === 'team' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <form
              onSubmit={handleInvite}
              className="bg-white dark:bg-[#0f1218] p-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <h2 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-600" />
                <span>Add / Update Staff</span>
              </h2>
              <div>
                <label className="text-slate-500 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g. Asif Rahman"
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Staff Email</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@ennvoapp.com"
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AdminRole)}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white"
                >
                  {ROLE_DEFINITIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} — {r.description}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={savingInvite}
                className="w-full h-9 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg font-semibold cursor-pointer"
              >
                {savingInvite ? 'Saving...' : 'Save Staff Member'}
              </button>
            </form>

            <form
              onSubmit={handleRotatePasscode}
              className="bg-white dark:bg-[#0f1218] p-5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <h2 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-500" />
                <span>Rotate Master Passcode</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Salted &amp; scrypt-hashed server-side; never exposed to browser clients.
              </p>
              <div>
                <label className="text-slate-500 block mb-1">Current Passcode</label>
                <input
                  type="password"
                  required
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">New Passcode (min 6 chars)</label>
                <input
                  type="password"
                  required
                  value={nextPasscode}
                  onChange={(e) => setNextPasscode(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 rounded-lg border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={rotatingPasscode}
                className="w-full h-9 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg font-semibold cursor-pointer"
              >
                {rotatingPasscode ? 'Updating...' : 'Update Master Passcode'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] rounded-xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Staff Directory ({staffList.length})</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 font-medium text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4">Member</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Auth</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">Loading staff directory...</td>
                    </tr>
                  ) : (
                    staffList.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-white">{s.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{s.email}</div>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={s.role}
                            onChange={(e) => handleChangeRole(s, e.target.value as AdminRole)}
                            className="h-8 px-2 rounded-lg text-xs bg-slate-50 dark:bg-black/30 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-white/10"
                          >
                            {ROLE_DEFINITIONS.map((r) => (
                              <option key={r.id} value={r.id}>{r.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3 text-emerald-600 dark:text-emerald-400">
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Verified
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {s.role !== 'superadmin' && (
                            <button
                              type="button"
                              onClick={() => handleRemove(s)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Revoke access"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.06] text-xs font-semibold text-slate-500">
              Select Role ({ROLE_DEFINITIONS.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {ROLE_DEFINITIONS.map((r) => {
                const count = (matrix[r.id] || DEFAULT_ROLE_PERMISSIONS[r.id] || []).length;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRole(r.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                      selectedRole === r.id
                        ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-800 dark:text-sky-200'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.02] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{r.label}</div>
                      <div className="text-[11px] text-slate-400 truncate">{r.description}</div>
                    </div>
                    <span className="text-[11px] tabular-nums text-slate-400 shrink-0">
                      {r.id === 'superadmin' ? 'ALL' : count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {ROLE_DEFINITIONS.find((r) => r.id === selectedRole)?.label} Permissions
                </h2>
                <p className="text-[11px] text-slate-400">
                  {selectedRole === 'superadmin'
                    ? 'Super Admin always retains all permissions.'
                    : 'Toggle granular permissions and save live to Firestore.'}
                </p>
              </div>
              <button
                type="button"
                disabled={savingMatrix}
                onClick={handleSaveMatrix}
                className="h-8 px-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingMatrix ? 'Saving...' : 'Save Matrix'}</span>
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
              {ADMIN_PERMISSIONS.map((perm) => {
                const checked = selectedRole === 'superadmin' || rolePerms.has(perm);
                return (
                  <label
                    key={perm}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-colors ${
                      checked
                        ? 'bg-sky-50/70 dark:bg-sky-500/10 border-sky-200/70 dark:border-sky-500/25 text-slate-900 dark:text-white'
                        : 'border-slate-200/70 dark:border-white/[0.06] text-slate-500 dark:text-slate-400'
                    } ${selectedRole === 'superadmin' ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={selectedRole === 'superadmin'}
                      onChange={() => togglePermission(selectedRole, perm)}
                      className="accent-sky-600"
                    />
                    <span className="font-mono text-[11px] truncate">{perm}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
