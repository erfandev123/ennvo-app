import React, { useEffect, useState } from 'react';
import { Hammer, Settings, DatabaseBackup, Download, RotateCcw, Save } from 'lucide-react';
import {
  subscribeMaintenanceConfig,
  saveMaintenanceConfig,
  subscribePlatformSettings,
  savePlatformSettings,
  subscribeConfigSnapshots,
  createConfigSnapshot,
  restoreConfigSnapshot,
  formatAdminError,
} from '../services/adminService';
import {
  DEFAULT_PLATFORM_SETTINGS,
  type MaintenanceConfig,
  type PlatformSettingsConfig,
} from '../../../src/services/appConfigService';
import type { ConfigSnapshotItem } from '../types';
import { Language, i18n } from '../i18n';
import { useAdminFeedback } from '../components/AdminFeedback';

export const PlatformSettingsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const { notify, askConfirm } = useAdminFeedback();

  const [maintenance, setMaintenance] = useState<MaintenanceConfig>({
    enabled: false,
    scope: 'full',
    title: 'Ennvo Under Maintenance',
    message: 'We are performing scheduled upgrades. Please check back shortly!',
    estimatedEndAt: '',
    allowAdminAccess: true,
  });
  const [settings, setSettings] = useState<PlatformSettingsConfig>(DEFAULT_PLATFORM_SETTINGS);
  const [snapshots, setSnapshots] = useState<ConfigSnapshotItem[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [savingMaint, setSavingMaint] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const u1 = subscribeMaintenanceConfig(setMaintenance, (e) => setError(formatAdminError(e)));
    const u2 = subscribePlatformSettings(setSettings, (e) => setError(formatAdminError(e)));
    const u3 = subscribeConfigSnapshots(setSnapshots, (e) => setError(formatAdminError(e)));
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  const handleSaveMaintenance = async () => {
    if (maintenance.enabled && maintenance.scope === 'full') {
      const res = await askConfirm({
        title: 'Enable Full Platform Maintenance?',
        description: 'All non-admin users across Web and Android will immediately see the maintenance screen.',
        confirmLabel: 'Enable Maintenance',
        danger: true,
        requireReason: true,
        defaultReason: 'Scheduled infrastructure upgrade',
      });
      if (!res.confirmed) return;
      setSavingMaint(true);
      try {
        await saveMaintenanceConfig(maintenance, res.reason);
        notify('Global maintenance enabled & broadcasted live', 'success');
      } catch (err: any) {
        notify(formatAdminError(err), 'error');
      } finally {
        setSavingMaint(false);
      }
      return;
    }

    setSavingMaint(true);
    try {
      await saveMaintenanceConfig(maintenance, `Updated maintenance (${maintenance.scope}, enabled=${maintenance.enabled})`);
      notify('Maintenance configuration saved live', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingMaint(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await savePlatformSettings(settings, 'Updated centralized platform settings');
      notify('Platform settings saved & synced live', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateSnapshot = async () => {
    setCreatingSnap(true);
    try {
      await createConfigSnapshot(snapshotLabel);
      setSnapshotLabel('');
      notify('Configuration backup snapshot saved', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setCreatingSnap(false);
    }
  };

  const handleDownloadSnapshot = (snap: ConfigSnapshotItem) => {
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ennvo_config_${snap.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup JSON downloaded', 'success');
  };

  const handleRestoreSnapshot = async (snap: ConfigSnapshotItem) => {
    const res = await askConfirm({
      title: `Restore "${snap.label}"?`,
      description: 'Overwrites live appConfig documents (flags, ranking, notices, platform, maintenance, songLab, rbac) with this snapshot.',
      confirmLabel: 'Restore Snapshot',
      danger: true,
      requireReason: true,
      defaultReason: `Rollback to snapshot ${snap.id}`,
    });
    if (!res.confirmed) return;
    try {
      await restoreConfigSnapshot(snap, res.reason);
      notify('Configuration restored from snapshot', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
          {t.settings}
        </h1>
        <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
          Scoped maintenance mode, centralized platform limits, and real-time configuration backup snapshots.
        </p>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Global / Scoped Maintenance Mode */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Hammer className="w-4 h-4 text-amber-500" />
              <span>Global &amp; Scoped Maintenance</span>
            </h2>
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={maintenance.enabled}
                onChange={(e) => setMaintenance({ ...maintenance, enabled: e.target.checked })}
                className="w-4 h-4 accent-amber-500"
              />
              <span className={maintenance.enabled ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500'}>
                {maintenance.enabled ? 'Active' : 'Off'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-500 block mb-1">Target Scope</label>
              <select
                value={maintenance.scope || 'full'}
                onChange={(e) => setMaintenance({ ...maintenance, scope: e.target.value as any })}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="full">Full Platform (Web + Android)</option>
                <option value="web">Web Only</option>
                <option value="android">Android APK Only</option>
                <option value="website">Public Website Only</option>
              </select>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Estimated End (Optional)</label>
              <input
                type="text"
                value={maintenance.estimatedEndAt || ''}
                onChange={(e) => setMaintenance({ ...maintenance, estimatedEndAt: e.target.value })}
                placeholder="e.g. Today 11:30 PM BST"
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-500 block mb-1">Title</label>
            <input
              type="text"
              value={maintenance.title || ''}
              onChange={(e) => setMaintenance({ ...maintenance, title: e.target.value })}
              className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-slate-500 block mb-1">User Message</label>
            <textarea
              rows={3}
              value={maintenance.message}
              onChange={(e) => setMaintenance({ ...maintenance, message: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            disabled={savingMaint}
            onClick={handleSaveMaintenance}
            className="w-full h-9 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingMaint ? 'Applying...' : 'Apply Maintenance Config'}</span>
          </button>
        </div>

        {/* Platform Settings */}
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-4 text-xs"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-sky-600" />
            <span>Platform Settings &amp; Limits</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-500 block mb-1">Platform Name</label>
              <input
                type="text"
                value={settings.platformName}
                onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Support Email</label>
              <input
                type="email"
                value={settings.supportEmail}
                onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
                className="w-full h-9 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="text-slate-500 block mb-1">Max Img (MB)</label>
              <input
                type="number"
                min="1"
                value={settings.maxImageSizeMb}
                onChange={(e) => setSettings({ ...settings, maxImageSizeMb: Number(e.target.value) })}
                className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Max Vid (MB)</label>
              <input
                type="number"
                min="5"
                value={settings.maxVideoSizeMb}
                onChange={(e) => setSettings({ ...settings, maxVideoSizeMb: Number(e.target.value) })}
                className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Max Reel (s)</label>
              <input
                type="number"
                min="10"
                value={settings.maxReelDurationSec}
                onChange={(e) => setSettings({ ...settings, maxReelDurationSec: Number(e.target.value) })}
                className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Auto-Flag #</label>
              <input
                type="number"
                min="1"
                value={settings.autoFlagThreshold}
                onChange={(e) => setSettings({ ...settings, autoFlagThreshold: Number(e.target.value) })}
                className="w-full h-9 px-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={settings.registrationEnabled}
                onChange={(e) => setSettings({ ...settings, registrationEnabled: e.target.checked })}
                className="accent-sky-600"
              />
              <span>Open Registration</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={settings.emailVerificationRequired}
                onChange={(e) => setSettings({ ...settings, emailVerificationRequired: e.target.checked })}
                className="accent-sky-600"
              />
              <span>Require Email Verification</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="w-full h-9 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSettings ? 'Saving...' : 'Save Platform Settings'}</span>
          </button>
        </form>
      </div>

      {/* Backup & Configuration Snapshots */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-emerald-500" />
              <span>Configuration Backup Snapshots</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Snapshot live flags, ranking weights, notices, platform limits, Song Lab picks, and RBAC rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="Snapshot label..."
              className="h-8 px-3 bg-slate-50 dark:bg-black/30 border border-slate-200/80 dark:border-white/10 rounded-lg text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={creatingSnap}
              onClick={handleCreateSnapshot}
              className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {creatingSnap ? 'Saving...' : 'Take Snapshot'}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
          {snapshots.length === 0 ? (
            <div className="py-10 px-5 text-center text-xs text-slate-400">
              No configuration snapshots taken yet.
            </div>
          ) : (
            snapshots.map((snap) => (
              <div key={snap.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{snap.label}</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(snap.createdAt).toLocaleString()} · by {snap.createdBy} · {Object.keys(snap.sections || {}).length} config docs
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleDownloadSnapshot(snap)}
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(snap)}
                    className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
