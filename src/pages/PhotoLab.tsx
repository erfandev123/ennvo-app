import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Download,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store';
import { PhotoLabSkeleton } from '../components/Skeletons';
import { LabUploadModal } from '../components/LabUploadModal';
import { fetchCommunityPhotoLabItems } from '../services/labService';
import { matchesSearchIndexItem } from '../utils/searchIndex';
import { trackSearchQueryTerm } from '../services/searchIndexService';
import {
  PHOTO_CATEGORIES,
  buildRelatedQuery,
  formatVideoDuration,
  getTopPhotoAffinityTerms,
  recordPhotoAffinityTerms,
  type PhotoCategory,
  type PhotoLabItem,
  type PhotoMediaFilter,
} from '../utils/photoLab';
import {
  getTopAffinityTerms,
  hydrateAffinityFromAccount,
  loadLocalAffinityProfile,
  pickRefreshDiscoveryQuery,
  rankDiscoveryItems,
  recordUnifiedAffinity,
} from '../utils/mediaAffinity';

const SAVED_PINS_KEY = 'ennvo_photo_lab_saved_v3';
const LIKED_PINS_KEY = 'ennvo_photo_lab_liked_v3';
const COMMENTS_KEY = 'ennvo_photo_lab_comments_v3';

interface PinComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatSecClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

/** Smooth HLS + MP4 fallback video player routed strictly through our private server proxy. */
function LabVideoPlayer({ item }: { item: PhotoLabItem }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  // Start muted so browsers allow instant autoplay reliably on open; users can unmute with one tap
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [useMp4Fallback, setUseMp4Fallback] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() =>
    item.durationMs && item.durationMs > 0 ? item.durationMs / 1000 : 0
  );

  const directVideoUrl = !item.videoHlsUrl && item.videoUrl ? item.videoUrl : '';
  const hlsProxyUrl = item.videoHlsUrl
    ? `/api/photo-lab/hls?url=${encodeURIComponent(item.videoHlsUrl)}`
    : '';
  const mp4ProxyUrl = item.videoHlsUrl
    ? `/api/photo-lab/video?url=${encodeURIComponent(item.videoHlsUrl)}&name=${encodeURIComponent(item.id.slice(0, 24))}`
    : '';

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setPlaying(false);
    setBuffering(true);
    setUseMp4Fallback(false);
    setVideoError(false);
    setCurrentTime(0);
    setDuration(item.durationMs && item.durationMs > 0 ? item.durationMs / 1000 : 0);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const startPlay = () => {
      video.muted = true;
      video
        .play()
        .then(() => {
          setPlaying(true);
          setBuffering(false);
        })
        .catch(() => {
          setPlaying(false);
          setBuffering(false);
        });
    };

    if (directVideoUrl) {
      video.src = directVideoUrl;
      video.load();
      startPlay();
      return;
    }

    if (!hlsProxyUrl) {
      setBuffering(false);
      setVideoError(true);
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: 20,
        maxMaxBufferLength: 40,
        lowLatencyMode: false,
        enableWorker: true,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(hlsProxyUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        startPlay();
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          hls.destroy();
          hlsRef.current = null;
          setUseMp4Fallback(true);
        }
      });
      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsProxyUrl;
      video.load();
      startPlay();
      return;
    }

    setUseMp4Fallback(true);
  }, [item.id, item.durationMs, directVideoUrl, hlsProxyUrl]);

  useEffect(() => {
    if (!useMp4Fallback || !videoRef.current || !mp4ProxyUrl) return;
    const video = videoRef.current;
    setBuffering(true);
    setVideoError(false);
    video.src = mp4ProxyUrl;
    video.load();
    video
      .play()
      .then(() => {
        setPlaying(true);
        setBuffering(false);
      })
      .catch(() => {
        setPlaying(false);
        setBuffering(false);
      });
  }, [useMp4Fallback, mp4ProxyUrl]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  const togglePlay = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        if (!next && videoRef.current.paused) {
          videoRef.current.play().then(() => setPlaying(true)).catch(() => {});
        }
      }
      return next;
    });
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const v = videoRef.current;
    const nextTime = Number(e.target.value);
    if (v && Number.isFinite(nextTime)) {
      v.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  return (
    <div
      onClick={togglePlay}
      className="relative w-full h-full min-h-[300px] bg-black flex items-center justify-center rounded-2xl overflow-hidden group cursor-pointer select-none"
    >
      <video
        ref={videoRef}
        poster={item.thumbUrl}
        loop
        playsInline
        autoPlay
        muted={muted}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
        }}
        onPause={() => setPlaying(false)}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
          setBuffering(false);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime);
          if (Number.isFinite(v.duration) && v.duration > 0 && duration !== v.duration) {
            setDuration(v.duration);
          }
        }}
        onError={() => {
          if (!useMp4Fallback && mp4ProxyUrl) {
            setUseMp4Fallback(true);
          } else {
            setBuffering(false);
            setVideoError(true);
          }
        }}
        className="max-h-[76vh] w-full object-contain bg-black"
      />

      {/* Top-right Sound Toggle */}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute video' : 'Mute video'}
        className="absolute top-3 right-3 h-9 px-3 rounded-full bg-black/65 hover:bg-black/80 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer z-20 transition-colors"
      >
        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
        <span className="hidden sm:inline">{muted ? 'Sound off' : 'Sound on'}</span>
      </button>

      {/* Buffering Indicator */}
      {buffering && !videoError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 z-10">
          <span className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
          </span>
        </div>
      )}

      {/* Center Play Overlay when Paused or Errored */}
      {!playing && !buffering && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center pointer-events-auto cursor-pointer z-10"
        >
          <span className="w-16 h-16 rounded-full bg-white/92 text-slate-950 flex items-center justify-center shadow-2xl transition-transform hover:scale-105">
            <Play className="w-7 h-7 fill-slate-950 ml-1" />
          </span>
        </button>
      )}

      {/* Sleek Bottom Video Bar (custom controls because webkit default controls are globally hidden) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3.5 pt-6 pb-3 flex items-center gap-2.5"
      >
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause video' : 'Play video'}
          className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {playing ? <Pause className="w-3.5 h-3.5 fill-white" /> : <Play className="w-3.5 h-3.5 fill-white ml-0.5" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.1}
          value={Math.min(currentTime, Math.max(duration, 0.1))}
          onChange={handleSeek}
          aria-label="Seek video"
          className="flex-1 h-1.5 accent-[#0a84ff] cursor-pointer"
        />
        <span className="text-[11px] font-medium text-white/85 tabular-nums shrink-0">
          {formatSecClock(currentTime)} / {formatSecClock(duration)}
        </span>
      </div>
    </div>
  );
}

export default function PhotoLab() {
  const { appTheme, backPage, pushPage, currentUser } = useAppStore(
    useShallow((s: any) => ({
      appTheme: s.appTheme,
      backPage: s.backPage,
      pushPage: s.pushPage,
      currentUser: s.currentUser,
    }))
  );

  const [category, setCategory] = useState<PhotoCategory>('all');
  const [mediaFilter, setMediaFilter] = useState<PhotoMediaFilter>('all');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ text: string; label?: string; image?: string }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [trendingTerms, setTrendingTerms] = useState<string[]>([]);

  const [items, setItems] = useState<PhotoLabItem[]>([]);
  const [uploadedItems, setUploadedItems] = useState<PhotoLabItem[]>([]);
  const [cursor, setCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [refreshSeed, setRefreshSeed] = useState<number>(() => Math.floor(Date.now() % 10000));
  const refreshCountRef = useRef(0);

  const [savedPins, setSavedPins] = useState<PhotoLabItem[]>(() => loadJson<PhotoLabItem[]>(SAVED_PINS_KEY, []));
  const [likedIds, setLikedIds] = useState<string[]>(() => loadJson<string[]>(LIKED_PINS_KEY, []));
  const [commentsById, setCommentsById] = useState<Record<string, PinComment[]>>(() =>
    loadJson<Record<string, PinComment[]>>(COMMENTS_KEY, {})
  );

  // Detail viewer state (NO editor!)
  const [activePin, setActivePin] = useState<PhotoLabItem | null>(null);
  const [relatedPins, setRelatedPins] = useState<PhotoLabItem[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const loadingMoreRef = useRef(false);
  const fetchGenRef = useRef(0);
  const cursorRef = useRef('');
  const hasMoreRef = useRef(false);

  const savedIdSet = useMemo(() => new Set(savedPins.map((p) => p.id)), [savedPins]);
  const likedIdSet = useMemo(() => new Set(likedIds), [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_PINS_KEY, JSON.stringify(savedPins.slice(0, 80)));
    } catch {}
  }, [savedPins]);

  useEffect(() => {
    try {
      localStorage.setItem(LIKED_PINS_KEY, JSON.stringify(likedIds.slice(0, 200)));
    } catch {}
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(COMMENTS_KEY, JSON.stringify(commentsById));
    } catch {}
  }, [commentsById]);

  // Load BD-default trending terms once
  useEffect(() => {
    fetch('/api/photo-lab/trending')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.trending)) setTrendingTerms(d.trending.slice(0, 8));
      })
      .catch(() => {});
  }, []);

  // Debounced live autocomplete suggestions
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      fetch(`/api/photo-lab/suggest?q=${encodeURIComponent(trimmed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.suggestions)) setSuggestions(d.suggestions);
        })
        .catch(() => {});
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Load community uploaded Photo Lab pins once
  useEffect(() => {
    let cancelled = false;
    fetchCommunityPhotoLabItems()
      .then((uploaded) => {
        if (cancelled || !uploaded.length) return;
        setUploadedItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...uploaded.filter((p) => !seen.has(p.id))];
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch pins with pagination (live upstream, zero demo fallback)
  const fetchPins = useCallback(
    async (opts: { reset: boolean; nextCursor?: string; overrideQuery?: string }) => {
      const q = opts.overrideQuery !== undefined ? opts.overrideQuery : submittedQuery;
      if (category === 'saved') return;
      if (!opts.reset && (loadingMoreRef.current || !hasMoreRef.current)) return;

      const reqGen = opts.reset ? ++fetchGenRef.current : fetchGenRef.current;

      if (opts.reset) {
        setLoading(true);
        setLoadFailed(false);
        cursorRef.current = '';
        hasMoreRef.current = false;
        loadingMoreRef.current = false;
      } else {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      const activeCursor = opts.reset ? '' : opts.nextCursor || cursorRef.current;
      const profile = loadLocalAffinityProfile();
      const topTerms = getTopAffinityTerms(profile.photoTerms, 3);
      const affinityParam =
        !q && category === 'all' && opts.reset
          ? (() => {
              const legacy = getTopPhotoAffinityTerms(3);
              const merged = Array.from(new Set([...topTerms, ...legacy])).slice(0, 3);
              if (refreshCountRef.current > 0) {
                const rot = pickRefreshDiscoveryQuery(merged, refreshCountRef.current);
                return `&affinity=${encodeURIComponent(rot)}`;
              }
              return merged.length > 0 ? `&affinity=${encodeURIComponent(merged.join(','))}` : '';
            })()
          : '';
      const endpoint = q
        ? `/api/photo-lab/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&media=${mediaFilter}${activeCursor ? `&cursor=${encodeURIComponent(activeCursor)}` : ''}`
        : `/api/photo-lab/featured?category=${encodeURIComponent(category)}&media=${mediaFilter}${affinityParam}${activeCursor ? `&cursor=${encodeURIComponent(activeCursor)}` : ''}`;

      try {
        const resp = await fetch(endpoint);
        if (!resp.ok) throw new Error('load');
        const data = await resp.json();
        if (reqGen !== fetchGenRef.current) return;

        const incomingRaw: PhotoLabItem[] = Array.isArray(data?.items) ? data.items : [];
        const incoming =
          opts.reset && !q
            ? rankDiscoveryItems(incomingRaw, profile, refreshSeed + refreshCountRef.current * 37)
            : incomingRaw;
        if (opts.reset) {
          setItems(incoming);
          setLoadFailed(incoming.length === 0 && Boolean(data?.source === 'empty'));
        } else {
          setItems((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const unique = incoming.filter((p) => !seen.has(p.id));
            return unique.length > 0 ? [...prev, ...unique] : prev;
          });
        }
        const nextCur = data?.cursor ? String(data.cursor) : '';
        const nextMore = Boolean(data?.hasMore && nextCur);
        cursorRef.current = nextCur;
        hasMoreRef.current = nextMore;
        setCursor(nextCur);
        setHasMore(nextMore);
      } catch {
        if (reqGen !== fetchGenRef.current) return;
        if (opts.reset) {
          setItems([]);
          setLoadFailed(true);
          cursorRef.current = '';
          hasMoreRef.current = false;
          setCursor('');
          setHasMore(false);
        } else {
          // Keep current items and allow manual retry if a scroll page transiently failed
          hasMoreRef.current = Boolean(cursorRef.current);
          setHasMore(Boolean(cursorRef.current));
        }
      } finally {
        if (reqGen === fetchGenRef.current) {
          setLoading(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [category, mediaFilter, submittedQuery]
  );

  useEffect(() => {
    if (category === 'saved') {
      setLoading(false);
      return;
    }
    scrollContainerRef.current?.scrollTo({ top: 0 });
    fetchPins({ reset: true });
  }, [category, mediaFilter, submittedQuery, fetchPins]);

  // Smooth Infinite Scroll: IntersectionObserver + passive scroll fallback so more pins ALWAYS load
  useEffect(() => {
    if (category === 'saved' || !hasMore || !cursor || loading) return;
    const sentinel = loadMoreSentinelRef.current;
    const root = scrollContainerRef.current;

    const triggerLoadMore = () => {
      if (!loadingMoreRef.current && hasMoreRef.current && cursorRef.current) {
        fetchPins({ reset: false, nextCursor: cursorRef.current });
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
        { root, rootMargin: '900px 0px', threshold: 0.01 }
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
  }, [category, hasMore, cursor, loading, fetchPins]);

  // Load related pins whenever a photo or video is opened
  useEffect(() => {
    if (!activePin) {
      setRelatedPins([]);
      return;
    }
    let cancelled = false;
    setRelatedLoading(true);
    const relQ = buildRelatedQuery(activePin);
    fetch(`/api/photo-lab/related?q=${encodeURIComponent(relQ)}&exclude=${encodeURIComponent(activePin.id)}&limit=20`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        setRelatedPins(Array.isArray(d?.items) ? d.items : []);
      })
      .catch(() => {
        if (!cancelled) setRelatedPins([]);
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false);
      });

    detailScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    return () => {
      cancelled = true;
    };
  }, [activePin]);

  useEffect(() => {
    if (!activePin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePin(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePin]);

  const showNotice = (msg: string) => {
    setShareToast(msg);
    window.setTimeout(() => setShareToast(null), 2200);
  };

  useEffect(() => {
    if (currentUser?.uid) {
      hydrateAffinityFromAccount(currentUser.uid).catch(() => {});
    }
  }, [currentUser?.uid]);

  const toggleSave = (item: PhotoLabItem) => {
    setSavedPins((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      if (!exists) {
        recordUnifiedAffinity(
          { domain: 'photo', signal: 'save', terms: [item.title, item.category], category: item.category, itemId: item.id },
          currentUser?.uid
        );
      }
      return exists ? prev.filter((p) => p.id !== item.id) : [item, ...prev];
    });
  };

  const toggleLike = (id: string) => {
    const matched = items.find((p) => p.id === id) || uploadedItems.find((p) => p.id === id);
    if (matched) {
      recordUnifiedAffinity(
        { domain: 'photo', signal: 'like', terms: [matched.title, matched.category], category: matched.category, itemId: matched.id },
        currentUser?.uid
      );
    }
    setLikedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (category === 'saved') setCategory('all');
    const clean = query.trim();
    if (clean) {
      recordPhotoAffinityTerms([clean]);
      recordUnifiedAffinity({ domain: 'photo', signal: 'search', terms: [clean] }, currentUser?.uid);
      trackSearchQueryTerm(clean);
    }
    refreshCountRef.current += 1;
    setRefreshSeed((s) => s + 17);
    setSubmittedQuery(clean);
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePin || !commentText.trim()) return;
    const next: PinComment = {
      id: `c-${Date.now()}`,
      author: currentUser?.name || 'You',
      text: commentText.trim(),
      createdAt: Date.now(),
    };
    setCommentsById((prev) => ({
      ...prev,
      [activePin.id]: [...(prev[activePin.id] || []), next],
    }));
    setCommentText('');
  };

  const handleShare = async (item: PhotoLabItem) => {
    const shareText = `${item.title} — found on Ennvo Photo Lab`;
    const shareUrl = `${window.location.origin}/photo-lab?pin=${encodeURIComponent(item.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text: shareText, url: shareUrl });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showNotice('Link copied to clipboard');
    } catch {
      showNotice('Ready to share');
    }
  };

  const handleSendToChat = async (item: PhotoLabItem) => {
    try {
      await navigator.clipboard.writeText(`${item.title} — ${item.url}`);
    } catch {}
    setActivePin(null);
    pushPage('messages');
    showNotice('Copied — paste in chat');
  };

  const getDownloadHref = (item: PhotoLabItem) => {
    if (item.source === 'uploaded') {
      return item.videoUrl || item.url;
    }
    const safeName = item.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 36) || 'ennvo_media';
    if (item.isVideo && item.videoHlsUrl) {
      return `/api/photo-lab/video?url=${encodeURIComponent(item.videoHlsUrl)}&name=${encodeURIComponent(safeName)}&download=1`;
    }
    return `/api/photo-lab/download?url=${encodeURIComponent(item.url)}&name=${encodeURIComponent(safeName)}`;
  };

  const handleDownload = async (item: PhotoLabItem) => {
    if (downloadingId === item.id) return;
    const href = getDownloadHref(item);
    const safeBase = item.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 36) || 'ennvo_media';
    const fallbackExt = item.isVideo ? 'mp4' : 'jpg';
    setDownloadingId(item.id);
    showNotice('Downloading...');

    try {
      const resp = await fetch(href);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const disp = resp.headers.get('content-disposition') || '';
      const nameMatch = /filename="([^"]+)"/i.exec(disp);
      const mime = blob.type || '';
      const mimeExt = mime.includes('mp4')
        ? 'mp4'
        : mime.includes('webm')
        ? 'webm'
        : mime.includes('png')
        ? 'png'
        : mime.includes('webp')
        ? 'webp'
        : fallbackExt;
      const filename = nameMatch?.[1] || `${safeBase}.${mimeExt}`;

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
      showNotice('Saved to device');
    } catch {
      const a = document.createElement('a');
      a.href = href;
      a.download = `${safeBase}.${fallbackExt}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showNotice('Opening download');
    } finally {
      setDownloadingId(null);
    }
  };

  const visibleItems = useMemo(() => {
    if (category === 'saved') {
      const q = query.trim();
      return savedPins.filter((p) => {
        if (mediaFilter === 'video' && !p.isVideo) return false;
        if (mediaFilter === 'photo' && p.isVideo) return false;
        return !q || matchesSearchIndexItem(p as any, q);
      });
    }
    const q = submittedQuery.trim();
    const filteredUploads = uploadedItems.filter((p) => {
      if (mediaFilter === 'video' && !p.isVideo) return false;
      if (mediaFilter === 'photo' && p.isVideo) return false;
      if (category !== 'all' && category !== 'trending' && category !== 'videos' && p.category !== category) {
        return false;
      }
      if (category === 'videos' && !p.isVideo) return false;
      return !q || matchesSearchIndexItem(p as any, q);
    });
    const seen = new Set(filteredUploads.map((p) => p.id));
    return [...filteredUploads, ...items.filter((p) => !seen.has(p.id))];
  }, [category, savedPins, uploadedItems, items, query, submittedQuery, mediaFilter]);

  const activeComments = activePin ? commentsById[activePin.id] || [] : [];

  if (loading && category !== 'saved' && items.length === 0) {
    return <PhotoLabSkeleton dark={appTheme === 'dark'} />;
  }

  return (
    <div
      ref={scrollContainerRef}
      className="relative h-full w-full overflow-y-auto bg-[#f6f8fc] dark:bg-[#060b14] text-slate-900 dark:text-white pb-20 md:pb-16 md:pl-[104px]"
    >
      <div className="relative z-10 max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {/* Compact Headerless Top Row: Left controls + Upload + Right-aligned flat search bar */}
        <div className="relative z-30 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center justify-between md:justify-start gap-2 sm:gap-2.5 min-w-0">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={backPage}
                aria-label="Go back"
                className="md:hidden w-8.5 h-8.5 rounded-full flex items-center justify-center bg-white dark:bg-white/[0.08] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white cursor-pointer shrink-0 active:scale-95 transition-transform"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h1 className="text-[16.5px] sm:text-[21px] font-extrabold tracking-tight flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0">
                <span className="w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full bg-[#0a84ff] text-white inline-flex items-center justify-center shrink-0">
                  <ImageIcon className="w-3.5 h-3.5 stroke-[2.3]" />
                </span>
                <span>Photo Lab</span>
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* All / Photos / Videos segmented toggle */}
              <div className="inline-flex items-center p-0.5 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 shrink-0">
                {(['all', 'photo', 'video'] as PhotoMediaFilter[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMediaFilter(m)}
                    className={`h-7 px-2 sm:px-3 rounded-full text-[11px] sm:text-[11.5px] font-semibold capitalize transition-colors cursor-pointer ${
                      mediaFilter === m
                        ? 'bg-[#0a84ff] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {m === 'all' ? 'All' : m === 'photo' ? 'Photos' : 'Videos'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                data-testid="photo-lab-upload-btn"
                className="h-8 px-2.5 sm:px-3.5 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Upload</span>
              </button>
            </div>
          </div>

          <div className="relative w-full md:w-[350px] lg:w-[400px] shrink-0">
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
                  placeholder="Search photos or videos..."
                  aria-label="Search photos and videos"
                  className="flex-1 bg-transparent border-0 outline-none text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 min-w-0"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSubmittedQuery('');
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
                  Explore
                </button>
              </div>
            </form>

            {showSuggestions && (suggestions.length > 0 || (query.length < 2 && trendingTerms.length > 0)) && (
              <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0f172a] shadow-xl overflow-hidden py-2 z-40">
                <p className="px-4 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#0a84ff]">
                  {suggestions.length > 0 ? 'Suggestions' : 'Trending in Bangladesh'}
                </p>
                {(suggestions.length > 0
                  ? suggestions
                  : trendingTerms.map((t) => ({ text: t, label: '', image: '' }))
                ).map((s) => (
                  <button
                    key={s.text}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      recordPhotoAffinityTerms([s.text]);
                      setQuery(s.text);
                      setSubmittedQuery(s.text);
                      setCategory('all');
                      setShowSuggestions(false);
                    }}
                    className="w-full px-4 py-2 text-left text-sm flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    {s.image ? (
                      <img src={s.image} alt="" className="w-7 h-7 rounded-lg object-cover shrink-0" />
                    ) : (
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate font-medium">{s.text}</span>
                    {s.label && <span className="ml-auto text-[11px] text-slate-400 shrink-0">{s.label}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {PHOTO_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setCategory(cat.id);
                if (cat.id !== 'saved') setSubmittedQuery('');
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

        {/* Infinite Masonry Grid */}
        {loading ? (
          <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-3 space-y-3">
            {Array.from({ length: 15 }).map((_, i) => (
              <div
                key={i}
                className={`break-inside-avoid rounded-2xl bg-slate-200/80 dark:bg-white/[0.06] animate-pulse ${
                  i % 3 === 0 ? 'h-72' : i % 2 === 0 ? 'h-56' : 'h-48'
                }`}
              />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="py-20 px-4 text-center space-y-3 text-sm text-slate-500 dark:text-slate-400">
            <p>
              {loadFailed
                ? 'Could not reach Photo Lab right now.'
                : category === 'saved'
                ? 'No saved pins yet. Tap Save on any photo or video to keep it here.'
                : 'No photos or videos matched this view. Try Retry or For You.'}
            </p>
            {category !== 'saved' && (
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    refreshCountRef.current += 1;
                    setRefreshSeed((s) => s + 29);
                    fetchPins({ reset: true });
                  }}
                  className="h-9 px-4 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
                {(submittedQuery || category !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSubmittedQuery('');
                      setCategory('all');
                      setMediaFilter('all');
                    }}
                    className="h-9 px-4 rounded-full bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Browse For You
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-3 space-y-3">
            {visibleItems.map((item) => {
              const saved = savedIdSet.has(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    recordPhotoAffinityTerms(item.tags?.slice(0, 3) || [item.title]);
                    recordUnifiedAffinity(
                      { domain: 'photo', signal: 'click', terms: [item.title, ...(item.tags?.slice(0, 3) || [])], category: item.category, itemId: item.id },
                      currentUser?.uid
                    );
                    setActivePin(item);
                  }}
                  className="group relative break-inside-avoid rounded-2xl overflow-hidden bg-slate-200 dark:bg-white/[0.05] cursor-pointer shadow-xs hover:shadow-2xl transition-all duration-300"
                  style={{ aspectRatio: item.aspect }}
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (item.url && img.src !== item.url) {
                        img.src = item.url;
                      }
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />

                  {item.isVideo && (
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[10.5px] font-semibold inline-flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 fill-white" />
                      <span>{formatVideoDuration(item.durationMs)}</span>
                    </span>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-between p-2.5">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSave(item);
                        }}
                        className={`pointer-events-auto h-8 px-3.5 rounded-full text-xs font-bold shadow-md cursor-pointer transition-colors ${
                          saved ? 'bg-slate-900 text-white' : 'bg-sky-500 hover:bg-sky-600 text-white'
                        }`}
                      >
                        {saved ? 'Saved' : 'Save'}
                      </button>
                    </div>
                    <div>
                      <p className="text-white text-[12px] font-semibold line-clamp-2 leading-tight">{item.title}</p>
                      <p className="text-white/75 text-[10.5px] truncate mt-0.5">{item.photographer}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Infinite Scroll Sentinel + Graceful Manual Fallback */}
        {category !== 'saved' && hasMore && !loading && (
          <div ref={loadMoreSentinelRef} className="flex flex-col items-center justify-center py-6 gap-3">
            {loadingMore ? (
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-sky-500/12 text-sky-600 dark:text-sky-300 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
                <span>Loading more pins...</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fetchPins({ reset: false, nextCursor: cursor })}
                className="h-10 px-6 rounded-full bg-white/90 dark:bg-white/10 hover:bg-sky-50 dark:hover:bg-white/15 border border-slate-200/80 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Load more
              </button>
            )}
          </div>
        )}
      </div>

      {/* Elevated Cinema Pin Detail Viewer (Atmospheric Backdrop + Split Glass Card + More Like This) */}
      {activePin &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activePin.title}
            data-testid="photo-lab-detail-modal"
            className="fixed inset-0 z-[200] bg-[#05080f] text-white flex flex-col overflow-hidden"
            onClick={() => setActivePin(null)}
          >
            {/* Atmospheric Ambient Artwork Glow */}
            <img
              src={activePin.thumbUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 w-full h-full object-cover scale-125 blur-[95px] opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#05080f]/65 via-[#05080f]/82 to-[#05080f]"
            />

            <div
              ref={detailScrollRef}
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 w-full h-full overflow-y-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6"
            >
              <div className="max-w-6xl mx-auto space-y-10">
                {/* Clean Floating Top Bar */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setActivePin(null)}
                    className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 backdrop-blur-md cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownload(activePin)}
                      disabled={downloadingId === activePin.id}
                      className="h-10 px-4 rounded-full bg-white text-slate-950 hover:bg-sky-50 text-xs font-bold inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-70 transition-colors"
                    >
                      {downloadingId === activePin.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {downloadingId === activePin.id ? 'Saving...' : 'Download'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSave(activePin)}
                      className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        savedIdSet.has(activePin.id)
                          ? 'bg-emerald-500 text-white'
                          : 'bg-[#0a84ff] hover:bg-[#1a8fff] text-white'
                      }`}
                    >
                      {savedIdSet.has(activePin.id) ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                      <span>{savedIdSet.has(activePin.id) ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePin(null)}
                      aria-label="Close detail view"
                      className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center backdrop-blur-md cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Split Cinema Card */}
                <div className="rounded-[32px] overflow-hidden bg-[#0b1120]/90 border border-white/12 backdrop-blur-2xl shadow-[0_32px_90px_rgba(0,0,0,0.65)] grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
                  {/* Left: Full Crisp Artwork or Playable Video */}
                  <div className="bg-black/60 flex items-center justify-center min-h-[300px] max-h-[78vh] p-3 sm:p-5">
                    {activePin.isVideo ? (
                      <LabVideoPlayer key={activePin.id} item={activePin} />
                    ) : (
                      <img
                        src={activePin.url}
                        alt={activePin.title}
                        className="max-h-[74vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
                      />
                    )}
                  </div>

                  {/* Right: Creator Details, Social Bar & Comments */}
                  <div className="flex flex-col justify-between p-5 sm:p-7 gap-6 max-h-[78vh] overflow-y-auto">
                    <div className="space-y-5">
                      {/* Creator Row */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 text-white font-bold flex items-center justify-center text-sm uppercase shrink-0 shadow-md">
                            {(activePin.photographer || 'E').slice(0, 1)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate text-white">{activePin.photographer}</p>
                            <p className="text-[11.5px] text-sky-200/65 truncate">
                              {activePin.boardName || (activePin.isVideo ? 'Video Pin' : 'Photo Pin')}
                            </p>
                          </div>
                        </div>
                        {activePin.isVideo && (
                          <span className="px-2.5 py-1 rounded-full bg-sky-500/20 text-sky-300 text-[10.5px] font-bold shrink-0">
                            {formatVideoDuration(activePin.durationMs)}
                          </span>
                        )}
                      </div>

                      {/* Title & Description */}
                      <div className="space-y-2">
                        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug text-white">
                          {activePin.title}
                        </h2>
                        {activePin.description && activePin.description !== activePin.title && (
                          <p className="text-xs sm:text-[13.5px] text-slate-300 leading-relaxed">
                            {activePin.description}
                          </p>
                        )}
                      </div>

                      {/* Social Action Pill Row */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => toggleLike(activePin.id)}
                          aria-label="Like"
                          className={`h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            likedIdSet.has(activePin.id)
                              ? 'bg-[#0a84ff] text-white'
                              : 'bg-white/10 hover:bg-white/18 text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${likedIdSet.has(activePin.id) ? 'fill-white' : ''}`} />
                          <span>{likedIdSet.has(activePin.id) ? 'Liked' : 'Like'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => commentInputRef.current?.focus()}
                          aria-label="Comment"
                          className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/18 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{activeComments.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShare(activePin)}
                          aria-label="Share"
                          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendToChat(activePin)}
                          aria-label="Send in Chat"
                          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Comments Thread */}
                      <div className="pt-4 border-t border-white/10 space-y-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300/80">
                          Comments ({activeComments.length})
                        </p>
                        <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                          {activeComments.length === 0 ? (
                            <p className="text-xs text-slate-400">Be the first to share a thought on this pin.</p>
                          ) : (
                            activeComments.map((c) => (
                              <div key={c.id} className="rounded-2xl bg-white/[0.07] px-3.5 py-2.5 text-xs">
                                <span className="font-bold text-sky-200 mr-1.5">{c.author}</span>
                                <span className="text-slate-200">{c.text}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Comment Input */}
                    <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-3 border-t border-white/10">
                      <input
                        ref={commentInputRef}
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Add a comment..."
                        aria-label="Add a comment"
                        className="flex-1 h-11 px-4 rounded-full bg-white/10 text-xs text-white placeholder:text-slate-400 border-0 outline-none focus:ring-2 focus:ring-sky-400/50"
                      />
                      <button
                        type="submit"
                        disabled={!commentText.trim()}
                        className="h-11 px-5 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-bold cursor-pointer disabled:opacity-40 transition-colors"
                      >
                        Post
                      </button>
                    </form>
                  </div>
                </div>

                {/* Rich "More like this" Masonry Feed Below */}
                <section className="space-y-4 pb-10">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-400" />
                    <h3 className="text-lg sm:text-xl font-bold text-white">More like this</h3>
                  </div>
                  {relatedLoading ? (
                    <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-3 space-y-3">
                      {Array.from({ length: 10 }).map((_, i) => (
                        <div key={i} className="h-52 rounded-2xl bg-white/10 animate-pulse break-inside-avoid" />
                      ))}
                    </div>
                  ) : relatedPins.length === 0 ? (
                    <p className="text-sm text-white/60">No related items available right now.</p>
                  ) : (
                    <div className="columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-3 space-y-3">
                      {relatedPins.map((rel) => (
                        <div
                          key={`rel-${rel.id}`}
                          onClick={() => setActivePin(rel)}
                          className="group relative break-inside-avoid rounded-2xl overflow-hidden bg-white/10 cursor-pointer hover:shadow-2xl transition-shadow"
                          style={{ aspectRatio: rel.aspect }}
                        >
                          <img
                            src={rel.thumbUrl}
                            alt={rel.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          {rel.isVideo && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                              <Play className="w-2.5 h-2.5 fill-white" />
                              <span>{formatVideoDuration(rel.durationMs)}</span>
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>,
          document.body
        )}

      <LabUploadModal
        isOpen={uploadOpen}
        mode="photo"
        onClose={() => setUploadOpen(false)}
        onPublishedPhoto={(item) => {
          setUploadedItems((prev) => [item, ...prev.filter((p) => p.id !== item.id)]);
          setCategory('all');
          setActivePin(item);
          showNotice(item.isVideo ? 'Video published to Photo Lab' : 'Photo published to Photo Lab');
        }}
      />

      {shareToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[230] px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold shadow-xl">
            {shareToast}
          </div>,
          document.body
        )}
    </div>
  );
}
