import React, { useState, useEffect } from 'react';
import { Lock, PhoneCall } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { logAdminAction } from '../services/adminService';
import { formatTime } from '../../../src/utils';
import { useAdminFeedback } from '../components/AdminFeedback';

export const LegalMessagesCallsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [calls, setCalls] = useState<any[]>([]);
  const [legalReason, setLegalReason] = useState('');
  const [legalCaseNumber, setLegalCaseNumber] = useState('');
  const [activeTab, setActiveTab] = useState<'calls' | 'audit'>('calls');
  const [targetConversationId, setTargetConversationId] = useState('');
  const [unlockedMessages, setUnlockedMessages] = useState<any[] | null>(null);
  const [unlockTimer, setUnlockTimer] = useState<number | null>(null);
  const t = i18n[lang];

  useEffect(() => {
    getDocs(query(collection(db, 'calls'), orderBy('createdAt', 'desc'), limit(30)))
      .then((snap) => setCalls(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  const handleUnlockConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetConversationId.trim() || !legalReason.trim() || !legalCaseNumber.trim()) {
      notify('Case number, conversation ID, and legal justification are required.', 'error');
      return;
    }

    try {
      await logAdminAction({
        action: 'legal_chat_access_granted',
        targetType: 'conversation',
        targetId: targetConversationId,
        reason: `Case #${legalCaseNumber}: ${legalReason}`,
        afterValue: { timeWindowMinutes: 15 },
      });

      const msgSnap = await getDocs(
        query(collection(db, 'conversations', targetConversationId, 'messages'), orderBy('createdAt', 'desc'), limit(50))
      );
      setUnlockedMessages(msgSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setUnlockTimer(15 * 60);
      notify('Forensic review session opened (logged to audit trail)', 'info');

      const countdown = setInterval(() => {
        setUnlockTimer((prev) => {
          if (!prev || prev <= 1) {
            clearInterval(countdown);
            setUnlockedMessages(null);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (e: any) {
      notify(e?.message || 'Access denied or conversation not found', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.legal}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Zero-browsing privacy policy: inspections require an explicit case ID and are logged immutably.
          </p>
        </div>

        <div className="flex bg-slate-100 dark:bg-white/5 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'calls' ? 'bg-sky-600 text-white font-bold' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Call Diagnostics
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'audit' ? 'bg-sky-600 text-white font-bold' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Legal Audit Access
          </button>
        </div>
      </div>

      {activeTab === 'calls' ? (
        <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 font-semibold flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-emerald-500" />
            <span>WebRTC Call Telemetry</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-white/5 text-slate-400 uppercase font-bold text-[10px]">
                <tr>
                  <th className="py-3 px-4">Call ID</th>
                  <th className="py-3 px-4">Caller</th>
                  <th className="py-3 px-4">Receiver</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {calls.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No calls recorded
                    </td>
                  </tr>
                ) : (
                  calls.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{c.id.substring(0, 10)}</td>
                      <td className="py-3 px-4 font-bold">{c.callerName || 'User'}</td>
                      <td className="py-3 px-4 font-bold">{c.receiverName || 'User'}</td>
                      <td className="py-3 px-4 capitalize font-semibold">{c.type || 'video'}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400">{formatTime(c.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 max-w-xl space-y-4">
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900/50 flex items-start gap-3 text-rose-800 dark:text-rose-200 text-xs">
            <Lock className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">Strict Privacy Notice</span>
              All inspection requests expire after 15 minutes and create an immutable audit log entry.
            </div>
          </div>

          <form onSubmit={handleUnlockConversation} className="space-y-4 text-xs font-semibold">
            <div>
              <label className="text-slate-500 block mb-1">Official Case Number</label>
              <input
                type="text"
                required
                value={legalCaseNumber}
                onChange={(e) => setLegalCaseNumber(e.target.value)}
                placeholder="CASE-2026-XXXX"
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-slate-500 block mb-1">Target Conversation ID</label>
              <input
                type="text"
                required
                value={targetConversationId}
                onChange={(e) => setTargetConversationId(e.target.value)}
                placeholder="Paste conversation ID..."
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-slate-500 block mb-1">Justification Summary</label>
              <textarea
                required
                value={legalReason}
                onChange={(e) => setLegalReason(e.target.value)}
                placeholder="Specify abuse report or warrant context..."
                className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 h-20 resize-none text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer"
            >
              Authorize &amp; Inspect Conversation
            </button>
          </form>

          {unlockedMessages && (
            <div className="pt-4 border-t border-slate-100 dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-amber-600">
                <span>Active ({unlockedMessages.length} messages)</span>
                <span>Remaining: {unlockTimer}s</span>
              </div>
              <div className="bg-slate-50 dark:bg-black/30 p-3 rounded-xl max-h-60 overflow-y-auto space-y-2 text-xs">
                {unlockedMessages.map((m, idx) => (
                  <div key={idx} className="p-2 bg-white dark:bg-[#11151d] rounded-lg">
                    <span className="text-[10px] text-slate-400 font-mono">[{m.senderId}]</span>
                    <p className="text-slate-800 dark:text-slate-200 font-medium">{m.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
