import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Pause, Play, RefreshCw, Search, Globe, Smartphone, Monitor } from 'lucide-react';
import { fetchTelemetrySummary } from '../services/adminService';
import type { TelemetrySummary } from '../../../src/utils/adminTelemetry';
import { Language, i18n } from '../i18n';

type EventFilter = 'all' | 'app_open' | 'login' | 'click' | 'page_view' | 'search' | 'media_play' | 'song_play';

export const LiveActivityPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const t = i18n[lang];
  const [telemetry, setTelemetry] = useState<TelemetrySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(true);
  const [pollSec, setPollSec] = useState<2 | 5>(2);
  const [filter, setFilter] = useState<EventFilter>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'web_desktop' | 'web_mobile' | 'android_app'>('all');
  const [queryText, setQueryText] = useState('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [rateHistory, setRateHistory] = useState<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const sync = async (silent = false) => {
    if (!silent) setLoading(true);
    const start = performance.now();
    const tm = await fetchTelemetrySummary();
    const elapsed = Math.round(performance.now() - start);
    if (tm) {
      setTelemetry(tm);
      setLatencyMs(elapsed);
      const recentOneMin = tm.recentEvents.filter((e) => Date.now() - e.ts <= 60_000).length;
      setRateHistory((prev) => [...prev.slice(-15), recentOneMin]);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    sync();
  }, []);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => sync(true), pollSec * 1000);
    return () => clearInterval(timer);
  }, [live, pollSec]);

  const events = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return (telemetry?.recentEvents || []).filter((ev) => {
      if (filter !== 'all' && !String(ev.type || '').includes(filter)) return false;
      if (platformFilter !== 'all' && ev.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        String(ev.type || '').toLowerCase().includes(q) ||
        String(ev.target || '').toLowerCase().includes(q) ||
        String(ev.page || '').toLowerCase().includes(q) ||
        String(ev.id || '').toLowerCase().includes(q)
      );
    });
  }, [telemetry, filter, platformFilter, queryText]);

  const maxRate = Math.max(1, ...rateHistory);
  const sparkPoints = rateHistory
    .map((v, i) => {
      const x = (i / Math.max(1, rateHistory.length - 1)) * 240;
      const y = 38 - (v / maxRate) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold text-slate-900 dark:text-white tracking-tight">
            {t.liveActivity}
          </h1>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Real-time stream of opens, logins, page views, searches, and media interactions
            {latencyMs !== null ? ` · ${latencyMs}ms sync` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-0.5">
            {([2, 5] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setPollSec(s);
                  setLive(true);
                }}
                className={`px-2 py-1 text-[11px] font-medium rounded-md tabular-nums cursor-pointer ${
                  live && pollSec === s
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {s}s
              </button>
            ))}
            <button
              type="button"
              onClick={() => setLive((v) => !v)}
              className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              title={live ? 'Pause stream' : 'Resume stream'}
            >
              {live ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => sync()}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Top Metrics + Event Velocity Sparkline */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-white/[0.06]">
        <div className="p-4 flex items-center justify-between gap-4 md:col-span-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Events / Minute (Live Velocity)</span>
            </div>
            <div className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
              {rateHistory[rateHistory.length - 1] ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {events.length} matching events in active buffer
            </div>
          </div>
          <svg width="240" height="42" viewBox="0 0 240 42" className="hidden sm:block shrink-0" aria-hidden="true">
            <polyline points={sparkPoints} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Today Opens</div>
          <div className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {((telemetry?.today.webOpens || 0) + (telemetry?.today.androidOpens || 0)).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            Web {telemetry?.today.webOpens || 0} · APK {telemetry?.today.androidOpens || 0}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Today Interactions</div>
          <div className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {((telemetry?.today.clicks || 0) + (telemetry?.today.pageViews || 0)).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            Clicks {telemetry?.today.clicks || 0} · Searches {telemetry?.today.searches || 0}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] p-1 rounded-lg">
          {([
            ['all', 'All'],
            ['app_open', 'Opens'],
            ['login', 'Logins'],
            ['click', 'Clicks'],
            ['page_view', 'Views'],
            ['search', 'Searches'],
            ['media_play', 'Media'],
          ] as Array<[EventFilter, string]>).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                filter === val
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as any)}
            className="h-9 px-3 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-lg text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Platforms</option>
            <option value="web_desktop">Web Desktop</option>
            <option value="web_mobile">Web Mobile</option>
            <option value="android_app">Android APK</option>
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Filter page, target, or event ID..."
              className="w-full h-9 pl-9 pr-3 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-sky-500"
            />
          </div>
        </div>
      </div>

      {/* Live Event Table */}
      <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 font-medium text-[11px]">
              <tr>
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-3">Event</th>
                <th className="py-2.5 px-3">Target</th>
                <th className="py-2.5 px-3">Page</th>
                <th className="py-2.5 px-3">Platform</th>
                <th className="py-2.5 px-4 text-right">Event ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {loading && events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Connecting to live telemetry stream...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No matching live events yet. Open or interact with Ennvo to populate.
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const isOpen = expandedId === ev.id;
                  const PlatIcon =
                    ev.platform === 'android_app' ? Smartphone : ev.platform === 'web_mobile' ? Globe : Monitor;
                  return (
                    <React.Fragment key={ev.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : ev.id)}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap tabular-nums">
                          {new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-sky-700 dark:text-sky-400 whitespace-nowrap">
                          {ev.type}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                          {ev.target || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          /{ev.page || 'home'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <PlatIcon className="w-3.5 h-3.5 opacity-70" />
                            <span>{String(ev.platform || '').replace(/_/g, ' ')}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {ev.id ? ev.id.slice(-6) : '—'}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/60 dark:bg-black/25">
                          <td colSpan={6} className="px-4 py-3">
                            <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-300 overflow-x-auto">
                              {JSON.stringify(ev, null, 2)}
                            </pre>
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
