import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  Activity,
  MessageSquare,
  Video,
  Flag,
  HardDrive,
  RefreshCw,
  Globe,
  Smartphone,
  MousePointerClick,
  LogIn,
  Bell,
  Sliders,
  Eye,
  Cpu,
  ArrowUpRight,
  Pause,
  Play,
  Images,
  Award,
} from 'lucide-react';
import {
  subscribeLiveStats,
  subscribeRankingConfig,
  fetchTelemetrySummary,
  fetchDashboardExtraFeeds,
  formatAdminError,
  type DashboardExtraFeeds,
} from '../services/adminService';
import type { LiveStats } from '../types';
import type { TelemetrySummary } from '../../../src/utils/adminTelemetry';
import { DEFAULT_RANKING_CONFIG, type RankingAlgorithmConfig } from '../../../src/services/appConfigService';
import { Language, i18n } from '../i18n';
import { formatFileSize } from '../../../src/utils';
import { VerifiedBadge } from '../../../src/components/VerifiedBadge';
import type { AdminPageTab } from '../components/AdminLayout';

const MiniSparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  const safeVals = values.length >= 2 ? values : [0, 0, ...values];
  const max = Math.max(1, ...safeVals);
  const w = 88;
  const h = 28;
  const step = w / Math.max(1, safeVals.length - 1);
  const points = safeVals.map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  const area = `0,${h} ${points} ${w},${h}`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0" aria-hidden="true">
      <polygon points={area} fill={color} fillOpacity="0.1" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const DashboardPage: React.FC<{
  lang: Language;
  onNavigate?: (tab: AdminPageTab) => void;
}> = ({ lang, onNavigate }) => {
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySummary | null>(null);
  const [ranking, setRanking] = useState<RankingAlgorithmConfig>(DEFAULT_RANKING_CONFIG);
  const [loading, setLoading] = useState(true);
  const [liveError, setLiveError] = useState('');
  const [range, setRange] = useState<'hourly' | 'daily' | '14d'>('daily');
  const [intervalSec, setIntervalSec] = useState<3 | 5 | 10>(5);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [extraFeeds, setExtraFeeds] = useState<DashboardExtraFeeds>({
    recentUsers: [],
    pendingReports: [],
    pendingPayments: 0,
    recentLogs: [],
  });
  const t = i18n[lang];

  const loadTelemetry = useCallback(async () => {
    const [tm, extra] = await Promise.all([
      fetchTelemetrySummary(),
      fetchDashboardExtraFeeds().catch(() => null),
    ]);
    if (tm) {
      setTelemetry(tm);
      setLastSyncedAt(Date.now());
    }
    if (extra) {
      setExtraFeeds(extra);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadTelemetry();
    const unsubStats = subscribeLiveStats(
      (nextStats) => {
        setStats(nextStats);
        setLiveError('');
        setLoading(false);
        setLastSyncedAt(Date.now());
      },
      (err) => {
        setLiveError(formatAdminError(err));
        setLoading(false);
      }
    );
    const unsubRank = subscribeRankingConfig(
      (cfg) => setRanking(cfg),
      () => {}
    );
    return () => {
      unsubStats();
      unsubRank();
    };
  }, [loadTelemetry]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      fetchTelemetrySummary().then((tm) => {
        if (tm) {
          setTelemetry(tm);
          setLastSyncedAt(Date.now());
        }
      });
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, intervalSec]);

  const totalPlatformOpens = Math.max(
    1,
    (telemetry?.platforms.web_desktop || 0) +
      (telemetry?.platforms.web_mobile || 0) +
      (telemetry?.platforms.android_app || 0)
  );

  const chartPoints = useMemo(() => {
    if (range === 'hourly') {
      return (telemetry?.hourly || []).map((h) => ({
        label: h.hour,
        primary: h.opens + h.logins,
        secondary: h.clicks + h.views,
      }));
    }
    if (range === '14d') {
      return (telemetry?.daily || []).map((d) => ({
        label: d.date.slice(5),
        primary: d.webOpens + d.androidOpens + d.logins,
        secondary: d.clicks + d.views,
      }));
    }
    return (telemetry?.daily || []).slice(-7).map((d) => ({
      label: d.date.slice(5),
      primary: d.webOpens + d.androidOpens + d.logins,
      secondary: d.clicks + d.views,
    }));
  }, [range, telemetry]);

  const maxPrimary = Math.max(1, ...chartPoints.map((p) => p.primary));
  const maxSecondary = Math.max(1, ...chartPoints.map((p) => p.secondary));
  const maxCombined = Math.max(1, maxPrimary, maxSecondary);

  const dailyRows = (telemetry?.daily || []).slice(-7);
  const webSpark = dailyRows.map((d) => d.webOpens);
  const loginSpark = dailyRows.map((d) => d.logins);
  const androidSpark = dailyRows.map((d) => d.androidOpens);
  const clickSpark = dailyRows.map((d) => d.clicks);

  const activePoint = hoverIdx !== null && chartPoints[hoverIdx] ? chartPoints[hoverIdx] : null;

  // Build crisp SVG area chart paths
  const svgW = 640;
  const svgH = 200;
  const padX = 20;
  const padTop = 18;
  const padBottom = 26;
  const innerW = svgW - padX * 2;
  const innerH = svgH - padTop - padBottom;

  const toX = (i: number) =>
    chartPoints.length <= 1 ? svgW / 2 : padX + (i / (chartPoints.length - 1)) * innerW;
  const toY = (v: number) => padTop + innerH - (v / maxCombined) * innerH;

  const primaryLine = chartPoints.map((p, i) => `${toX(i).toFixed(1)},${toY(p.primary).toFixed(1)}`).join(' ');
  const primaryArea =
    chartPoints.length > 0
      ? `${padX},${padTop + innerH} ${primaryLine} ${toX(chartPoints.length - 1).toFixed(1)},${padTop + innerH}`
      : '';
  const secondaryLine = chartPoints.map((p, i) => `${toX(i).toFixed(1)},${toY(p.secondary).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-6">
      {/* Calm Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
            {t.dashboard}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Live Ennvo Web, Android APK &amp; Firestore activity
            {lastSyncedAt ? ` · Updated ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-0.5">
            {([3, 5, 10] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  setIntervalSec(sec);
                  setAutoRefresh(true);
                }}
                className={`px-2 py-1 text-[11px] font-medium rounded-md tabular-nums cursor-pointer transition-colors ${
                  autoRefresh && intervalSec === sec
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {sec}s
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              title={autoRefresh ? 'Pause auto-sync' : 'Resume auto-sync'}
              className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              {autoRefresh ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          </div>

          <button
            type="button"
            onClick={loadTelemetry}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            title="Sync now"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {liveError && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-4 py-3 text-xs text-rose-700 dark:text-rose-200 font-medium">
          {liveError}
        </div>
      )}

      {/* Primary KPI Row with Real SVG Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t.webOpens,
            value: telemetry?.totals.webOpens ?? 0,
            meta: `${telemetry?.today.webOpens ?? 0} today · ${telemetry?.today.uniqueWebDevices ?? 0} devices`,
            icon: Globe,
            color: '#0284c7',
            spark: webSpark,
          },
          {
            label: t.totalLogins,
            value: telemetry?.totals.logins ?? 0,
            meta: `${telemetry?.today.logins ?? 0} today · ${telemetry?.today.signups ?? 0} signups`,
            icon: LogIn,
            color: '#059669',
            spark: loginSpark,
          },
          {
            label: t.androidOpens,
            value: telemetry?.totals.androidOpens ?? 0,
            meta: `${telemetry?.today.androidOpens ?? 0} today · ${telemetry?.today.uniqueAndroidDevices ?? 0} APK`,
            icon: Smartphone,
            color: '#4f46e5',
            spark: androidSpark,
          },
          {
            label: t.totalClicks,
            value: telemetry?.totals.clicks ?? 0,
            meta: `${telemetry?.today.clicks ?? 0} clicks · ${telemetry?.today.pageViews ?? 0} views`,
            icon: MousePointerClick,
            color: '#d97706',
            spark: clickSpark,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>{card.label}</span>
                <Icon className="w-5 h-5 opacity-70" />
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="text-3xl leading-none font-bold text-slate-900 dark:text-white tracking-tight tabular-nums">
                  {card.value.toLocaleString()}
                </div>
                <MiniSparkline values={card.spark} color={card.color} />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {card.meta}
              </div>
            </div>
          );
        })}
      </div>

      {/* Secondary Real-Time Firestore Strip */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-white/[0.06]">
        {[
          { label: t.totalUsers, val: stats?.totalUsers ?? '—', sub: `+${stats?.newToday ?? 0} new`, icon: Users, tab: 'users' as AdminPageTab },
          { label: t.activeNow, val: stats?.activeNow ?? '—', sub: `DAU ${stats?.dau ?? 0} · WAU ${stats?.wau ?? 0}`, icon: Activity, tab: 'users' as AdminPageTab },
          { label: t.postsToday, val: stats?.postsToday ?? '—', sub: `Reels ${stats?.reelsToday ?? 0} · Stories ${stats?.storiesCount ?? 0}`, icon: Video, tab: 'content' as AdminPageTab },
          { label: t.messagesToday, val: stats?.messagesToday ?? '—', sub: `Calls ${stats?.callsToday ?? 0}`, icon: MessageSquare, tab: 'legal' as AdminPageTab },
          { label: t.openReports, val: stats?.openReports ?? 0, sub: `Payments ${extraFeeds.pendingPayments} pending`, icon: Flag, tab: 'reports' as AdminPageTab, highlight: (stats?.openReports ?? 0) > 0 },
          { label: t.storageUsed, val: formatFileSize(stats?.storageUsedBytes || 0), sub: `Comments ${stats?.commentsToday ?? 0}`, icon: HardDrive, tab: 'media' as AdminPageTab },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate?.(item.tab)}
              className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.025] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Icon className={`w-4 h-4 ${item.highlight ? 'text-rose-500' : 'opacity-70'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              <div className={`text-xl font-bold mt-1.5 tabular-nums ${item.highlight ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                {item.val}
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums mt-0.5 truncate">
                {item.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Analytics Area + Right Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Interactive SVG Traffic & Interaction Chart */}
        <div className="lg:col-span-2 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Traffic &amp; Interaction Volume
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {activePoint
                  ? `${activePoint.label} — ${activePoint.primary} opens & logins · ${activePoint.secondary} clicks & views`
                  : range === 'hourly'
                  ? 'Hover chart points to inspect hourly totals'
                  : 'Hover chart points to inspect 7-day totals'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-600" /> Opens &amp; Logins
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-400" /> Clicks &amp; Views
                </span>
              </div>
              <div className="inline-flex bg-slate-100 dark:bg-white/[0.05] p-1 rounded-xl text-xs font-medium">
                {([
                  ['hourly', '24h'],
                  ['daily', '7d'],
                  ['14d', '14d'],
                ] as const).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRange(r);
                      setHoverIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                      range === r
                        ? 'bg-white dark:bg-[#1a202c] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {chartPoints.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400">
              Waiting for telemetry data...
            </div>
          ) : (
            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-52 select-none"
                onMouseLeave={() => setHoverIdx(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((tLine) => {
                  const y = padTop + innerH * tLine;
                  const val = Math.round(maxCombined * (1 - tLine));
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
                        <text
                          x={padX - 4}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-400 dark:fill-slate-500 text-[9px] tabular-nums"
                        >
                          {val}
                        </text>
                      )}
                    </g>
                  );
                })}

                <polygon points={primaryArea} fill="#0284c7" fillOpacity="0.1" />
                <polyline
                  points={primaryLine}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <polyline
                  points={secondaryLine}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {hoverIdx !== null && chartPoints[hoverIdx] && (
                  <line
                    x1={toX(hoverIdx)}
                    y1={padTop}
                    x2={toX(hoverIdx)}
                    y2={padTop + innerH}
                    stroke="#0284c7"
                    strokeOpacity="0.35"
                  />
                )}

                {chartPoints.map((pt, i) => {
                  const cx = toX(i);
                  const cy1 = toY(pt.primary);
                  const cy2 = toY(pt.secondary);
                  const isHovered = hoverIdx === i;
                  return (
                    <g key={`${pt.label}-${i}`}>
                      <circle
                        cx={cx}
                        cy={cy1}
                        r={isHovered ? 4.5 : 2.5}
                        fill="#0284c7"
                        className="transition-all"
                      />
                      <circle
                        cx={cx}
                        cy={cy2}
                        r={isHovered ? 4 : 2}
                        fill="#818cf8"
                        className="transition-all"
                      />
                      <text
                        x={cx}
                        y={svgH - 6}
                        textAnchor="middle"
                        className={`text-[10px] tabular-nums ${
                          isHovered ? 'fill-slate-900 dark:fill-white font-semibold' : 'fill-slate-400 dark:fill-slate-500'
                        }`}
                      >
                        {pt.label}
                      </text>
                      <rect
                        x={cx - innerW / Math.max(2, chartPoints.length * 2)}
                        y={padTop}
                        width={innerW / Math.max(1, chartPoints.length)}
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
          )}
        </div>

        {/* Right Rail: Algorithm Snapshot + Platform Split + Quick Actions */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06]">
          {/* Active Algorithm Snapshot */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Algorithm Live</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.('algorithm')}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <span>Tune</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 capitalize">
              Preset: <strong className="text-slate-900 dark:text-white">{ranking.presetName.replace('_', ' ')}</strong>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
              <div>
                <div className="text-slate-400">Recency</div>
                <div className="font-semibold text-slate-900 dark:text-white">{ranking.recencyWeight}</div>
              </div>
              <div>
                <div className="text-slate-400">Shares</div>
                <div className="font-semibold text-slate-900 dark:text-white">{ranking.sharesWeight}×</div>
              </div>
              <div>
                <div className="text-slate-400">Boosted</div>
                <div className="font-semibold text-slate-900 dark:text-white">{ranking.boostList.length}</div>
              </div>
            </div>
          </div>

          {/* Platform Split */}
          <div className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Platform Split</h2>
            <div className="space-y-2.5 text-xs">
              {[
                { label: 'Web Desktop', count: telemetry?.platforms.web_desktop || 0, color: 'bg-sky-600' },
                { label: 'Web Mobile', count: telemetry?.platforms.web_mobile || 0, color: 'bg-emerald-500' },
                { label: 'Android APK', count: telemetry?.platforms.android_app || 0, color: 'bg-indigo-500' },
              ].map((item) => {
                const pct = Math.round((item.count / totalPlatformOpens) * 100);
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>{item.label}</span>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {item.count.toLocaleString()} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
                      <div className={`h-full ${item.color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="p-5 space-y-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Actions
            </h2>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { label: 'Post Notice', icon: Bell, tab: 'push' as AdminPageTab },
                { label: 'Algorithm', icon: Cpu, tab: 'algorithm' as AdminPageTab },
                { label: 'Reports', icon: Flag, tab: 'reports' as AdminPageTab },
                { label: 'Pause Pages', icon: Sliders, tab: 'flags' as AdminPageTab },
                { label: 'Users', icon: Users, tab: 'users' as AdminPageTab },
                { label: 'Labs', icon: Images, tab: 'labs' as AdminPageTab },
              ].map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={() => onNavigate?.(qa.tab)}
                    className="h-10 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Icon className="w-4 h-4 text-slate-400" />
                    <span className="truncate">{qa.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Real-Time Streams */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Micro-Events */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Live Events</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('liveActivity')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-72 overflow-y-auto">
            {!telemetry || telemetry.recentEvents.length === 0 ? (
              <div className="py-10 px-5 text-center text-xs text-slate-400">
                Waiting for user interactions inside Ennvo.
              </div>
            ) : (
              telemetry.recentEvents.slice(0, 10).map((ev) => (
                <div key={ev.id} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {ev.type.replace(/_/g, ' ')} · <span className="text-sky-600 dark:text-sky-400">{ev.target}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      /{ev.page} · {ev.platform.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Top Pages */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span>Top Pages</span>
            </h2>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {telemetry?.today.searches ?? 0} searches today
            </span>
          </div>
          <div className="p-5 space-y-3 text-xs">
            {(telemetry?.topPages || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No page views yet.</div>
            ) : (
              (telemetry?.topPages || []).slice(0, 7).map((p) => {
                const maxP = Math.max(1, telemetry?.topPages?.[0]?.count || 1);
                return (
                  <div key={p.name} className="space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">/{p.name}</span>
                      <span className="text-slate-500 dark:text-slate-400">{p.count.toLocaleString()}</span>
                    </div>
                    <div className="h-1 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-800 dark:bg-sky-500 rounded-full"
                        style={{ width: `${Math.round((p.count / maxP) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Top Creators */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-slate-400" />
              <span>Top Creators</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('users')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Directory
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-72 overflow-y-auto">
            {(stats?.topCreators || []).length === 0 ? (
              <div className="py-10 px-5 text-center text-xs text-slate-400">No creators loaded yet.</div>
            ) : (
              (stats?.topCreators || []).slice(0, 6).map((c) => (
                <div key={c.uid} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <div className="flex items-center gap-2.5 min-w-0">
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
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {c.followersCount.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">{c.postsCount} posts</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Real-Time Operations Row: Recent Registrations, Pending Reports & Recent Admin Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Registrations */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Registrations</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('users')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Users
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {extraFeeds.recentUsers.length === 0 ? (
              <div className="py-8 px-6 text-center text-xs text-slate-400">No recent users loaded yet.</div>
            ) : (
              extraFeeds.recentUsers.map((u) => (
                <div key={u.uid} className="px-6 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={u.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}`}
                      alt=""
                      className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-100 dark:bg-white/10"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{u.name}</div>
                      <div className="text-xs text-slate-400 truncate">@{u.username}</div>
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Pending Reports */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pending Reports</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('reports')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Queue
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {extraFeeds.pendingReports.length === 0 ? (
              <div className="py-8 px-6 text-center text-xs text-slate-400">Queue is clear — no open reports.</div>
            ) : (
              extraFeeds.pendingReports.map((r) => (
                <div key={r.id} className="px-6 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{r.reason}</div>
                    <div className="text-xs text-slate-400 capitalize">{r.targetType}</div>
                  </div>
                  <span className="text-xs text-rose-600 dark:text-rose-400 font-medium shrink-0">Open</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Admin Actions */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Admin Actions</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('auditLogs')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Audit Log
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {extraFeeds.recentLogs.length === 0 ? (
              <div className="py-8 px-6 text-center text-xs text-slate-400">No admin actions recorded yet.</div>
            ) : (
              extraFeeds.recentLogs.map((l) => (
                <div key={l.id} className="px-6 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {l.action.replace(/_/g, ' ')}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {l.adminEmail} {l.targetType ? `· ${l.targetType}` : ''}
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">
                    {l.timestamp ? new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
