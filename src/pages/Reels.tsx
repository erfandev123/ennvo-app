import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Play, UserPlus, ChevronUp, ChevronDown, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store';
import { subscribeReels } from '../services/postService';
import { Post } from '../types';
import { ReelItem, DesktopReelCommentsDrawer } from '../components/ReelItem';
import { FacebookReelSkeleton } from '../components/Skeletons';
import { useShallow } from 'zustand/react/shallow';
import {
  buildSmartReelQueue,
  EMPTY_REEL_ALGO_STATE,
  recordReelInteraction,
  type ReelAlgorithmState,
} from '../utils/reelAlgorithm';
import { getCachedAppConfig, subscribeAppConfig, type RankingAlgorithmConfig } from '../services/appConfigService';

const REEL_ALGO_STORAGE_KEY = 'ennvo_reel_algo_v1';
const SEEN_REELS_STORAGE_KEY = 'ennvo_seen_reels_v2';
const NOT_INTERESTED_STORAGE_KEY = 'ennvo_not_interested_reels';

const getSeenReelIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(SEEN_REELS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
};

const getNotInterestedIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(NOT_INTERESTED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
};

const markReelAsSeen = (reelId: string) => {
  try {
    const current = getSeenReelIds();
    current.add(reelId);
    // Keep max 250 most recent seen IDs to avoid unbounded storage
    const arr = Array.from(current).slice(-250);
    localStorage.setItem(SEEN_REELS_STORAGE_KEY, JSON.stringify(arr));
  } catch (e) {}
};

export default function Reels() {
  const {
    pushPage,
    currentUser,
    cachedReels,
    setCachedReels,
    isReelsCleanZoom,
    newUserWelcomeName,
    setNewUserWelcomeName,
    followingIds,
    isDesktopReelCommentsOpen,
    setIsDesktopReelCommentsOpen,
  } = useAppStore(
    useShallow((s: any) => ({
      pushPage: s.pushPage,
      currentUser: s.currentUser,
      cachedReels: s.cachedReels,
      setCachedReels: s.setCachedReels,
      isReelsCleanZoom: s.isReelsCleanZoom,
      newUserWelcomeName: s.newUserWelcomeName,
      setNewUserWelcomeName: s.setNewUserWelcomeName,
      followingIds: s.followingIds,
      isDesktopReelCommentsOpen: s.isDesktopReelCommentsOpen,
      setIsDesktopReelCommentsOpen: s.setIsDesktopReelCommentsOpen,
    }))
  );
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktopViewport(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  const [reels, setReels] = useState<Post[]>(() => {
    if (cachedReels && cachedReels.length > 0) return cachedReels;
    try {
      const local = localStorage.getItem('cached_reels');
      if (local) return JSON.parse(local);
    } catch (e) {}
    return [];
  });
  const [loading, setLoading] = useState(reels.length === 0);
  const [activeTab, setActiveTab] = useState<'forYou' | 'following'>('forYou');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const followingSet = useMemo(() => new Set(followingIds || []), [followingIds]);
  const [visibleCount, setVisibleCount] = useState(6);
  // The reel that is currently in the middle of the screen. The reel behind
  // it is preloaded, so the next one starts without buffering.
  const [activeIndex, setActiveIndex] = useState(0);
  // Only the reels around the active one are mounted (each one owns a <video>).
  // The rest of the list is a plain black spacer with the same height, so the
  // scrollbar and snap points stay intact without hundreds of players alive.
  const REEL_WINDOW = 1;
  const [seenIds, setSeenIds] = useState<Set<string>>(getSeenReelIds);
  const [algoState, setAlgoState] = useState<ReelAlgorithmState>(() => {
    try {
      const raw = localStorage.getItem(REEL_ALGO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.watched && parsed.creatorAffinity) return parsed;
      }
    } catch {}
    return EMPTY_REEL_ALGO_STATE;
  });
  const [photoLabClips, setPhotoLabClips] = useState<Post[]>([]);
  const reelsContainerRef = useRef<HTMLDivElement>(null);
  const initialLoadDone = useRef(false);

  // Lazily fetch curated Photo Lab vertical videos to fill gaps when real reels run low
  useEffect(() => {
    let active = true;
    fetch('/api/photo-lab/featured?media=video&limit=8')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !Array.isArray(d?.items)) return;
        const mapped: Post[] = d.items
          .filter((item: any) => item?.videoUrl)
          .map((item: any) => ({
            id: `photolab-reel-${item.id}`,
            authorId: `photolab-${item.id}`,
            authorName: item.photographer || 'Ennvo Photo Lab',
            authorAvatar: '/icon-192.png?v=8',
            text: item.title || 'Aesthetic clip from Ennvo Photo Lab',
            media: [item.videoUrl],
            thumbnailUrl: item.thumbUrl || item.url,
            type: 'reel' as const,
            likesCount: 0,
            commentsCount: 0,
            createdAt: Date.now() - 86_400_000,
            isPhotoLabClip: true,
          } as any));
        setPhotoLabClips(mapped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const activeReelTimerRef = useRef<any>(null);
  const scrollTickingRef = useRef(false);
  const programmaticTargetRef = useRef<{ index: number; until: number } | null>(null);

  // New user welcome overlay state
  const [welcomeName, setWelcomeName] = useState<string | null>(() => {
    return newUserWelcomeName || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('ennvo_new_user_welcome') : null);
  });
  const [showWelcomeGreeting, setShowWelcomeGreeting] = useState<boolean>(() => !!welcomeName);

  useEffect(() => {
    if (newUserWelcomeName && !welcomeName) {
      setWelcomeName(newUserWelcomeName);
      setShowWelcomeGreeting(true);
    }
  }, [newUserWelcomeName, welcomeName]);

  const handleDismissWelcome = useCallback(() => {
    setShowWelcomeGreeting(false);
    setNewUserWelcomeName(null);
    try {
      sessionStorage.removeItem('ennvo_new_user_welcome');
    } catch (e) {}
  }, [setNewUserWelcomeName]);

  // Smooth auto-dismiss after 4.2 seconds
  useEffect(() => {
    if (showWelcomeGreeting) {
      const timer = setTimeout(() => {
        handleDismissWelcome();
      }, 4200);
      return () => clearTimeout(timer);
    }
  }, [showWelcomeGreeting, handleDismissWelcome]);

  const scrollToIndex = useCallback((targetIdx: number) => {
    const c = reelsContainerRef.current;
    if (!c) return;
    const h = c.clientHeight || window.innerHeight;
    const clamped = Math.max(0, targetIdx);
    programmaticTargetRef.current = { index: clamped, until: Date.now() + 450 };
    setActiveIndex(clamped);
    c.scrollTo({ top: clamped * h, behavior: 'smooth' });
  }, []);

  const handlePrevReel = useCallback(() => {
    const c = reelsContainerRef.current;
    if (!c) return;
    const h = c.clientHeight || window.innerHeight;
    const currentIdx = h > 0 ? Math.round(c.scrollTop / h) : activeIndex;
    scrollToIndex(Math.max(0, currentIdx - 1));
  }, [activeIndex, scrollToIndex]);

  const handleNextReel = useCallback(() => {
    const c = reelsContainerRef.current;
    if (!c) return;
    const h = c.clientHeight || window.innerHeight;
    const currentIdx = h > 0 ? Math.round(c.scrollTop / h) : activeIndex;
    const maxIdx = Math.max(0, Math.floor((c.scrollHeight - h) / Math.max(1, h)));
    scrollToIndex(Math.min(maxIdx, currentIdx + 1));
  }, [activeIndex, scrollToIndex]);

  useEffect(() => {
    // Keyboard listener for desktop arrow keys
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevReel();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextReel();
      }
    };
    
    // Refresh reels and rotate seen pool
    const handleRefresh = () => {
      if (reelsContainerRef.current) {
        reelsContainerRef.current.scrollTop = 0;
      }
      setVisibleCount(5);
      setLoading(true);
      setTimeout(() => {
        setSeenIds(getSeenReelIds());
        setReels(prev => [...prev].sort(() => Math.random() - 0.5));
        setLoading(false);
      }, 200);
    };

    const handlePrivacyUpdate = (e: any) => {
      const { id, privacy, isPrivate } = e.detail || {};
      if (id) {
        setReels(prev => prev.map(r => r.id === id ? { ...r, privacy, isPrivate } : r));
      }
    };

    const handleNotInterested = (e: any) => {
      const { id } = e.detail || {};
      if (id) {
        setReels(prev => prev.filter(r => r.id !== id));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('refreshReels', handleRefresh);
    window.addEventListener('reelPrivacyUpdated', handlePrivacyUpdate);
    window.addEventListener('reelNotInterested', handleNotInterested);
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('refreshReels', handleRefresh);
      window.removeEventListener('reelPrivacyUpdated', handlePrivacyUpdate);
      window.removeEventListener('reelNotInterested', handleNotInterested);
      if (activeReelTimerRef.current) clearTimeout(activeReelTimerRef.current);
    };
  }, [handlePrevReel, handleNextReel]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const currentTarget = e.currentTarget;
    if (!scrollTickingRef.current) {
      scrollTickingRef.current = true;
      requestAnimationFrame(() => {
        scrollTickingRef.current = false;
        const { scrollTop, scrollHeight, clientHeight } = currentTarget;
        if (scrollTop + clientHeight >= scrollHeight - 1200) {
          setVisibleCount(prev => prev + 5);
        }

        // Determine current index to update drawer & mark reel as seen after 2.5 seconds
        if (clientHeight > 0) {
          const activeIdx = Math.round(scrollTop / clientHeight);
          const pending = programmaticTargetRef.current;
          if (pending && Date.now() < pending.until && activeIdx !== pending.index) {
            return;
          }
          if (pending && activeIdx === pending.index) {
            programmaticTargetRef.current = null;
          }
          setActiveIndex(prev => (prev === activeIdx ? prev : activeIdx));
          if (activeReelTimerRef.current) clearTimeout(activeReelTimerRef.current);
          activeReelTimerRef.current = setTimeout(() => {
            const activeReel = reels[activeIdx];
            if (activeReel?.id) {
              markReelAsSeen(activeReel.id);
            }
          }, 2500);
        }
      });
    }
  }, [reels]);

  useEffect(() => {
    if (!currentUser) return;
    const unsubscribe = subscribeReels((fetchedReels) => {
      setCachedReels(fetchedReels.slice(0, 30));
      setReels(prev => {
        if (!initialLoadDone.current && prev.length === 0) {
          initialLoadDone.current = true;
          return fetchedReels;
        } else if (prev.length === 0) {
          return fetchedReels;
        } else {
          const prevMap = new Map(prev.map(r => [r.id, true]));
          const newReels = fetchedReels.filter(r => !prevMap.has(r.id));
          const updatedPrev = prev.map(r => fetchedReels.find(f => f.id === r.id) || r).filter(r => fetchedReels.some(f => f.id === r.id));
          return [...newReels, ...updatedPrev];
        }
      });
      setLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser, setCachedReels]);

  // The page stays mounted when the user opens another screen, so the sound
  // has to be stopped explicitly. Otherwise the reels keep playing in the
  // background.
  useEffect(() => {
    const stopAll = () => {
      try {
        document.querySelectorAll('video').forEach((v) => {
          try { v.pause(); } catch (e) {}
        });
        document.querySelectorAll('audio').forEach((a) => {
          try { a.pause(); } catch (e) {}
        });
      } catch (e) {}
    };
    window.addEventListener('ennvo:page-hidden', stopAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopAll();
    });
    return () => {
      window.removeEventListener('ennvo:page-hidden', stopAll);
    };
  }, []);

  const [liveRankingConfig, setLiveRankingConfig] = useState<RankingAlgorithmConfig>(
    () => getCachedAppConfig().rankingConfig
  );

  useEffect(() => {
    const unsub = subscribeAppConfig((cfg) => {
      if (cfg?.rankingConfig) setLiveRankingConfig(cfg.rankingConfig);
    });
    return () => unsub();
  }, []);

  const { filteredReels, allCaughtUp } = useMemo(() => {
    const notInterested = getNotInterestedIds();
    let rawList = reels.filter(
      (r) => r.privacy !== 'private' && !(r as any).isPrivate && (r as any).status !== 'hidden' && !notInterested.has(r.id)
    );

    const dedupeMap = new Map<string, typeof reels[0]>();
    rawList.forEach((item) => {
      if (!dedupeMap.has(item.id)) dedupeMap.set(item.id, item);
    });
    let list = Array.from(dedupeMap.values());

    if (activeTab === 'following') {
      list = list.filter((r) => followingSet.has(r.authorId));
    }

    if (selectedCategory !== 'All') {
      list = list.filter((r) => {
        const txt = (r.text || '').toLowerCase();
        const cat =
          r.category ||
          (txt.includes('music')
            ? 'Music'
            : txt.includes('funny')
            ? 'Comedy'
            : txt.includes('game')
            ? 'Gaming'
            : txt.includes('tech')
            ? 'Tech'
            : txt.includes('life')
            ? 'Lifestyle'
            : 'Trending');
        return cat.toLowerCase() === selectedCategory.toLowerCase();
      });
    }

    const useClips = activeTab === 'forYou' && selectedCategory === 'All' ? photoLabClips : [];
    const rankingWeights = liveRankingConfig || getCachedAppConfig().rankingConfig;
    const smart = buildSmartReelQueue({
      realReels: list,
      photoLabClips: useClips,
      state: algoState,
      maxPhotoLabClips: rankingWeights?.maxPhotoLabClips ?? 6,
      weights: rankingWeights,
    });

    return { filteredReels: smart.queue, allCaughtUp: smart.allCaughtUp };
  }, [reels, activeTab, followingSet, selectedCategory, algoState, photoLabClips, seenIds, liveRankingConfig]);

  // Persist watch progress when the user spends time on a reel
  useEffect(() => {
    const current = filteredReels[activeIndex];
    if (!current?.id) return;
    const timer = window.setTimeout(() => {
      setAlgoState((prev) => {
        const next = recordReelInteraction(prev, {
          reelId: current.id,
          authorId: current.authorId,
          completionRatio: 0.75,
        });
        try {
          localStorage.setItem(REEL_ALGO_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [activeIndex, filteredReels]);


  const activeReel = useMemo(() => {
    if (filteredReels.length === 0) return null;
    const clampedIdx = Math.min(filteredReels.length - 1, Math.max(0, activeIndex));
    return filteredReels[clampedIdx] || filteredReels[0];
  }, [filteredReels, activeIndex]);

  const showDesktopDrawer = isDesktopViewport && isDesktopReelCommentsOpen && !!activeReel;

  if (reels.length === 0 && !loading) {
    return (
      <div className="h-full w-full bg-white dark:bg-[#08080a] flex flex-col items-center justify-center text-gray-900 dark:text-white p-4">
        <Play className="w-16 h-16 mb-4 text-sky-400/70" />
        <h2 className="text-xl font-normal mb-2">No reels yet</h2>
        <p className="text-slate-500 dark:text-slate-400 text-center mb-6">Be the first to share a reel!</p>
        <button 
          onClick={() => pushPage('create')}
          className="bg-[#0a84ff] hover:bg-[#0077ed] text-white font-normal px-8 py-3 rounded-full transition-all"
        >
          Create Reel
        </button>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-black md:bg-white dark:md:bg-[#08080a] overflow-hidden relative antialiased flex">
      {/* Subtle Feed-Matching Top Sky Wash on Desktop */}
      <div
        className="hidden md:block pointer-events-none fixed top-0 left-0 right-0 h-[260px] bg-gradient-to-b from-sky-400/[0.12] via-blue-500/[0.04] to-transparent dark:from-blue-600/[0.18] dark:via-blue-900/[0.05] dark:to-transparent z-0"
        aria-hidden="true"
      />
      {/* New User Welcome Message on Reels (Sleek, Non-Bold, Smooth, No Lag) */}
      <AnimatePresence>
        {showWelcomeGreeting && welcomeName && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="absolute inset-0 z-[60] flex flex-col items-center justify-center p-5 text-center bg-black/85 backdrop-blur-sm transform-gpu select-none"
          >
            {/* Soft Ambient Light (Static GPU layer, 0 lag) */}
            <div 
              className="absolute inset-0 pointer-events-none opacity-40 transform-gpu"
              style={{
                background: 'radial-gradient(circle at 50% 40%, rgba(56, 189, 248, 0.25) 0%, rgba(139, 92, 246, 0.15) 45%, transparent 70%)'
              }}
            />

            {/* Fresh, Rounded Soft Card */}
            <motion.div
              initial={{ scale: 0.92, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', damping: 26, stiffness: 340 }}
              className="relative z-10 max-w-[340px] sm:max-w-[380px] w-full p-6 sm:p-7 rounded-[32px] bg-[#0b101e]/90 border border-white/15 shadow-[0_25px_60px_rgba(0,0,0,0.6)] flex flex-col items-center text-center space-y-4.5 transform-gpu"
            >
              {/* App Icon Container */}
              <div className="relative">
                <div className="w-19 h-19 rounded-full bg-gradient-to-tr from-sky-400 via-indigo-500 to-pink-500 p-[1.5px] shadow-[0_8px_25px_rgba(56,189,248,0.35)]">
                  <div className="w-full h-full bg-[#0a0f1d] rounded-full flex items-center justify-center overflow-hidden">
                    <img src="/icon-192.png?v=8" alt="Ennvo" className="w-13 h-13 rounded-full object-cover" />
                  </div>
                </div>
                <div className="absolute -top-1 -right-1 text-amber-300">
                  <Sparkles className="w-5 h-5 fill-amber-300" />
                </div>
              </div>

              {/* Text Greeting */}
              <div className="space-y-1.5 w-full">
                <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300 text-xs font-normal">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping" />
                  <span>Welcome to Ennvo Community</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-normal text-white tracking-tight">
                  Hi, <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-teal-300 to-pink-400 font-medium">{welcomeName}!</span>
                </h2>
                <p className="text-xs sm:text-[13px] text-gray-300 font-normal leading-relaxed max-w-xs mx-auto">
                  Your account is live! Swipe up anytime to explore viral reels, share your thoughts, and connect with friends.
                </p>
              </div>

              {/* Fresh Feature Badges */}
              <div className="flex items-center justify-center gap-2 pt-1 pb-1 flex-wrap">
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300 font-normal">
                  🎬 HD Reels
                </span>
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300 font-normal">
                  ⚡ Instant Chat
                </span>
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300 font-normal">
                  📞 HD Calls
                </span>
              </div>

              {/* Start Watching Reels Button */}
              <button
                type="button"
                onClick={handleDismissWelcome}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-medium text-sm shadow-[0_10px_25px_rgba(56,189,248,0.35)] flex items-center justify-center space-x-2 cursor-pointer transition-all"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Start Watching Reels</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Top Navigation Tabs: "Following" & "For You" - Extremely close together, NO vertical line divider, Spring animation */}
      <div 
        className={`absolute top-0 left-0 right-0 z-40 flex items-center justify-center pt-[max(calc(var(--app-safe-top)+10px),14px)] pb-2 select-none pointer-events-none transition-opacity duration-200 lg:hidden ${
          isReelsCleanZoom ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center space-x-1 pointer-events-auto select-none">
          <motion.button
            type="button"
            onClick={() => setActiveTab('following')}
            animate={{ 
              scale: activeTab === 'following' ? 1.05 : 0.85, 
              y: activeTab === 'following' ? 0 : 3,
              opacity: activeTab === 'following' ? 1 : 0.55
            }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="px-1 py-0.5 text-[13.5px] font-bold text-white relative flex flex-col items-center cursor-pointer select-none"
          >
            <span>Following</span>
            {activeTab === 'following' && (
              <motion.span 
                layoutId="reelsActiveTabIndicator"
                className="w-4 h-[2.5px] bg-white rounded-full mt-0.5 shadow-xs" 
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              />
            )}
          </motion.button>

          <motion.button
            type="button"
            onClick={() => setActiveTab('forYou')}
            animate={{ 
              scale: activeTab === 'forYou' ? 1.05 : 0.85, 
              y: activeTab === 'forYou' ? 0 : 3,
              opacity: activeTab === 'forYou' ? 1 : 0.55
            }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="px-1 py-0.5 text-[13.5px] font-bold text-white relative flex flex-col items-center cursor-pointer select-none"
          >
            <span>For You</span>
            {activeTab === 'forYou' && (
              <motion.span 
                layoutId="reelsActiveTabIndicator"
                className="w-4 h-[2.5px] bg-white rounded-full mt-0.5 shadow-xs" 
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              />
            )}
          </motion.button>
        </div>
      </div>

      {/* PC Only Clean 2D Up/Down Navigation Floating Controller (Lag-Free, Zero Black Glow) */}
      <div className={`hidden md:flex flex-col items-center fixed right-4 lg:right-7 top-1/2 -translate-y-1/2 z-50 reels-pc-glass-nav p-1 rounded-full select-none shadow-none pointer-events-auto transition-opacity duration-200 ${isReelsCleanZoom ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <button 
          type="button"
          onClick={handlePrevReel}
          title="Previous Reel (Arrow Up)"
          aria-label="Previous Reel"
          className="w-9.5 h-9.5 rounded-full flex items-center justify-center text-gray-800 dark:text-white hover:bg-sky-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ChevronUp className="w-5 h-5 stroke-[2.1]" />
        </button>
        <div className="w-4 h-[1px] bg-sky-200/70 dark:bg-white/10 my-0.5" />
        <button 
          type="button"
          onClick={handleNextReel}
          title="Next Reel (Arrow Down)"
          aria-label="Next Reel"
          className="w-9.5 h-9.5 rounded-full flex items-center justify-center text-gray-800 dark:text-white hover:bg-sky-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ChevronDown className="w-5 h-5 stroke-[2.1]" />
        </button>
      </div>

      {/* Left Stage: Video Viewport (Search removed on Home Reels page) */}
      <div className="flex-1 min-w-0 h-full relative z-10">
        <div 
          id="global-reels-container"
          ref={reelsContainerRef}
          onScroll={handleScroll}
          className="h-full w-full overflow-y-auto reels-scroll-viewport no-scrollbar bg-black md:bg-transparent overscroll-y-contain select-none"
          style={{ 
            scrollSnapType: 'y mandatory', 
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-y'
          }}
        >
          {filteredReels.length === 0 && activeTab === 'following' ? (
            <div className="h-full w-full flex flex-col items-center justify-center bg-black md:bg-transparent text-white md:text-slate-800 dark:md:text-white p-6 text-center">
              <UserPlus className="w-16 h-16 mb-4 opacity-50" />
              <h2 className="text-xl font-normal mb-2">No following reels</h2>
              <p className="opacity-65 mb-6">Follow some creators to see their content here!</p>
              <button type="button" onClick={() => setActiveTab('forYou')} className="bg-[#0a84ff] text-white px-8 py-2.5 rounded-full font-normal cursor-pointer">Discover Creators</button>
            </div>
          ) : (
            <>
              {filteredReels.slice(0, visibleCount).map((reel, index) => {
                const inWindow = Math.abs(index - activeIndex) <= REEL_WINDOW;
                return (
                  <div
                    key={reel.id}
                    className="reel-snap-item w-full h-full shrink-0 reel-cv"
                    style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
                  >
                    {inWindow ? (
                      <ReelItem reel={reel} isNext={index === activeIndex + 1} />
                    ) : (
                      <div className="w-full h-full bg-black md:bg-transparent" />
                    )}
                  </div>
                );
              })}
              {(allCaughtUp || filteredReels.length > 0) && (
                <div
                  className="reel-snap-item w-full h-full shrink-0 flex flex-col items-center justify-center bg-black/95 md:bg-slate-950/95 text-white p-6 text-center"
                  style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
                >
                  <Sparkles className="w-12 h-12 text-sky-400 mb-3" />
                  <h2 className="text-xl font-bold mb-1.5">You&rsquo;re all caught up!</h2>
                  <p className="text-xs text-slate-300 max-w-xs mb-6 leading-relaxed">
                    You&rsquo;ve finished watching the latest Ennvo reels and curated Photo Lab clips.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setAlgoState(EMPTY_REEL_ALGO_STATE);
                        try {
                          localStorage.removeItem(REEL_ALGO_STORAGE_KEY);
                        } catch {}
                        scrollToIndex(0);
                      }}
                      className="px-5 py-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Watch Again
                    </button>
                    <button
                      type="button"
                      onClick={() => pushPage('photo-lab')}
                      className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                    >
                      Explore Photo Lab
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Persistent Desktop Frameless Open-Canvas Right Comments Column */}
      <AnimatePresence initial={false}>
        {showDesktopDrawer && activeReel && (
          <motion.aside
            key="persistent-desktop-reel-comments"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 478, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: 'width, opacity' }}
            className="hidden md:flex shrink-0 h-full items-center justify-end overflow-hidden pr-[96px] lg:pr-[118px] z-20"
          >
            <motion.div
              initial={{ x: 18 }}
              animate={{ x: 0 }}
              exit={{ x: 18 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{ willChange: 'transform' }}
              className="w-[336px] lg:w-[360px] h-full shrink-0 py-4"
            >
              <DesktopReelCommentsDrawer
                reel={activeReel}
                onClose={() => setIsDesktopReelCommentsOpen(false)}
              />
            </motion.div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
