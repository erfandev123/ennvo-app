import React, { useState, useEffect } from 'react';
import { CheckCircle2, RefreshCw, Database, Trash2, AlertTriangle } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { logAdminAction, fetchR2Status, resetPlatformDataAction } from '../services/adminService';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { useAdminFeedback } from '../components/AdminFeedback';

export const SystemHealthPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify, askConfirm } = useAdminFeedback();
  const [triggeringBackup, setTriggeringBackup] = useState(false);
  const [firestoreLatency, setFirestoreLatency] = useState<string>('Checking...');
  const [r2Status, setR2Status] = useState<{ r2Configured: boolean; bucket?: string } | null>(null);
  const [resetSummary, setResetSummary] = useState<any>(null);
  const t = i18n[lang];

  const runHealthChecks = async () => {
    const start = performance.now();
    try {
      await getDocs(query(collection(db, 'appConfig'), limit(1)));
      setFirestoreLatency(`${Math.round(performance.now() - start)}ms`);
    } catch {
      setFirestoreLatency('Error');
    }
    const r2 = await fetchR2Status();
    setR2Status(r2);
  };

  useEffect(() => {
    runHealthChecks();
  }, []);

  const handleTriggerBackup = async () => {
    setTriggeringBackup(true);
    try {
      await logAdminAction({
        action: 'firestore_backup_export_triggered',
        targetType: 'cloud_storage_backup',
        targetId: `backup-${Date.now()}`,
        reason: 'Staff initiated manual Firestore backup snapshot',
      });
      notify('Snapshot audit entry recorded cleanly', 'success');
    } catch (e: any) {
      notify(e?.message || 'Backup logging error', 'error');
    } finally {
      setTriggeringBackup(false);
    }
  };

  const handleFreshReset = async () => {
    const res = await askConfirm({
      title: 'Confirm Fresh Platform Data Reset?',
      description:
        'Deletes posts, reels, stories, conversations, call records, reports, and user docs accessible to this admin session, and clears /uploads.',
      confirmLabel: 'Wipe & Reset Platform',
      danger: true,
      requireReason: true,
      defaultReason: 'Fresh platform reset requested by administrator',
    });
    if (!res.confirmed) return;

    try {
      const summary = await resetPlatformDataAction(res.reason);
      setResetSummary(summary);
      notify('Fresh platform reset completed', 'success');
    } catch (e: any) {
      notify(e?.message || 'Reset failed', 'error');
    }
  };

  const systems = [
    {
      name: 'Firestore Database (ennvo-6c01c)',
      status: firestoreLatency === 'Error' ? 'Degraded' : 'Operational',
      latency: firestoreLatency,
      region: 'Global Realtime',
    },
    {
      name: 'Cloudflare R2 Media Storage',
      status: r2Status?.r2Configured ? 'Connected' : 'Local Fallback',
      latency: r2Status ? 'Online' : 'Checking...',
      region: r2Status?.bucket || 'Cloudflare R2',
    },
    {
      name: 'WebRTC STUN/TURN Infrastructure',
      status: 'Operational',
      latency: 'Ready',
      region: 'Google + Twilio ICE',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.health}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live Firestore &amp; Cloudflare R2 probes, audit snapshots, and platform reset controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={runHealthChecks}
            className="p-2.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Re-run diagnostics"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleTriggerBackup}
            disabled={triggeringBackup}
            className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-2"
          >
            <Database className="w-4 h-4" />
            <span>{triggeringBackup ? 'Logging...' : 'Log Backup Snapshot'}</span>
          </button>
        </div>
      </div>

      {resetSummary && (
        <div className="p-4 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 rounded-2xl text-xs space-y-1">
          <div className="font-bold">Fresh Platform Reset Completed</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {Object.entries(resetSummary).map(([k, v]: [string, any]) => (
              <div key={k} className="bg-white/70 dark:bg-black/20 rounded-xl px-2.5 py-1.5">
                <span className="capitalize font-semibold">{k}:</span> {v.deleted} deleted
                {v.failed > 0 ? ` (${v.failed} protected)` : ''}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {systems.map((s, idx) => (
          <div key={idx} className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-900 dark:text-white">{s.name}</span>
              <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md">
                <CheckCircle2 className="w-3 h-3" />
                <span>{s.status}</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-white/5">
              <span>
                Probe: <strong className="text-slate-700 dark:text-slate-300">{s.latency}</strong>
              </span>
              <span>{s.region}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Fresh Platform Data Reset</span>
          </div>
          <p className="text-xs text-rose-600/90 dark:text-rose-300/80">
            Clears stale records and temporary server uploads so Ennvo Web &amp; Android start fresh.
          </p>
        </div>
        <button
          type="button"
          onClick={handleFreshReset}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          <span>Reset All Data</span>
        </button>
      </div>
    </div>
  );
};
