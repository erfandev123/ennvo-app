import React, { useState, useEffect, useMemo } from 'react';
import { Search, Download, Lock, ChevronDown, ChevronRight } from 'lucide-react';
import { subscribeAuditLogs, formatAdminError } from '../services/adminService';
import { AdminLogItem } from '../types';
import { Language, i18n } from '../i18n';
import { formatTime } from '../../../src/utils';
import { useAdminFeedback } from '../components/AdminFeedback';

type CategoryFilter = 'all' | 'algorithm' | 'moderation' | 'users' | 'config' | 'notices';

function matchCategory(log: AdminLogItem, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  const hay = `${log.action || ''} ${log.targetType || ''}`.toLowerCase();
  if (filter === 'algorithm') return hay.includes('rank') || hay.includes('algo') || hay.includes('ocr');
  if (filter === 'moderation') return hay.includes('report') || hay.includes('delete') || hay.includes('hide') || hay.includes('post') || hay.includes('content');
  if (filter === 'users') return hay.includes('user') || hay.includes('ban') || hay.includes('suspend') || hay.includes('verify') || hay.includes('staff');
  if (filter === 'notices') return hay.includes('notice') || hay.includes('notification') || hay.includes('broadcast');
  if (filter === 'config') return hay.includes('config') || hay.includes('flag') || hay.includes('faq') || hay.includes('lab') || hay.includes('upload');
  return true;
}

export const AuditLogsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [logs, setLogs] = useState<AdminLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const t = i18n[lang];

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeAuditLogs(
      150,
      (rows) => {
        setLogs(rows);
        setError('');
        setLoading(false);
      },
      (err) => {
        setError(formatAdminError(err));
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (!matchCategory(l, filter)) return false;
      if (!q) return true;
      return (
        (l.action && l.action.toLowerCase().includes(q)) ||
        (l.adminEmail && l.adminEmail.toLowerCase().includes(q)) ||
        (l.targetId && l.targetId.toLowerCase().includes(q)) ||
        (l.reason && l.reason.toLowerCase().includes(q))
      );
    });
  }, [logs, filter, search]);

  const handleExportCsv = () => {
    const headers = ['Timestamp', 'Admin Email', 'Action', 'Target Type', 'Target ID', 'Reason'];
    const rows = filteredLogs.map((l) => [
      l.timestamp?.toDate ? l.timestamp.toDate().toISOString() : new Date().toISOString(),
      `"${l.adminEmail || ''}"`,
      `"${l.action || ''}"`,
      `"${l.targetType || ''}"`,
      `"${l.targetId || ''}"`,
      `"${(l.reason || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ennvo-audit-logs-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Exported Audit Trail CSV', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
              {t.auditLogs}
            </h1>
            <Lock className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Immutable live trail · {logs.length} events synced in real time
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="h-8 px-3 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] p-1 rounded-lg">
          {(['all', 'algorithm', 'moderation', 'users', 'config', 'notices'] as CategoryFilter[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize cursor-pointer transition-colors ${
                filter === cat
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter action, staff email, target..."
            className="w-full h-9 pl-9 pr-3 bg-white dark:bg-[#0f1218] text-xs rounded-lg border border-slate-200/80 dark:border-white/[0.08] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Live Hairline Table */}
      <div className="bg-white dark:bg-[#0f1218] rounded-xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 font-medium text-[11px]">
              <tr>
                <th className="py-2.5 px-4 w-8"></th>
                <th className="py-2.5 px-3">Time</th>
                <th className="py-2.5 px-3">Staff</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Target</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] text-slate-700 dark:text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Connecting live audit stream...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No matching audit records.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const hasDiff = Boolean(log.beforeValue || log.afterValue);
                  const isOpen = expandedId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => hasDiff && setExpandedId(isOpen ? null : log.id)}
                        className={`hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors ${hasDiff ? 'cursor-pointer' : ''}`}
                      >
                        <td className="py-3 px-4 text-slate-400">
                          {hasDiff ? (isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />) : null}
                        </td>
                        <td className="py-3 px-3 text-slate-400 whitespace-nowrap tabular-nums">
                          {formatTime(log.timestamp)}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {log.adminEmail}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="text-slate-500 dark:text-slate-400 capitalize">{log.targetType}</span>
                          {log.targetId ? (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                              {log.targetId.slice(0, 14)}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {log.reason || '—'}
                        </td>
                      </tr>
                      {isOpen && hasDiff && (
                        <tr className="bg-slate-50/60 dark:bg-black/25">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px]">
                              {log.beforeValue !== undefined && (
                                <div>
                                  <div className="text-slate-400 font-medium mb-1">Before</div>
                                  <pre className="p-3 rounded-lg bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.06] overflow-x-auto text-slate-600 dark:text-slate-300 font-mono">
                                    {JSON.stringify(log.beforeValue, null, 2)}
                                  </pre>
                                </div>
                              )}
                              {log.afterValue !== undefined && (
                                <div>
                                  <div className="text-slate-400 font-medium mb-1">After</div>
                                  <pre className="p-3 rounded-lg bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.06] overflow-x-auto text-slate-600 dark:text-slate-300 font-mono">
                                    {JSON.stringify(log.afterValue, null, 2)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
