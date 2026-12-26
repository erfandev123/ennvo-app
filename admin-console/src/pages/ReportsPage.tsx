import React, { useState, useEffect, useMemo } from 'react';
import { Flag, Search, RefreshCw, CheckSquare } from 'lucide-react';
import { fetchReportsList, resolveReportAction } from '../services/adminService';
import { ReportItem } from '../types';
import { Language, i18n } from '../i18n';
import { formatTime } from '../../../src/utils';
import { useAdminFeedback } from '../components/AdminFeedback';

export const ReportsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify, askConfirm } = useAdminFeedback();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('open');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionDecision, setActionDecision] = useState<'resolved' | 'dismissed'>('resolved');
  const [actionType, setActionType] = useState('warned');
  const [submitting, setSubmitting] = useState(false);
  const t = i18n[lang];

  const cannedTemplates = [
    'Violates community safety rules regarding harassment and bullying.',
    'Spam link or promotional bot activity.',
    'Inappropriate sexual or adult imagery.',
    'Misleading or fraudulent identity report verified.',
    'Report reviewed and found non-violating (dismissed).',
  ];

  const loadReports = async () => {
    setLoading(true);
    try {
      const data = await fetchReportsList(statusFilter);
      setReports(data);
      setSelectedIds(new Set());
    } catch (e: any) {
      notify(e?.message || 'Failed to load reports', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [statusFilter]);

  const filteredReports = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        String(r.reason || '').toLowerCase().includes(q) ||
        String(r.targetId || '').toLowerCase().includes(q) ||
        String(r.reporterId || '').toLowerCase().includes(q) ||
        String(r.targetType || '').toLowerCase().includes(q)
    );
  }, [reports, searchTerm]);

  const handleResolve = async () => {
    if (!selectedReport || !actionReason.trim()) return;
    setSubmitting(true);
    try {
      await resolveReportAction(
        selectedReport.id,
        actionDecision,
        actionType,
        actionReason,
        selectedReport
      );
      notify(`Report ${actionDecision} (${actionType})`, 'success');
      setSelectedReport(null);
      setActionReason('');
      await loadReports();
    } catch (e: any) {
      notify(e?.message || 'Report action failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkDecision = async (decision: 'resolved' | 'dismissed') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    const confirmRes = await askConfirm({
      title: `Bulk ${decision.toUpperCase()} (${ids.length} reports)`,
      description: `Mark ${ids.length} selected report(s) as ${decision}?`,
      confirmLabel: `Apply to ${ids.length}`,
      danger: decision === 'resolved',
      requireReason: true,
      defaultReason: decision === 'dismissed' ? 'Reviewed and dismissed in bulk queue' : 'Bulk policy triage',
    });
    if (!confirmRes.confirmed) return;

    setSubmitting(true);
    let ok = 0;
    for (const id of ids) {
      const meta = reports.find((r) => r.id === id);
      try {
        await resolveReportAction(id, decision, decision === 'dismissed' ? 'none' : 'warned', confirmRes.reason, meta);
        ok += 1;
      } catch {}
    }
    setSubmitting(false);
    notify(`Processed ${ok}/${ids.length} reports`, ok > 0 ? 'success' : 'error');
    await loadReports();
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {t.reports}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Community flags, abuse complaints, and instant enforcement actions across posts and users.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search target, reason..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-black/30 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
            >
              <option value="open">Open Reports Only</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
              <option value="all">All Reports</option>
            </select>

            <button
              type="button"
              onClick={loadReports}
              disabled={loading}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60">
            <span className="text-xs font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4" />
              {selectedIds.size} report(s) selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkDecision('resolved')}
                className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                Bulk Resolve (Warn)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkDecision('dismissed')}
                className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-xs font-bold cursor-pointer"
              >
                Bulk Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Reports Table */}
      <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={filteredReports.length > 0 && selectedIds.size === filteredReports.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(new Set(filteredReports.map((r) => r.id)));
                      else setSelectedIds(new Set());
                    }}
                    className="rounded text-sky-600"
                  />
                </th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Reason Category</th>
                <th className="py-3 px-4">Reporter UID</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-slate-700 dark:text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading reports queue...
                  </td>
                </tr>
              ) : filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No reports in this queue
                  </td>
                </tr>
              ) : (
                filteredReports.map((r) => {
                  const isOpen = r.status === 'open';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleSelect(r.id)}
                          className="rounded text-sky-600"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300">
                          {r.targetType}
                        </span>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5 truncate max-w-[140px]">
                          {r.targetId}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {r.reason}
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                        {r.reporterId?.substring(0, 12)}...
                      </td>
                      <td className="py-3 px-4 text-slate-500">{formatTime(r.createdAt)}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            isOpen
                              ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(r)}
                          className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flag className="w-5 h-5 text-rose-500" />
              <span>Review Report ({selectedReport.id.slice(0, 10)}...)</span>
            </h3>

            <div className="bg-slate-50 dark:bg-black/30 p-4 rounded-xl text-xs space-y-2 border border-slate-200/70 dark:border-white/10">
              <div>
                Target Type: <span className="font-bold text-sky-600 dark:text-sky-400">{selectedReport.targetType}</span>
              </div>
              <div>
                Target ID: <span className="font-mono text-slate-700 dark:text-slate-300">{selectedReport.targetId}</span>
              </div>
              <div>
                Reason: <span className="font-semibold text-rose-600 dark:text-rose-400">{selectedReport.reason}</span>
              </div>
              {selectedReport.details && (
                <div>
                  Details: <p className="text-slate-600 dark:text-slate-300 mt-1 italic">"{selectedReport.details}"</p>
                </div>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-500 block mb-1 font-semibold">Decision</label>
                  <select
                    value={actionDecision}
                    onChange={(e: any) => setActionDecision(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl font-semibold border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  >
                    <option value="resolved">Take Action (Resolved)</option>
                    <option value="dismissed">Dismiss (No Violation)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-500 block mb-1 font-semibold">Enforcement</label>
                  <select
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl font-semibold border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  >
                    <option value="warned">Warn User</option>
                    <option value="content_hidden">Hide Content Immediately</option>
                    <option value="user_suspended">Suspend Account (7d)</option>
                    <option value="user_banned">Ban Account Permanently</option>
                    <option value="none">No Enforcement Action</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-500 block mb-1 font-semibold">Quick Reason Templates</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {cannedTemplates.map((template, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActionReason(template)}
                      className="text-[10px] bg-slate-100 dark:bg-white/5 hover:bg-sky-50 dark:hover:bg-sky-950/50 p-1.5 rounded-lg text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {template.slice(0, 32)}...
                    </button>
                  ))}
                </div>
                <textarea
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Enter moderation reason..."
                  className="w-full p-3 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-20 resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!actionReason.trim() || submitting}
                onClick={handleResolve}
                className="px-4 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                {submitting ? 'Resolving...' : 'Submit Resolution'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
