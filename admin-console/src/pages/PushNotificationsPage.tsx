import React, { useEffect, useState } from 'react';
import {
  Send,
  Bell,
  Megaphone,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  Info,
  Power,
  Trash2,
  Edit3,
  Plus,
  X,
} from 'lucide-react';
import { Language, i18n } from '../i18n';
import {
  fetchNoticesLibrary,
  saveNoticesLibrary,
  dispatchPlatformNotificationBroadcast,
  formatAdminError,
} from '../services/adminService';
import type { GlobalPlatformNotice } from '../../../src/services/appConfigService';
import { useAdminFeedback } from '../components/AdminFeedback';

const EMPTY_NOTICE = (): GlobalPlatformNotice => ({
  id: `notice_${Date.now()}`,
  enabled: true,
  title: '',
  message: '',
  severity: 'info',
  displayType: 'modal',
  targetPlatform: 'all',
  actionLabel: '',
  actionUrl: '',
  imageUrl: '',
  badgeText: 'Announcement',
  showEveryOpen: true,
  createdAt: Date.now(),
});

export const PushNotificationsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const { notify } = useAdminFeedback();
  const [subTab, setSubTab] = useState<'notice' | 'broadcast'>('notice');

  const [savedNotices, setSavedNotices] = useState<GlobalPlatformNotice[]>([]);
  const [activeNoticeId, setActiveNoticeId] = useState<string>('');
  const [draft, setDraft] = useState<GlobalPlatformNotice>(EMPTY_NOTICE());
  const [editingExisting, setEditingExisting] = useState(false);
  const [savingNotice, setSavingNotice] = useState(false);

  // Notification Broadcast State
  const [audience, setAudience] = useState<'all' | 'verified' | 'single'>('all');
  const [targetUid, setTargetUid] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [deepLink, setDeepLink] = useState('https://ennvo.vercel.app');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetchNoticesLibrary()
      .then(({ active, items }) => {
        setSavedNotices(items);
        if (active?.id) {
          setActiveNoticeId(active.id);
        }
      })
      .catch((err) => notify(formatAdminError(err), 'error'));
  }, []);

  const persist = async (nextList: GlobalPlatformNotice[], activeObj: GlobalPlatformNotice | null, why: string) => {
    setSavingNotice(true);
    try {
      await saveNoticesLibrary(nextList, activeObj, why);
      setSavedNotices(nextList);
      setActiveNoticeId(activeObj?.id || '');
      notify(activeObj ? `Active notice: "${activeObj.title}"` : 'All notices turned off', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent, activateNow = true) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.message.trim()) {
      notify('Enter both notice title and message', 'error');
      return;
    }
    const item: GlobalPlatformNotice = {
      ...draft,
      id: editingExisting ? draft.id : `notice_${Date.now()}`,
      enabled: activateNow,
      updatedAt: Date.now(),
    };

    const exists = savedNotices.some((n) => n.id === item.id);
    const nextList = exists
      ? savedNotices.map((n) => (n.id === item.id ? { ...item, enabled: activateNow ? true : n.enabled } : { ...n, enabled: activateNow ? false : n.enabled }))
      : [item, ...savedNotices.map((n) => (activateNow ? { ...n, enabled: false } : n))];

    const activeObj = activateNow
      ? item
      : savedNotices.find((n) => n.id === activeNoticeId) || null;

    await persist(nextList, activeObj, activateNow ? 'Published live startup popup notice' : 'Saved draft notice');
    setDraft(EMPTY_NOTICE());
    setEditingExisting(false);
  };

  const handleActivateSaved = async (item: GlobalPlatformNotice) => {
    const nextList = savedNotices.map((n) => ({ ...n, enabled: n.id === item.id }));
    await persist(nextList, { ...item, enabled: true }, `Activated notice: ${item.title}`);
  };

  const handleTurnOffAll = async () => {
    const nextList = savedNotices.map((n) => ({ ...n, enabled: false }));
    await persist(nextList, null, 'Disabled active global notice');
  };

  const handleDeleteSaved = async (id: string) => {
    const nextList = savedNotices.filter((n) => n.id !== id);
    const activeObj = activeNoticeId === id ? null : nextList.find((n) => n.id === activeNoticeId) || null;
    await persist(nextList, activeObj, 'Deleted saved notice');
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || !reason.trim()) {
      notify('Fill out title, body, and audit reason.', 'error');
      return;
    }
    setSending(true);
    try {
      const res = await dispatchPlatformNotificationBroadcast({
        audience,
        targetUid: audience === 'single' ? targetUid : undefined,
        title: title.trim(),
        body: body.trim(),
        deepLink: deepLink.trim(),
        reason: reason.trim(),
      });
      notify(`Delivered notification to ${res.deliveredCount} account(s)!`, 'success');
      setTitle('');
      setBody('');
      setReason('');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.push}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Create &amp; save multiple startup popup modals or top banners with optional image, badge, and close button.
          </p>
        </div>

        <div className="inline-flex bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('notice')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'notice' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Startup Popups &amp; Banners</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('broadcast')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'broadcast' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Inbox Broadcast</span>
          </button>
        </div>
      </div>

      {subTab === 'notice' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={(e) => handleSaveDraft(e, true)}
              className="lg:col-span-2 bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
                <span className="font-bold text-slate-900 dark:text-white">
                  {editingExisting ? 'Editing Saved Notice' : 'Create Startup Popup / Banner Notice'}
                </span>
                <div className="flex items-center gap-2">
                  {editingExisting && (
                    <button
                      type="button"
                      onClick={() => { setDraft(EMPTY_NOTICE()); setEditingExisting(false); }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel Edit
                    </button>
                  )}
                  {activeNoticeId && (
                    <button
                      type="button"
                      disabled={savingNotice}
                      onClick={handleTurnOffAll}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" /> Turn Off Active
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Display Style</label>
                  <select
                    value={draft.displayType}
                    onChange={(e) => setDraft({ ...draft, displayType: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  >
                    <option value="modal">App Open Center Popup</option>
                    <option value="banner">Top Floating Banner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Severity</label>
                  <select
                    value={draft.severity}
                    onChange={(e) => setDraft({ ...draft, severity: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  >
                    <option value="info">Info (Blue)</option>
                    <option value="warning">Warning (Amber)</option>
                    <option value="urgent">Urgent (Red)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Platform</label>
                  <select
                    value={draft.targetPlatform}
                    onChange={(e) => setDraft({ ...draft, targetPlatform: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  >
                    <option value="all">All (Web + Android)</option>
                    <option value="web">Web Only</option>
                    <option value="android">Android Only</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="e.g. Welcome to Ennvo 2.0!"
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Badge Text</label>
                  <input
                    type="text"
                    value={draft.badgeText || ''}
                    onChange={(e) => setDraft({ ...draft, badgeText: e.target.value })}
                    placeholder="UPDATE, NOTICE, NEW"
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 font-semibold mb-1">Message</label>
                <textarea
                  required
                  value={draft.message}
                  onChange={(e) => setDraft({ ...draft, message: e.target.value })}
                  placeholder="Write your notice message..."
                  className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 h-24 resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-500 font-semibold mb-1">Popup Image URL (Optional)</label>
                <input
                  type="text"
                  value={draft.imageUrl || ''}
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                  placeholder="https://... (shown at top of popup modal)"
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Button Label (Optional)</label>
                  <input
                    type="text"
                    value={draft.actionLabel || ''}
                    onChange={(e) => setDraft({ ...draft, actionLabel: e.target.value })}
                    placeholder="e.g. Explore Photo Lab"
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Action URL (Optional)</label>
                  <input
                    type="text"
                    value={draft.actionUrl || ''}
                    onChange={(e) => setDraft({ ...draft, actionUrl: e.target.value })}
                    placeholder="/photo-lab or https://..."
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-white/5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.showEveryOpen)}
                  onChange={(e) => setDraft({ ...draft, showEveryOpen: e.target.checked })}
                  className="w-4 h-4 accent-sky-600"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Show popup every time user opens the app (users can close it anytime)
                </span>
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="flex-1 py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{savingNotice ? 'Publishing...' : 'Save & Show Live Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingNotice}
                  onClick={(e) => handleSaveDraft(e as any, false)}
                  className="px-4 py-3 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 text-slate-800 dark:text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Draft</span>
                </button>
              </div>
            </form>

            {/* Live Popup Preview */}
            <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Live Preview ({draft.displayType === 'modal' ? 'App Open Popup' : 'Banner'})
              </h3>
              <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-lg bg-white dark:bg-[#171c26]">
                {draft.imageUrl && (
                  <img src={draft.imageUrl} alt="" className="w-full h-32 object-cover" />
                )}
                <div className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                      {draft.severity === 'urgent' || draft.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <Info className="w-4 h-4 text-sky-600 shrink-0" />
                      )}
                      <span>{draft.title || 'Popup Title Preview'}</span>
                    </div>
                    <X className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {draft.message || 'This notice opens cleanly when users launch Ennvo and can be closed easily.'}
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <span className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 font-bold text-[11px]">
                      Close
                    </span>
                    {draft.actionLabel && (
                      <span className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold text-[11px]">
                        {draft.actionLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Saved Notice Library */}
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Saved Notices Library ({savedNotices.length})
            </h3>
            {savedNotices.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No saved notices yet. Create one above to keep it ready for instant launch.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {savedNotices.map((item) => {
                  const isLive = item.id === activeNoticeId;
                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-2xl border space-y-2 ${
                        isLive
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{item.title}</span>
                            {isLive && (
                              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">LIVE</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{item.message}</div>
                          <div className="text-[10px] text-slate-400 mt-1 uppercase">
                            {item.displayType} · {item.targetPlatform} · {item.showEveryOpen ? 'Every Open' : 'Once'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        {!isLive ? (
                          <button
                            type="button"
                            onClick={() => handleActivateSaved(item)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Show Live
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleTurnOffAll}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Turn Off
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => { setDraft(item); setEditingExisting(true); }}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(item.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSendBroadcast}
            className="lg:col-span-2 space-y-4 bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 text-xs"
          >
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-2">Audience Segment</label>
              <div className="grid grid-cols-3 gap-3">
                {(['all', 'verified', 'single'] as const).map((a) => (
                  <button
                    type="button"
                    key={a}
                    onClick={() => setAudience(a)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                      audience === a ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {a === 'all' ? 'All Active Users' : a === 'verified' ? 'Verified Creators' : 'Single UID'}
                  </button>
                ))}
              </div>
            </div>
            {audience === 'single' && (
              <input
                type="text"
                required
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                placeholder="Target Firebase UID..."
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 font-mono"
              />
            )}
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Notification Title"
              className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
            />
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Notification Message Body"
              className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 h-24 resize-none"
            />
            <input
              type="text"
              value={deepLink}
              onChange={(e) => setDeepLink(e.target.value)}
              placeholder="Deep Link URL"
              className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 font-mono"
            />
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Mandatory Audit Reason"
              className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
            />
            <button
              type="submit"
              disabled={sending}
              className="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Dispatching...' : 'Send Notification Broadcast'}</span>
            </button>
          </form>

          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-sky-600" />
              <span>Push Preview</span>
            </h3>
            <div className="bg-slate-950 rounded-2xl p-4 text-white space-y-1">
              <div className="font-bold text-xs">{title || 'Ennvo Notification Title'}</div>
              <div className="text-[11px] text-slate-300">{body || 'Broadcast preview shown in user inbox.'}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
