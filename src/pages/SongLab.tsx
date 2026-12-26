import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  Disc3,
  Film,
  Headphones,
  Heart,
  ListMusic,
  Maximize2,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Send,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store';
import { useSongPlayerStore } from '../stores/songPlayerStore';
import { SongLabSkeleton } from '../components/Skeletons';
import { LabUploadModal } from '../components/LabUploadModal';
import { fetchCommunitySongLabTracks } from '../services/labService';
import { subscribeAppConfig, type SongLabHomeConfig } from '../services/appConfigService';
import { matchesSearchIndexItem } from '../utils/searchIndex';
import { trackSearchQueryTerm } from '../services/searchIndexService';
import {
  SONG_LAB_CATEGORIES,
  SYNTH_LOOP_PRESETS,
  clampBpm,
  formatTrackDuration,
  getStepIntervalMs,
  getTopSongAffinityTerms,
  recordSongAffinityTerms,
  type SongLabCategory,
  type SongLabTrack,
} from '../utils/songLab';
import {
  loadSongListCache,
  mergeUploadFirstSongs,
  saveSongListCache,
} from '../utils/songOfflineCache';
import { recordUnifiedAffinity } from '../utils/mediaAffinity';

const QUICK_SEARCH_CHIPS = ['Tahsan', 'Arijit Singh', 'Anuv Jain', 'Minar', 'Pritom Hasan', 'Coke Studio'];

export default function SongLab() {
  const { appTheme, backPage, pushPage, currentUser, setSelectedCreateSong, setSelectedCreateMode, setShowReelCamera } =
    useAppStore(
      useShallow((s: any) => ({
        appTheme: s.appTheme,
        backPage: s.backPage,
        pushPage: s.pushPage,
        currentUser: s.currentUser,
        setSelectedCreateSong: s.setSelectedCreateSong,
        setSelectedCreateMode: s.setSelectedCreateMode,
        setShowReelCamera: s.setShowReelCamera,
      }))
    );

  const {
    activeTrack,
    isPlaying,
    currentTime,
    duration,
    isMuted,
    shuffleOn,
    repeatOn,
    bgPlayEnabled,
    isFullScreen,
    audioError,
    savedTracks,
    likedIds,
    commentsById,
    setQueue,
    primeTrack,
    playTrack,
    playRelative,
    seek,
    toggleMute,
    toggleShuffle,
    toggleRepeat,
    setBgPlayEnabled,
    setFullScreen,
    toggleSave,
    toggleLike,
    addComment,
  } = useSongPlayerStore(
    useShallow((s) => ({
      activeTrack: s.activeTrack,
      isPlaying: s.isPlaying,
      currentTime: s.currentTime,
      duration: s.duration,
      isMuted: s.isMuted,
      shuffleOn: s.shuffleOn,
      repeatOn: s.repeatOn,
      bgPlayEnabled: s.bgPlayEnabled,
      isFullScreen: s.isFullScreen,
      audioError: s.audioError,
      savedTracks: s.savedTracks,
      likedIds: s.likedIds,
      commentsById: s.commentsById,
      setQueue: s.setQueue,
      primeTrack: s.primeTrack,
      playTrack: s.playTrack,
      playRelative: s.playRelative,
      seek: s.seek,
      toggleMute: s.toggleMute,
      toggleShuffle: s.toggleShuffle,
      toggleRepeat: s.toggleRepeat,
      setBgPlayEnabled: s.setBgPlayEnabled,
      setFullScreen: s.setFullScreen,
      toggleSave: s.toggleSave,
      toggleLike: s.toggleLike,
      addComment: s.addComment,
    }))
  );

  const [category, setCategory] = useState<SongLabCategory>('all');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ text: string; subtitle?: string; image?: string }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [tracks, setTracks] = useState<SongLabTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [localTracks, setLocalTracks] = useState<SongLabTrack[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadVideoMode, setUploadVideoMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [fsPanel, setFsPanel] = useState<'queue' | 'comments'>('queue');
  const [mobileFsDrawer, setMobileFsDrawer] = useState<'none' | 'queue' | 'comments'>('none');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const fetchGenRef = useRef(0);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  // Beat pad state
  const [presetId, setPresetId] = useState(SYNTH_LOOP_PRESETS[0].id);
  const [bpm, setBpm] = useState(SYNTH_LOOP_PRESETS[0].bpm);
  const [kick, setKick] = useState<boolean[]>([...SYNTH_LOOP_PRESETS[0].kick]);
  const [snare, setSnare] = useState<boolean[]>([...SYNTH_LOOP_PRESETS[0].snare]);
  const [hat, setHat] = useState<boolean[]>([...SYNTH_LOOP_PRESETS[0].hat]);
  const [beatPlaying, setBeatPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const kickRef = useRef(kick);
  const snareRef = useRef(snare);
  const hatRef = useRef(hat);
  const presetRef = useRef(SYNTH_LOOP_PRESETS[0]);

  kickRef.current = kick;
  snareRef.current = snare;
  hatRef.current = hat;
  presetRef.current = SYNTH_LOOP_PRESETS.find((p) => p.id === presetId) || SYNTH_LOOP_PRESETS[0];

  const savedIds = useMemo(() => new Set(savedTracks.map((t) => t.id)), [savedTracks]);
  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const [adminSongConfig, setAdminSongConfig] = useState<SongLabHomeConfig>({
    featuredSongIds: [],
    featuredTracks: [],
    heroLabel: 'Admin Pick',
  });

  // Load community-uploaded Song Lab tracks + subscribe live to Admin Home Picks
  useEffect(() => {
    let cancelled = false;
    fetchCommunitySongLabTracks()
      .then((uploaded) => {
        if (cancelled || !uploaded.length) return;
        setLocalTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          return [...uploaded, ...prev.filter((t) => !seen.has(t.id))];
        });
      })
      .catch(() => {});

    const unsubCfg = subscribeAppConfig((cfg) => {
      if (!cancelled && cfg?.songLabConfig) {
        setAdminSongConfig(cfg.songLabConfig);
      }
    });
    return () => {
      cancelled = true;
      unsubCfg();
    };
  }, []);

  // Debounced live autocomplete suggestions
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      fetch(`/api/song-lab/suggest?q=${encodeURIComponent(trimmed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.suggestions)) setSuggestions(d.suggestions);
        })
        .catch(() => {});
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Load live full-length songs with pagination, affinity ranking, & zero demo fallback
  const fetchLiveSongs = useCallback(
    async (pageToLoad: number, reset: boolean) => {
      if (category === 'saved' || category === 'studio') return;
      if (!reset && (loadingMoreRef.current || !hasMoreRef.current)) return;

      const reqGen = reset ? ++fetchGenRef.current : fetchGenRef.current;

      if (reset) {
        // Ultra-fast instant metadata hydration so Song Lab opens with zero wait
        const cacheKey = `${category}:${submittedQuery || 'featured'}`;
        const cached = loadSongListCache(cacheKey);
        if (cached.length > 0 && pageToLoad === 1) {
          setTracks(cached);
          setQueue(cached);
          if (cached[0]) primeTrack(cached[0]);
          setLoading(false);
        } else {
          setLoading(true);
        }
        setLoadFailed(false);
        pageRef.current = 1;
        hasMoreRef.current = false;
        loadingMoreRef.current = false;
      } else {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      const affinityParam =
        !submittedQuery && category === 'all' && reset
          ? (() => {
              const terms = getTopSongAffinityTerms(2);
              return terms.length > 0 ? `&affinity=${encodeURIComponent(terms.join(','))}` : '';
            })()
          : '';

      const endpoint = submittedQuery
        ? `/api/song-lab/search?q=${encodeURIComponent(submittedQuery)}&category=${encodeURIComponent(category)}&page=${pageToLoad}`
        : `/api/song-lab/featured?category=${encodeURIComponent(category)}&page=${pageToLoad}${affinityParam}`;

      try {
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error('load');
        const data = await res.json();
        if (reqGen !== fetchGenRef.current) return;

        const incoming: SongLabTrack[] = Array.isArray(data?.items) ? data.items : [];

        if (reset) {
          setTracks(incoming);
          setQueue(incoming);
          if (incoming.length > 0) {
            saveSongListCache(incoming, `${category}:${submittedQuery || 'featured'}`);
          }
          if (incoming[0]) primeTrack(incoming[0]);
          setLoadFailed(incoming.length === 0 && Boolean(data?.source === 'empty'));
        } else {
          setTracks((prev) => {
            const seen = new Set(prev.map((t) => t.id));
            const unique = incoming.filter((t) => !seen.has(t.id));
            const merged = unique.length > 0 ? [...prev, ...unique] : prev;
            setQueue(merged);
            return merged;
          });
        }
        const nextMore = Boolean(data?.hasMore && incoming.length > 0);
        pageRef.current = pageToLoad;
        hasMoreRef.current = nextMore;
        setPage(pageToLoad);
        setHasMore(nextMore);
      } catch {
        if (reqGen !== fetchGenRef.current) return;
        if (reset) {
          setTracks([]);
          setLoadFailed(true);
          hasMoreRef.current = false;
          setHasMore(false);
        } else {
          hasMoreRef.current = true;
          setHasMore(true);
        }
      } finally {
        if (reqGen === fetchGenRef.current) {
          setLoading(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [category, submittedQuery, setQueue, primeTrack]
  );

  useEffect(() => {
    if (category === 'saved' || category === 'studio') {
      setLoading(false);
      return;
    }
    scrollContainerRef.current?.scrollTo({ top: 0 });
    fetchLiveSongs(1, true);
  }, [category, submittedQuery, fetchLiveSongs]);

  // Smooth Infinite Scroll: IntersectionObserver + passive scroll listener
  useEffect(() => {
    if (category === 'saved' || category === 'studio' || !hasMore || loading) return;
    const sentinel = loadMoreSentinelRef.current;
    const root = scrollContainerRef.current;

    const triggerLoadMore = () => {
      if (!loadingMoreRef.current && hasMoreRef.current) {
        fetchLiveSongs(pageRef.current + 1, false);
      }
    };

    let observer: IntersectionObserver | null = null;
    if (sentinel && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            triggerLoadMore();
          }
        },
        { root, rootMargin: '850px 0px', threshold: 0.01 }
      );
      observer.observe(sentinel);
    }

    const onScroll = () => {
      if (!root) return;
      const distanceToBottom = root.scrollHeight - root.scrollTop - root.clientHeight;
      if (distanceToBottom < 950) {
        triggerLoadMore();
      }
    };
    root?.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer?.disconnect();
      root?.removeEventListener('scroll', onScroll);
    };
  }, [category, hasMore, loading, page, fetchLiveSongs]);

  // Close full-screen player on Escape
  useEffect(() => {
    if (!isFullScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullScreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullScreen, setFullScreen]);

  const visibleTracks = useMemo(() => {
    if (category === 'saved') {
      const q = query.trim();
      return savedTracks.filter((t) => !q || matchesSearchIndexItem(t as any, q));
    }
    const q = submittedQuery.trim();
    if (q.length >= 2) {
      // keep silent; tracked on submit
    }

    const filteredAdminPicks: SongLabTrack[] =
      !q && (category === 'all' || category === 'trending')
        ? (adminSongConfig.featuredTracks || []).map((ft) => ({
            id: ft.id,
            title: ft.title,
            artist: ft.artist,
            album: ft.album || 'Ennvo Featured',
            duration: Number(ft.duration || 180),
            category: (ft.category as any) || 'bangla',
            coverUrl: ft.coverUrl || '/images/photo-lab/studio-audio.jpg',
            audioUrl: ft.audioUrl || '',
            accentColor: ft.accentColor || '#0a84ff',
            genre: adminSongConfig.heroLabel || ft.genre || 'Admin Pick',
            isFullLength: true,
            source: (ft.source as any) || 'uploaded',
          })).filter((t) => Boolean(t.audioUrl))
        : [];

    const filteredUploads = localTracks.filter((t) => {
      const matchesCat = category === 'all' || category === 'trending' || t.category === category;
      const matchesQuery = !q || matchesSearchIndexItem(t as any, q);
      return matchesCat && matchesQuery;
    });

    return mergeUploadFirstSongs(filteredAdminPicks, filteredUploads, tracks);
  }, [category, query, submittedQuery, savedTracks, localTracks, tracks, adminSongConfig]);

  const stopBeatPad = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setBeatPlaying(false);
    setCurrentStep(-1);
  };

  useEffect(() => {
    return () => {
      stopBeatPad();
      audioCtxRef.current?.close?.().catch(() => {});
    };
  }, []);

  const handlePlay = (track: SongLabTrack, openPlayer = false) => {
    stopBeatPad();
    const artistLead = track.artist.split(',')[0]?.trim();
    if (artistLead && artistLead !== 'Featured Artist' && artistLead !== 'Independent Artist') {
      recordSongAffinityTerms([artistLead]);
      recordUnifiedAffinity(
        { domain: 'song', signal: 'click', terms: [track.title, artistLead], category: track.category, itemId: track.id },
        currentUser?.uid
      );
    }
    playTrack(track, openPlayer, visibleTracks);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (category === 'studio') setCategory('all');
    const clean = query.trim();
    if (clean) {
      recordSongAffinityTerms([clean]);
      recordUnifiedAffinity({ domain: 'song', signal: 'search', terms: [clean] }, currentUser?.uid);
      trackSearchQueryTerm(clean);
    }
    setSubmittedQuery(clean);
  };

  const useInApp = (track: SongLabTrack, mode: 'reel' | 'post') => {
    setSelectedCreateSong({
      id: track.id,
      title: track.title,
      artist: track.artist,
      cover: track.coverUrl,
      url: track.audioUrl,
      duration: Math.round(duration || track.duration || 180),
    });
    setSelectedCreateMode(mode);
    setFullScreen(false);
    if (mode === 'reel') {
      setShowReelCamera(true);
    } else {
      pushPage('create');
    }
  };

  const handleShareTrack = async (track: SongLabTrack) => {
    const shareUrl = `${window.location.origin}/song-lab?track=${encodeURIComponent(track.id)}`;
    const shareText = `${track.title} — ${track.artist} on Ennvo Song Lab`;
    if (navigator.share) {
      try {
        await navigator.share({ title: track.title, text: shareText, url: shareUrl });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Song link copied to clipboard');
    } catch {
      showToast('Ready to share');
    }
  };

  const handleSendToChat = async (track: SongLabTrack) => {
    try {
      await navigator.clipboard.writeText(`🎵 ${track.title} — ${track.artist}\n${window.location.origin}/song-lab?track=${encodeURIComponent(track.id)}`);
    } catch {}
    setFullScreen(false);
    pushPage('messages');
    showToast('Song copied — paste in chat');
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrack || !commentInput.trim()) return;
    addComment(activeTrack.id, currentUser?.name || 'You', commentInput.trim());
    setCommentInput('');
  };

  const triggerBeatStep = (step: number) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kickRef.current[step]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }
    if (snareRef.current[step]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }
    if (hatRef.current[step]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(7200, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }
    if (step === 0 || step === 4) {
      presetRef.current.chordNotes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.52);
      });
    }
  };

  const toggleBeatPad = () => {
    if (beatPlaying) {
      stopBeatPad();
      return;
    }
    useSongPlayerStore.getState().pause();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioCtxRef.current && AudioCtx) audioCtxRef.current = new AudioCtx();
    audioCtxRef.current?.resume?.().catch(() => {});
    stepRef.current = 0;
    setBeatPlaying(true);
    triggerBeatStep(0);
    setCurrentStep(0);
    timerRef.current = window.setInterval(() => {
      stepRef.current = (stepRef.current + 1) % 8;
      setCurrentStep(stepRef.current);
      triggerBeatStep(stepRef.current);
    }, getStepIntervalMs(bpm, 2));
  };

  const featuredHero = visibleTracks[0] || null;
  const shelfTracks = visibleTracks.slice(0, 6);
  const progressPct = Math.min(100, (currentTime / Math.max(1, duration || activeTrack?.duration || 180)) * 100);
  const activeComments = activeTrack ? commentsById[activeTrack.id] || [] : [];
  const activeLiked = activeTrack ? likedSet.has(activeTrack.id) : false;
  const activeSaved = activeTrack ? savedIds.has(activeTrack.id) : false;

  if (loading && category !== 'studio' && category !== 'saved' && tracks.length === 0) {
    return <SongLabSkeleton dark={appTheme === 'dark'} />;
  }

  return (
    <div
      ref={scrollContainerRef}
      className="relative h-full w-full overflow-y-auto bg-[#f6f8fc] dark:bg-[#060b14] text-slate-900 dark:text-white pb-28 md:pl-[104px]"
    >
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        {/* Compact Headerless Top Row: Left controls + Right-aligned flat search bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center justify-between md:justify-start gap-2 sm:gap-2.5 min-w-0">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={backPage}
                aria-label="Go back"
                className="md:hidden w-8.5 h-8.5 rounded-full flex items-center justify-center bg-white dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/10 text-slate-900 dark:text-white cursor-pointer shrink-0 active:scale-95 transition-transform"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="text-[16.5px] sm:text-[21px] font-extrabold tracking-tight flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0">
                <span className="w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full bg-[#0a84ff] text-white inline-flex items-center justify-center shrink-0">
                  <Music2 className="w-3.5 h-3.5 stroke-[2.4]" />
                </span>
                <span>Song Lab</span>
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !bgPlayEnabled;
                  setBgPlayEnabled(next);
                  showToast(next ? 'Background Play ON' : 'Background Play OFF');
                }}
                aria-pressed={bgPlayEnabled}
                title="Keep music playing while browsing other pages (auto-pauses on videos)"
                className={`h-8 px-2 sm:px-3 rounded-full text-[11.5px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer transition-colors ${
                  bgPlayEnabled
                    ? 'bg-[#0a84ff]/14 text-[#0a84ff] dark:text-sky-300 border border-[#0a84ff]/35'
                    : 'bg-white dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">BG</span>
                <span className="text-[10.5px] font-bold uppercase">{bgPlayEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUploadVideoMode(true);
                  setUploadOpen(true);
                }}
                title="Extract audio from a video file and publish to Song Lab"
                className="h-8 px-2 sm:px-3 rounded-full bg-white dark:bg-white/[0.07] hover:bg-slate-100 dark:hover:bg-white/[0.12] border border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Film className="w-3.5 h-3.5 text-[#0a84ff]" />
                <span className="hidden sm:inline">Extract Audio</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUploadVideoMode(false);
                  setUploadOpen(true);
                }}
                data-testid="song-lab-upload-btn"
                className="h-8 px-2.5 sm:px-3.5 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload</span>
              </button>
            </div>
          </div>

          <div className="relative z-30 w-full md:w-[350px] lg:w-[400px] shrink-0">
            <form onSubmit={handleSearchSubmit}>
              <div className="flex items-center h-10 rounded-full bg-white dark:bg-[#0c1424] border border-slate-200 dark:border-white/12 focus-within:border-[#0a84ff]/70 transition-colors pl-3.5 pr-1.5 gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="search"
                  value={query}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                    if (!e.target.value.trim()) setSubmittedQuery('');
                  }}
                  placeholder="Search any song or artist..."
                  aria-label="Search songs or artists"
                  className="flex-1 bg-transparent border-0 outline-none text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 min-w-0"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSubmittedQuery('');
                      setSuggestions([]);
                    }}
                    aria-label="Clear search"
                    className="w-6 h-6 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-500 dark:text-slate-300 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="submit"
                  className="h-7.5 px-3.5 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
                >
                  Search
                </button>
              </div>
            </form>

            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0f172a] shadow-xl overflow-hidden py-2 z-40">
                <p className="px-4 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#0a84ff]">
                  Instant Matches
                </p>
                {suggestions.map((s) => (
                  <button
                    key={`${s.text}-${s.subtitle || ''}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const term = s.text;
                      recordSongAffinityTerms([term]);
                      setQuery(term);
                      setSubmittedQuery(term);
                      setCategory('all');
                      setShowSuggestions(false);
                    }}
                    className="w-full px-4 py-2 text-left text-sm flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    {s.image ? (
                      <img src={s.image} alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" />
                    ) : (
                      <Music2 className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-white">{s.text}</p>
                      {s.subtitle && <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{s.subtitle}</p>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Category + Quick Artist Pills */}
        <div className="space-y-2.5">
          {/* Category + Quick Artist Pills */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {SONG_LAB_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  if (cat.id !== 'saved' && cat.id !== 'studio') setSubmittedQuery('');
                }}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  category === cat.id
                    ? 'bg-[#0a84ff] text-white'
                    : 'bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {!submittedQuery && category === 'all' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-semibold text-slate-400 mr-1 shrink-0">Quick picks:</span>
              {QUICK_SEARCH_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    recordSongAffinityTerms([chip]);
                    setQuery(chip);
                    setSubmittedQuery(chip);
                  }}
                  className="h-7 px-3 rounded-full text-[11.5px] font-medium bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Beat Pad Tab */}
        {category === 'studio' ? (
          <section className="rounded-3xl border border-sky-200/60 dark:border-sky-400/15 bg-white/90 dark:bg-[#0b1324]/90 backdrop-blur-xl p-5 sm:p-7 space-y-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-sky-400" />
                  <span>Quick Beat Pad</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Instant local synth loops with zero buffering
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {SYNTH_LOOP_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setPresetId(preset.id);
                      setBpm(preset.bpm);
                      setKick([...preset.kick]);
                      setSnare([...preset.snare]);
                      setHat([...preset.hat]);
                    }}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold cursor-pointer ${
                      presetId === preset.id
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={toggleBeatPad}
                className="h-10 px-5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-lg"
              >
                {beatPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white" />}
                <span>{beatPlaying ? 'Stop Loop' : 'Play Loop'}</span>
              </button>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Sliders className="w-3.5 h-3.5 text-sky-400" />
                <span>{bpm} BPM</span>
                <input
                  type="range"
                  min={60}
                  max={160}
                  value={bpm}
                  onChange={(e) => setBpm(clampBpm(Number(e.target.value)))}
                  className="w-28 accent-sky-500"
                />
              </label>
            </div>

            <div className="space-y-3 overflow-x-auto">
              {[
                { label: 'Kick', arr: kick, set: setKick, color: 'bg-sky-500' },
                { label: 'Snare', arr: snare, set: setSnare, color: 'bg-blue-500' },
                { label: 'Hi-Hat', arr: hat, set: setHat, color: 'bg-indigo-400' },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-[64px_repeat(8,minmax(34px,1fr))] gap-2 items-center min-w-[360px]">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-300">{row.label}</span>
                  {row.arr.map((on, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => row.set((prev) => prev.map((v, i) => (i === idx ? !v : v)))}
                      aria-label={`${row.label} step ${idx + 1}`}
                      className={`h-10 rounded-xl transition-all cursor-pointer ${
                        on
                          ? `${row.color} shadow-md`
                          : 'bg-slate-200/70 dark:bg-white/[0.06] hover:bg-slate-300/70 dark:hover:bg-white/12'
                      } ${currentStep === idx ? 'ring-2 ring-sky-400 scale-[1.04]' : ''}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        ) : (
          <>
            {/* Clean Editorial Featured Pick Card */}
            {featuredHero && (
              <section className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 bg-[#0b1526] border border-slate-200/60 dark:border-white/10 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => handlePlay(featuredHero, true)}
                    className="relative w-20 h-20 sm:w-[104px] sm:h-[104px] rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/15 cursor-pointer group bg-slate-800"
                    aria-label="Open full-screen player"
                  >
                    <img
                      src={featuredHero.coverUrl}
                      alt={featuredHero.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Maximize2 className="w-4 h-4 text-white" />
                    </span>
                  </button>
                  <div className="flex-1 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-sky-400 mb-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      {category === 'saved' ? 'Saved Playlist' : featuredHero.isFullLength ? 'Full Song · Featured Pick' : 'Featured Pick'}
                    </span>
                    <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight truncate text-white">
                      {featuredHero.title}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-300/85 truncate mt-1">
                      {featuredHero.artist}
                      {featuredHero.album ? ` · ${featuredHero.album}` : ''}
                      <span className="text-slate-400"> · {formatTrackDuration(featuredHero.duration)}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handlePlay(featuredHero, false)}
                    className="h-10 px-5 rounded-full bg-white text-slate-950 hover:bg-slate-100 text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    {activeTrack?.id === featuredHero.id && isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-slate-950" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-slate-950" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlay(featuredHero, true)}
                    className="h-10 px-4 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Full Screen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => useInApp(featuredHero, 'reel')}
                    className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/18 border border-white/12 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Use in Reel
                  </button>
                </div>
              </section>
            )}

            {/* Album Card Shelf */}
            {!loading && shelfTracks.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight">
                    {submittedQuery ? `Results for “${submittedQuery}”` : 'Popular in Bangladesh'}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-sky-200/55 tabular-nums">
                    {visibleTracks.length} songs
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {shelfTracks.map((track) => {
                    const active = activeTrack?.id === track.id && isPlaying;
                    return (
                      <div
                        key={`shelf-${track.id}`}
                        className="group rounded-2xl p-2.5 bg-white/85 dark:bg-white/[0.045] hover:bg-white dark:hover:bg-sky-500/[0.1] border border-slate-200/70 dark:border-white/[0.07] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                        onClick={() => handlePlay(track, false)}
                      >
                        <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 bg-slate-200 dark:bg-white/10">
                          <img
                            src={track.coverUrl}
                            alt={track.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <button
                            type="button"
                            aria-label={`Play ${track.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlay(track, false);
                            }}
                            className={`absolute right-2 bottom-2 w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center shadow-xl transition-all cursor-pointer ${
                              active
                                ? 'opacity-100 translate-y-0'
                                : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                            }`}
                          >
                            {active ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                          </button>
                        </div>
                        <p className="text-[13px] font-bold truncate">{track.title}</p>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {track.artist}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Track Table with Ennvo Social Actions */}
            <section className="rounded-3xl border border-slate-200/80 dark:border-white/[0.07] bg-white/88 dark:bg-[#091224]/75 backdrop-blur-xl overflow-hidden">
              <div className="hidden sm:grid grid-cols-[36px_minmax(0,1.5fr)_minmax(0,0.9fr)_56px_248px] gap-3 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-center">#</span>
                <span>Title</span>
                <span>Album</span>
                <span className="text-right">Length</span>
                <span className="text-right">Actions</span>
              </div>

              {loading ? (
                <div className="p-5 space-y-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-xl bg-sky-100/80 dark:bg-sky-400/[0.06] animate-pulse" />
                  ))}
                </div>
              ) : visibleTracks.length === 0 ? (
                <div className="py-16 px-4 text-center space-y-3 text-sm text-slate-500 dark:text-slate-400">
                  <p>
                    {loadFailed
                      ? 'Could not reach the music catalog right now.'
                      : category === 'saved'
                      ? 'No saved songs yet. Tap Bookmark on any track to save it here.'
                      : 'No songs matched your search. Try another artist or tap Retry.'}
                  </p>
                  {category !== 'saved' && (
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fetchLiveSongs(1, true)}
                        className="h-9 px-4 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                      {submittedQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery('');
                            setSubmittedQuery('');
                          }}
                          className="h-9 px-4 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Reset search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100/80 dark:divide-white/[0.05]">
                  {visibleTracks.map((track, idx) => {
                    const isCurrent = activeTrack?.id === track.id;
                    const isRowPlaying = isCurrent && isPlaying;
                    const liked = likedSet.has(track.id);
                    const saved = savedIds.has(track.id);
                    return (
                      <div
                        key={track.id}
                        onClick={() => handlePlay(track, false)}
                        className={`group grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[36px_minmax(0,1.5fr)_minmax(0,0.9fr)_56px_248px] gap-3 items-center px-3.5 sm:px-5 py-2.5 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-sky-50/90 dark:bg-sky-500/12'
                            : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="hidden sm:flex items-center justify-center text-xs font-semibold tabular-nums text-slate-400">
                          {isRowPlaying ? (
                            <Disc3 className="w-4 h-4 text-sky-400 animate-spin" />
                          ) : (
                            <>
                              <span className={`group-hover:hidden ${isCurrent ? 'text-sky-400' : ''}`}>{idx + 1}</span>
                              <Play className="w-3.5 h-3.5 hidden group-hover:block fill-current text-sky-500" />
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-slate-200 dark:bg-white/10">
                            <img src={track.coverUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            <span
                              className={`sm:hidden absolute inset-0 bg-black/45 flex items-center justify-center text-white ${
                                isRowPlaying ? 'opacity-100' : 'opacity-0'
                              }`}
                            >
                              <Pause className="w-4 h-4 fill-white" />
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className={`text-[13.5px] font-semibold truncate ${isCurrent ? 'text-sky-500 dark:text-sky-400' : ''}`}>
                              {track.title}
                            </p>
                            <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                              {track.artist}
                              <span className="sm:hidden"> · {formatTrackDuration(track.duration)}</span>
                            </p>
                          </div>
                        </div>

                        <span className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                          {track.album || track.genre || 'Single'}
                        </span>

                        <span className="hidden sm:block text-xs tabular-nums text-slate-500 dark:text-slate-400 text-right">
                          {formatTrackDuration(track.duration)}
                        </span>

                        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => toggleLike(track.id)}
                            aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
                            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                              liked ? 'text-sky-500' : 'text-slate-400 hover:text-sky-400'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${liked ? 'fill-sky-500' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handlePlay(track, true);
                              setFsPanel('comments');
                              setMobileFsDrawer('comments');
                            }}
                            aria-label={`Comment on ${track.title}`}
                            className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-slate-400 hover:text-sky-400 cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSave(track)}
                            aria-label={saved ? `Unsave ${track.title}` : `Save ${track.title}`}
                            className={`hidden sm:flex w-8 h-8 rounded-full items-center justify-center cursor-pointer ${
                              saved ? 'text-sky-500' : 'text-slate-400 hover:text-sky-400'
                            }`}
                          >
                            <Bookmark className={`w-4 h-4 ${saved ? 'fill-sky-500' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShareTrack(track)}
                            aria-label={`Share ${track.title}`}
                            className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-slate-400 hover:text-sky-400 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendToChat(track)}
                            aria-label={`Send ${track.title} in chat`}
                            className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-slate-400 hover:text-sky-400 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => useInApp(track, 'reel')}
                            className="h-7 px-2.5 rounded-full bg-sky-500/12 dark:bg-sky-500/18 hover:bg-sky-500 hover:text-white text-sky-600 dark:text-sky-300 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ml-1"
                          >
                            Reel
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Infinite Scroll Sentinel + Manual Load More */}
            {category !== 'saved' && hasMore && !loading && (
              <div ref={loadMoreSentinelRef} className="flex flex-col items-center justify-center py-4 gap-2">
                {loadingMore ? (
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-sky-500/12 text-sky-600 dark:text-sky-300 text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
                    <span>Loading more songs...</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fetchLiveSongs(page + 1, false)}
                    className="h-9 px-5 rounded-full bg-white dark:bg-white/10 hover:bg-sky-50 dark:hover:bg-white/15 border border-slate-200 dark:border-white/15 text-xs font-semibold cursor-pointer"
                  >
                    Load more songs
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {audioError && <p className="text-center text-xs text-rose-400 font-medium">{audioError}</p>}
      </div>

      {/* Persistent Blue Mini Player Inside Song Lab */}
      {activeTrack && !isFullScreen && (
        <div
          data-testid="song-lab-mini-player"
          className="fixed bottom-3 left-3 right-3 md:left-[104px] md:right-4 z-[55] overflow-hidden rounded-2xl border border-slate-200 dark:border-white/12 bg-white/95 dark:bg-[#0b1324]/95 backdrop-blur-xl shadow-lg"
        >
          <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-2.5">
            <button
              type="button"
              onClick={() => setFullScreen(true)}
              className="flex items-center gap-3 min-w-0 flex-1 sm:flex-none sm:w-[270px] text-left cursor-pointer group"
              aria-label="Open full-screen music player"
            >
              <img
                src={activeTrack.coverUrl}
                alt={activeTrack.title}
                className={`w-11 h-11 rounded-xl object-cover shrink-0 shadow-md ring-1 ring-sky-400/25 transition-transform ${
                  isPlaying ? 'scale-[1.03]' : ''
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold truncate text-slate-900 dark:text-white group-hover:text-sky-400 transition-colors">
                  {activeTrack.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-sky-200/65 truncate">
                  {activeTrack.artist} · {formatTrackDuration(currentTime)} / {formatTrackDuration(duration || activeTrack.duration)}
                </p>
              </div>
            </button>

            <div className="hidden sm:flex flex-col items-center gap-1 flex-1 max-w-lg">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="Toggle shuffle"
                  className={`cursor-pointer ${shuffleOn ? 'text-sky-400' : 'text-slate-400 hover:text-sky-300'}`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => playRelative(-1)}
                  aria-label="Previous track"
                  className="text-slate-600 dark:text-slate-300 hover:text-sky-400 cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handlePlay(activeTrack, false)}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center shadow-lg cursor-pointer hover:scale-105 transition-transform"
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => playRelative(1)}
                  aria-label="Next track"
                  className="text-slate-600 dark:text-slate-300 hover:text-sky-400 cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleRepeat}
                  aria-label="Toggle repeat"
                  className={`cursor-pointer ${repeatOn ? 'text-sky-400' : 'text-slate-400 hover:text-sky-300'}`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2 w-full">
                <span className="text-[10px] tabular-nums text-slate-400 w-9 text-right">{formatTrackDuration(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration || activeTrack.duration || 180)}
                  step={0.5}
                  value={Math.min(currentTime, Math.max(1, duration || activeTrack.duration || 180))}
                  onChange={(e) => seek(Number(e.target.value))}
                  aria-label="Seek track"
                  className="flex-1 h-1 accent-sky-500 cursor-pointer"
                />
                <span className="text-[10px] tabular-nums text-slate-400 w-9">{formatTrackDuration(duration || activeTrack.duration)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => toggleLike(activeTrack.id)}
                aria-label="Like current track"
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                  activeLiked ? 'text-sky-500' : 'text-slate-400'
                }`}
              >
                <Heart className={`w-4 h-4 ${activeLiked ? 'fill-sky-500' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => handlePlay(activeTrack, false)}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="sm:hidden w-9 h-9 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center shadow cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => playRelative(1)}
                aria-label="Next track"
                className="sm:hidden w-8 h-8 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-sky-500/10 cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setFullScreen(true)}
                aria-label="Expand full-screen player"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-sky-500/10 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="sm:hidden h-[2.5px] w-full bg-slate-200 dark:bg-white/10">
            <div className="h-full bg-gradient-to-r from-sky-400 to-blue-600 transition-[width] duration-150" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

      {/* Gorgeous Full-Screen Blue Dream Music Player (PC Two-Column + Mobile Stage) */}
      {activeTrack &&
        isFullScreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="song-lab-fullscreen-player"
            role="dialog"
            aria-modal="true"
            aria-label="Full-screen music player"
            className="fixed inset-0 z-[200] h-[100dvh] w-screen overflow-hidden bg-[#060c18] text-white flex flex-col"
          >
            {/* Subtle Atmospheric Backdrop (no clipping halo) */}
            <img
              src={activeTrack.coverUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-[80px] opacity-25 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#060c18]/75 via-[#060c18]/86 to-[#060c18]"
            />

            {/* Compact Transparent Top Bar */}
            <div className="relative z-10 shrink-0 flex items-center justify-between px-4 sm:px-7 pt-[max(calc(var(--app-safe-top)+10px),12px)] pb-2">
              <button
                type="button"
                onClick={() => setFullScreen(false)}
                aria-label="Close full-screen player"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/18 flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              <div className="text-center min-w-0 px-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-sky-400 whitespace-nowrap">
                  Song Lab
                </p>
                <p className="text-xs font-medium text-white/80 truncate">{activeTrack.album || activeTrack.genre || 'Single'}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !bgPlayEnabled;
                  setBgPlayEnabled(next);
                  showToast(next ? 'Background Play ON' : 'Background Play OFF');
                }}
                aria-pressed={bgPlayEnabled}
                className={`h-8.5 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  bgPlayEnabled
                    ? 'bg-[#0a84ff]/20 text-sky-200 border border-[#0a84ff]/40'
                    : 'bg-white/10 text-white/75 border border-white/10'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">BG</span>
                <span className="font-bold">{bgPlayEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Viewport-safe Stage: Fits cleanly on 1280x720 laptop, 1440x900 desktop & 390x844 mobile */}
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden px-4 sm:px-7 pb-4 flex items-center">
              <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-5 lg:gap-9 items-center min-h-0">
                {/* Left / Main Stage */}
                <div className="flex flex-col items-center gap-3.5 sm:gap-4 max-w-md w-full mx-auto">
                  <img
                    src={activeTrack.coverUrl}
                    alt={activeTrack.title}
                    className={`w-[min(216px,29vh)] h-[min(216px,29vh)] sm:w-[min(256px,35vh)] sm:h-[min(256px,35vh)] lg:w-[min(278px,39vh)] lg:h-[min(278px,39vh)] rounded-2xl sm:rounded-3xl object-cover shadow-2xl ring-1 ring-white/12 transition-transform duration-500 ${
                      isPlaying ? 'scale-100' : 'scale-[0.96]'
                    }`}
                  />

                  {/* Title + Live Equalizer */}
                  <div className="w-full flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">{activeTrack.title}</h2>
                      <p className="text-xs sm:text-[13px] text-slate-300/80 truncate mt-0.5">
                        {activeTrack.artist}
                        {activeTrack.year ? ` · ${activeTrack.year}` : ''}
                      </p>
                    </div>
                    {isPlaying && (
                      <div className="flex items-end gap-1 h-5 shrink-0" aria-hidden="true">
                        <span className="w-1 bg-sky-400 rounded-full animate-eq-1" />
                        <span className="w-1 bg-blue-400 rounded-full animate-eq-2" />
                        <span className="w-1 bg-sky-300 rounded-full animate-eq-3" />
                        <span className="w-1 bg-indigo-400 rounded-full animate-eq-4" />
                      </div>
                    )}
                  </div>

                  {/* Scrubber */}
                  <div className="w-full space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration || activeTrack.duration || 180)}
                      step={0.5}
                      value={Math.min(currentTime, Math.max(1, duration || activeTrack.duration || 180))}
                      onChange={(e) => seek(Number(e.target.value))}
                      aria-label="Seek full-screen track"
                      className="w-full h-1.5 accent-[#0a84ff] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] tabular-nums text-slate-300/65">
                      <span>{formatTrackDuration(currentTime)}</span>
                      <span>{formatTrackDuration(duration || activeTrack.duration)}</span>
                    </div>
                  </div>

                  {/* Playback Controls */}
                  <div className="w-full flex items-center justify-between max-w-[300px] sm:max-w-xs">
                    <button
                      type="button"
                      onClick={toggleShuffle}
                      aria-label="Shuffle"
                      className={`p-2 cursor-pointer transition-colors ${shuffleOn ? 'text-[#0a84ff]' : 'text-white/60 hover:text-white'}`}
                    >
                      <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => playRelative(-1)}
                      aria-label="Previous song"
                      className="p-2 text-white hover:scale-105 transition-transform cursor-pointer"
                    >
                      <SkipBack className="w-6 h-6 fill-white" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlay(activeTrack, false)}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-6 h-6 fill-white" /> : <Play className="w-6 h-6 fill-white ml-0.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => playRelative(1)}
                      aria-label="Next song"
                      className="p-2 text-white hover:scale-105 transition-transform cursor-pointer"
                    >
                      <SkipForward className="w-6 h-6 fill-white" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleRepeat}
                      aria-label="Repeat"
                      className={`p-2 cursor-pointer transition-colors ${repeatOn ? 'text-[#0a84ff]' : 'text-white/60 hover:text-white'}`}
                    >
                      <Repeat className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>

                  {/* Full Ennvo Social Action Row */}
                  <div className="w-full flex items-center justify-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => toggleLike(activeTrack.id)}
                      className={`h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        activeLiked ? 'bg-sky-500 text-white' : 'bg-white/10 hover:bg-white/18 text-white'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${activeLiked ? 'fill-white' : ''}`} />
                      <span>{activeLiked ? 'Liked' : 'Like'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFsPanel('comments');
                        setMobileFsDrawer((d) => (d === 'comments' ? 'none' : 'comments'));
                        window.setTimeout(() => commentInputRef.current?.focus(), 60);
                      }}
                      className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/18 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{activeComments.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSave(activeTrack)}
                      className={`h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        activeSaved ? 'bg-blue-500 text-white' : 'bg-white/10 hover:bg-white/18 text-white'
                      }`}
                    >
                      {activeSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                      <span>{activeSaved ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareTrack(activeTrack)}
                      aria-label="Share song"
                      className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendToChat(activeTrack)}
                      aria-label="Send song in chat"
                      className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => useInApp(activeTrack, 'reel')}
                      className="h-9 px-3.5 rounded-full bg-white text-slate-950 hover:bg-sky-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Reel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => useInApp(activeTrack, 'post')}
                      className="h-9 px-3 rounded-full bg-white/12 hover:bg-white/22 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Post</span>
                    </button>
                  </div>

                  {/* Mobile Toggle for Up Next */}
                  <div className="lg:hidden flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setMobileFsDrawer((d) => (d === 'queue' ? 'none' : 'queue'))}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        mobileFsDrawer === 'queue' ? 'bg-sky-500 text-white' : 'bg-white/10 text-white/80'
                      }`}
                    >
                      <ListMusic className="w-3.5 h-3.5" />
                      <span>Up Next</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="h-8 px-3.5 rounded-full bg-white/10 text-white/80 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      <span>{isMuted ? 'Muted' : 'Sound'}</span>
                    </button>
                  </div>

                  {/* Mobile Inline Drawer for Queue or Comments */}
                  {mobileFsDrawer !== 'none' && (
                    <div className="lg:hidden w-full rounded-3xl bg-white/[0.07] border border-white/12 backdrop-blur-xl p-4 space-y-3">
                      {mobileFsDrawer === 'comments' ? (
                        <>
                          <p className="text-xs font-bold uppercase tracking-wider text-sky-300">
                            Comments ({activeComments.length})
                          </p>
                          <div className="space-y-2 max-h-44 overflow-y-auto">
                            {activeComments.length === 0 ? (
                              <p className="text-xs text-white/55">Share a line or feeling about this song.</p>
                            ) : (
                              activeComments.map((c) => (
                                <div key={c.id} className="rounded-xl bg-white/10 px-3 py-2 text-xs">
                                  <span className="font-bold text-sky-200 mr-1.5">{c.author}</span>
                                  <span className="text-white/90">{c.text}</span>
                                </div>
                              ))
                            )}
                          </div>
                          <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
                            <input
                              ref={commentInputRef}
                              type="text"
                              value={commentInput}
                              onChange={(e) => setCommentInput(e.target.value)}
                              placeholder="Write a comment..."
                              className="flex-1 h-9 px-3.5 rounded-full bg-white/12 text-xs text-white placeholder:text-white/45 border-0 outline-none focus:ring-2 focus:ring-sky-400/50"
                            />
                            <button
                              type="submit"
                              disabled={!commentInput.trim()}
                              className="h-9 px-4 rounded-full bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                            >
                              Post
                            </button>
                          </form>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-bold uppercase tracking-wider text-sky-300">Up Next</p>
                          <div className="space-y-1.5 max-h-52 overflow-y-auto">
                            {visibleTracks.slice(0, 10).map((t) => (
                              <button
                                key={`mq-${t.id}`}
                                type="button"
                                onClick={() => handlePlay(t, true)}
                                className={`w-full flex items-center gap-2.5 p-1.5 rounded-xl text-left cursor-pointer ${
                                  t.id === activeTrack.id ? 'bg-sky-500/25' : 'hover:bg-white/10'
                                }`}
                              >
                                <img src={t.coverUrl} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold truncate">{t.title}</p>
                                  <p className="text-[11px] text-white/60 truncate">{t.artist}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Desktop Right Glass Rail: Up Next & Social Comments */}
                <aside className="hidden lg:flex flex-col h-[min(460px,calc(100dvh-108px))] rounded-3xl bg-white/[0.06] border border-white/10 backdrop-blur-xl overflow-hidden">
                  <div className="flex items-center p-2 gap-1.5 border-b border-white/10">
                    <button
                      type="button"
                      onClick={() => setFsPanel('queue')}
                      className={`flex-1 h-9 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        fsPanel === 'queue' ? 'bg-sky-500 text-white' : 'text-white/70 hover:bg-white/10'
                      }`}
                    >
                      <ListMusic className="w-3.5 h-3.5" />
                      <span>Up Next</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFsPanel('comments')}
                      className={`flex-1 h-9 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        fsPanel === 'comments' ? 'bg-sky-500 text-white' : 'text-white/70 hover:bg-white/10'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Comments ({activeComments.length})</span>
                    </button>
                  </div>

                  {fsPanel === 'queue' ? (
                    <div className="flex-1 overflow-y-auto p-3 space-y-1">
                      {visibleTracks.slice(0, 18).map((t) => {
                        const isCur = t.id === activeTrack.id;
                        return (
                          <button
                            key={`dq-${t.id}`}
                            type="button"
                            onClick={() => handlePlay(t, true)}
                            className={`w-full flex items-center gap-3 p-2 rounded-2xl text-left transition-colors cursor-pointer ${
                              isCur ? 'bg-sky-500/24 ring-1 ring-sky-400/35' : 'hover:bg-white/[0.08]'
                            }`}
                          >
                            <img src={t.coverUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className={`text-xs font-semibold truncate ${isCur ? 'text-sky-200' : 'text-white'}`}>
                                {t.title}
                              </p>
                              <p className="text-[11px] text-white/60 truncate">{t.artist}</p>
                            </div>
                            <span className="text-[11px] tabular-nums text-white/50 shrink-0">
                              {formatTrackDuration(t.duration)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col overflow-hidden">
                      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                        {activeComments.length === 0 ? (
                          <div className="h-full flex flex-col items-center justify-center text-center text-white/50 text-xs px-4">
                            <MessageCircle className="w-8 h-8 mb-2 text-sky-400/60" />
                            <p>Be the first to drop a thought on this track.</p>
                          </div>
                        ) : (
                          activeComments.map((c) => (
                            <div key={c.id} className="rounded-2xl bg-white/[0.08] px-3.5 py-2.5 text-xs">
                              <p className="font-bold text-sky-300 mb-0.5">{c.author}</p>
                              <p className="text-white/90 leading-relaxed">{c.text}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <form onSubmit={handleCommentSubmit} className="p-3 border-t border-white/10 flex items-center gap-2">
                        <input
                          ref={commentInputRef}
                          type="text"
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          placeholder="Add a comment..."
                          className="flex-1 h-10 px-4 rounded-full bg-white/10 text-xs text-white placeholder:text-white/45 border-0 outline-none focus:ring-2 focus:ring-sky-400/50"
                        />
                        <button
                          type="submit"
                          disabled={!commentInput.trim()}
                          className="h-10 px-4 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                        >
                          Post
                        </button>
                      </form>
                    </div>
                  )}
                </aside>
              </div>
            </div>
          </div>,
          document.body
        )}

      <LabUploadModal
        isOpen={uploadOpen}
        mode="song"
        initialVideoExtract={uploadVideoMode}
        onClose={() => setUploadOpen(false)}
        onPublishedSong={(track) => {
          setLocalTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)]);
          setCategory('all');
          handlePlay(track, true);
          showToast(track.extractedFromVideo ? 'Audio extracted & published' : 'Track published to Song Lab');
        }}
      />

      {toast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[230] px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold shadow-xl">
            {toast}
          </div>,
          document.body
        )}
    </div>
  );
}
