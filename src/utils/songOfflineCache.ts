/**
 * Ennvo Song Lab ultra-fast offline audio & metadata cache.
 * - Uses Cache API for audio blobs so repeated plays & offline listening start instantaneously.
 * - Keeps a fast localStorage snapshot of the latest song list for zero-flicker opening.
 */
import type { SongLabTrack } from './songLab';

const AUDIO_CACHE_NAME = 'ennvo-song-audio-v1';
const META_CACHE_KEY = 'ennvo_song_lab_meta_cache_v1';
const CACHED_IDS_KEY = 'ennvo_song_lab_cached_ids_v1';
const MAX_CACHED_AUDIO_TRACKS = 35;

const blobUrlMemoryMap = new Map<string, string>();
let memoryCachedIds: Set<string> | null = null;

function readCachedIds(): Set<string> {
  if (memoryCachedIds) return memoryCachedIds;
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(CACHED_IDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    memoryCachedIds = new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    memoryCachedIds = new Set();
  }
  return memoryCachedIds;
}

function saveCachedIds(ids: Set<string>) {
  memoryCachedIds = ids;
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(ids).slice(-MAX_CACHED_AUDIO_TRACKS);
    window.localStorage.setItem(CACHED_IDS_KEY, JSON.stringify(list));
  } catch {}
}

/** Fast metadata snapshot so Song Lab renders tracks instantly before network returns. */
export function saveSongListCache(tracks: SongLabTrack[], cacheKey = 'default'): void {
  if (typeof window === 'undefined' || !Array.isArray(tracks) || tracks.length === 0) return;
  try {
    const existingRaw = window.localStorage.getItem(META_CACHE_KEY);
    const store = existingRaw ? (JSON.parse(existingRaw) as Record<string, { ts: number; items: SongLabTrack[] }>) : {};
    store[cacheKey] = {
      ts: Date.now(),
      items: tracks.slice(0, 40).map((t) => ({
        ...t,
        coverUrl: t.coverUrl || '',
        audioUrl: t.audioUrl || '',
      })),
    };
    const keys = Object.keys(store);
    if (keys.length > 8) {
      keys
        .sort((a, b) => (store[a]?.ts || 0) - (store[b]?.ts || 0))
        .slice(0, keys.length - 8)
        .forEach((k) => delete store[k]);
    }
    window.localStorage.setItem(META_CACHE_KEY, JSON.stringify(store));
  } catch {}
}

export function loadSongListCache(cacheKey = 'default', maxAgeMs = 1000 * 60 * 60 * 24): SongLabTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(META_CACHE_KEY);
    if (!raw) return [];
    const store = JSON.parse(raw) as Record<string, { ts: number; items: SongLabTrack[] }>;
    const entry = store[cacheKey];
    if (!entry || !Array.isArray(entry.items)) return [];
    if (Date.now() - (entry.ts || 0) > maxAgeMs) return [];
    return entry.items;
  } catch {
    return [];
  }
}

export function isSongCachedOffline(trackId: string): boolean {
  return readCachedIds().has(trackId);
}

/** Merge uploaded Ennvo tracks strictly before API results, deduplicating by id. */
export function mergeUploadFirstSongs(
  adminPicks: SongLabTrack[],
  uploaded: SongLabTrack[],
  apiTracks: SongLabTrack[]
): SongLabTrack[] {
  const seen = new Set<string>();
  const out: SongLabTrack[] = [];
  for (const list of [adminPicks, uploaded, apiTracks]) {
    for (const item of list) {
      if (!item?.id || !item?.audioUrl || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

/** Check Cache API for an existing cached audio URL and return an instant blob URL if present. */
export async function resolveFastAudioUrl(track: Pick<SongLabTrack, 'id' | 'audioUrl'>): Promise<{ url: string; offline: boolean }> {
  const direct = track.audioUrl;
  if (!direct || typeof window === 'undefined') return { url: direct, offline: false };

  const inMem = blobUrlMemoryMap.get(track.id);
  if (inMem) return { url: inMem, offline: true };

  if (!('caches' in window)) return { url: direct, offline: false };

  try {
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const cached = await cache.match(direct);
    if (cached) {
      const blob = await cached.blob();
      if (blob.size > 1024) {
        const blobUrl = URL.createObjectURL(blob);
        blobUrlMemoryMap.set(track.id, blobUrl);
        const ids = readCachedIds();
        ids.add(track.id);
        saveCachedIds(ids);
        return { url: blobUrl, offline: true };
      }
    }
  } catch {}

  return { url: direct, offline: false };
}

/** Background-cache an audio file after playback starts so future & offline plays are instant. */
export async function cacheSongForOffline(track: Pick<SongLabTrack, 'id' | 'audioUrl'>): Promise<boolean> {
  const url = track.audioUrl;
  if (!url || typeof window === 'undefined' || !('caches' in window)) return false;
  if (readCachedIds().has(track.id)) return true;

  try {
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const already = await cache.match(url);
    if (already) {
      const ids = readCachedIds();
      ids.add(track.id);
      saveCachedIds(ids);
      return true;
    }

    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok || (res.type !== 'basic' && res.type !== 'cors')) return false;

    const contentLength = Number(res.headers.get('content-length') || 0);
    // Avoid bloating device storage with huge files (> 22MB)
    if (contentLength > 22 * 1024 * 1024) return false;

    await cache.put(url, res.clone());

    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_AUDIO_TRACKS) {
      const toDelete = keys.slice(0, keys.length - MAX_CACHED_AUDIO_TRACKS);
      await Promise.all(toDelete.map((req) => cache.delete(req)));
    }

    const ids = readCachedIds();
    ids.add(track.id);
    saveCachedIds(ids);
    return true;
  } catch {
    return false;
  }
}

export async function clearOfflineSongCache(): Promise<void> {
  blobUrlMemoryMap.forEach((u) => {
    try {
      URL.revokeObjectURL(u);
    } catch {}
  });
  blobUrlMemoryMap.clear();
  memoryCachedIds = new Set();
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CACHED_IDS_KEY);
    if ('caches' in window) {
      await window.caches.delete(AUDIO_CACHE_NAME);
    }
  } catch {}
}
