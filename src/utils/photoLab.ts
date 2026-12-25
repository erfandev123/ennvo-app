export type PhotoCategory =
  | 'all'
  | 'trending'
  | 'aesthetic'
  | 'videos'
  | 'bangladesh'
  | 'nature'
  | 'style'
  | 'travel'
  | 'saved';

export type PhotoMediaFilter = 'all' | 'photo' | 'video';

export interface PhotoLabItem {
  id: string;
  title: string;
  description?: string;
  photographer: string;
  username?: string;
  boardName?: string;
  category: Exclude<PhotoCategory, 'all' | 'saved'>;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  tags: string[];
  color: string;
  aspect: string;
  isVideo?: boolean;
  videoHlsUrl?: string;
  videoUrl?: string;
  durationMs?: number;
  sourceUrl?: string;
  pinUrl?: string;
  domain?: string;
  source?: 'live' | 'curated' | 'uploaded';
  uploadedByUid?: string;
  uploadedByName?: string;
  uploadedAt?: number;
}

export interface PhotoLabCompositeCursor {
  /** Main photo or search stream cursor */
  mc?: string;
  /** Video stream cursor */
  vc?: string;
  /** Optional home feed numeric cursor */
  hc?: string;
  /** Infinity discovery seed rotation index */
  si?: number;
  /** Current page index */
  p?: number;
}

export const PHOTO_LAB_DEFAULT_REGION = 'BD';

export const PHOTO_CATEGORIES: { id: PhotoCategory; label: string; query?: string; media?: PhotoMediaFilter }[] = [
  { id: 'all', label: 'For You', query: 'bangladesh aesthetic photography' },
  { id: 'trending', label: 'Trending', query: 'aesthetic wallpaper south asia' },
  { id: 'aesthetic', label: 'Aesthetic', query: 'aesthetic moody photography' },
  { id: 'videos', label: 'Videos', query: 'aesthetic video', media: 'video' },
  { id: 'bangladesh', label: 'Bangladesh', query: 'dhaka bangladesh aesthetic' },
  { id: 'nature', label: 'Nature', query: 'nature misty river sunset' },
  { id: 'style', label: 'Style', query: 'south asian street style outfit' },
  { id: 'travel', label: 'Travel', query: 'coxs bazar sylhet travel' },
  { id: 'saved', label: 'Saved' },
];

export const CURATED_PHOTO_LAB_ITEMS: PhotoLabItem[] = [
  {
    id: 'pl-dhaka-sunset',
    title: 'Golden Hour Boats',
    description: 'Evening glow across the river boats in Dhaka.',
    photographer: 'Ennvo Studio',
    category: 'bangladesh',
    url: '/images/photo-lab/dhaka-sunset.jpg',
    thumbUrl: '/images/photo-lab/dhaka-sunset.jpg',
    width: 1280,
    height: 960,
    tags: ['sunset', 'river', 'boats', 'dhaka', 'golden hour', 'bangladesh', 'travel', 'water'],
    color: '#d97706',
    aspect: '4 / 3',
  },
  {
    id: 'pl-city-rain',
    title: 'Rainy Street Glow',
    description: 'Neon reflections after a monsoon evening shower.',
    photographer: 'Ennvo Studio',
    category: 'aesthetic',
    url: '/images/photo-lab/city-rain.jpg',
    thumbUrl: '/images/photo-lab/city-rain.jpg',
    width: 900,
    height: 1200,
    tags: ['city', 'rain', 'night', 'neon', 'street', 'reflections', 'urban', 'moody', 'lights'],
    color: '#0284c7',
    aspect: '3 / 4',
  },
  {
    id: 'pl-misty-hills',
    title: 'Misty Emerald Hills',
    description: 'Quiet morning fog floating over green hills.',
    photographer: 'Ennvo Studio',
    category: 'nature',
    url: '/images/photo-lab/misty-hills.jpg',
    thumbUrl: '/images/photo-lab/misty-hills.jpg',
    width: 1280,
    height: 960,
    tags: ['hills', 'nature', 'mist', 'green', 'forest', 'mountains', 'sylhet', 'morning', 'landscape'],
    color: '#059669',
    aspect: '4 / 3',
  },
  {
    id: 'pl-minimal-desk',
    title: 'Calm Morning Desk',
    description: 'Warm daylight over a clean minimal desk.',
    photographer: 'Ennvo Studio',
    category: 'aesthetic',
    url: '/images/photo-lab/minimal-desk.jpg',
    thumbUrl: '/images/photo-lab/minimal-desk.jpg',
    width: 1280,
    height: 1280,
    tags: ['desk', 'minimal', 'workspace', 'coffee', 'laptop', 'morning', 'clean', 'aesthetic'],
    color: '#64748b',
    aspect: '1 / 1',
  },
  {
    id: 'pl-studio-audio',
    title: 'Warm Audio Session',
    description: 'Late night studio vibe with analog glow.',
    photographer: 'Ennvo Studio',
    category: 'trending',
    url: '/images/photo-lab/studio-audio.jpg',
    thumbUrl: '/images/photo-lab/studio-audio.jpg',
    width: 1280,
    height: 1280,
    tags: ['studio', 'music', 'audio', 'headphones', 'mic', 'sound', 'creator', 'warm', 'song'],
    color: '#7c3aed',
    aspect: '1 / 1',
  },
  {
    id: 'pl-coastal-waves',
    title: 'Silver Coast Waves',
    description: 'Soft evening waves along the calm shoreline.',
    photographer: 'Ennvo Studio',
    category: 'travel',
    url: '/images/photo-lab/coastal-waves.jpg',
    thumbUrl: '/images/photo-lab/coastal-waves.jpg',
    width: 1280,
    height: 960,
    tags: ['ocean', 'sea', 'coast', 'waves', 'beach', 'blue', 'calm', 'nature', 'travel', 'water'],
    color: '#0ea5e9',
    aspect: '4 / 3',
  },
];

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizePhotoQuery(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[<>{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

export function normalizePhotoCategory(raw: unknown): PhotoCategory {
  const val = String(raw ?? '').trim().toLowerCase();
  if (
    val === 'trending' ||
    val === 'aesthetic' ||
    val === 'videos' ||
    val === 'bangladesh' ||
    val === 'nature' ||
    val === 'style' ||
    val === 'travel' ||
    val === 'saved'
  ) {
    return val;
  }
  return 'all';
}

export function normalizePhotoMediaFilter(raw: unknown): PhotoMediaFilter {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'photo' || val === 'video') return val;
  return 'all';
}

export function formatVideoDuration(durationMs?: number): string {
  const totalSec = Math.max(0, Math.round((Number(durationMs) || 0) / 1000));
  if (totalSec <= 0) return 'Video';
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function encodePhotoLabCursor(payload: PhotoLabCompositeCursor): string {
  const clean: PhotoLabCompositeCursor = {};
  if (payload.mc) clean.mc = String(payload.mc).slice(0, 6000);
  if (payload.vc) clean.vc = String(payload.vc).slice(0, 6000);
  if (payload.hc) clean.hc = String(payload.hc).slice(0, 64);
  if (typeof payload.si === 'number' && Number.isFinite(payload.si) && payload.si >= 0) {
    clean.si = Math.floor(payload.si);
  }
  if (typeof payload.p === 'number' && Number.isFinite(payload.p) && payload.p > 0) {
    clean.p = Math.floor(payload.p);
  }
  if (!clean.mc && !clean.vc && !clean.hc && clean.si === undefined && !clean.p) return '';
  try {
    const json = JSON.stringify(clean);
    if (typeof Buffer !== 'undefined') {
      return `c2:${Buffer.from(json, 'utf8').toString('base64url')}`;
    }
    return `c2:${btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  } catch {
    return '';
  }
}

export function decodePhotoLabCursor(raw: unknown): PhotoLabCompositeCursor {
  const str = String(raw ?? '').trim().slice(0, 12000);
  if (!str) return {};
  if (str.startsWith('c2:')) {
    try {
      const b64 = str.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      const jsonStr =
        typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64').toString('utf8') : atob(b64);
      const parsed = JSON.parse(jsonStr) as PhotoLabCompositeCursor;
      if (parsed && typeof parsed === 'object') {
        return {
          mc: typeof parsed.mc === 'string' ? parsed.mc : undefined,
          vc: typeof parsed.vc === 'string' ? parsed.vc : undefined,
          hc: typeof parsed.hc === 'string' ? parsed.hc : undefined,
          si: typeof parsed.si === 'number' && Number.isFinite(parsed.si) ? parsed.si : undefined,
          p: typeof parsed.p === 'number' && Number.isFinite(parsed.p) ? parsed.p : undefined,
        };
      }
    } catch {
      return {};
    }
  }
  return { mc: str };
}

const PHOTO_AFFINITY_KEY = 'ennvo_photo_affinity_v1';
const PHOTO_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'pin', 'featured', 'trending', 'video', 'photo', 'image', 'jpg', 'png',
]);

export function recordPhotoAffinityTerms(terms: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(PHOTO_AFFINITY_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    for (const t of terms) {
      const clean = sanitizePhotoQuery(t).toLowerCase();
      if (clean.length < 3 || PHOTO_STOP_WORDS.has(clean)) continue;
      map[clean] = Math.min(999, (map[clean] || 0) + 1);
    }
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24);
    localStorage.setItem(PHOTO_AFFINITY_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export function getTopPhotoAffinityTerms(limit = 4): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PHOTO_AFFINITY_KEY);
    if (!raw) return [];
    const map: Record<string, number> = JSON.parse(raw);
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);
  } catch {
    return [];
  }
}

/**
 * Interleaves photo and video pins cleanly (with deduplication) so every
 * feed page contains abundant photos plus playable videos at balanced intervals.
 */
export function interleaveMediaItems(
  photos: PhotoLabItem[],
  videos: PhotoLabItem[],
  videoStride = 4
): PhotoLabItem[] {
  const seen = new Set<string>();
  const out: PhotoLabItem[] = [];
  let pIdx = 0;
  let vIdx = 0;
  let counter = 0;

  while (pIdx < photos.length || vIdx < videos.length) {
    const shouldInsertVideo =
      vIdx < videos.length &&
      (pIdx >= photos.length || (counter > 0 && counter % Math.max(2, videoStride) === 0));
    const candidate = shouldInsertVideo ? videos[vIdx++] : photos[pIdx++];
    counter += 1;
    if (candidate && !seen.has(candidate.id)) {
      seen.add(candidate.id);
      out.push(candidate);
    }
  }
  return out;
}

export function filterCuratedPhotos(
  items: PhotoLabItem[],
  query: string,
  category: PhotoCategory = 'all',
  media: PhotoMediaFilter = 'all'
): PhotoLabItem[] {
  const cleanQuery = sanitizePhotoQuery(query).toLowerCase();
  const tokens = cleanQuery ? cleanQuery.split(' ').filter(Boolean) : [];

  return items.filter((item) => {
    if (media === 'video' && !item.isVideo) return false;
    if (media === 'photo' && item.isVideo) return false;
    if (category === 'videos' && !item.isVideo) return false;
    if (category !== 'all' && category !== 'saved' && category !== 'videos' && item.category !== category) {
      return false;
    }
    if (tokens.length === 0) return true;
    const haystack = [item.title, item.description || '', item.category, item.photographer, ...item.tags]
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function mapEnnvoLabPin(
  raw: {
    id?: string;
    title?: string;
    description?: string;
    image?: string;
    medium?: string;
    small?: string;
    thumbnail?: string;
    width?: number;
    height?: number;
    dominantColor?: string;
    pinUrl?: string;
    sourceUrl?: string | null;
    domain?: string;
    isVideo?: boolean;
    video?: { hls?: string; width?: number; height?: number; durationMs?: number } | null;
    pinner?: { name?: string; username?: string } | null;
    board?: { name?: string } | null;
  },
  fallbackCategory: Exclude<PhotoCategory, 'all' | 'saved'> = 'aesthetic'
): PhotoLabItem | null {
  const imageUrl = raw.image || raw.medium || raw.small || raw.thumbnail;
  if (!raw.id || !imageUrl) return null;
  const thumbUrl = raw.medium || raw.small || raw.image || raw.thumbnail || imageUrl;
  const rawW = Number(raw.video?.width || raw.width || 800);
  const rawH = Number(raw.video?.height || raw.height || 1000);
  const safeW = Number.isFinite(rawW) && rawW > 0 ? rawW : 800;
  const safeH = Number.isFinite(rawH) && rawH > 0 ? rawH : 1000;
  // Clamp extreme aspect ratios so masonry stays balanced and clean
  const ratio = Math.max(0.56, Math.min(1.85, safeW / safeH));
  const cleanTitle = decodeHtmlEntities(raw.title || raw.description || '').slice(0, 72) || (raw.isVideo ? 'Trending Video' : 'Featured Pin');
  const cleanDesc = decodeHtmlEntities(raw.description || '').slice(0, 220);
  const tags = `${cleanTitle} ${cleanDesc}`
    .toLowerCase()
    .replace(/[#.,!?;:()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2)
    .slice(0, 10);

  const isVideo = Boolean(raw.isVideo && raw.video?.hls);
  return {
    id: String(raw.id),
    title: cleanTitle,
    description: cleanDesc || undefined,
    photographer: decodeHtmlEntities(raw.pinner?.name || raw.domain || 'Creator'),
    username: raw.pinner?.username || undefined,
    boardName: raw.board?.name ? decodeHtmlEntities(raw.board.name) : undefined,
    category: isVideo ? 'videos' : fallbackCategory,
    url: imageUrl,
    thumbUrl,
    width: safeW,
    height: safeH,
    tags,
    color: raw.dominantColor && /^#[0-9a-fA-F]{3,8}$/.test(raw.dominantColor) ? raw.dominantColor : '#0ea5e9',
    aspect: `${Math.round(ratio * 100)} / 100`,
    isVideo,
    videoHlsUrl: isVideo ? raw.video!.hls : undefined,
    durationMs: isVideo ? Number(raw.video?.durationMs || 0) : undefined,
    sourceUrl: raw.sourceUrl || undefined,
    pinUrl: raw.pinUrl || undefined,
    domain: raw.domain || undefined,
  };
}

export function isAllowedPhotoProxyHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'i.pinimg.com' ||
      host === 'v1.pinimg.com' ||
      host === 'v.pinimg.com' ||
      host === 's.pinimg.com' ||
      host === 'images.pexels.com' ||
      host === 'cdn.pixabay.com' ||
      host === 'pixabay.com' ||
      host === 'images.unsplash.com'
    );
  } catch {
    return false;
  }
}

export function buildRelatedQuery(item: Pick<PhotoLabItem, 'title' | 'tags' | 'category'>): string {
  const stop = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that', 'pin', 'featured', 'trending', 'video']);
  const meaningful = (item.tags || []).filter((t) => t.length > 2 && !stop.has(t)).slice(0, 4);
  if (meaningful.length >= 2) return meaningful.join(' ');
  const titleWords = item.title
    .toLowerCase()
    .replace(/[#.,!?;:()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stop.has(t))
    .slice(0, 4);
  if (titleWords.length > 0) return titleWords.join(' ');
  return item.category === 'videos' ? 'aesthetic video' : 'bangladesh aesthetic';
}

export interface ParsedByteRange {
  start: number;
  end: number;
  length: number;
}

/**
 * Parses an HTTP `Range: bytes=...` header against a known buffer length so
 * CMAF `.cmfv` HLS byte-range segments and MP4 seeking work with 206 Partial Content.
 */
export function parseByteRangeHeader(
  rangeHeader: string | undefined | null,
  totalLength: number
): ParsedByteRange | 'unsatisfiable' | null {
  if (!rangeHeader || typeof rangeHeader !== 'string' || totalLength <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start = 0;
  let end = totalLength - 1;

  if (rawStart === '') {
    // Suffix byte range: bytes=-N
    const suffixLen = Number(rawEnd);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return 'unsatisfiable';
    start = Math.max(0, totalLength - suffixLen);
  } else {
    start = Number(rawStart);
    if (!Number.isFinite(start) || start < 0 || start >= totalLength) return 'unsatisfiable';
    if (rawEnd !== '') {
      const parsedEnd = Number(rawEnd);
      if (!Number.isFinite(parsedEnd) || parsedEnd < start) return 'unsatisfiable';
      end = Math.min(totalLength - 1, parsedEnd);
    }
  }

  return {
    start,
    end,
    length: end - start + 1,
  };
}

