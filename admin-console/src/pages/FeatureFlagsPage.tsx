import React, { useState, useEffect } from 'react';
import { CheckCircle2, PauseCircle, Power } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { formatAdminError, logAdminAction } from '../services/adminService';
import { useAdminFeedback } from '../components/AdminFeedback';
import { DEFAULT_FEATURE_FLAGS, type RemoteFeatureFlags } from '../../../src/services/appConfigService';

export const FeatureFlagsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [flags, setFlags] = useState<RemoteFeatureFlags>({ ...DEFAULT_FEATURE_FLAGS });
  const [saving, setSaving] = useState(false);
  const t = i18n[lang];

  useEffect(() => {
    loadFlags();
  }, []);

  const loadFlags = async () => {
    try {
      const snap = await getDoc(doc(db, 'appConfig', 'flags'));
      if (snap.exists()) {
        const d = snap.data() as Partial<RemoteFeatureFlags>;
        setFlags({
          ...DEFAULT_FEATURE_FLAGS,
          ...d,
          disabledPageMessages: d.disabledPageMessages || {},
        });
      }
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    }
  };

  const handleToggle = (key: keyof Omit<RemoteFeatureFlags, 'disabledPageMessages'>) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleMessageChange = (key: string, value: string) => {
    setFlags((prev) => ({
      ...prev,
      disabledPageMessages: {
        ...(prev.disabledPageMessages || {}),
        [key]: value,
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'appConfig', 'flags'),
        {
          ...flags,
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      await logAdminAction({
        action: 'page_and_feature_controls_updated',
        targetType: 'appConfig',
        targetId: 'flags',
        afterValue: flags,
        reason: 'Updated per-page pause switches and remote feature flags',
      });

      notify('All page controls & feature switches published live!', 'success');
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const pageSwitches: Array<{ key: keyof Omit<RemoteFeatureFlags, 'disabledPageMessages'>; label: string; desc: string }> = [
    { key: 'homeEnabled', label: 'Home Feed Page', desc: 'Pause or resume the main social Feed page.' },
    { key: 'reelsEnabled', label: 'Reels Video Page', desc: 'Pause or resume the vertical Reels discovery feed.' },
    { key: 'searchEnabled', label: 'Search & Discovery Page', desc: 'Pause or resume global user/content search.' },
    { key: 'photoLabEnabled', label: 'Ennvo Photo Lab Page', desc: 'Pause or resume Photo & Video Lab.' },
    { key: 'songLabEnabled', label: 'Ennvo Song Lab Page', desc: 'Pause or resume Song Lab streaming & player.' },
    { key: 'messagesEnabled', label: 'Messages / Chat Page', desc: 'Pause or resume direct messaging.' },
    { key: 'notificationsEnabled', label: 'Notifications Page', desc: 'Pause or resume the notifications inbox.' },
    { key: 'createEnabled', label: 'Create / Upload Page', desc: 'Temporarily freeze posting & media uploads.' },
    { key: 'profileEnabled', label: 'Profile Page', desc: 'Pause or resume user profile viewing & edits.' },
  ];

  const featureSwitches: Array<{ key: keyof Omit<RemoteFeatureFlags, 'disabledPageMessages'>; label: string; desc: string }> = [
    { key: 'callsEnabled', label: 'Audio & Video Calling', desc: 'Allow users to start WebRTC calls.' },
    { key: 'reelsUploadEnabled', label: 'Reels Upload Option', desc: 'Allow creators to publish new Reels.' },
    { key: 'storiesEnabled', label: '24h Stories Bar', desc: 'Show and allow posting ephemeral stories.' },
    { key: 'aiChatEnabled', label: 'AI Companion Chat', desc: 'Enable AI assistant inside Messaging.' },
    { key: 'signupsEnabled', label: 'New Account Registrations', desc: 'Disable to lock new user signups.' },
    { key: 'commentsEnabled', label: 'Comments System', desc: 'Allow commenting across posts and reels.' },
    { key: 'adsEnabled', label: 'Sponsored Highlights', desc: 'Show promoted cards inside discovery feeds.' },
  ];

  const pausedCount = [...pageSwitches, ...featureSwitches].filter((i) => !flags[i.key]).length;

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.flags} &amp; Page Controls
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Pause or stop any individual page across Web &amp; Android instantly ({pausedCount} currently paused).
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Publishing...' : 'Publish Controls Live'}</span>
        </button>
      </div>

      {/* App Page Pause Controls */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 px-1">
          <PauseCircle className="w-4 h-4 text-amber-500" />
          <span>Page-by-Page Pause / Stop Controls</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pageSwitches.map((item) => {
            const enabled = Boolean(flags[item.key]);
            return (
              <div
                key={item.key}
                className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                  enabled
                    ? 'bg-white dark:bg-[#11151d] border-slate-200 dark:border-white/10'
                    : 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 dark:text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => handleToggle(item.key)}
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                      enabled ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${
                        enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {!enabled && (
                  <input
                    type="text"
                    value={flags.disabledPageMessages?.[item.key] || ''}
                    onChange={(e) => handleMessageChange(item.key, e.target.value)}
                    placeholder="Custom pause message for users..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-black/40 border border-amber-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Feature Controls */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 px-1">
          <Power className="w-4 h-4 text-sky-500" />
          <span>Feature Kill Switches</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {featureSwitches.map((item) => {
            const enabled = Boolean(flags[item.key]);
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 p-4 bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">{item.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => handleToggle(item.key)}
                  className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                    enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${
                      enabled ? 'translate-x-7' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
