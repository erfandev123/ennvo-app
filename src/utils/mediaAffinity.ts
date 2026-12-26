/**
 * Unified Ennvo "For You" media & algorithm affinity tracker.
 * - Pure helpers for scoring, refresh-seed rotation, and merging device + account profiles.
 * - Tracks searched keywords, clicked items, viewed time, and saved/liked items.
 */

export type AffinitySignalType = 'search' | 'click' | 'view' | 'save' | 'like' | 'share';

export interface AffinityProfile {
  photoTerms: Record<string, number>;
  songTerms: Record<string, number>;
  categories: Record<string, number>;
  seenIds: string[];
  updatedAt: number;
}

const STORAGE_KEY = 'ennvo_unified_affinity_v1';
const SIGNAL_WEIGHTS: Record<AffinitySignalType, number> = {
  search: 3.5,
  click: 2.0,
  view: 1.0,
  like: 3.0,
  save: 4.5,
  share: 4.0,
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'into', 'about',
  'photo', 'video', 'image', 'reel', 'song', 'music', 'track', 'ennvo', 'full',
  'best', 'new', 'top', 'all', 'hd', '4k', 'mp3', 'mp4', 'official',
]);

export function createEmptyAffinityProfile(): AffinityProfile {
  return {
    photoTerms: {},
    songTerms: {},
    categories: {},
    seenIds: [],
    updatedAt: Date.now(),
  };
}

export function extractAffinityTokens(input: string): string[] {
  if (!input) return [];
  const cleaned = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(cleaned)).slice(0, 8);
}

function bumpMap(map: Record<string, number>, key: string, weight: number): Record<string, number> {
  const next = { ...map };
  const safeKey = key.toLowerCase().trim();
  if (!safeKey || safeKey.length < 2) return next;
  next[safeKey] = Number(((next[safeKey] || 0) + weight).toFixed(2));
  const entries = Object.entries(next);
  if (entries.length > 90) {
    entries.sort((a, b) => b[1] - a[1]);
    const trimmed: Record<string, number> = {};
    entries.slice(0, 75).forEach(([k, v]) => {
      trimmed[k] = v;
    });
    return trimmed;
  }
  return next;
}

export function applyAffinityEvent(
  profile: AffinityProfile,
  event: {
    domain: 'photo' | 'song' | 'reel' | 'post';
    signal: AffinitySignalType;
    terms?: string[];
    category?: string;
    itemId?: string;
  }
): AffinityProfile {
  const weight = SIGNAL_WEIGHTS[event.signal] || 1;
  let photoTerms = profile.photoTerms;
  let songTerms = profile.songTerms;
  let categories = profile.categories;

  const tokens = (event.terms || []).flatMap((t) => extractAffinityTokens(t));
  if (event.domain === 'song') {
    for (const tok of tokens) songTerms = bumpMap(songTerms, tok, weight);
  } else {
    for (const tok of tokens) photoTerms = bumpMap(photoTerms, tok, weight);
  }
  if (event.category) {
    categories = bumpMap(categories, event.category, weight * 0.9);
  }

  let seenIds = profile.seenIds;
  if (event.itemId) {
    seenIds = [event.itemId, ...seenIds.filter((id) => id !== event.itemId)].slice(0, 180);
  }

  return {
    photoTerms,
    songTerms,
    categories,
    seenIds,
    updatedAt: Date.now(),
  };
}

export function mergeAffinityProfiles(a: AffinityProfile, b: AffinityProfile): AffinityProfile {
  const mergeMap = (m1: Record<string, number>, m2: Record<string, number>) => {
    const out: Record<string, number> = { ...m1 };
    for (const [k, v] of Object.entries(m2 || {})) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      out[k] = Math.max(out[k] || 0, v);
    }
    return out;
  };
  const seenSet = new Set<string>([...(a.seenIds || []), ...(b.seenIds || [])]);
  return {
    photoTerms: mergeMap(a.photoTerms || {}, b.photoTerms || {}),
    songTerms: mergeMap(a.songTerms || {}, b.songTerms || {}),
    categories: mergeMap(a.categories || {}, b.categories || {}),
    seenIds: Array.from(seenSet).slice(0, 180),
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
}

export function getTopAffinityTerms(map: Record<string, number>, limit = 4): string[] {
  return Object.entries(map || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k]) => k);
}

/** Deterministic string hash for refresh-seed rotation so every refresh shows a fresh order. */
export function hashWithSeed(id: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Ranks Photo Lab / Feed discovery items using user affinity + refresh rotation seed.
 * Fresh/unseen items and items matching top user searches/clicks/saves rise cleanly.
 */
export function rankDiscoveryItems<
  T extends { id: string; title?: string; category?: string; tags?: string[] }
>(items: T[], profile: AffinityProfile, refreshSeed = 0): T[] {
  if (!Array.isArray(items) || items.length <= 1) return items;
  const seen = new Set(profile.seenIds || []);
  return items
    .map((item) => {
      const textTokens = extractAffinityTokens(
        `${item.title || ''} ${item.category || ''} ${(item.tags || []).join(' ')}`
      );
      let affinityScore = 0;
      for (const tok of textTokens) {
        affinityScore += profile.photoTerms[tok] || 0;
      }
      if (item.category) {
        affinityScore += (profile.categories[item.category.toLowerCase()] || 0) * 1.1;
      }
      const unseenBonus = seen.has(item.id) ? -4 : 3.5;
      const rotationJitter = hashWithSeed(item.id, refreshSeed) * 8;
      return {
        item,
        score: affinityScore + unseenBonus + rotationJitter,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

const REFRESH_SEED_QUERIES = [
  'aesthetic anime',
  'sweet pastel aesthetic',
  'cozy night city',
  'nature sunrise',
  'minimalist art',
  'cute anime sky',
  'dhaka aesthetic',
  'dreamy clouds wallpaper',
];

export function pickRefreshDiscoveryQuery(topAffinityTerms: string[], refreshCount: number): string {
  const pool = [...topAffinityTerms, ...REFRESH_SEED_QUERIES].filter(Boolean);
  if (pool.length === 0) return 'aesthetic anime';
  return pool[Math.abs(refreshCount) % pool.length];
}

// Local device persistence
export function loadLocalAffinityProfile(): AffinityProfile {
  if (typeof window === 'undefined') return createEmptyAffinityProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyAffinityProfile();
    const parsed = JSON.parse(raw);
    return {
      photoTerms: parsed?.photoTerms && typeof parsed.photoTerms === 'object' ? parsed.photoTerms : {},
      songTerms: parsed?.songTerms && typeof parsed.songTerms === 'object' ? parsed.songTerms : {},
      categories: parsed?.categories && typeof parsed.categories === 'object' ? parsed.categories : {},
      seenIds: Array.isArray(parsed?.seenIds) ? parsed.seenIds : [],
      updatedAt: Number(parsed?.updatedAt || Date.now()),
    };
  } catch {
    return createEmptyAffinityProfile();
  }
}

export function saveLocalAffinityProfile(profile: AffinityProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

let syncTimer: number | null = null;

/** Record an interaction immediately on device and schedule throttled account sync. */
export function recordUnifiedAffinity(
  event: {
    domain: 'photo' | 'song' | 'reel' | 'post';
    signal: AffinitySignalType;
    terms?: string[];
    category?: string;
    itemId?: string;
  },
  uid?: string | null
): AffinityProfile {
  const next = applyAffinityEvent(loadLocalAffinityProfile(), event);
  saveLocalAffinityProfile(next);

  if (uid && !uid.startsWith('demo') && typeof window !== 'undefined') {
    if (syncTimer !== null) window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(async () => {
      syncTimer = null;
      try {
        const [{ doc, setDoc }, { db }] = await Promise.all([
          import('firebase/firestore'),
          import('../firebase'),
        ]);
        await setDoc(
          doc(db, 'users', uid, 'preferences', 'algorithm'),
          {
            photoTerms: next.photoTerms,
            songTerms: next.songTerms,
            categories: next.categories,
            seenIds: next.seenIds.slice(0, 120),
            updatedAt: next.updatedAt,
          },
          { merge: true }
        );
      } catch {}
    }, 3500);
  }
  return next;
}

/** Pull saved algorithm profile from Firestore account and merge with device profile. */
export async function hydrateAffinityFromAccount(uid?: string | null): Promise<AffinityProfile> {
  const local = loadLocalAffinityProfile();
  if (!uid || uid.startsWith('demo')) return local;
  try {
    const [{ doc, getDoc }, { db }] = await Promise.all([
      import('firebase/firestore'),
      import('../firebase'),
    ]);
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'algorithm'));
    if (snap.exists()) {
      const merged = mergeAffinityProfiles(local, snap.data() as AffinityProfile);
      saveLocalAffinityProfile(merged);
      return merged;
    }
  } catch {}
  return local;
}
