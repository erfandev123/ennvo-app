export interface SearchableUser {
  uid: string;
  name?: string;
  username?: string;
  avatar?: string;
  isVerified?: boolean;
}

export interface StoryReplyAttachment {
  id: string;
  content: string;
  type: 'story' | 'status_note';
  mediaType?: 'image' | 'video' | 'text';
  mediaUrl?: string;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string;
  isStoryReply: true;
}

export interface FloatingEmojiSpec {
  id: string;
  emoji: string;
  xPercent: number;
  driftX: number;
  durationMs: number;
  scale: number;
}

/**
 * Ranks and filters cached user profiles in O(n) without triggering network reads.
 * Exact username/uid matches rank highest, followed by prefix matches, then substring matches.
 */
export function filterUsersFast<T extends SearchableUser>(
  users: readonly T[],
  rawQuery: string,
  maxResults = 6
): T[] {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed || !users.length || maxResults <= 0) return [];

  const cleanQuery = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (!cleanQuery) return [];

  const seen = new Set<string>();
  const scored: { user: T; score: number }[] = [];

  for (const user of users) {
    if (!user?.uid || seen.has(user.uid)) continue;
    seen.add(user.uid);

    const uid = user.uid.toLowerCase();
    const name = (user.name || '').toLowerCase();
    const username = (user.username || '').toLowerCase();
    const handleFallback = username || name.replace(/\s+/g, '');

    let score = 0;
    if (uid === cleanQuery || username === cleanQuery || handleFallback === cleanQuery) {
      score = 100;
    } else if (username.startsWith(cleanQuery) || handleFallback.startsWith(cleanQuery)) {
      score = 80;
    } else if (name.startsWith(cleanQuery) || uid.startsWith(cleanQuery)) {
      score = 65;
    } else if (
      username.includes(cleanQuery) ||
      handleFallback.includes(cleanQuery) ||
      name.includes(cleanQuery)
    ) {
      score = 40;
    } else if (uid.includes(cleanQuery)) {
      score = 25;
    }

    if (score > 0) {
      scored.push({ user, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.user.name || '').localeCompare(b.user.name || '');
  });

  return scored.slice(0, maxResults).map((entry) => entry.user);
}

/**
 * Builds a normalized story attachment payload attached to message `replyTo` so
 * chat bubbles render a rich preview box directly above the reply/reaction.
 */
export function buildStoryReplyPayload(story: any): StoryReplyAttachment {
  const rawMediaUrl = story?.thumbnailUrl || story?.thumbnail || story?.mediaUrl || story?.bg || '';
  const isVideo =
    story?.type === 'video' ||
    (typeof rawMediaUrl === 'string' &&
      /\.(mp4|webm|mov|m4v|ogg|3gp)($|#|\?)/i.test(rawMediaUrl));

  return {
    id: String(story?.id || 'story'),
    content: String(story?.text || story?.caption || 'Story'),
    type: 'story',
    mediaType: isVideo ? 'video' : rawMediaUrl ? 'image' : 'text',
    mediaUrl: rawMediaUrl || undefined,
    authorId: story?.authorId || story?.authorUID || story?.userId || undefined,
    authorName: story?.authorName || story?.name || undefined,
    authorAvatar: story?.authorAvatar || story?.avatar || undefined,
    isStoryReply: true,
  };
}

/**
 * Builds a normalized status-note attachment payload for DM note replies & reactions.
 */
export function buildNoteReplyPayload(params: {
  userId: string;
  authorName?: string;
  authorAvatar?: string;
  noteText: string;
}): StoryReplyAttachment {
  return {
    id: `note_${params.userId}`,
    content: params.noteText,
    type: 'status_note',
    mediaType: 'text',
    authorId: params.userId,
    authorName: params.authorName,
    authorAvatar: params.authorAvatar,
    isStoryReply: true,
  };
}

/**
 * Identifies whether a message's `replyTo` object came from a Story / Highlight / Status Note.
 */
export function isStoryReplyAttachment(replyTo: any): boolean {
  if (!replyTo || typeof replyTo !== 'object') return false;
  return (
    replyTo.type === 'story' ||
    replyTo.type === 'status_note' ||
    replyTo.isStoryReply === true
  );
}

/**
 * Generates deterministic, GPU-friendly parameters for smooth floating story emojis.
 */
export function createFloatingEmojiSpec(emoji: string, seedIndex: number): FloatingEmojiSpec {
  const spreadOffsets = [26, 44, 62, 34, 54, 72, 22, 48];
  const drifts = [-26, 18, -14, 28, -20, 12, -30, 22];
  const durations = [1650, 1850, 1750, 1950, 1700, 1900];
  const scales = [1.0, 1.18, 0.94, 1.12, 1.05];

  const idx = Math.abs(Math.floor(seedIndex));
  return {
    id: `${Date.now()}_${idx}_${emoji}`,
    emoji,
    xPercent: spreadOffsets[idx % spreadOffsets.length],
    driftX: drifts[idx % drifts.length],
    durationMs: durations[idx % durations.length],
    scale: scales[idx % scales.length],
  };
}

/**
 * Computes the next toggle state & non-negative counter synchronously (0ms)
 * for Like, Save/Favorite, and Repost buttons before background persistence.
 */
export function applyOptimisticToggle(
  currentlyActive: boolean,
  currentCount: number
): { active: boolean; count: number } {
  const safeCount = Number.isFinite(currentCount) ? Math.max(0, currentCount) : 0;
  const nextActive = !currentlyActive;
  const nextCount = nextActive ? safeCount + 1 : Math.max(0, safeCount - 1);
  return { active: nextActive, count: nextCount };
}

export interface OptimisticCommentRecord {
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  text: string;
  stickerUrl?: string | null;
  createdAt: number;
  likes: number;
  likedBy: string[];
  replyToId?: string | null;
  isOptimistic?: boolean;
}

export function buildOptimisticComment(params: {
  tempId: string;
  userId: string;
  username: string;
  userAvatar: string;
  text: string;
  stickerUrl?: string | null;
  replyToId?: string | null;
  createdAt?: number;
}): OptimisticCommentRecord {
  return {
    id: params.tempId,
    userId: params.userId,
    username: params.username,
    userAvatar: params.userAvatar,
    text: params.text,
    stickerUrl: params.stickerUrl || null,
    createdAt: params.createdAt ?? Date.now(),
    likes: 0,
    likedBy: [],
    replyToId: params.replyToId || null,
    isOptimistic: true,
  };
}

export function prependOptimisticComment<T extends { id: string }>(
  comments: readonly T[],
  optimisticComment: T
): T[] {
  if (comments.some((c) => c.id === optimisticComment.id)) {
    return [...comments];
  }
  return [optimisticComment, ...comments];
}

export function reconcileOptimisticComment<T extends { id: string; isOptimistic?: boolean }>(
  comments: readonly T[],
  tempId: string,
  savedId: string
): T[] {
  const alreadySynced = comments.some((c) => c.id === savedId);
  if (alreadySynced) {
    return comments.filter((c) => c.id !== tempId);
  }
  return comments.map((c) =>
    c.id === tempId ? { ...c, id: savedId, isOptimistic: false } : c
  );
}

export function removeOptimisticComment<T extends { id: string }>(
  comments: readonly T[],
  tempId: string
): T[] {
  return comments.filter((c) => c.id !== tempId);
}

export type ComposerActionMode = 'voice' | 'send';

/**
 * Enforces the single-slot composer rule: shows the soft Voice icon when empty
 * and swaps in-place to the Send icon as soon as text or an attachment is ready.
 */
export function getCommentComposerActionMode(canSend: boolean): ComposerActionMode {
  return canSend ? 'send' : 'voice';
}

export interface ReelEngagementPatch {
  liked?: boolean;
  likesCount?: number;
  saved?: boolean;
  reposted?: boolean;
  repostsCount?: number;
  commentsCount?: number;
}

/**
 * Merges baseline reel metrics with live optimistic state patches while preventing
 * negative counters.
 */
export function mergeReelEngagement(
  base: {
    liked?: boolean;
    likesCount?: number;
    saved?: boolean;
    reposted?: boolean;
    repostsCount?: number;
    commentsCount?: number;
  },
  patch?: ReelEngagementPatch | null
): Required<ReelEngagementPatch> {
  const clampCount = (n?: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0);
  return {
    liked: patch?.liked ?? Boolean(base.liked),
    likesCount: clampCount(patch?.likesCount ?? base.likesCount),
    saved: patch?.saved ?? Boolean(base.saved),
    reposted: patch?.reposted ?? Boolean(base.reposted),
    repostsCount: clampCount(patch?.repostsCount ?? base.repostsCount),
    commentsCount: clampCount(patch?.commentsCount ?? base.commentsCount),
  };
}

/**
 * Bounded LRU-style Map helper for lag-free instant comment hydration when
 * scrolling across reels with the desktop comment drawer open.
 */
export function upsertBoundedCommentCache<T>(
  cache: Map<string, T[]>,
  postId: string,
  comments: T[],
  maxEntries = 40
): Map<string, T[]> {
  if (!postId) return cache;
  if (cache.has(postId)) {
    cache.delete(postId);
  }
  cache.set(postId, comments);
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  return cache;
}

export type ResolvedShareTarget =
  | { mode: 'existing_conversation'; conversationId: string }
  | { mode: 'create_dm'; recipientId: string; recipientName: string; recipientAvatar: string };

/**
 * Resolves whether a selected Share target already has a conversation document
 * or is a direct-friend entry requiring conversation creation before sending.
 */
export function resolveShareTargetPayload(
  target: {
    id: string;
    isDirectFriend?: boolean;
    participantIds?: string[];
    participantNames?: Record<string, string>;
    participantAvatars?: Record<string, string>;
  },
  currentUid: string
): ResolvedShareTarget {
  if (target.isDirectFriend) {
    const otherId = target.participantIds?.find((id) => id !== currentUid) || target.id;
    return {
      mode: 'create_dm',
      recipientId: otherId,
      recipientName: target.participantNames?.[otherId] || 'Friend',
      recipientAvatar: target.participantAvatars?.[otherId] || '',
    };
  }
  return {
    mode: 'existing_conversation',
    conversationId: target.id,
  };
}

export type ReelAspectPreset = '9:16' | '4:5' | '1:1' | '16:9';

/**
 * Maps natural media pixel dimensions to an adaptive desktop reel box preset
 * so square (1:1), landscape (16:9), 4:5, and vertical (9:16) videos render
 * in matching frames without awkward cropping or black bars.
 */
export function classifyReelAspectPreset(
  width?: number | null,
  height?: number | null
): ReelAspectPreset {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return '9:16';
  }
  const ratio = width / height;
  if (ratio >= 1.25) return '16:9';
  if (ratio >= 0.88) return '1:1';
  if (ratio >= 0.7) return '4:5';
  return '9:16';
}

/**
 * Resolves verified badge state consistently from post payload fields or user profile cache.
 */
export function resolveAuthorVerified(
  entity: { authorIsVerified?: boolean; isVerified?: boolean; authorId?: string } | null | undefined,
  cachedUser?: { isVerified?: boolean } | null
): boolean {
  return Boolean(entity?.authorIsVerified || entity?.isVerified || cachedUser?.isVerified);
}

export interface GeoCoords {
  lat: number;
  lng: number;
}

export interface LocationPreset {
  label: string;
  city: string;
  country: string;
  coords: GeoCoords;
}

export const CITY_COORDINATE_PRESETS: readonly LocationPreset[] = [
  { label: 'Dhaka, Bangladesh', city: 'Dhaka', country: 'Bangladesh', coords: { lat: 23.8103, lng: 90.4125 } },
  { label: 'Brahmanbaria, Bangladesh', city: 'Brahmanbaria', country: 'Bangladesh', coords: { lat: 23.9608, lng: 91.1115 } },
  { label: 'Chattogram, Bangladesh', city: 'Chattogram', country: 'Bangladesh', coords: { lat: 22.3569, lng: 91.7832 } },
  { label: 'Sylhet, Bangladesh', city: 'Sylhet', country: 'Bangladesh', coords: { lat: 24.8949, lng: 91.8687 } },
  { label: 'Cumilla, Bangladesh', city: 'Cumilla', country: 'Bangladesh', coords: { lat: 23.4607, lng: 91.1809 } },
  { label: 'Rajshahi, Bangladesh', city: 'Rajshahi', country: 'Bangladesh', coords: { lat: 24.3745, lng: 88.6042 } },
  { label: 'Khulna, Bangladesh', city: 'Khulna', country: 'Bangladesh', coords: { lat: 22.8456, lng: 89.5403 } },
  { label: 'Kolkata, India', city: 'Kolkata', country: 'India', coords: { lat: 22.5726, lng: 88.3639 } },
  { label: 'London, UK', city: 'London', country: 'UK', coords: { lat: 51.5072, lng: -0.1276 } },
  { label: 'New York, USA', city: 'New York', country: 'USA', coords: { lat: 40.7128, lng: -74.006 } },
  { label: 'Dubai, UAE', city: 'Dubai', country: 'UAE', coords: { lat: 25.2048, lng: 55.2708 } },
  { label: 'Tokyo, Japan', city: 'Tokyo', country: 'Japan', coords: { lat: 35.6762, lng: 139.6503 } },
  { label: 'Singapore', city: 'Singapore', country: 'Singapore', coords: { lat: 1.3521, lng: 103.8198 } },
];

export interface ResolvedLocationMeta {
  location: string;
  locationCity: string;
  locationCountry: string;
  locationCoords: GeoCoords | null;
}

/**
 * Resolves a human-entered location string and optional GPS coordinates into structured
 * city, country, and coordinate metadata stored under users/{uid}.
 */
export function resolveLocationMeta(
  rawLocation?: string | null,
  explicitCoords?: GeoCoords | null
): ResolvedLocationMeta {
  const cleaned = (rawLocation || '').trim();
  const hasValidExplicitCoords =
    Boolean(explicitCoords) &&
    typeof explicitCoords?.lat === 'number' &&
    typeof explicitCoords?.lng === 'number' &&
    Number.isFinite(explicitCoords.lat) &&
    Number.isFinite(explicitCoords.lng);

  if (!cleaned) {
    return {
      location: '',
      locationCity: '',
      locationCountry: '',
      locationCoords: hasValidExplicitCoords ? { lat: explicitCoords!.lat, lng: explicitCoords!.lng } : null,
    };
  }

  const lower = cleaned.toLowerCase();
  const matchedPreset = CITY_COORDINATE_PRESETS.find(
    (preset) =>
      lower === preset.label.toLowerCase() ||
      lower === preset.city.toLowerCase() ||
      lower.includes(preset.city.toLowerCase())
  );

  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
  const city = parts[0] || matchedPreset?.city || cleaned;
  const country = parts.length > 1 ? parts[parts.length - 1] : matchedPreset?.country || '';

  return {
    location: cleaned,
    locationCity: city,
    locationCountry: country,
    locationCoords: hasValidExplicitCoords
      ? { lat: explicitCoords!.lat, lng: explicitCoords!.lng }
      : matchedPreset
      ? { ...matchedPreset.coords }
      : null,
  };
}

/**
 * Computes great-circle Haversine distance in kilometers rounded to 1 decimal place.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceLabel(distanceKm: number | null | undefined): string {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return 'Nearby';
  }
  if (distanceKm < 0.2) return 'Within 200 m';
  if (distanceKm < 10) return `${distanceKm.toFixed(1)} km away`;
  return `${Math.round(distanceKm)} km away`;
}

export interface NearbyCandidateUser {
  uid: string;
  name?: string;
  username?: string;
  avatar?: string;
  bio?: string;
  isVerified?: boolean;
  isOnline?: boolean;
  location?: string;
  locationCity?: string;
  locationCountry?: string;
  locationCoords?: GeoCoords | null;
}

export interface RankedNearbyUser<T extends NearbyCandidateUser> {
  user: T;
  distanceKm: number | null;
  distanceLabel: string;
  sameCity: boolean;
  locationLabel: string;
}

/**
 * Ranks candidate accounts by geographic proximity (exact coordinates first, then city-preset
 * inference, then city-name match) and applies optional max radius & search query filtering.
 */
export function rankNearbyUsers<T extends NearbyCandidateUser>(
  currentUser: {
    uid?: string;
    location?: string;
    locationCity?: string;
    locationCoords?: GeoCoords | null;
  } | null | undefined,
  candidates: readonly T[],
  options: { maxRadiusKm?: number | null; query?: string; limit?: number } = {}
): RankedNearbyUser<T>[] {
  const myResolved = resolveLocationMeta(currentUser?.location, currentUser?.locationCoords || null);
  const myCoords = myResolved.locationCoords;
  const myCity = (currentUser?.locationCity || myResolved.locationCity || '').trim().toLowerCase();
  const q = (options.query || '').trim().toLowerCase().replace(/^@/, '');
  const maxRadius = typeof options.maxRadiusKm === 'number' && options.maxRadiusKm > 0 ? options.maxRadiusKm : null;

  const seen = new Set<string>();
  const ranked: RankedNearbyUser<T>[] = [];

  for (const cand of candidates) {
    if (!cand?.uid || (currentUser?.uid && cand.uid === currentUser.uid) || seen.has(cand.uid)) {
      continue;
    }
    seen.add(cand.uid);

    const candResolved = resolveLocationMeta(cand.location, cand.locationCoords || null);
    const candCity = (cand.locationCity || candResolved.locationCity || '').trim().toLowerCase();
    const locationLabel = cand.location || candResolved.location || 'Location not set';

    if (q) {
      const haystack = `${cand.name || ''} ${cand.username || ''} ${locationLabel} ${cand.bio || ''}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const candCoords = candResolved.locationCoords;
    const distanceKm =
      myCoords && candCoords
        ? calculateDistanceKm(myCoords.lat, myCoords.lng, candCoords.lat, candCoords.lng)
        : null;

    const sameCity = Boolean(myCity && candCity && myCity === candCity);

    if (maxRadius !== null) {
      if (distanceKm !== null && distanceKm > maxRadius) continue;
      if (distanceKm === null && !sameCity) continue;
    }

    ranked.push({
      user: cand,
      distanceKm,
      distanceLabel: distanceKm !== null ? formatDistanceLabel(distanceKm) : sameCity ? 'Same city' : locationLabel,
      sameCity,
      locationLabel,
    });
  }

  ranked.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    if (a.sameCity !== b.sameCity) return a.sameCity ? -1 : 1;
    return (a.user.name || '').localeCompare(b.user.name || '');
  });

  if (typeof options.limit === 'number' && options.limit > 0) {
    return ranked.slice(0, options.limit);
  }
  return ranked;
}

export interface SearchableDiscoveryItem {
  id: string;
  type?: 'post' | 'reel' | string;
  text?: string;
  authorName?: string;
  authorUsername?: string;
  category?: string;
  location?: string;
}

/**
 * Instant client-side discovery filter separating Posts vs. Reels and matching caption, author,
 * @handle, #hashtag, category, or location in O(n) with zero network latency.
 */
export function filterDiscoveryItems<T extends SearchableDiscoveryItem>(
  items: readonly T[],
  options: { query?: string; tab?: 'All' | 'Posts' | 'Reels' } = {}
): T[] {
  const tab = options.tab || 'All';
  const rawQuery = (options.query || '').trim().toLowerCase();
  const cleanQuery = rawQuery.startsWith('@') ? rawQuery.slice(1) : rawQuery;

  const seen = new Set<string>();
  const matched: T[] = [];

  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);

    const isReel = item.type === 'reel';
    if (tab === 'Reels' && !isReel) continue;
    if (tab === 'Posts' && isReel) continue;

    if (cleanQuery) {
      const hay = `${item.text || ''} ${item.authorName || ''} ${item.authorUsername || ''} ${item.category || ''} ${item.location || ''}`.toLowerCase();
      if (!hay.includes(cleanQuery)) continue;
    }

    matched.push(item);
  }

  return matched;
}

export function clampMessagesSidebarWidth(
  width: number,
  viewportWidth: number,
  min = 320,
  max = 620,
  minChatPane = 360
): number {
  const safeMin = Math.max(240, min);
  const safeMaxByViewport =
    viewportWidth > 0
      ? Math.min(max, Math.max(safeMin, Math.round(viewportWidth - minChatPane)))
      : max;
  const effectiveMax = Math.max(safeMin, safeMaxByViewport);
  const target = Number.isFinite(width) ? width : safeMin;
  return Math.min(effectiveMax, Math.max(safeMin, Math.round(target)));
}

export interface ChatThemeSurfaceInfo {
  isImageWallpaper: boolean;
  isDarkSurface: boolean;
  isDimmed: boolean;
}

function getHexLuminance(hex: string): number | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveChatThemeSurface(
  themeValue = '',
  appTheme: 'light' | 'dark' = 'light',
  brightness = 1
): ChatThemeSurfaceInfo {
  const raw = String(themeValue || '').trim();
  const lower = raw.toLowerCase();
  const isDimmed = Number.isFinite(brightness) && brightness < 0.78;

  const isImageWallpaper =
    lower === 'bg-image' ||
    lower.startsWith('http') ||
    lower.startsWith('/') ||
    lower.startsWith('data:') ||
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(lower) ||
    lower.includes('background') ||
    lower.includes('wallpaper');

  if (isImageWallpaper) {
    return {
      isImageWallpaper: true,
      isDarkSurface: isDimmed || appTheme === 'dark',
      isDimmed,
    };
  }

  const hexMatch = raw.match(/#([0-9a-fA-F]{3,6})/);
  if (hexMatch) {
    const lum = getHexLuminance(hexMatch[0]);
    if (lum !== null) {
      // Scale perceived brightness by theme brightness slider
      const effectiveLum = lum * (Number.isFinite(brightness) ? Math.max(0.2, Math.min(1.5, brightness)) : 1);
      return {
        isImageWallpaper: false,
        isDarkSurface: effectiveLum < 0.45,
        isDimmed,
      };
    }
  }

  const isKnownDarkClass =
    lower.includes('bg-black') ||
    lower.includes('bg-slate-9') ||
    lower.includes('bg-neutral-9') ||
    lower.includes('bg-zinc-9') ||
    lower.includes('bg-gray-9') ||
    lower.includes('bg-indigo-9') ||
    lower.includes('bg-purple-9') ||
    lower.includes('bg-blue-9');

  const isDefaultTheme = !raw || lower === 'bg-default' || lower === 'default';

  return {
    isImageWallpaper: false,
    isDarkSurface: isKnownDarkClass || (isDefaultTheme && appTheme === 'dark') || isDimmed,
    isDimmed,
  };
}

export interface PresenceSubtitleOptions {
  isTyping?: boolean;
  isAi?: boolean;
  isGroup?: boolean;
  memberCount?: number;
  isOnline?: boolean;
  lastSeen?: unknown;
  nowMs?: number;
}

export function formatPresenceSubtitle(opts: PresenceSubtitleOptions): string {
  if (opts.isTyping) return 'typing…';
  if (opts.isAi) return 'AI Assistant · Active now';
  if (opts.isGroup) {
    const count = typeof opts.memberCount === 'number' && opts.memberCount > 0 ? opts.memberCount : 0;
    return count > 0 ? `${count} ${count === 1 ? 'member' : 'members'}` : 'Group chat';
  }
  if (opts.isOnline) return 'Active now';

  let lastSeenMs = 0;
  const raw = opts.lastSeen as any;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    lastSeenMs = raw;
  } else if (raw && typeof raw.toMillis === 'function') {
    lastSeenMs = raw.toMillis();
  } else if (raw && typeof raw.seconds === 'number') {
    lastSeenMs = raw.seconds * 1000;
  } else if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) lastSeenMs = parsed;
  }

  if (lastSeenMs > 0) {
    const now = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
    const diffMs = Math.max(0, now - lastSeenMs);
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 2) return 'Last seen just now';
    if (diffMins < 60) return `Last seen ${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `Last seen ${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Last seen yesterday';
    if (diffDays < 7) return `Last seen ${diffDays}d ago`;
  }

  return 'Offline';
}

export function stepHighlightIndex(currentIndex: number, delta: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safeIdx = Number.isFinite(currentIndex) ? Math.trunc(currentIndex) : 0;
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return (((safeIdx + safeDelta) % total) + total) % total;
}

export function resolveBubbleHoldMenuCoords(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  menuWidth = 280,
  menuHeight = 270
): { x: number; y: number } {
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;
  const rawX = Number.isFinite(clientX) ? clientX : Math.round(safeW / 2);
  const rawY = Number.isFinite(clientY) ? clientY : Math.round(safeH / 2);
  const minX = 16;
  const minY = 70;
  const maxX = Math.max(minX, safeW - menuWidth - 12);
  const maxY = Math.max(minY, safeH - menuHeight - 12);
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, rawX))),
    y: Math.round(Math.min(maxY, Math.max(minY, rawY))),
  };
}

export interface SecurityScoreInput {
  hasEmail?: boolean;
  hasPhone?: boolean;
  hasPassword?: boolean;
  twoFactorAuth?: boolean;
  passkeyEnabled?: boolean;
  isPrivate?: boolean;
}

export interface SecurityScoreResult {
  score: number;
  level: 'Strong' | 'Good' | 'Needs Attention';
  recommendations: string[];
}

export function calculateAccountSecurityScore(input: SecurityScoreInput): SecurityScoreResult {
  let score = 20;
  const recommendations: string[] = [];

  if (input.hasEmail) score += 15;
  else recommendations.push('Add a verified email address');

  if (input.hasPhone) score += 15;
  else recommendations.push('Add a recovery phone number');

  if (input.hasPassword) score += 15;
  else recommendations.push('Set an account password');

  if (input.twoFactorAuth) score += 20;
  else recommendations.push('Enable 2-step verification');

  if (input.passkeyEnabled) score += 10;
  else recommendations.push('Register a device passkey');

  if (input.isPrivate) score += 5;

  const clamped = Math.min(100, Math.max(0, score));
  const level: SecurityScoreResult['level'] =
    clamped >= 80 ? 'Strong' : clamped >= 55 ? 'Good' : 'Needs Attention';

  return { score: clamped, level, recommendations };
}

export interface StorageCategoryEntry {
  id: 'feed_reels' | 'messages' | 'profiles' | 'wallpapers';
  label: string;
  bytes: number;
  formattedSize: string;
  keys: string[];
}

export interface StorageUsageSummary {
  totalBytes: number;
  formattedTotal: string;
  categories: StorageCategoryEntry[];
}

export function formatBytesReadable(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0 KB';
  if (safe < 1024 * 1024) {
    return `${Math.max(0.1, safe / 1024).toFixed(1)} KB`;
  }
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function calculateLocalStorageUsage(
  entries: ReadonlyArray<[string, string | null | undefined]>
): StorageUsageSummary {
  const buckets: Record<StorageCategoryEntry['id'], { label: string; bytes: number; keys: string[] }> = {
    feed_reels: { label: 'Feed & Reels Cache', bytes: 0, keys: [] },
    messages: { label: 'Messages & Chats Cache', bytes: 0, keys: [] },
    profiles: { label: 'Profiles & Search Cache', bytes: 0, keys: [] },
    wallpapers: { label: 'Offline Wallpapers & Media', bytes: 0, keys: [] },
  };

  for (const [key, value] of entries) {
    if (!key || typeof value !== 'string') continue;
    const size = (key.length + value.length) * 2;
    if (key === 'cachedFeed' || key === 'cachedReels') {
      buckets.feed_reels.bytes += size;
      buckets.feed_reels.keys.push(key);
    } else if (
      key === 'cachedChatMessages' ||
      key === 'cachedConversations' ||
      key.startsWith('ennvo_deleted_msgs_')
    ) {
      buckets.messages.bytes += size;
      buckets.messages.keys.push(key);
    } else if (key === 'userCache' || key === 'followingIds' || key === 'followerIds') {
      buckets.profiles.bytes += size;
      buckets.profiles.keys.push(key);
    } else if (key.includes('wallpaper') || key.includes('sticker') || key.includes('media')) {
      buckets.wallpapers.bytes += size;
      buckets.wallpapers.keys.push(key);
    }
  }

  const categories: StorageCategoryEntry[] = (
    ['feed_reels', 'messages', 'profiles', 'wallpapers'] as const
  ).map((id) => ({
    id,
    label: buckets[id].label,
    bytes: buckets[id].bytes,
    formattedSize: formatBytesReadable(buckets[id].bytes),
    keys: buckets[id].keys,
  }));

  const totalBytes = categories.reduce((sum, c) => sum + c.bytes, 0);
  return {
    totalBytes,
    formattedTotal: formatBytesReadable(totalBytes),
    categories,
  };
}

export function parseHiddenKeywords(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const clean = part.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export interface SearchableSettingEntry {
  id: string;
  screen: string;
  section: string;
  label: string;
  description: string;
  keywords?: string[];
}

export function searchSettingsCatalog<T extends SearchableSettingEntry>(
  items: readonly T[],
  rawQuery: string
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  return items.filter((item) => {
    const hay = `${item.label} ${item.description} ${item.section} ${(item.keywords || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}




