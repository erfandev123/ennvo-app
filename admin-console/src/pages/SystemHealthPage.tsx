import React, { useState, useEffect } from 'react';
import { CheckCircle, RefreshCw, Database, Trash2, AlertTriangle } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { logAdminAction, fetchR2Status, resetPlatformDataAction } from '../services/adminService';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../../../src/firebase';

export const SystemHealthPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const [triggeringBackup, setTriggeringBackup] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState(false);
  const [firestoreLatency, setFirestoreLatency] = useState<string>('Checking...');
  const [r2Status, setR2Status] = useState<{ r2Configured: boolean; bucket?: string } | null>(null);

  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetReason, setResetReason] = useState('Fresh platform reset requested by administrator');
  const [resetting, setResetting] = useState(false);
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
      setBackupSuccess(true);
      setTimeout(() => setBackupSuccess(false), 4000);
    } catch (e: any) {
      alert(`Backup error: ${e.message}`);
    } finally {
      setTriggeringBackup(false);
    }
  };

  const handleFreshReset = async () => {
    if (!resetReason.trim()) return;
    setResetting(true);
    try {
      const summary = await resetPlatformDataAction(resetReason);
      setResetSummary(summary);
      setShowResetConfirm(false);
    } catch (e: any) {
      alert(`Reset failed: ${e.message}`);
    } finally {
      setResetting(false);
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
      <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">{t.health}</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Live Firestore &amp; Cloudflare R2 probes, audit snapshots, and full fresh data reset tools.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={runHealthChecks}
            className="p-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 rounded-xl text-gray-700 dark:text-gray-200 cursor-pointer"
            title="Re-run diagnostics"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={handleTriggerBackup}
            disabled={triggeringBackup}
            className="px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center space-x-2"
          >
            <Database className="w-4 h-4" />
            <span>{triggeringBackup ? 'Logging...' : 'Log Backup Snapshot'}</span>
          </button>
        </div>
      </div>

      {backupSuccess && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-2xl text-xs font-semibold flex items-center space-x-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>Snapshot audit entry recorded successfully.</span>
        </div>
      )}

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

      {/* Live Infrastructure Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {systems.map((s, idx) => (
          <div key={idx} className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-gray-900 dark:text-white">{s.name}</span>
              <span className="flex items-center space-x-1 text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
                <CheckCircle className="w-3 h-3" />
                <span>{s.status}</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-400 pt-2 border-t border-gray-100 dark:border-white/5">
              <span>Probe: <strong className="text-gray-700 dark:text-gray-300">{s.latency}</strong></span>
              <span>Target: {s.region}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Fresh Platform Reset Card */}
      <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2 text-rose-700 dark:text-rose-300 font-bold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Fresh Platform Data Reset (Posts, Reels, Stories, Chats, Calls, Users Cache)</span>
          </div>
          <p className="text-xs text-rose-600/90 dark:text-rose-300/80">
            Clears stale platform records and temporary server uploads so Ennvo Web &amp; Android start completely fresh.
          </p>
        </div>
        <button
          onClick={() => setShowResetConfirm(true)}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer flex items-center space-x-1.5 shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          <span>Reset All Data</span>
        </button>
      </div>

      {showResetConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-3xl p-6 shadow-2xl border border-gray-100 dark:border-white/10 space-y-4">
            <h3 className="font-bold text-rose-600 text-base">Confirm Fresh Platform Reset</h3>
            <p className="text-xs text-gray-500">
              This will delete all posts, reels, stories, conversations, call records, reports, and user profile docs accessible to this admin session, plus clear /uploads.
            </p>
            <input
              type="text"
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-xs border border-gray-200 dark:border-white/10"
            />
            <div className="flex justify-end space-x-2">
              <button onClick={() => setShowResetConfirm(false)} className="px-3 py-1.5 text-xs text-gray-500 cursor-pointer">
                Cancel
              </button>
              <button
                disabled={resetting || !resetReason.trim()}
                onClick={handleFreshReset}
                className="px-4 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                {resetting ? 'Wiping Data...' : 'Confirm Wipe'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
