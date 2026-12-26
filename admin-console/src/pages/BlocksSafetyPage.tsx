import React, { useState, useEffect } from 'react';
import { Ban, Plus, CheckCircle2, Lock, Globe, ShieldAlert } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { logAdminAction } from '../services/adminService';
import { useAdminFeedback } from '../components/AdminFeedback';

export const BlocksSafetyPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [bannedWords, setBannedWords] = useState<string[]>([
    'scam',
    'fraud',
    'free_followers',
    'hack_coins',
  ]);
  const [reservedUsernames, setReservedUsernames] = useState<string[]>([
    'admin',
    'ennvo',
    'support',
    'help',
    'official',
    'security',
    'billing',
    'staff',
    'erfan',
  ]);
  const [bannedIps, setBannedIps] = useState<string[]>([]);
  const [autoFlagThreshold, setAutoFlagThreshold] = useState<number>(3);
  const [newWord, setNewWord] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newIp, setNewIp] = useState('');
  const [saving, setSaving] = useState(false);
  const t = i18n[lang];

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const snap = await getDoc(doc(db, 'appConfig', 'moderation'));
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.bannedWords)) setBannedWords(d.bannedWords);
        if (Array.isArray(d.reservedUsernames)) setReservedUsernames(d.reservedUsernames);
        if (Array.isArray(d.bannedIps)) setBannedIps(d.bannedIps);
        if (typeof d.maxReportsBeforeAutoFlag === 'number') setAutoFlagThreshold(d.maxReportsBeforeAutoFlag);
      }
    } catch {}
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'appConfig', 'moderation'),
        {
          bannedWords,
          reservedUsernames,
          bannedIps,
          maxReportsBeforeAutoFlag: Number(autoFlagThreshold) || 3,
          updatedAt: new Date(),
        },
        { merge: true }
      );

      await logAdminAction({
        action: 'safety_moderation_config_updated',
        targetType: 'appConfig',
        targetId: 'moderation',
        afterValue: {
          bannedWordsCount: bannedWords.length,
          reservedUsernamesCount: reservedUsernames.length,
          bannedIpsCount: bannedIps.length,
          maxReportsBeforeAutoFlag: autoFlagThreshold,
        },
        reason: 'Updated safety blocklists and keyword filters',
      });

      notify('Safety blocklists saved to Firestore', 'success');
    } catch (e: any) {
      notify(e?.message || 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.blocks}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Global profanity filters, reserved system handles, auto-flag thresholds, and IP blacklists.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveAll}
          disabled={saving}
          className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Safety Rules'}</span>
        </button>
      </div>

      {/* Auto-flag threshold */}
      <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Auto-Flag Report Threshold
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Number of unique community reports before content is automatically queued for priority review.
            </div>
          </div>
        </div>
        <input
          type="number"
          min={1}
          max={50}
          value={autoFlagThreshold}
          onChange={(e) => setAutoFlagThreshold(Number(e.target.value))}
          className="w-24 px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-center"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Reserved Usernames */}
        <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-sky-600" />
            <span>Reserved Usernames</span>
          </h3>

          <div className="flex gap-2">
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value.toLowerCase())}
              placeholder="e.g. verified"
              className="flex-1 p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (newUsername.trim() && !reservedUsernames.includes(newUsername.trim())) {
                  setReservedUsernames([...reservedUsernames, newUsername.trim()]);
                  setNewUsername('');
                }
              }}
              className="p-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto">
            {reservedUsernames.map((u, i) => (
              <span
                key={i}
                className="flex items-center gap-1.5 bg-slate-100 dark:bg-white/10 text-xs px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-300"
              >
                <span>@{u}</span>
                <button
                  type="button"
                  onClick={() => setReservedUsernames(reservedUsernames.filter((_, idx) => idx !== i))}
                  className="hover:text-rose-500 cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Global Blocked Words */}
        <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Ban className="w-4 h-4 text-rose-500" />
            <span>Blocked Words & Spam</span>
          </h3>

          <div className="flex gap-2">
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value.toLowerCase())}
              placeholder="Add keyword..."
              className="flex-1 p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (newWord.trim() && !bannedWords.includes(newWord.trim())) {
                  setBannedWords([...bannedWords, newWord.trim()]);
                  setNewWord('');
                }
              }}
              className="p-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto">
            {bannedWords.map((w, i) => (
              <span
                key={i}
                className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/40 text-xs px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-300"
              >
                <span>{w}</span>
                <button
                  type="button"
                  onClick={() => setBannedWords(bannedWords.filter((_, idx) => idx !== i))}
                  className="hover:text-rose-800 cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Banned IPs */}
        <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-500" />
            <span>Banned IP Addresses</span>
          </h3>

          <div className="flex gap-2">
            <input
              type="text"
              value={newIp}
              onChange={(e) => setNewIp(e.target.value)}
              placeholder="e.g. 203.0.113.10"
              className="flex-1 p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 font-mono text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (newIp.trim() && !bannedIps.includes(newIp.trim())) {
                  setBannedIps([...bannedIps, newIp.trim()]);
                  setNewIp('');
                }
              }}
              className="p-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto font-mono text-xs">
            {bannedIps.length === 0 ? (
              <p className="text-slate-400 font-sans text-xs">No blocked IPs configured.</p>
            ) : (
              bannedIps.map((ip, i) => (
                <span
                  key={i}
                  className="flex items-center gap-1.5 bg-slate-100 dark:bg-white/10 px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-300"
                >
                  <span>{ip}</span>
                  <button
                    type="button"
                    onClick={() => setBannedIps(bannedIps.filter((_, idx) => idx !== i))}
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
