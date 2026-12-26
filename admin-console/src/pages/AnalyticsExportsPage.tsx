import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Award,
  Eye,
  MousePointerClick,
  Search,
  Play,
  Pause,
  RefreshCw,
  RotateCcw,
  FileSpreadsheet,
} from 'lucide-react';
import { Language, i18n } from '../i18n';
import {
  fetchLiveStats,
  fetchTelemetrySummary,
  resetTelemetryAction,
} from '../services/adminService';
import type { LiveStats } from '../types';
import type { TelemetrySummary } from '../../../src/utils/adminTelemetry';
import { useAdminFeedback } from '../components/AdminFeedback';
import { VerifiedBadge } from '../../../src/components/VerifiedBadge';

export const AnalyticsExportsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const { notify, askConfirm } = useAdminFeedback();
  const [telemetry, setTelemetry] = useState<TelemetrySummary | null>(null);
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoSync, setAutoSync] = useState(true);
  const [chartView, setChartView] = useState<'hourly' | 'daily'>('hourly');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [tel, live] = await Promise.all([fetchTelemetrySummary(), fetchLiveStats()]);
      setTelemetry(tel);
      setStats(live);
    } catch (e: any) {
      if (!silent) notify(e?.message || 'Failed to load analytics', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!autoSync) return;
    const timer = setInterval(() => loadAll(true), 3000);
    return () => clearInterval(timer);
  }, [autoSync]);

  const exportJson = (name: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ennvo_${name}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${name} JSON`, 'success');
  };

  const exportDailyCsv = () => {
    const rows = telemetry?.daily || [];
    const header = 'date,webOpens,androidOpens,logins,pageViews,clicks\n';
    const body = rows
      .map((r) => `${r.date},${r.webOpens},${r.androidOpens},${r.logins},${r.views},${r.clicks}`)
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ennvo_daily_telemetry_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported 14-day CSV report', 'success');
  };

  const handleResetTelemetry = async () => {
    const res = await askConfirm({
      title: 'Reset Micro-Telemetry Counters?',
      description: 'This zeroes live web opens, Android opens, logins, page views, and click rankings on the server.',
      confirmLabel: 'Reset Telemetry',
      danger: true,
      requireReason: true,
      defaultReason: 'Scheduled telemetry cycle reset',
    });
    if (!res.confirmed) return;
    try {
      await resetTelemetryAction(res.reason || 'Manual telemetry reset');
      notify('Telemetry counters cleared', 'success');
      await loadAll();
    } catch (e: any) {
      notify(e?.message || 'Reset failed', 'error');
    }
  };

  const totals = telemetry?.totals;
  const today = telemetry?.today;

  const totalOpens = (totals?.webOpens ?? 0) + (totals?.androidOpens ?? 0);
  const loginRate = totalOpens > 0 ? (((totals?.logins ?? 0) / totalOpens) * 100).toFixed(1) : '0.0';
  const clicksPerOpen = totalOpens > 0 ? ((totals?.clicks ?? 0) / totalOpens).toFixed(1) : '0.0';
  const searchRate = totalOpens > 0 ? (((totals?.searches ?? 0) / totalOpens) * 100).toFixed(1) : '0.0';

  const points = useMemo(() => {
    if (chartView === 'hourly') {
      return (telemetry?.hourly || []).map((h) => ({
        label: h.hour,
        primary: h.opens + h.views,
        secondary: h.clicks,
        logins: h.logins,
      }));
    }
    return (telemetry?.daily || []).map((d) => ({
      label: d.date.slice(5),
      primary: d.webOpens + d.androidOpens,
      secondary: d.views,
      logins: d.logins,
    }));
  }, [chartView, telemetry]);

  const maxChartVal = Math.max(1, ...points.map((p) => Math.max(p.primary, p.secondary)));
  const activePt = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  const svgW = 680;
  const svgH = 220;
  const padX = 28;
  const padTop = 18;
  const padBottom = 26;
  const innerW = svgW - padX * 2;
  const innerH = svgH - padTop - padBottom;
  const toX = (i: number) => (points.length <= 1 ? svgW / 2 : padX + (i / (points.length - 1)) * innerW);
  const toY = (v: number) => padTop + innerH - (v / maxChartVal) * innerH;
  const pLine = points.map((p, i) => `${toX(i).toFixed(1)},${toY(p.primary).toFixed(1)}`).join(' ');
  const pArea =
    points.length > 0
      ? `${padX},${padTop + innerH} ${pLine} ${toX(points.length - 1).toFixed(1)},${padTop + innerH}`
      : '';
  const sLine = points.map((p, i) => `${toX(i).toFixed(1)},${toY(p.secondary).toFixed(1)}`).join(' ');

  const funnelRows = [
    {
      label: 'Web Opens (Desktop + Mobile)',
      total: totals?.webOpens ?? 0,
      todayCount: today?.webOpens ?? 0,
      sub: `${today?.uniqueWebDevices ?? 0} unique web devices today`,
    },
    {
      label: 'Android App Opens (APK)',
      total: totals?.androidOpens ?? 0,
      todayCount: today?.androidOpens ?? 0,
      sub: `${today?.uniqueAndroidDevices ?? 0} unique Android devices today`,
    },
    {
      label: 'Authenticated Logins',
      total: totals?.logins ?? 0,
      todayCount: today?.logins ?? 0,
      sub: `${totals?.signups ?? 0} total signups recorded`,
    },
    {
      label: 'Tracked Page Views',
      total: totals?.pageViews ?? 0,
      todayCount: today?.pageViews ?? 0,
      sub: `${totals?.searches ?? 0} search queries tracked`,
    },
    {
      label: 'UI Click Interactions',
      total: totals?.clicks ?? 0,
      todayCount: today?.clicks ?? 0,
      sub: `${totals?.mediaPlays ?? 0} media plays · ${totals?.songLabPlays ?? 0} song plays`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
            {t.analytics}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Live funnel conversion, click-level telemetry, and exportable cohort reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`h-8 px-2.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              autoSync
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                : 'bg-white dark:bg-[#0f1218] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08]'
            }`}
          >
            {autoSync ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span className="tabular-nums">{autoSync ? 'Live 3s' : 'Paused'}</span>
          </button>

          <button
            type="button"
            onClick={() => loadAll()}
            disabled={loading}
            className="h-8 px-2.5 rounded-lg text-xs font-medium bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={exportDailyCsv}
            className="h-8 px-3 rounded-lg text-xs font-medium bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportJson('telemetry_full', { telemetry, stats })}
            className="h-8 px-3 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={handleResetTelemetry}
            className="h-8 px-2.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Unified Conversion Strip */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-white/[0.06]">
        {[
          { label: t.webOpens, value: (totals?.webOpens ?? 0).toLocaleString(), sub: `${today?.webOpens ?? 0} today` },
          { label: t.androidOpens, value: (totals?.androidOpens ?? 0).toLocaleString(), sub: `${today?.androidOpens ?? 0} today` },
          { label: t.totalLogins, value: (totals?.logins ?? 0).toLocaleString(), sub: `${totals?.signups ?? 0} signups` },
          { label: 'Login Rate', value: `${loginRate}%`, sub: 'logins / opens' },
          { label: 'Clicks / Open', value: clicksPerOpen, sub: `${(totals?.clicks ?? 0).toLocaleString()} clicks` },
          { label: 'Search Rate', value: `${searchRate}%`, sub: `${(totals?.searches ?? 0).toLocaleString()} searches` },
        ].map((item) => (
          <div key={item.label} className="p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {item.label}
            </div>
            <div className="text-xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
              {item.value}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Interactive Dual-Series Chart + Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Traffic &amp; Interaction Pulse
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {activePt
                  ? `${activePt.label} — ${activePt.primary} primary · ${activePt.secondary} secondary · ${activePt.logins} logins`
                  : chartView === 'hourly'
                  ? 'Last 12 hours (Opens + Views vs Clicks)'
                  : 'Last 14 days (App Opens vs Page Views)'}
              </p>
            </div>
            <div className="inline-flex bg-slate-100 dark:bg-white/[0.05] p-0.5 rounded-lg text-[11px] font-medium">
              {(['hourly', 'daily'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setChartView(v);
                    setHoverIdx(null);
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    chartView === v
                      ? 'bg-white dark:bg-[#1a202c] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {v === 'hourly' ? '12h' : '14d'}
                </button>
              ))}
            </div>
          </div>

          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-56 select-none" onMouseLeave={() => setHoverIdx(null)}>
            {[0, 0.25, 0.5, 0.75, 1].map((tLine) => {
              const y = padTop + innerH * tLine;
              const val = Math.round(maxChartVal * (1 - tLine));
              return (
                <g key={tLine}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={svgW - padX}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200/70 dark:text-white/[0.06]"
                    strokeDasharray="3 3"
                  />
                  {tLine < 1 && (
                    <text x={padX - 5} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] tabular-nums">
                      {val}
                    </text>
                  )}
                </g>
              );
            })}
            <polygon points={pArea} fill="#0284c7" fillOpacity="0.1" />
            <polyline points={pLine} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinejoin="round" />
            <polyline points={sLine} fill="none" stroke="#10b981" strokeWidth="1.75" strokeDasharray="4 3" strokeLinejoin="round" />
            {hoverIdx !== null && points[hoverIdx] && (
              <line x1={toX(hoverIdx)} y1={padTop} x2={toX(hoverIdx)} y2={padTop + innerH} stroke="#0284c7" strokeOpacity="0.3" />
            )}
            {points.map((pt, i) => {
              const cx = toX(i);
              const isH = hoverIdx === i;
              return (
                <g key={`${pt.label}-${i}`}>
                  <circle cx={cx} cy={toY(pt.primary)} r={isH ? 4.5 : 2.5} fill="#0284c7" />
                  <circle cx={cx} cy={toY(pt.secondary)} r={isH ? 4 : 2} fill="#10b981" />
                  <text
                    x={cx}
                    y={svgH - 6}
                    textAnchor="middle"
                    className={`text-[9px] tabular-nums ${isH ? 'fill-slate-900 dark:fill-white font-semibold' : 'fill-slate-400'}`}
                  >
                    {pt.label}
                  </text>
                  <rect
                    x={cx - innerW / Math.max(2, points.length * 2)}
                    y={padTop}
                    width={innerW / Math.max(1, points.length)}
                    height={innerH + padBottom}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Clean Hairline Engagement Funnel */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Engagement Funnel</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {funnelRows.map((row) => (
              <div key={row.label} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-white truncate">{row.label}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{row.sub}</div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {row.total.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                    +{row.todayCount} today
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span>Top Visited Pages</span>
            </h2>
          </div>
          {(telemetry?.topPages || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No page views tracked yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {(telemetry?.topPages || []).map((p) => (
                <div key={p.name} className="px-5 py-2.5 flex items-center justify-between text-xs tabular-nums">
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">/{p.name}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{p.count.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MousePointerClick className="w-3.5 h-3.5 text-slate-400" />
              <span>Most Clicked Actions</span>
            </h2>
            <span className="inline-flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
              <Search className="w-3 h-3" /> {totals?.searches ?? 0}
              <Play className="w-3 h-3 ml-1" /> {totals?.mediaPlays ?? 0}
            </span>
          </div>
          {(telemetry?.topClicks || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No click targets tracked yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-72 overflow-y-auto">
              {(telemetry?.topClicks || []).map((c) => (
                <div key={c.name} className="px-5 py-2.5 flex items-center justify-between text-xs tabular-nums">
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">{c.name}</span>
                  <span className="font-semibold text-sky-600 dark:text-sky-400 shrink-0 ml-2">
                    {c.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-slate-400" />
              <span>Top Creators</span>
            </h2>
            <button
              type="button"
              onClick={() => exportJson('top_creators', stats?.topCreators || [])}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Export
            </button>
          </div>
          {(stats?.topCreators || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No creator records loaded.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {(stats?.topCreators || []).map((c, idx) => (
                <div key={c.uid} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-4 text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <img
                      src={c.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name)}`}
                      alt=""
                      className="w-7 h-7 rounded-full object-cover shrink-0 bg-slate-100 dark:bg-white/10"
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1 truncate">
                        <span className="truncate">{c.name}</span>
                        {c.isVerified && <VerifiedBadge className="w-3.5 h-3.5 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">@{c.username}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {c.followersCount.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">{c.postsCount} posts</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
