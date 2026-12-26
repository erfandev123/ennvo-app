import React, { useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  Save,
  ArrowUp,
  ArrowDown,
  Plus,
  X,
  Search,
  Sparkles,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import {
  DEFAULT_RANKING_CONFIG,
  type RankingAlgorithmConfig,
} from '../../../src/services/appConfigService';
import {
  EMPTY_REEL_ALGO_STATE,
  scoreReelForUserBreakdown,
} from '../../../src/utils/reelAlgorithm';
import {
  deleteAdminSearchTrend,
  fetchAdminSearchTrends,
  fetchOcrCoverageStats,
  formatAdminError,
  runBatchContentOcrIndex,
  saveRankingConfig,
  subscribePostsForSimulator,
  subscribeRankingConfig,
} from '../services/adminService';
import { useAdminFeedback } from '../components/AdminFeedback';
import { Language } from '../i18n';

const PRESETS: Record<
  Exclude<RankingAlgorithmConfig['presetName'], 'custom'>,
  { label: string; labelBn: string; desc: string; patch: Partial<RankingAlgorithmConfig> }
> = {
  balanced: {
    label: 'Balanced',
    labelBn: 'ব্যালেন্সড',
    desc: 'Healthy mix of freshness, engagement, and creator affinity.',
    patch: {
      recencyWeight: 40,
      likesWeight: 1.4,
      commentsWeight: 2.2,
      sharesWeight: 3.0,
      affinityWeight: 1.5,
      watchedPenalty: 120,
      photoLabMixSmallPool: 2,
      photoLabMixLargePool: 4,
      maxPhotoLabClips: 8,
    },
  },
  viral: {
    label: 'Viral Discovery',
    labelBn: 'ভাইরাল ডিসকভারি',
    desc: 'Pushes high-comment and high-share posts to the top faster.',
    patch: {
      recencyWeight: 26,
      likesWeight: 2.4,
      commentsWeight: 4.5,
      sharesWeight: 6.0,
      affinityWeight: 1.2,
      watchedPenalty: 135,
      photoLabMixSmallPool: 3,
      photoLabMixLargePool: 5,
      maxPhotoLabClips: 6,
    },
  },
  fresh: {
    label: 'Fresh First',
    labelBn: 'নতুন আগে',
    desc: 'Strict chronological feel favoring newest uploads immediately.',
    patch: {
      recencyWeight: 85,
      likesWeight: 0.7,
      commentsWeight: 1.1,
      sharesWeight: 1.4,
      affinityWeight: 0.8,
      watchedPenalty: 160,
      photoLabMixSmallPool: 4,
      photoLabMixLargePool: 8,
      maxPhotoLabClips: 4,
    },
  },
  creator: {
    label: 'Creator First',
    labelBn: 'ক্রিয়েটর ফোকাস',
    desc: 'Rewards accounts users finish watching, like, and save often.',
    patch: {
      recencyWeight: 34,
      likesWeight: 1.6,
      commentsWeight: 2.8,
      sharesWeight: 3.2,
      affinityWeight: 4.2,
      watchedPenalty: 110,
      photoLabMixSmallPool: 3,
      photoLabMixLargePool: 6,
      maxPhotoLabClips: 5,
    },
  },
};

export const AlgorithmPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify } = useAdminFeedback();
  const [config, setConfig] = useState<RankingAlgorithmConfig>(DEFAULT_RANKING_CONFIG);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [simPosts, setSimPosts] = useState<any[]>([]);
  const [simFilter, setSimFilter] = useState<'all' | 'reel' | 'post'>('all');
  const [boostInput, setBoostInput] = useState('');
  const [downrankInput, setDownrankInput] = useState('');
  const [trends, setTrends] = useState<Array<{ term: string; count: number; lastSearchedAt?: number }>>([]);
  const [ocrStats, setOcrStats] = useState({
    posts: { total: 0, indexed: 0 },
    photoLab: { total: 0, indexed: 0 },
    songLab: { total: 0, indexed: 0 },
  });
  const [indexing, setIndexing] = useState<string | null>(null);

  useEffect(() => {
    const unsubCfg = subscribeRankingConfig(
      (cfg) => {
        setConfig(cfg);
        setSavedSnapshot(JSON.stringify(cfg));
      },
      (err) => setLiveError(formatAdminError(err))
    );
    const unsubPosts = subscribePostsForSimulator(
      40,
      (rows) => setSimPosts(rows),
      (err) => setLiveError(formatAdminError(err))
    );
    loadDiscoveryStats();
    return () => {
      unsubCfg();
      unsubPosts();
    };
  }, []);

  const loadDiscoveryStats = async () => {
    try {
      const [trendRes, ocr] = await Promise.all([
        fetchAdminSearchTrends().catch(() => null),
        fetchOcrCoverageStats(),
      ]);
      if (trendRes && Array.isArray(trendRes.trends)) {
        setTrends(trendRes.trends.slice(0, 14));
      }
      setOcrStats(ocr);
    } catch {}
  };

  const isDirty = savedSnapshot !== '' && JSON.stringify(config) !== savedSnapshot;

  const updateWeight = <K extends keyof RankingAlgorithmConfig>(key: K, value: RankingAlgorithmConfig[K]) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'custom',
      [key]: value,
    }));
  };

  const applyPreset = (name: Exclude<RankingAlgorithmConfig['presetName'], 'custom'>) => {
    setConfig((prev) => ({
      ...prev,
      presetName: name,
      ...PRESETS[name].patch,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveRankingConfig(config, `Algorithm updated (${config.presetName})`);
      setSavedSnapshot(JSON.stringify(config));
      notify(
        lang === 'bn'
          ? 'অ্যালগরিদম রিয়েল-টাইমে সব অ্যাপে আপডেট হয়েছে।'
          : 'Algorithm weights saved and synced live to Ennvo.',
        'success'
      );
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleBoost = (id: string) => {
    if (!id.trim()) return;
    setConfig((prev) => {
      const has = prev.boostList.includes(id);
      return {
        ...prev,
        boostList: has ? prev.boostList.filter((x) => x !== id) : [...prev.boostList, id],
        downrankList: prev.downrankList.filter((x) => x !== id),
      };
    });
  };

  const toggleDownrank = (id: string) => {
    if (!id.trim()) return;
    setConfig((prev) => {
      const has = prev.downrankList.includes(id);
      return {
        ...prev,
        downrankList: has ? prev.downrankList.filter((x) => x !== id) : [...prev.downrankList, id],
        boostList: prev.boostList.filter((x) => x !== id),
      };
    });
  };

  const handleIndexCollection = async (col: 'posts' | 'photo_lab_items' | 'song_lab_tracks') => {
    setIndexing(col);
    try {
      const res = await runBatchContentOcrIndex(col);
      notify(`Indexed ${res.indexed} of ${res.total} items in ${col}.`, 'success');
      await loadDiscoveryStats();
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setIndexing(null);
    }
  };

  const handleDeleteTrend = async (term?: string) => {
    try {
      await deleteAdminSearchTrend(term);
      await loadDiscoveryStats();
      notify(term ? `Removed "${term}"` : 'Cleared search trends', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  // Real-time ranked simulator recomputes on every slider drag
  const simulated = useMemo(() => {
    const now = Date.now();
    return simPosts
      .filter((p) => {
        if (p.status === 'hidden') return false;
        if (simFilter === 'reel') return p.type === 'reel';
        if (simFilter === 'post') return p.type !== 'reel';
        return true;
      })
      .map((p) => ({
        post: p,
        score: scoreReelForUserBreakdown(p, EMPTY_REEL_ALGO_STATE, now, config),
      }))
      .sort((a, b) => b.score.total - a.score.total)
      .slice(0, 12);
  }, [simPosts, simFilter, config]);

  const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {lang === 'bn' ? 'অ্যালগরিদম ও র‍্যাংকিং কন্ট্রোল' : 'Algorithm & Ranking'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'bn'
              ? 'ফিড, রিলস ও সার্চ র‍্যাংকিং ওয়েট সরাসরি নিয়ন্ত্রণ করুন এবং লাইভ রেজাল্ট দেখুন।'
              : 'Tune live Feed, Reels, and Discovery scoring weights with an instant Firestore simulator.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setConfig(DEFAULT_RANKING_CONFIG)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0f1218] border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isDirty
                ? 'bg-sky-600 hover:bg-sky-700 text-white'
                : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Publishing...' : isDirty ? 'Publish Live Changes' : 'Save Config'}</span>
          </button>
        </div>
      </div>

      {liveError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
          {liveError}
        </div>
      )}

      {/* 1-Click Presets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(Object.keys(PRESETS) as Array<Exclude<RankingAlgorithmConfig['presetName'], 'custom'>>).map(
          (key) => {
            const p = PRESETS[key];
            const active = config.presetName === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-50/80 dark:bg-sky-500/10 border-sky-500/60 dark:border-sky-400/50'
                    : 'bg-white dark:bg-[#0f1218] border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lang === 'bn' ? p.labelBn : p.label}
                  </span>
                  {active && (
                    <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">Active</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {p.desc}
                </p>
              </button>
            );
          }
        )}
      </div>

      {/* Main Split: Sliders + Live Ranking Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Scoring Sliders */}
        <div className="xl:col-span-5 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {lang === 'bn' ? 'র‍্যাংকিং সিগন্যাল ওয়েট' : 'Ranking Signal Weights'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Drag sliders to preview live reordering on the right.
            </p>
          </div>

          <div className="space-y-4">
            {[
              {
                key: 'recencyWeight' as const,
                label: 'Freshness / Recency Boost',
                min: 0,
                max: 100,
                step: 1,
                unit: 'pts',
              },
              {
                key: 'likesWeight' as const,
                label: 'Like Engagement Weight',
                min: 0,
                max: 5,
                step: 0.1,
                unit: 'x',
              },
              {
                key: 'commentsWeight' as const,
                label: 'Comment Discussion Weight',
                min: 0,
                max: 8,
                step: 0.1,
                unit: 'x',
              },
              {
                key: 'sharesWeight' as const,
                label: 'Share / Virality Weight',
                min: 0,
                max: 10,
                step: 0.1,
                unit: 'x',
              },
              {
                key: 'affinityWeight' as const,
                label: 'Creator Watch-History Affinity',
                min: 0,
                max: 6,
                step: 0.1,
                unit: 'x',
              },
              {
                key: 'watchedPenalty' as const,
                label: 'Already-Watched Suppression',
                min: 0,
                max: 200,
                step: 5,
                unit: 'pts',
              },
            ].map((s) => (
              <div key={s.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{s.label}</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {config[s.key]}
                    {s.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={config[s.key]}
                  onChange={(e) => updateWeight(s.key, Number(e.target.value))}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.07] space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Photo Lab Discovery Mix (Reels)
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Small pool</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.photoLabMixSmallPool}
                  onChange={(e) => updateWeight('photoLabMixSmallPool', Number(e.target.value) || 2)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Large pool</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={config.photoLabMixLargePool}
                  onChange={(e) => updateWeight('photoLabMixLargePool', Number(e.target.value) || 4)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Max clips</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={config.maxPhotoLabClips}
                  onChange={(e) => updateWeight('maxPhotoLabClips', Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white tabular-nums"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Real-Time Score Simulator */}
        <div className="xl:col-span-7 bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'লাইভ ফিড র‍্যাংকিং সিমুলেটর' : 'Live Feed Ranking Simulator'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {simPosts.length} live Firestore items · Updates instantly as weights change
              </p>
            </div>

            <div className="flex items-center bg-slate-100 dark:bg-white/[0.06] p-0.5 rounded-lg text-xs font-medium">
              {(['all', 'reel', 'post'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSimFilter(tab)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer transition-colors ${
                    simFilter === tab
                      ? 'bg-white dark:bg-[#1a202c] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab === 'all' ? 'All' : `${tab}s`}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/70 dark:border-white/[0.07] text-slate-400 font-medium">
                <tr>
                  <th className="py-2.5 px-4 w-10">#</th>
                  <th className="py-2.5 px-3">Content</th>
                  <th className="py-2.5 px-3 text-right">Recency</th>
                  <th className="py-2.5 px-3 text-right">Engage</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {simulated.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No live posts or reels available yet.
                    </td>
                  </tr>
                ) : (
                  simulated.map(({ post, score }, idx) => {
                    const isBoosted = config.boostList.includes(post.id);
                    const isDownranked = config.downrankList.includes(post.id);
                    return (
                      <tr key={post.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.025] transition-colors">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <div className="font-medium text-slate-900 dark:text-white truncate">
                            {post.text || post.title || (post.type === 'reel' ? 'Untitled reel' : 'Untitled post')}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                            {post.authorName || 'User'} · {post.type || 'post'} · {post.likesCount || 0} likes · {post.commentsCount || 0} comments
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {score.recency.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {score.engagement.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {score.total.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleBoost(post.id)}
                              title="Boost in algorithm"
                              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                                isBoosted
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-200 dark:border-white/10 text-slate-500 hover:text-emerald-600 hover:border-emerald-300'
                              }`}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleDownrank(post.id)}
                              title="Downrank / quiet throttle"
                              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                                isDownranked
                                  ? 'bg-rose-600 border-rose-600 text-white'
                                  : 'border-slate-200 dark:border-white/10 text-slate-500 hover:text-rose-600 hover:border-rose-300'
                              }`}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Row: Boost/Downrank IDs + Search Algorithm & OCR Index Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Boost & Downrank Lists */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Boost List (+45 pts)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Post IDs or Creator UIDs prioritized in feeds.</p>
            <div className="flex gap-2 mt-2.5">
              <input
                type="text"
                value={boostInput}
                onChange={(e) => setBoostInput(e.target.value)}
                placeholder="Post ID or UID"
                className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (boostInput.trim()) {
                    toggleBoost(boostInput.trim());
                    setBoostInput('');
                  }
                }}
                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-2.5 space-y-1 max-h-28 overflow-y-auto">
              {config.boostList.length === 0 ? (
                <p className="text-xs text-slate-400">No boosted IDs.</p>
              ) : (
                config.boostList.map((id) => (
                  <div key={id} className="flex items-center justify-between text-xs py-1 px-2 rounded-md bg-slate-50 dark:bg-white/[0.04]">
                    <span className="font-mono truncate text-slate-700 dark:text-slate-200">{id}</span>
                    <button type="button" onClick={() => toggleBoost(id)} className="text-slate-400 hover:text-rose-500 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Downrank List (-55 pts)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Quietly lowers reach without deleting content.</p>
            <div className="flex gap-2 mt-2.5">
              <input
                type="text"
                value={downrankInput}
                onChange={(e) => setDownrankInput(e.target.value)}
                placeholder="Post ID or UID"
                className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (downrankInput.trim()) {
                    toggleDownrank(downrankInput.trim());
                    setDownrankInput('');
                  }
                }}
                className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-2.5 space-y-1 max-h-28 overflow-y-auto">
              {config.downrankList.length === 0 ? (
                <p className="text-xs text-slate-400">No downranked IDs.</p>
              ) : (
                config.downrankList.map((id) => (
                  <div key={id} className="flex items-center justify-between text-xs py-1 px-2 rounded-md bg-slate-50 dark:bg-white/[0.04]">
                    <span className="font-mono truncate text-slate-700 dark:text-slate-200">{id}</span>
                    <button type="button" onClick={() => toggleDownrank(id)} className="text-slate-400 hover:text-rose-500 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* OCR & Search Index Coverage */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">OCR & Search Index Health</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Keyword & vision indexing coverage.</p>
            </div>
            <button
              type="button"
              onClick={loadDiscoveryStats}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              title="Refresh coverage"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {[
              { col: 'posts' as const, label: 'Posts & Reels', stat: ocrStats.posts },
              { col: 'photo_lab_items' as const, label: 'Photo Lab Uploads', stat: ocrStats.photoLab },
              { col: 'song_lab_tracks' as const, label: 'Song Lab Uploads', stat: ocrStats.songLab },
            ].map((row) => {
              const p = pct(row.stat.indexed, row.stat.total);
              return (
                <div key={row.col} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{row.label}</span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {row.stat.indexed}/{row.stat.total} ({p}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden">
                    <div className="h-full bg-sky-600 rounded-full" style={{ width: `${p}%` }} />
                  </div>
                  <button
                    type="button"
                    disabled={indexing === row.col}
                    onClick={() => handleIndexCollection(row.col)}
                    className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{indexing === row.col ? 'Indexing...' : 'Run OCR Indexer'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Search Trends */}
        <div className="bg-white dark:bg-[#0f1218] border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Search className="w-4 h-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Trending Searches</h3>
            </div>
            {trends.length > 0 && (
              <button
                type="button"
                onClick={() => handleDeleteTrend()}
                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-60 overflow-y-auto">
            {trends.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No tracked search queries yet.</p>
            ) : (
              trends.map((t) => (
                <div key={t.term} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{t.term}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">{t.count}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTrend(t.term)}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label={`Remove ${t.term}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
