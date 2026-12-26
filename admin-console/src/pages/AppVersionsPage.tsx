import React, { useState, useEffect } from 'react';
import { Globe, Upload, Hammer, Sparkles, Wifi, Server } from 'lucide-react';
import { fetchAppConfig, updateAppConfigAction, fetchR2Status } from '../services/adminService';
import { Language, i18n } from '../i18n';
import { useAdminFeedback } from '../components/AdminFeedback';

export const AppVersionsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [config, setConfig] = useState({
    latestVersionName: '2.1.0',
    latestVersionCode: 21,
    minSupportedVersionCode: 1,
    forceUpdate: false,
    apkDownloadUrl: '',
    apiBaseUrl: typeof window !== 'undefined' ? window.location.origin : 'https://ennvo.vercel.app',
    releaseNotes: {
      en: 'Unified Web & Android update! Faster Cloudflare R2 uploads, instant stories/comments sync, and full Song Lab & Photo Lab speed improvements.',
      bn: 'নতুন ওয়েব ও অ্যান্ড্রয়েড আপডেট! দ্রুতগতির Cloudflare R2 মিডিয়া, ফাস্ট স্টোরি ও কমেন্ট সিঙ্ক।',
    },
    maintenance: {
      enabled: false,
      message: 'Ennvo is undergoing scheduled infrastructure upgrades. We will be back online shortly!',
    },
    rtc: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        { urls: ['stun:global.stun.twilio.com:3478'] },
      ],
    },
  });

  const [r2Status, setR2Status] = useState<{ r2Configured: boolean; bucket?: string } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const t = i18n[lang];

  useEffect(() => {
    fetchAppConfig().then((remote) => {
      if (remote) {
        setConfig((prev: any) => ({
          ...prev,
          ...remote,
          releaseNotes: { ...prev.releaseNotes, ...(remote.releaseNotes || {}) },
          maintenance: { ...prev.maintenance, ...(remote.maintenance || {}) },
          rtc: remote.rtc?.iceServers ? remote.rtc : prev.rtc,
        }));
      }
    });
    fetchR2Status().then(setR2Status);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      notify('Enter an audit reason for modifying app config.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateAppConfigAction(config, reason);
      notify('App & OTA configuration published to Firestore', 'success');
      setReason('');
    } catch (e: any) {
      notify(e?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.appVersions}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Control API Base URL, Android APK versions, maintenance mode switch, and WebRTC signaling.
          </p>
        </div>

        {r2Status && (
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              r2Status.r2Configured
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>{r2Status.r2Configured ? `R2 Ready (${r2Status.bucket})` : 'R2 Local Fallback Mode'}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-2 space-y-5">
          <div className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-600" />
              <span>Unified Backend &amp; Release Information</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold">
              <div>
                <label className="text-slate-500 block mb-1">Active Version Name</label>
                <input
                  type="text"
                  value={config.latestVersionName}
                  onChange={(e) => setConfig({ ...config, latestVersionName: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1">Android Version Code</label>
                <input
                  type="number"
                  value={config.latestVersionCode}
                  onChange={(e) => setConfig({ ...config, latestVersionCode: Number(e.target.value || 1) })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="text-xs font-semibold">
              <label className="text-slate-500 block mb-1">Shared API Base URL</label>
              <input
                type="url"
                value={config.apiBaseUrl}
                onChange={(e) => setConfig({ ...config, apiBaseUrl: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-500 block mb-1 font-semibold">Release Notes (English)</label>
                <textarea
                  value={config.releaseNotes.en}
                  onChange={(e) =>
                    setConfig({ ...config, releaseNotes: { ...config.releaseNotes, en: e.target.value } })
                  }
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-16 resize-none"
                />
              </div>
              <div>
                <label className="text-slate-500 block mb-1 font-semibold">Release Notes (বাংলা)</label>
                <textarea
                  value={config.releaseNotes.bn}
                  onChange={(e) =>
                    setConfig({ ...config, releaseNotes: { ...config.releaseNotes, bn: e.target.value } })
                  }
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-16 resize-none"
                />
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Hammer className="w-4 h-4 text-amber-500" />
              <span>Maintenance Mode Switch</span>
            </h3>

            <div className="flex items-center justify-between p-3.5 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900/40">
              <div>
                <span className="font-bold text-xs text-amber-900 dark:text-amber-200 block">
                  Enable Maintenance Mode
                </span>
                <span className="text-[11px] text-amber-700 dark:text-amber-300">
                  Shows maintenance screen to regular users (Admin console remains reachable)
                </span>
              </div>
              <input
                type="checkbox"
                checked={config.maintenance.enabled}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    maintenance: { ...config.maintenance, enabled: e.target.checked },
                  })
                }
                className="w-5 h-5 accent-amber-600 rounded cursor-pointer"
              />
            </div>

            <input
              type="text"
              value={config.maintenance.message}
              onChange={(e) =>
                setConfig({ ...config, maintenance: { ...config.maintenance, message: e.target.value } })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
            />
          </div>

          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-sky-500" />
              <span className="font-bold text-slate-900 dark:text-white">WebRTC ICE Servers</span>
            </div>
            <span className="text-slate-500 dark:text-slate-400">
              {config.rtc?.iceServers?.length || 0} configured entries
            </span>
          </div>

          <div className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
            <label className="text-xs font-bold text-slate-900 dark:text-white block">
              Mandatory Audit Reason
            </label>
            <textarea
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Updated release notes or toggled maintenance mode..."
              className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-20 resize-none"
            />
            <button
              type="submit"
              disabled={saving || !reason.trim()}
              className="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>{saving ? 'Publishing...' : 'Publish Configuration'}</span>
            </button>
          </div>
        </form>

        <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 h-fit">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-sky-600" />
            <span>Status Preview</span>
          </h3>
          <div className="w-full max-w-[260px] mx-auto bg-slate-950 rounded-[28px] p-3 border-4 border-slate-800">
            <div className="w-full aspect-[9/16] bg-white dark:bg-[#0d1017] rounded-[20px] p-4 flex flex-col justify-between text-center">
              <div className="w-14 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
              {config.maintenance.enabled ? (
                <div>
                  <Hammer className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">Maintenance</h4>
                  <p className="text-[10px] text-slate-500 mt-1 line-clamp-3">{config.maintenance.message}</p>
                </div>
              ) : (
                <div>
                  <Globe className="w-8 h-8 text-sky-600 mx-auto mb-2" />
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">Ennvo Live</h4>
                  <p className="text-[10px] text-sky-600 font-semibold mt-0.5">v{config.latestVersionName}</p>
                  <p className="text-[10px] text-slate-500 mt-2 line-clamp-4">
                    {config.releaseNotes.bn || config.releaseNotes.en}
                  </p>
                </div>
              )}
              <div className="py-2 bg-sky-600 text-white rounded-xl text-[10px] font-bold">
                {config.maintenance.enabled ? 'Offline' : 'Online'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
