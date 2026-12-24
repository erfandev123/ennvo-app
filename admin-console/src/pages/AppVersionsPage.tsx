import React, { useState, useEffect } from 'react';
import {
  Globe,
  Upload,
  Hammer,
  CheckCircle,
  Sparkles,
  Wifi,
  Server
} from 'lucide-react';
import { fetchAppConfig, updateAppConfigAction, fetchR2Status } from '../services/adminService';
import { Language, i18n } from '../i18n';

export const AppVersionsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const [config, setConfig] = useState({
    latestVersionName: '2.1.0',
    latestVersionCode: 21,
    minSupportedVersionCode: 1,
    forceUpdate: false,
    apkDownloadUrl: '',
    apiBaseUrl: typeof window !== 'undefined' ? window.location.origin : 'https://ennvo.vercel.app',
    releaseNotes: {
      en: 'Unified Web & Android update! Faster Cloudflare R2 uploads, instant stories/comments sync, borderless lightweight chat box, and 2-finger pinch zoom on Reels.',
      bn: 'নতুন ওয়েব ও অ্যান্ড্রয়েড আপডেট! দ্রুতগতির Cloudflare R2 মিডিয়া, ফাস্ট স্টোরি ও কমেন্ট সিঙ্ক, বর্ডারলেস চ্যাট ইনপুট এবং রিলসে ২-ফিঙ্গার জুম।'
    },
    maintenance: {
      enabled: false,
      message: 'Ennvo is undergoing scheduled infrastructure upgrades. We will be back online shortly!'
    },
    rtc: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        { urls: ['stun:global.stun.twilio.com:3478'] }
      ]
    }
  });

  const [r2Status, setR2Status] = useState<{ r2Configured: boolean; bucket?: string } | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const t = i18n[lang];

  useEffect(() => {
    loadConfig();
    fetchR2Status().then(setR2Status);
  }, []);

  const loadConfig = async () => {
    const remote = await fetchAppConfig();
    if (remote) {
      setConfig((prev: any) => ({
        ...prev,
        ...remote,
        releaseNotes: { ...prev.releaseNotes, ...(remote.releaseNotes || {}) },
        maintenance: { ...prev.maintenance, ...(remote.maintenance || {}) },
        rtc: remote.rtc?.iceServers ? remote.rtc : prev.rtc
      }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      alert('Please enter an audit reason for modifying application configurations.');
      return;
    }
    setSaving(true);
    try {
      await updateAppConfigAction(config, reason);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      setReason('');
    } catch (e: any) {
      alert(`Save failed: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-black text-gray-900 dark:text-white">
              {t.appVersions}
            </h1>
            <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-full">
              Web + Android Config
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Control shared API Base URL (for Cloudflare R2 uploads), Android APK releases, maintenance switch, and WebRTC signaling.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {r2Status && (
            <span className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 ${r2Status.r2Configured ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
              <Server className="w-3.5 h-3.5" />
              <span>{r2Status.r2Configured ? `R2 Ready (${r2Status.bucket})` : 'R2 Local Fallback Mode'}</span>
            </span>
          )}
          {saveSuccess && (
            <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold">
              <CheckCircle className="w-4 h-4" />
              <span>Config Published to Firestore!</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Editor Form */}
        <form onSubmit={handleSave} className="lg:col-span-2 space-y-6">
          {/* Web + Android Config Card */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <Globe className="w-5 h-5 text-purple-600" />
              <span>Unified Backend &amp; Release Information</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold">
              <div>
                <label className="text-gray-500 block mb-1">Active Version Name:</label>
                <input
                  type="text"
                  value={config.latestVersionName}
                  onChange={(e) => setConfig({ ...config, latestVersionName: e.target.value })}
                  className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-gray-500 block mb-1">Android Version Code:</label>
                <input
                  type="number"
                  value={config.latestVersionCode}
                  onChange={(e) => setConfig({ ...config, latestVersionCode: Number(e.target.value || 1) })}
                  className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white"
                />
              </div>
            </div>

            <div className="text-xs font-semibold">
              <label className="text-gray-500 block mb-1">Shared API Base URL (Web &amp; APK R2 Media Proxy):</label>
              <input
                type="url"
                value={config.apiBaseUrl}
                onChange={(e) => setConfig({ ...config, apiBaseUrl: e.target.value })}
                placeholder="https://your-ennvo-server.com"
                className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white"
              />
            </div>

            {/* Bilingual Release Notes */}
            <div className="space-y-3 pt-2">
              <div>
                <label className="text-gray-500 block mb-1 font-semibold text-xs">
                  Release Notes (English):
                </label>
                <textarea
                  value={config.releaseNotes.en}
                  onChange={(e) => setConfig({
                    ...config,
                    releaseNotes: { ...config.releaseNotes, en: e.target.value }
                  })}
                  className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-xs border border-gray-200 dark:border-white/10 h-16 resize-none"
                />
              </div>

              <div>
                <label className="text-gray-500 block mb-1 font-semibold text-xs">
                  Release Notes (বাংলা):
                </label>
                <textarea
                  value={config.releaseNotes.bn}
                  onChange={(e) => setConfig({
                    ...config,
                    releaseNotes: { ...config.releaseNotes, bn: e.target.value }
                  })}
                  className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-xs border border-gray-200 dark:border-white/10 h-16 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Maintenance Mode Card */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <Hammer className="w-5 h-5 text-amber-500" />
              <span>Maintenance Mode Switch</span>
            </h3>

            <div className="flex items-center justify-between p-3.5 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-900/40">
              <div>
                <span className="font-bold text-xs text-amber-900 dark:text-amber-200 block">
                  Enable Maintenance Mode
                </span>
                <span className="text-[11px] text-amber-700 dark:text-amber-300">
                  Blocks regular app access with a maintenance screen (Admins bypass automatically)
                </span>
              </div>
              <input
                type="checkbox"
                checked={config.maintenance.enabled}
                onChange={(e) => setConfig({
                  ...config,
                  maintenance: { ...config.maintenance, enabled: e.target.checked }
                })}
                className="w-5 h-5 accent-amber-600 rounded cursor-pointer"
              />
            </div>

            <div>
              <label className="text-gray-500 block mb-1 font-semibold text-xs">
                Maintenance Notice Message:
              </label>
              <input
                type="text"
                value={config.maintenance.message}
                onChange={(e) => setConfig({
                  ...config,
                  maintenance: { ...config.maintenance, message: e.target.value }
                })}
                className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl text-xs border border-gray-200 dark:border-white/10"
              />
            </div>
          </div>

          {/* WebRTC ICE Servers Summary */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <Wifi className="w-5 h-5 text-blue-500" />
              <span>WebRTC STUN/TURN Servers</span>
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Configured ICE servers for browser-to-browser audio &amp; video calls ({config.rtc?.iceServers?.length || 0} entries active).
            </p>
          </div>

          {/* Audit Reason & Submit */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs space-y-3">
            <label className="text-xs font-bold text-gray-900 dark:text-white block">
              Mandatory Audit Reason for Config Change:
            </label>
            <textarea
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Updated web release notes and verified WebRTC configuration..."
              className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl text-xs border border-gray-200 dark:border-white/10 h-20 resize-none focus:ring-2 focus:ring-purple-500"
            />

            <button
              type="submit"
              disabled={saving || !reason.trim()}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-md transition-all cursor-pointer flex items-center justify-center space-x-2"
            >
              <Upload className="w-4 h-4" />
              <span>{saving ? 'Publishing Changes...' : 'Publish Configuration to Web App'}</span>
            </button>
          </div>
        </form>

        {/* Live Web Status Preview Card */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-gray-900 p-5 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-3 flex items-center space-x-1.5">
              <Sparkles className="w-4 h-4 text-purple-600" />
              <span>Web Status Preview</span>
            </h3>

            <div className="w-full max-w-[280px] mx-auto bg-black rounded-[36px] p-3 shadow-2xl border-4 border-gray-800">
              <div className="w-full aspect-[9/16] bg-white dark:bg-gray-950 rounded-[26px] p-4 flex flex-col justify-between text-center overflow-hidden">
                <div className="w-16 h-1 bg-gray-300 dark:bg-gray-700 rounded-full mx-auto mb-4" />

                {config.maintenance.enabled ? (
                  <div>
                    <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 mx-auto flex items-center justify-center mb-3">
                      <Hammer className="w-6 h-6 animate-bounce" />
                    </div>
                    <h4 className="font-bold text-xs text-gray-900 dark:text-white mb-1">
                      Maintenance
                    </h4>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 line-clamp-3">
                      {config.maintenance.message}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-600 mx-auto flex items-center justify-center mb-3">
                      <Globe className="w-6 h-6" />
                    </div>
                    <h4 className="font-bold text-xs text-gray-900 dark:text-white mb-1">
                      Ennvo Web Live
                    </h4>
                    <p className="text-[10px] text-purple-600 font-semibold mb-2">
                      Version {config.latestVersionName}
                    </p>
                    <p className="text-[9px] text-gray-500 dark:text-gray-400 line-clamp-4 leading-relaxed bg-gray-50 dark:bg-gray-900 p-2 rounded-lg">
                      {config.releaseNotes.bn || config.releaseNotes.en}
                    </p>
                  </div>
                )}

                <div className="w-full py-2 bg-purple-600 text-white rounded-xl text-[10px] font-bold">
                  {config.maintenance.enabled ? 'Check Again Later' : 'Online & Ready'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
