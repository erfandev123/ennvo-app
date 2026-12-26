import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search as SearchIcon,
  Image as ImageIcon,
  Play,
  X,
  Clock,
  TrendingUp,
  Sparkles,
  MapPin,
  Navigation,
  Crosshair,
  Sun,
  Moon,
  Heart,
  Video,
  MessageCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Users
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store';
import { collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { followUser, unfollowUser } from '../services/followService';
import { updateUserProfile } from '../services/authService';
import { createConversation } from '../services/chatService';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { PostItem } from '../components/PostItem';
import { FacebookSearchSkeleton } from '../components/Skeletons';
import { useShallow } from 'zustand/react/shallow';
import {
  CITY_COORDINATE_PRESETS,
  filterUsersFast,
  filterDiscoveryItems,
  rankNearbyUsers,
  resolveLocationMeta,
  GeoCoords,
  RankedNearbyUser
} from '../utils/pcUiUtils';
import { formatCount, formatTime } from '../utils';
import { trackSearchQueryTerm, fetchTrendingSearchTerms } from '../services/searchIndexService';
import { matchesSearchIndexItem } from '../utils/searchIndex';

const triggerHaptic = (ms = 10) => {
  if (typeof window !== 'undefined' && window.navigator?.vibrate) {
    try {
      window.navigator.vibrate(ms);
    } catch (_) {}
  }
};

const POPULAR_TRENDS = [
  '#viral',
  '#design',
  '#reels',
  '#music',
  '#travel',
  '#photography',
  '#lifestyle',
  '#tech',
];

const SUGGESTED_KEYWORDS = [
  'trending reels',
  'minimal design',
  'music studio',
  'travel vlog',
  'photography',
  'dhaka',
];

const RADIUS_FILTERS: { label: string; km: number | null }[] = [
  { label: 'All distances', km: null },
  { label: '5 km', km: 5 },
  { label: '25 km', km: 25 },
  { label: '100 km', km: 100 },
];

// Deterministic nearby directory accounts used alongside Firestore & userCache so
// Nearby Friends & People search work immediately even in offline/demo preview mode.
const DEMO_DIRECTORY_USERS = [
  {
    uid: 'demo-creator-1',
    name: 'Maya Lin',
    username: 'mayalin',
    avatar: 'https://ui-avatars.com/api/?name=Maya+Lin&background=0ea5e9&color=fff',
    bio: 'UI/UX designer sharing daylight desk setups',
    isVerified: true,
    isOnline: true,
    location: 'Gulshan, Dhaka, Bangladesh',
    locationCity: 'Dhaka',
    locationCountry: 'Bangladesh',
    locationCoords: { lat: 23.7925, lng: 90.4078 },
  },
  {
    uid: 'demo-creator-4',
    name: 'Tariq Hasan',
    username: 'tariq_photo',
    avatar: 'https://ui-avatars.com/api/?name=Tariq+Hasan&background=0284c7&color=fff',
    bio: 'Street photographer & coffee lover',
    isVerified: false,
    isOnline: true,
    location: 'Dhanmondi, Dhaka, Bangladesh',
    locationCity: 'Dhaka',
    locationCountry: 'Bangladesh',
    locationCoords: { lat: 23.7461, lng: 90.3742 },
  },
  {
    uid: 'demo-creator-2',
    name: 'Rafiul Islam',
    username: 'rafiul',
    avatar: 'https://ui-avatars.com/api/?name=Rafiul+Islam&background=2563eb&color=fff',
    bio: 'Short film & road trip creator',
    isVerified: false,
    isOnline: false,
    location: 'Brahmanbaria, Bangladesh',
    locationCity: 'Brahmanbaria',
    locationCountry: 'Bangladesh',
    locationCoords: { lat: 23.9608, lng: 91.1115 },
  },
  {
    uid: 'demo-creator-3',
    name: 'Nadia Rahman',
    username: 'nadiarahman',
    avatar: 'https://ui-avatars.com/api/?name=Nadia+Rahman&background=38bdf8&color=fff',
    bio: 'Ambient producer & soundscapes',
    isVerified: true,
    isOnline: true,
    location: 'Sylhet, Bangladesh',
    locationCity: 'Sylhet',
    locationCountry: 'Bangladesh',
    locationCoords: { lat: 24.8949, lng: 91.8687 },
  },
  {
    uid: 'demo-creator-5',
    name: 'Zara Chowdhury',
    username: 'zarac',
    avatar: 'https://ui-avatars.com/api/?name=Zara+Chowdhury&background=1d4ed8&color=fff',
    bio: 'Architecture & travel stories',
    isVerified: true,
    isOnline: false,
    location: 'Chattogram, Bangladesh',
    locationCity: 'Chattogram',
    locationCountry: 'Bangladesh',
    locationCoords: { lat: 22.3569, lng: 91.7832 },
  },
];

// Bounded LRU cache for instant repeat search lookups
const searchCacheMap = new Map<string, { users: any[]; posts: any[] }>();
function setBoundedSearchCache(key: string, value: { users: any[]; posts: any[] }) {
  if (searchCacheMap.has(key)) searchCacheMap.delete(key);
  searchCacheMap.set(key, value);
  if (searchCacheMap.size > 40) {
    const oldest = searchCacheMap.keys().next().value;
    if (oldest !== undefined) searchCacheMap.delete(oldest);
  }
}

const AccountListCard = React.memo(
  ({
    user,
    onUserClick,
    onMessageClick,
    currentUser,
    isFollowing,
    distanceLabel,
  }: {
    user: any;
    onUserClick: (u: any) => void;
    onMessageClick?: (u: any) => void;
    currentUser: any;
    isFollowing: boolean;
    distanceLabel?: string | null;
  }) => {
    const [following, setFollowing] = useState(isFollowing);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      setFollowing(isFollowing);
    }, [isFollowing]);

    const handleFollowToggle = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!currentUser || loading) return;
      triggerHaptic(14);
      const nextState = !following;
      setFollowing(nextState);
      setLoading(true);
      try {
        if (!nextState) {
          await unfollowUser(currentUser.uid, user.uid);
        } else {
          await followUser(currentUser, user);
        }
      } catch (err) {
        console.error(err);
        setFollowing(!nextState);
      } finally {
        setLoading(false);
      }
    };

    const username =
      user.username || (user.name ? user.name.toLowerCase().replace(/\s+/g, '') : 'user');
    const locationStr = user.location || user.locationCity || '';

    return (
      <div
        onClick={() => {
          triggerHaptic(8);
          onUserClick(user);
        }}
        className="flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-[#11141b] border border-slate-200/80 dark:border-white/10 hover:border-sky-200 dark:hover:border-white/20 transition-colors cursor-pointer select-none"
      >
        <div className="relative w-11 h-11 shrink-0">
          <img
            src={
              user.avatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name || 'User')}&background=0a84ff&color=fff`
            }
            className="w-full h-full rounded-full object-cover bg-slate-100 dark:bg-white/10"
            alt={user.name || 'User'}
            referrerPolicy="no-referrer"
            loading="lazy"
          />
          {user.isOnline && (
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-white dark:border-[#11141b] rounded-full" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <h4 className="font-medium text-[14px] text-slate-900 dark:text-white truncate">
              {user.name || 'User'}
            </h4>
            {user.isVerified && <VerifiedBadge className="w-3.5 h-3.5 shrink-0" />}
          </div>
          <p className="text-[12px] text-slate-500 dark:text-slate-400 font-normal truncate mt-0.5">
            <span>@{username}</span>
            {distanceLabel ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#0a84ff] font-medium">{distanceLabel}</span>
              </>
            ) : locationStr ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{locationStr}</span>
              </>
            ) : null}
          </p>
          {locationStr && distanceLabel && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5 flex items-center gap-1">
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">{locationStr}</span>
            </p>
          )}
        </div>

        {currentUser?.uid !== user.uid && (
          <div className="flex items-center gap-1.5 shrink-0">
            {onMessageClick && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMessageClick(user);
                }}
                aria-label={`Message ${user.name || 'user'}`}
                title="Message"
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-sky-50 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleFollowToggle}
              disabled={loading}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                following
                  ? 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15'
                  : 'bg-[#0a84ff] hover:bg-[#0077ed] text-white'
              }`}
            >
              {following ? 'Following' : 'Follow'}
            </button>
          </div>
        )}
      </div>
    );
  }
);

// Feed-style Post preview card (completely distinct from 9:16 Reels)
const SearchFeedPostCard = React.memo(
  ({ post, onClick }: { post: any; onClick: () => void }) => {
    const mediaUrl = post.media?.[0] || '';
    const isVideo =
      typeof mediaUrl === 'string' &&
      /\.(mp4|webm|mov|m4v|ogg)($|\?)/i.test(mediaUrl);

    return (
      <article
        onClick={() => {
          triggerHaptic(8);
          onClick();
        }}
        className="bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10 hover:border-sky-200 dark:hover:border-white/20 overflow-hidden transition-colors cursor-pointer select-none flex flex-col"
      >
        {/* Header */}
        <div className="px-3.5 pt-3 pb-2 flex items-center gap-2.5">
          <img
            src={
              post.authorAvatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(post.authorName || 'User')}&background=0a84ff&color=fff`
            }
            alt={post.authorName || 'Author'}
            className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-100 dark:bg-white/10"
            loading="lazy"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                {post.authorName || 'User'}
              </span>
              {post.authorIsVerified && <VerifiedBadge className="w-3.5 h-3.5 shrink-0" />}
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
              <span>{post.createdAt ? formatTime(post.createdAt) : 'Recent'}</span>
              {post.location && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{post.location}</span>
                </>
              )}
            </p>
          </div>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal flex items-center gap-1 shrink-0">
            <ImageIcon className="w-3.5 h-3.5 text-[#0a84ff]" />
            <span>Post</span>
          </span>
        </div>

        {/* Caption */}
        {post.text && (
          <p className="px-3.5 pb-2.5 text-[13px] font-normal text-slate-700 dark:text-slate-200 line-clamp-2 leading-relaxed">
            {post.text}
          </p>
        )}

        {/* Landscape 16:10 Media Preview */}
        {mediaUrl && (
          <div className="mx-3.5 mb-2.5 rounded-xl overflow-hidden bg-slate-100 dark:bg-black/60 aspect-[16/10] relative">
            {isVideo ? (
              <video
                src={mediaUrl}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={mediaUrl}
                alt={post.text || 'Post media'}
                className="w-full h-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        )}

        {/* Footer Engagement Summary */}
        <div className="px-3.5 pb-3 pt-1 mt-auto flex items-center justify-between text-[12px] text-slate-500 dark:text-slate-400 font-normal border-t border-slate-100 dark:border-white/5">
          <div className="flex items-center gap-4 pt-1.5">
            <span className="flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-[#0a84ff]" />
              <span>{formatCount(post.likesCount || 0)}</span>
            </span>
            <span className="flex items-center gap-1">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{formatCount(post.commentsCount || 0)}</span>
            </span>
          </div>
          <span className="pt-1.5 text-[11.5px] text-[#0a84ff] font-medium">Open post</span>
        </div>
      </article>
    );
  }
);

// Dedicated 9:16 Portrait Reel Tile (visually distinct from Feed Posts)
const SearchReelTile = React.memo(
  ({ reel, onClick }: { reel: any; onClick: () => void }) => {
    const mediaUrl = reel.media?.[0] || '';
    const thumbnail =
      reel.thumbnailUrl ||
      reel.thumbnail ||
      (mediaUrl && !/\.(mp4|webm|mov|m4v|ogg)($|\?)/i.test(mediaUrl) ? mediaUrl : null);

    return (
      <div
        onClick={() => {
          triggerHaptic(10);
          onClick();
        }}
        className="aspect-[9/16] rounded-2xl bg-slate-900 overflow-hidden relative group cursor-pointer select-none border border-slate-200/70 dark:border-white/10"
      >
        {thumbnail ? (
          <img
            src={thumbnail}
            alt={reel.text || 'Reel'}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : mediaUrl ? (
          <video
            src={mediaUrl}
            muted
            playsInline
            preload="metadata"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-900">
            <Video className="w-8 h-8 text-sky-400" />
          </div>
        )}

        {/* Top Reel Indicator */}
        <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/45 flex items-center justify-center text-white">
          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
        </div>

        {/* Bottom Caption & Author */}
        <div className="absolute inset-x-0 bottom-0 pt-10 pb-3 px-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <img
              src={
                reel.authorAvatar ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(reel.authorName || 'User')}&background=0a84ff&color=fff`
              }
              alt={reel.authorName || 'Author'}
              className="w-5 h-5 rounded-full object-cover shrink-0 border border-white/40"
              loading="lazy"
            />
            <span className="text-[12px] font-medium truncate">
              {reel.authorName || 'Creator'}
            </span>
            {reel.authorIsVerified && <VerifiedBadge className="w-3 h-3 shrink-0" />}
          </div>
          {reel.text && (
            <p className="text-[11px] text-white/85 line-clamp-2 mt-1 font-normal leading-snug">
              {reel.text}
            </p>
          )}
          <div className="flex items-center gap-2.5 text-[10.5px] text-white/80 mt-1.5 font-normal">
            <span className="flex items-center gap-1">
              <Play className="w-2.5 h-2.5 fill-white" />
              <span>{formatCount(reel.viewsCount || reel.likesCount || 0)}</span>
            </span>
            <span className="flex items-center gap-1">
              <Heart className="w-2.5 h-2.5 text-sky-400 fill-sky-400" />
              <span>{formatCount(reel.likesCount || 0)}</span>
            </span>
          </div>
        </div>
      </div>
    );
  }
);

export default function SearchPage() {
  const [activeTab, setActiveTab] = useState<'All' | 'Accounts' | 'Posts' | 'Reels' | 'Nearby'>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [remoteUsers, setRemoteUsers] = useState<any[]>([]);
  const [remotePosts, setRemotePosts] = useState<any[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<any[]>(DEMO_DIRECTORY_USERS);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedPostModalId, setSelectedPostModalId] = useState<string | null>(null);

  // Nearby Friends Controls
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);

  const [visibleCount, setVisibleCount] = useState(18);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const tabs: ('All' | 'Accounts' | 'Posts' | 'Reels' | 'Nearby')[] = [
    'All',
    'Accounts',
    'Posts',
    'Reels',
    'Nearby',
  ];

  const {
    setViewingUser,
    setViewingReel,
    setViewingReelList,
    pushPage,
    popPage,
    currentUser,
    setCurrentUser,
    userCache,
    cachedDiscovery,
    cachedFeed,
    cachedReels,
    setCachedDiscovery,
    followingIds,
    appTheme,
    setAppTheme,
    setActiveChat,
  } = useAppStore(
    useShallow((s: any) => ({
      setViewingUser: s.setViewingUser,
      setViewingReel: s.setViewingReel,
      setViewingReelList: s.setViewingReelList,
      pushPage: s.pushPage,
      popPage: s.popPage,
      currentUser: s.currentUser,
      setCurrentUser: s.setCurrentUser,
      userCache: s.userCache,
      cachedDiscovery: s.cachedDiscovery,
      cachedFeed: s.cachedFeed,
      cachedReels: s.cachedReels,
      setCachedDiscovery: s.setCachedDiscovery,
      followingIds: s.followingIds,
      appTheme: s.appTheme,
      setAppTheme: s.setAppTheme,
      setActiveChat: s.setActiveChat,
    }))
  );

  const followingSet = useMemo(() => new Set(followingIds || []), [followingIds]);

  const [userGeoLocation, setUserGeoLocation] = useState<{
    lat: number;
    lng: number;
    locationName: string;
  } | null>(() => {
    if (currentUser?.locationCoords) {
      return {
        lat: currentUser.locationCoords.lat,
        lng: currentUser.locationCoords.lng,
        locationName: currentUser.location || 'Dhaka, Bangladesh',
      };
    }
    try {
      const saved = localStorage.getItem('user_geo_loc');
      if (saved) return JSON.parse(saved);
    } catch {}
    if (currentUser?.location) {
      const resolved = resolveLocationMeta(currentUser.location);
      if (resolved.locationCoords) {
        return {
          lat: resolved.locationCoords.lat,
          lng: resolved.locationCoords.lng,
          locationName: resolved.location,
        };
      }
    }
    return null;
  });

  // Load Recent Searches
  useEffect(() => {
    try {
      const saved = localStorage.getItem('recent_searches');
      if (saved) setRecentSearches(JSON.parse(saved));
    } catch (_) {}
  }, []);

  const saveRecentSearch = useCallback((term: string) => {
    const cleanTerm = term.trim();
    if (!cleanTerm) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== cleanTerm.toLowerCase());
      const updated = [cleanTerm, ...filtered].slice(0, 8);
      try {
        localStorage.setItem('recent_searches', JSON.stringify(updated));
      } catch (_) {}
      return updated;
    });
  }, []);

  const removeRecentSearch = useCallback((termToRemove: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRecentSearches((prev) => {
      const updated = prev.filter((item) => item !== termToRemove);
      try {
        localStorage.setItem('recent_searches', JSON.stringify(updated));
      } catch (_) {}
      return updated;
    });
  }, []);

  // Warm discovery pool + user directory so Search & Nearby Friends are instant (0ms)
  useEffect(() => {
    let cancelled = false;
    const isAutostart =
      typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';

    if (cachedDiscovery.length === 0 && !isAutostart) {
      import('../services/postService')
        .then(({ getFeed }) => getFeed())
        .then((feed) => {
          if (!cancelled && feed?.posts?.length) {
            setCachedDiscovery(feed.posts);
          }
        })
        .catch(() => {});
    }

    if (!isAutostart) {
      getDocs(query(collection(db, 'users'), limit(35)))
        .then((snap) => {
          if (cancelled) return;
          const fetched = snap.docs
            .map((d) => ({ uid: d.id, ...(d.data() as any) }))
            .filter((u) => u.uid !== currentUser?.uid);
          if (fetched.length > 0) {
            setDirectoryUsers((prev) => {
              const merged = new Map<string, any>();
              fetched.forEach((u) => merged.set(u.uid, u));
              prev.forEach((u) => {
                if (!merged.has(u.uid)) merged.set(u.uid, u);
              });
              return Array.from(merged.values());
            });
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [cachedDiscovery.length, currentUser?.uid, setCachedDiscovery]);

  // Unified local content pool combining discovery, feed, and reels
  const localContentPool = useMemo(() => {
    const map = new Map<string, any>();
    [...cachedDiscovery, ...cachedFeed, ...cachedReels].forEach((item) => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values());
  }, [cachedDiscovery, cachedFeed, cachedReels]);

  // Unified directory pool combining warmed Firestore directory, Zustand userCache, and demo directory
  const localUsersPool = useMemo(() => {
    const map = new Map<string, any>();
    directoryUsers.forEach((u) => {
      if (u?.uid && u.uid !== currentUser?.uid) map.set(u.uid, u);
    });
    if (userCache && typeof userCache === 'object') {
      Object.values(userCache).forEach((u: any) => {
        if (u?.uid && u.uid !== currentUser?.uid && !map.has(u.uid)) {
          map.set(u.uid, u);
        }
      });
    }
    return Array.from(map.values());
  }, [directoryUsers, userCache, currentUser?.uid]);

  // Instant 0ms local filtering + silent background Firestore merge
  useEffect(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) {
      setRemoteUsers([]);
      setRemotePosts([]);
      setLoadingRemote(false);
      return;
    }

    if (searchCacheMap.has(term)) {
      const cached = searchCacheMap.get(term)!;
      setRemoteUsers(cached.users);
      setRemotePosts(cached.posts);
      setLoadingRemote(false);
      return;
    }

    const isAutostart =
      typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';
    if (isAutostart) {
      setLoadingRemote(false);
      return;
    }

    const localHasMatches =
      filterUsersFast(localUsersPool, term, 6).length > 0 ||
      filterDiscoveryItems(localContentPool, { query: term }).length > 0;
    if (!localHasMatches) {
      setLoadingRemote(true);
    }

    const timer = setTimeout(async () => {
      try {
        const raw = searchTerm.trim();
        const variants = Array.from(
          new Set([
            raw,
            raw.toLowerCase(),
            raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase(),
          ])
        ).slice(0, 3);

        const userMap = new Map<string, any>();
        const postMap = new Map<string, any>();

        await Promise.all(
          variants.flatMap((v) => {
            const lower = v.toLowerCase();
            return [
              getDocs(
                query(
                  collection(db, 'users'),
                  where('name', '>=', v),
                  where('name', '<=', v + '\uf8ff'),
                  limit(12)
                )
              )
                .then((snap) =>
                  snap.docs.forEach((d: any) => userMap.set(d.id, { uid: d.id, ...d.data() }))
                )
                .catch(() => {}),
              getDocs(
                query(
                  collection(db, 'users'),
                  where('username', '>=', lower),
                  where('username', '<=', lower + '\uf8ff'),
                  limit(12)
                )
              )
                .then((snap) =>
                  snap.docs.forEach((d: any) => userMap.set(d.id, { uid: d.id, ...d.data() }))
                )
                .catch(() => {}),
              getDocs(
                query(
                  collection(db, 'posts'),
                  where('text', '>=', v),
                  where('text', '<=', v + '\uf8ff'),
                  limit(20)
                )
              )
                .then((snap) =>
                  snap.docs.forEach((d: any) => postMap.set(d.id, { id: d.id, ...d.data() }))
                )
                .catch(() => {}),
            ];
          })
        );

        let userResults = Array.from(userMap.values());
        if (currentUser?.uid) {
          userResults = userResults.filter((u: any) => u.uid !== currentUser.uid);
        }
        const postResults = Array.from(postMap.values());
        setBoundedSearchCache(term, { users: userResults, posts: postResults });
        setRemoteUsers(userResults);
        setRemotePosts(postResults);
      } catch (err) {
        console.warn('Search background fetch notice:', err);
      } finally {
        setLoadingRemote(false);
      }
    }, 140);

    return () => clearTimeout(timer);
  }, [searchTerm, localUsersPool, localContentPool, currentUser?.uid]);

  // Infinite scroll sentinel
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => prev + 12);
        }
      },
      { rootMargin: '240px' }
    );
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, []);

  // Combined instant + remote Users
  const matchedUsers = useMemo(() => {
    if (!searchTerm.trim()) return localUsersPool;
    const localMatches = filterUsersFast(localUsersPool, searchTerm, 20);
    const merged = new Map<string, any>();
    localMatches.forEach((u) => merged.set(u.uid, u));
    remoteUsers.forEach((u) => {
      if (!merged.has(u.uid) && u.uid !== currentUser?.uid) merged.set(u.uid, u);
    });
    return Array.from(merged.values());
  }, [searchTerm, localUsersPool, remoteUsers, currentUser?.uid]);

  // Combined instant + remote Content separated cleanly into Posts vs Reels (supports OCR text & keywords)
  const matchedContent = useMemo(() => {
    const merged = new Map<string, any>();
    localContentPool.forEach((p) => merged.set(p.id, p));
    remotePosts.forEach((p) => {
      if (!merged.has(p.id)) merged.set(p.id, p);
    });
    const combined = Array.from(merged.values());
    const tabFilter = activeTab === 'Posts' ? 'Posts' : activeTab === 'Reels' ? 'Reels' : 'All';
    const baseFiltered = filterDiscoveryItems(combined, {
      query: '',
      tab: tabFilter,
    });
    const q = searchTerm.trim();
    if (!q) return baseFiltered;
    return baseFiltered.filter((item) => matchesSearchIndexItem(item, q));
  }, [localContentPool, remotePosts, searchTerm, activeTab]);

  const matchedPosts = useMemo(
    () => matchedContent.filter((item) => item.type !== 'reel').slice(0, visibleCount),
    [matchedContent, visibleCount]
  );

  const matchedReels = useMemo(
    () => matchedContent.filter((item) => item.type === 'reel').slice(0, visibleCount),
    [matchedContent, visibleCount]
  );

  // Ranked Nearby Friends using saved signup location & live GPS coordinates
  const effectiveMeForNearby = useMemo(() => {
    return {
      uid: currentUser?.uid,
      location: userGeoLocation?.locationName || currentUser?.location || 'Dhaka, Bangladesh',
      locationCity: currentUser?.locationCity,
      locationCoords: userGeoLocation
        ? { lat: userGeoLocation.lat, lng: userGeoLocation.lng }
        : currentUser?.locationCoords || null,
    };
  }, [currentUser, userGeoLocation]);

  const rankedNearbyFriends: RankedNearbyUser<any>[] = useMemo(() => {
    const combinedMap = new Map<string, any>();
    localUsersPool.forEach((u) => combinedMap.set(u.uid, u));
    remoteUsers.forEach((u) => {
      if (!combinedMap.has(u.uid) && u.uid !== currentUser?.uid) combinedMap.set(u.uid, u);
    });
    return rankNearbyUsers(effectiveMeForNearby, Array.from(combinedMap.values()), {
      maxRadiusKm: nearbyRadiusKm,
      query: activeTab === 'Nearby' ? searchTerm : '',
    });
  }, [localUsersPool, remoteUsers, currentUser?.uid, effectiveMeForNearby, nearbyRadiusKm, activeTab, searchTerm]);

  const handleUserClick = useCallback(
    (user: any) => {
      saveRecentSearch(user.name || user.username || 'User');
      setViewingUser({ uid: user.uid, name: user.name, avatar: user.avatar });
      pushPage('profile');
    },
    [saveRecentSearch, setViewingUser, pushPage]
  );

  const handleMessageUser = useCallback(
    async (user: any) => {
      if (!currentUser?.uid || !user?.uid) return;
      const isAutostart =
        typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';
      if (isAutostart && String(user.uid).startsWith('demo-')) {
        setActiveChat(`demo-conv-${user.uid}`);
        pushPage('messages');
        return;
      }
      try {
        const convId = await createConversation([currentUser.uid, user.uid], {
          [currentUser.uid]: { name: currentUser.name || 'User', avatar: currentUser.avatar || '' },
          [user.uid]: { name: user.name || 'User', avatar: user.avatar || '' },
        });
        setActiveChat(convId);
        pushPage('messages');
      } catch (err) {
        console.error('Failed to open chat from Search:', err);
      }
    },
    [currentUser, setActiveChat, pushPage]
  );

  const [liveTrendingTerms, setLiveTrendingTerms] = useState<Array<{ term: string; count: number }>>([]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      fetchTrendingSearchTerms(searchTerm, 8)
        .then((terms) => {
          if (active) setLiveTrendingTerms(terms);
        })
        .catch(() => {});
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchTerm]);

  const triggerSearchSelect = useCallback(
    (term: string) => {
      setSearchTerm(term);
      saveRecentSearch(term);
      if (term.trim().length >= 2) {
        trackSearchQueryTerm(term.trim());
      }
      setIsInputFocused(false);
      searchInputRef.current?.blur();
    },
    [saveRecentSearch]
  );

  const applyNewLocation = useCallback(
    async (locationName: string, coords: GeoCoords | null) => {
      const resolved = resolveLocationMeta(locationName, coords);
      const finalCoords = coords || resolved.locationCoords || { lat: 23.8103, lng: 90.4125 };
      const finalName = resolved.location || locationName;

      setUserGeoLocation({
        lat: finalCoords.lat,
        lng: finalCoords.lng,
        locationName: finalName,
      });
      try {
        localStorage.setItem(
          'user_geo_loc',
          JSON.stringify({ lat: finalCoords.lat, lng: finalCoords.lng, locationName: finalName })
        );
      } catch {}

      if (currentUser) {
        setCurrentUser({
          ...currentUser,
          location: finalName,
          locationCity: resolved.locationCity,
          locationCountry: resolved.locationCountry,
          locationCoords: finalCoords,
        });
        const isAutostart =
          typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';
        if (!isAutostart && currentUser.uid) {
          updateUserProfile(currentUser.uid, {
            location: finalName,
            locationCity: resolved.locationCity,
            locationCountry: resolved.locationCountry,
            locationCoords: finalCoords,
          }).catch(() => {});
        }
      }
    },
    [currentUser, setCurrentUser]
  );

  const requestUserLocation = async () => {
    if (geoLoading) return;
    setGeoLoading(true);
    try {
      const coords = await new Promise<GeoCoords | null>((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          resolve(null);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: Number(pos.coords.latitude.toFixed(4)),
              lng: Number(pos.coords.longitude.toFixed(4)),
            }),
          () => resolve(null),
          { timeout: 6000, enableHighAccuracy: false }
        );
      });

      if (coords) {
        let detectedName = effectiveMeForNearby.location || 'Dhaka, Bangladesh';
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lng}`,
            { signal: controller.signal }
          );
          clearTimeout(t);
          if (res.ok) {
            const data = await res.json();
            const addr = data?.address || {};
            const city = addr.city || addr.town || addr.village || addr.state_district || addr.county;
            if (city && addr.country) detectedName = `${city}, ${addr.country}`;
            else if (city || addr.country) detectedName = city || addr.country;
          }
        } catch (_) {}
        await applyNewLocation(detectedName, coords);
      } else {
        await applyNewLocation(effectiveMeForNearby.location || 'Dhaka, Bangladesh', effectiveMeForNearby.locationCoords);
      }
    } finally {
      setGeoLoading(false);
    }
  };

  const openReelVerticalViewer = useCallback(
    (selectedReel: any, listSource?: any[]) => {
      const pool = listSource && listSource.length > 0 ? listSource : matchedReels;
      setViewingReelList(pool.length > 0 ? pool : [selectedReel]);
      setViewingReel(selectedReel);
    },
    [matchedReels, setViewingReelList, setViewingReel]
  );

  const selectedPostIndex = useMemo(
    () => (selectedPostModalId ? matchedPosts.findIndex((p) => p.id === selectedPostModalId) : -1),
    [selectedPostModalId, matchedPosts]
  );
  const selectedPostModal =
    selectedPostIndex >= 0 ? matchedPosts[selectedPostIndex] : null;

  useEffect(() => {
    if (!selectedPostModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPostModalId(null);
      if (e.key === 'ArrowRight' && selectedPostIndex < matchedPosts.length - 1) {
        setSelectedPostModalId(matchedPosts[selectedPostIndex + 1].id);
      }
      if (e.key === 'ArrowLeft' && selectedPostIndex > 0) {
        setSelectedPostModalId(matchedPosts[selectedPostIndex - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPostModal, selectedPostIndex, matchedPosts]);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[#f7faff] dark:bg-[#080a0f] text-slate-900 dark:text-white flex flex-col md:pl-24 lg:pl-28 select-none relative transition-colors duration-200 font-sans">
      {/* Subtle Top Sky Wash matching Reels & Feed */}
      <div
        className="pointer-events-none fixed top-0 left-0 right-0 h-[210px] bg-gradient-to-b from-sky-400/[0.11] via-blue-500/[0.03] to-transparent dark:from-blue-600/[0.16] dark:via-blue-900/[0.04] dark:to-transparent z-0"
        aria-hidden="true"
      />

      {/* Crisp 2D Header */}
      <header className="relative z-40 shrink-0 w-full max-w-[960px] mx-auto px-4 pt-3 pb-2 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            popPage();
          }}
          className="md:hidden w-9.5 h-9.5 rounded-full bg-white dark:bg-[#11141b] border border-slate-200/80 dark:border-white/10 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
          aria-label="Back"
          title="Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex-1 relative flex items-center">
          <SearchIcon className="absolute left-3.5 text-slate-400 dark:text-slate-500 w-4 h-4 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchTerm}
            onFocus={() => setIsInputFocused(true)}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                triggerSearchSelect(searchTerm);
              }
            }}
            placeholder="Search people, posts, reels, or cities..."
            className="w-full bg-white dark:bg-[#11141b] border border-slate-200/90 dark:border-white/15 rounded-full pl-10 pr-10 py-2.5 text-[13.5px] font-normal text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0a84ff] transition-colors"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 p-1 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-500 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            setAppTheme(appTheme === 'dark' ? 'light' : 'dark');
          }}
          className="w-9.5 h-9.5 rounded-full bg-white dark:bg-[#11141b] border border-slate-200/80 dark:border-white/10 hover:border-sky-200 dark:hover:border-white/20 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          aria-label="Toggle theme"
          title="Toggle theme"
        >
          {appTheme === 'dark' ? (
            <Sun className="w-4.5 h-4.5 text-amber-400" />
          ) : (
            <Moon className="w-4.5 h-4.5 text-slate-700" />
          )}
        </button>
      </header>

      {/* Category Filter Tabs */}
      <div className="relative z-30 shrink-0 w-full max-w-[960px] mx-auto px-4 pb-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setActiveTab(tab);
                  setIsInputFocused(false);
                }}
                className={`px-4 py-1.5 rounded-full text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0a84ff] text-white'
                    : 'bg-white dark:bg-[#11141b] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10 hover:border-sky-200 dark:hover:border-white/20'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scroll Viewport */}
      <div className="flex-1 w-full overflow-y-auto overflow-x-hidden no-scrollbar px-4 pt-1 pb-24 relative z-10 overscroll-y-contain">
        <div className="max-w-[960px] mx-auto relative">
          {/* Focus Dropdown: Recent Searches & Suggested Topics */}
          <AnimatePresence>
            {isInputFocused && (
              <>
                <div
                  className="fixed inset-0 z-20 bg-slate-900/15 dark:bg-black/45"
                  onClick={() => setIsInputFocused(false)}
                />
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 right-0 top-0 z-30 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200 dark:border-white/15 shadow-[0_12px_32px_rgba(15,23,42,0.08)] overflow-hidden"
                >
                  {recentSearches.length > 0 && (
                    <div className="p-3.5 border-b border-slate-100 dark:border-white/10">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Recent searches</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRecentSearches([]);
                            try {
                              localStorage.removeItem('recent_searches');
                            } catch {}
                          }}
                          className="text-[11.5px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
                        >
                          Clear all
                        </button>
                      </div>
                      <div className="space-y-0.5">
                        {recentSearches.map((term, i) => (
                          <div
                            key={`${term}-${i}`}
                            onClick={() => triggerSearchSelect(term)}
                            className="flex items-center justify-between px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl cursor-pointer transition-colors"
                          >
                            <span className="text-[13px] font-normal text-slate-700 dark:text-slate-200 truncate">
                              {term}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => removeRecentSearch(term, e)}
                              aria-label={`Remove ${term}`}
                              className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="p-3.5">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-2">
                      <Sparkles className="w-3 h-3 text-[#0a84ff]" />
                      <span>{liveTrendingTerms.length > 0 ? 'Most searched' : 'Quick topics'}</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(liveTrendingTerms.length > 0
                        ? liveTrendingTerms.map((t) => ({ label: t.term, count: t.count }))
                        : SUGGESTED_KEYWORDS.map((kw) => ({ label: kw, count: 0 }))
                      ).map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => triggerSearchSelect(item.label)}
                          className="px-3 py-1 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-sky-50 dark:hover:bg-white/15 text-[12px] font-normal text-slate-700 dark:text-slate-200 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <span>{item.label}</span>
                          {item.count > 1 && (
                            <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold tabular-nums">
                              {item.count}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>

          {/* Trending Hashtags Strip */}
          {!searchTerm && activeTab !== 'Nearby' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3">
              <span className="text-[11.5px] font-medium text-slate-400 flex items-center gap-1 pr-1 shrink-0">
                <TrendingUp className="w-3.5 h-3.5 text-[#0a84ff]" />
                <span>Trending</span>
              </span>
              {POPULAR_TRENDS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => triggerSearchSelect(tag)}
                  className="px-3 py-1 rounded-full bg-white dark:bg-[#11141b] border border-slate-200/80 dark:border-white/10 hover:border-sky-300 text-[12px] font-normal text-slate-600 dark:text-slate-300 whitespace-nowrap transition-colors cursor-pointer"
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {/* Page-specific search skeleton when remote search runs with no instant hits */}
          {loadingRemote && (
            matchedUsers.length === 0 && matchedPosts.length === 0 && matchedReels.length === 0 ? (
              <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#11141b] border border-slate-200/80 dark:border-white/10">
                <FacebookSearchSkeleton dark={appTheme === 'dark'} />
              </div>
            ) : (
              <div className="py-4 flex items-center justify-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#0a84ff]" />
                <span>Searching...</span>
              </div>
            )
          )}

          {/* ================================================================= */}
          {/* TAB: NEARBY FRIENDS                                               */}
          {/* ================================================================= */}
          {activeTab === 'Nearby' && (
            <div className="space-y-4 pb-6">
              {/* Saved Location & Radius Controls Card */}
              <div className="bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-sky-50 dark:bg-[#0a84ff]/15 text-[#0a84ff] flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-medium text-slate-900 dark:text-white">
                        Nearby Friends
                      </h3>
                      <p className="text-[12.5px] font-normal text-slate-500 dark:text-slate-400 truncate">
                        Saved location: <span className="text-slate-800 dark:text-slate-200 font-medium">{effectiveMeForNearby.location}</span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={requestUserLocation}
                    disabled={geoLoading}
                    className="px-4 py-2 rounded-full bg-[#0a84ff] hover:bg-[#0077ed] text-white text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    {geoLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Crosshair className="w-3.5 h-3.5" />
                    )}
                    <span>{geoLoading ? 'Updating...' : 'Update GPS'}</span>
                  </button>
                </div>

                {/* Quick City Picker + Distance Radius Filters */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/5">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[11.5px] text-slate-400 shrink-0 mr-1">Radius:</span>
                    {RADIUS_FILTERS.map((opt) => {
                      const active = nearbyRadiusKm === opt.km;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setNearbyRadiusKm(opt.km)}
                          className={`px-3 py-1 rounded-full text-[12px] font-normal whitespace-nowrap transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0a84ff] text-white'
                              : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[11.5px] text-slate-400 shrink-0 mr-1">City:</span>
                    {CITY_COORDINATE_PRESETS.slice(0, 4).map((preset) => {
                      const isCurrentCity = (effectiveMeForNearby.location || '')
                        .toLowerCase()
                        .includes(preset.city.toLowerCase());
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyNewLocation(preset.label, preset.coords)}
                          className={`px-2.5 py-1 rounded-full text-[11.5px] font-normal whitespace-nowrap transition-colors cursor-pointer ${
                            isCurrentCity
                              ? 'bg-sky-50 dark:bg-[#0a84ff]/20 text-[#0a84ff] font-medium'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          {preset.city}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Ranked Nearby Friends Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12.5px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-[#0a84ff]" />
                    <span>People around {effectiveMeForNearby.locationCity || effectiveMeForNearby.location}</span>
                  </span>
                  <span className="text-[12px] text-slate-400 font-normal">
                    {rankedNearbyFriends.length} {rankedNearbyFriends.length === 1 ? 'person' : 'people'}
                  </span>
                </div>

                {rankedNearbyFriends.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {rankedNearbyFriends.map(({ user, distanceLabel }) => (
                      <AccountListCard
                        key={user.uid}
                        user={user}
                        distanceLabel={distanceLabel}
                        onUserClick={handleUserClick}
                        onMessageClick={handleMessageUser}
                        currentUser={currentUser}
                        isFollowing={followingSet.has(user.uid)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10 space-y-2.5">
                    <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-[14px] font-medium text-slate-700 dark:text-slate-200">
                      No friends found within this distance
                    </p>
                    <p className="text-[12px] text-slate-400">
                      Try expanding the distance radius to see more nearby accounts.
                    </p>
                    {nearbyRadiusKm !== null && (
                      <button
                        type="button"
                        onClick={() => setNearbyRadiusKm(null)}
                        className="px-4 py-1.5 rounded-full bg-[#0a84ff] text-white text-[12px] font-medium cursor-pointer"
                      >
                        Show all distances
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB: ACCOUNTS                                                     */}
          {/* ================================================================= */}
          {activeTab === 'Accounts' && (
            <div className="space-y-3 pb-6">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-[14px] font-medium text-slate-800 dark:text-white">
                  {searchTerm ? 'Matching accounts' : 'People you may know'}
                </h3>
                <span className="text-[12px] text-slate-400 font-normal">
                  {matchedUsers.length} accounts
                </span>
              </div>
              {matchedUsers.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {matchedUsers.map((user) => (
                    <AccountListCard
                      key={user.uid}
                      user={user}
                      onUserClick={handleUserClick}
                      onMessageClick={handleMessageUser}
                      currentUser={currentUser}
                      isFollowing={followingSet.has(user.uid)}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-14 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10">
                  <SearchIcon className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-[14px] font-medium text-slate-700 dark:text-slate-200">
                    No matching accounts
                  </p>
                  <p className="text-[12px] text-slate-400 mt-1">
                    Try searching by full name, @username, or city.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB: POSTS (Full Feed Experience)                                 */}
          {/* ================================================================= */}
          {activeTab === 'Posts' && (
            <div className="max-w-[600px] mx-auto space-y-4 pb-8">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-[14px] font-medium text-slate-800 dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#0a84ff]" />
                  <span>Posts Feed</span>
                </h3>
                <span className="text-[12px] text-slate-400 font-normal">
                  {matchedPosts.length} {matchedPosts.length === 1 ? 'post' : 'posts'}
                </span>
              </div>
              {matchedPosts.length > 0 ? (
                <div className="space-y-4">
                  {matchedPosts.map((post) => (
                    <PostItem key={post.id} post={post} />
                  ))}
                </div>
              ) : (
                <div className="text-center py-14 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10">
                  <ImageIcon className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-[14px] font-medium text-slate-700 dark:text-slate-200">
                    No posts found
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB: REELS (Vertical Scroll Launch Grid)                          */}
          {/* ================================================================= */}
          {activeTab === 'Reels' && (
            <div className="space-y-3 pb-8">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-[14px] font-medium text-slate-800 dark:text-white flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-[#0a84ff]" />
                  <span>Reels</span>
                </h3>
                {matchedReels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openReelVerticalViewer(matchedReels[0], matchedReels)}
                    className="px-3.5 py-1.5 rounded-full bg-sky-50 dark:bg-[#0a84ff]/15 hover:bg-sky-100 text-[#0a84ff] text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Watch vertically</span>
                  </button>
                )}
              </div>

              {matchedReels.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {matchedReels.map((reel) => (
                    <SearchReelTile
                      key={reel.id}
                      reel={reel}
                      onClick={() => openReelVerticalViewer(reel, matchedReels)}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-14 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10">
                  <Video className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-[14px] font-medium text-slate-700 dark:text-slate-200">
                    No reels found
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB: ALL (Structured Accounts + Posts + Reels)                    */}
          {/* ================================================================= */}
          {activeTab === 'All' && (
            <div className="space-y-6 pb-8">
              {/* Empty state when search query has zero matches */}
              {!loadingRemote &&
                searchTerm &&
                matchedUsers.length === 0 &&
                matchedPosts.length === 0 &&
                matchedReels.length === 0 && (
                  <div className="text-center py-14 bg-white dark:bg-[#11141b] rounded-2xl border border-slate-200/80 dark:border-white/10">
                    <SearchIcon className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <h4 className="font-medium text-slate-800 dark:text-white text-[15px]">
                      No results for "{searchTerm}"
                    </h4>
                    <p className="text-slate-400 text-[12.5px] mt-1">
                      Try searching a different name, hashtag, or city.
                    </p>
                  </div>
                )}

              {/* Accounts Section */}
              {matchedUsers.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[14px] font-medium text-slate-800 dark:text-white">
                      {searchTerm ? 'Accounts' : 'People & Creators'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('Accounts')}
                      className="text-[12px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
                    >
                      See all
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {matchedUsers.slice(0, 4).map((user) => (
                      <AccountListCard
                        key={user.uid}
                        user={user}
                        onUserClick={handleUserClick}
                        onMessageClick={handleMessageUser}
                        currentUser={currentUser}
                        isFollowing={followingSet.has(user.uid)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Reels Section (Portrait 9:16 + Direct Vertical Scroll Launch) */}
              {matchedReels.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[14px] font-medium text-slate-800 dark:text-white flex items-center gap-1.5">
                      <Video className="w-4 h-4 text-[#0a84ff]" />
                      <span>Reels</span>
                    </h3>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openReelVerticalViewer(matchedReels[0], matchedReels)}
                        className="text-[12px] font-medium text-[#0a84ff] hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Scroll Reels</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('Reels')}
                        className="text-[12px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#0a84ff] cursor-pointer"
                      >
                        See all
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {matchedReels.slice(0, 8).map((reel) => (
                      <SearchReelTile
                        key={reel.id}
                        reel={reel}
                        onClick={() => openReelVerticalViewer(reel, matchedReels)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Posts Section (Feed-style Cards -> opens Feed Post Detail Modal) */}
              {matchedPosts.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[14px] font-medium text-slate-800 dark:text-white flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#0a84ff]" />
                      <span>Posts</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('Posts')}
                      className="text-[12px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
                    >
                      Feed view
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {matchedPosts.map((post) => (
                      <SearchFeedPostCard
                        key={post.id}
                        post={post}
                        onClick={() => setSelectedPostModalId(post.id)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {visibleCount < localContentPool.length && (
                <div ref={sentinelRef} className="py-4 flex justify-center">
                  <div className="w-5 h-5 border-2 border-slate-200 dark:border-white/15 border-t-[#0a84ff] rounded-full animate-spin" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Feed-Style Post Detail Modal (Interactive Like, Comment Drawer, Repost, Save, Share) */}
      <AnimatePresence>
        {selectedPostModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSelectedPostModalId(null)}
            className="fixed inset-0 z-[95] bg-slate-900/45 dark:bg-black/75 flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[620px] max-h-[90dvh] bg-[#f7faff] dark:bg-[#0b0e14] rounded-3xl border border-slate-200/80 dark:border-white/10 shadow-[0_20px_50px_rgba(15,23,42,0.18)] flex flex-col overflow-hidden"
            >
              {/* Modal Top Bar */}
              <div className="px-4 py-3 bg-white dark:bg-[#11141b] border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-slate-900 dark:text-white">
                    Post Details
                  </span>
                  {matchedPosts.length > 1 && (
                    <span className="text-[12px] text-slate-400 font-normal">
                      {selectedPostIndex + 1} / {matchedPosts.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {matchedPosts.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={selectedPostIndex <= 0}
                        onClick={() =>
                          selectedPostIndex > 0 &&
                          setSelectedPostModalId(matchedPosts[selectedPostIndex - 1].id)
                        }
                        aria-label="Previous post"
                        className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 disabled:opacity-35 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={selectedPostIndex >= matchedPosts.length - 1}
                        onClick={() =>
                          selectedPostIndex < matchedPosts.length - 1 &&
                          setSelectedPostModalId(matchedPosts[selectedPostIndex + 1].id)
                        }
                        aria-label="Next post"
                        className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 disabled:opacity-35 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPostModalId(null)}
                    aria-label="Close post details"
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Feed Post */}
              <div className="flex-1 overflow-y-auto no-scrollbar p-3 sm:p-4">
                <PostItem post={selectedPostModal} />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
