export type SongLabCategory =
  | 'all'
  | 'bangla'
  | 'hindi'
  | 'trending'
  | 'lofi'
  | 'acoustic'
  | 'pop'
  | 'saved'
  | 'studio';

export interface SongLabTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  bpm?: number;
  category: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'>;
  coverUrl: string;
  audioUrl: string;
  accentColor: string;
  genre?: string;
  year?: string;
  language?: string;
  isFullLength?: boolean;
  source?: 'live' | 'curated' | 'local' | 'uploaded';
  uploadedByUid?: string;
  uploadedByName?: string;
  uploadedAt?: number;
  extractedFromVideo?: boolean;
}

export interface SynthLoopPreset {
  id: string;
  label: string;
  bpm: number;
  kick: boolean[];
  snare: boolean[];
  hat: boolean[];
  chordNotes: number[];
}

export const SONG_LAB_DEFAULT_REGION = 'BD';

export const SONG_LAB_CATEGORIES: { id: SongLabCategory; label: string; query?: string }[] = [
  { id: 'all', label: 'For You', query: 'tahsan' },
  { id: 'bangla', label: 'Bangla', query: 'tahsan' },
  { id: 'hindi', label: 'Hindi', query: 'arijit singh' },
  { id: 'trending', label: 'Trending BD', query: 'pritom hasan' },
  { id: 'lofi', label: 'Lo-fi', query: 'anuv jain' },
  { id: 'acoustic', label: 'Acoustic', query: 'coke studio bangla' },
  { id: 'pop', label: 'Global Pop', query: 'the weeknd' },
  { id: 'saved', label: 'Saved' },
  { id: 'studio', label: 'Beat Pad' },
];

export const SYNTH_LOOP_PRESETS: SynthLoopPreset[] = [
  {
    id: 'midnight-lofi',
    label: 'Midnight Lo-fi',
    bpm: 84,
    kick: [true, false, false, false, false, false, true, false],
    snare: [false, false, true, false, false, false, true, false],
    hat: [true, false, true, true, true, false, true, false],
    chordNotes: [220, 261.63, 329.63, 392.0],
  },
  {
    id: 'skyline-pulse',
    label: 'Skyline Pulse',
    bpm: 112,
    kick: [true, false, false, true, true, false, false, false],
    snare: [false, false, true, false, false, false, true, false],
    hat: [true, true, true, true, true, true, true, true],
    chordNotes: [196, 246.94, 293.66, 392.0],
  },
  {
    id: 'warm-drift',
    label: 'Warm Drift',
    bpm: 72,
    kick: [true, false, false, false, false, false, false, false],
    snare: [false, false, false, false, true, false, false, false],
    hat: [true, false, false, true, true, false, false, true],
    chordNotes: [174.61, 220.0, 261.63, 329.63],
  },
];

export const LOCAL_CURATED_TRACKS: SongLabTrack[] = [
  {
    id: 'sl-midnight-drift',
    title: 'Midnight Drift',
    artist: 'Ennvo Audio Lab',
    album: 'Night Sessions',
    duration: 194,
    bpm: 84,
    category: 'lofi',
    coverUrl: '/images/photo-lab/city-rain.jpg',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    accentColor: '#0ea5e9',
    genre: 'Lo-fi',
    isFullLength: true,
    source: 'curated',
  },
  {
    id: 'sl-sunset-horizon',
    title: 'Golden Horizon',
    artist: 'Riverline Keys',
    album: 'Dhaka Dusk',
    duration: 212,
    bpm: 92,
    category: 'bangla',
    coverUrl: '/images/photo-lab/dhaka-sunset.jpg',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    accentColor: '#3b82f6',
    genre: 'Ambient',
    isFullLength: true,
    source: 'curated',
  },
  {
    id: 'sl-studio-groove',
    title: 'Studio Tape Groove',
    artist: 'Pulse Collective',
    album: 'Tape Loops Vol. 2',
    duration: 178,
    bpm: 112,
    category: 'trending',
    coverUrl: '/images/photo-lab/studio-audio.jpg',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    accentColor: '#6366f1',
    genre: 'Beats',
    isFullLength: true,
    source: 'curated',
  },
  {
    id: 'sl-misty-strings',
    title: 'Misty Hills Acoustic',
    artist: 'Northlight Duo',
    album: 'Blue Morning',
    duration: 205,
    bpm: 78,
    category: 'acoustic',
    coverUrl: '/images/photo-lab/misty-hills.jpg',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
    accentColor: '#38bdf8',
    genre: 'Acoustic',
    isFullLength: true,
    source: 'curated',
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
    .trim();
}

export function formatTrackDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function clampBpm(bpm: number): number {
  const num = Math.round(Number(bpm));
  if (!Number.isFinite(num)) return 90;
  return Math.max(60, Math.min(160, num));
}

export function getStepIntervalMs(bpm: number, stepsPerBeat = 2): number {
  const safeBpm = clampBpm(bpm);
  const safeSteps = Math.max(1, stepsPerBeat);
  return Math.round(60_000 / safeBpm / safeSteps);
}

export function normalizeSongLabQuery(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[<>{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

export function normalizeSongLabCategory(raw: unknown): SongLabCategory {
  const val = String(raw ?? '').trim().toLowerCase();
  const valid = new Set<string>([
    'all',
    'bangla',
    'hindi',
    'trending',
    'lofi',
    'acoustic',
    'pop',
    'saved',
    'studio',
  ]);
  return (valid.has(val) ? val : 'all') as SongLabCategory;
}

export function upgradeItunesArtwork(url: string | undefined, size = 600): string {
  if (!url) return '/images/photo-lab/studio-audio.jpg';
  return url.replace(/\/\d+x\d+bb\./i, `/${size}x${size}bb.`);
}

const ACCENT_PALETTE = ['#0ea5e9', '#3b82f6', '#38bdf8', '#6366f1', '#60a5fa', '#2563eb', '#0284c7'];

function pickAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length];
}

export function mapSaavnTrack(
  raw: {
    id?: string;
    name?: string;
    duration?: number | string | null;
    language?: string;
    year?: string | number | null;
    album?: { name?: string | null };
    artists?: { primary?: Array<{ name?: string }> };
    image?: Array<{ quality?: string; url?: string }>;
    downloadUrl?: Array<{ quality?: string; url?: string }>;
  },
  fallbackCategory: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'> = 'bangla'
): SongLabTrack | null {
  if (!raw.id || !raw.name) return null;
  const dlList = Array.isArray(raw.downloadUrl) ? raw.downloadUrl : [];
  const preferredOrder = ['320kbps', '160kbps', '96kbps', '48kbps'];
  let bestAudio = '';
  for (const q of preferredOrder) {
    const found = dlList.find((d) => d.quality === q && d.url);
    if (found?.url) {
      bestAudio = found.url;
      break;
    }
  }
  if (!bestAudio) bestAudio = dlList.find((d) => d.url)?.url || '';
  if (!bestAudio) return null;

  const images = Array.isArray(raw.image) ? raw.image : [];
  const coverUrl =
    images.find((im) => im.quality === '500x500' && im.url)?.url ||
    images[images.length - 1]?.url ||
    '/images/photo-lab/studio-audio.jpg';

  const artists = Array.isArray(raw.artists?.primary)
    ? raw.artists!.primary.map((a) => decodeHtmlEntities(a.name || '')).filter(Boolean).join(', ')
    : '';
  const durationSec = Math.max(1, Math.round(Number(raw.duration) || 180));
  const lang = String(raw.language || '').trim().toLowerCase();
  const cat: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'> =
    lang === 'bengali' ? 'bangla' : lang === 'hindi' ? 'hindi' : fallbackCategory;

  return {
    id: `sv-${raw.id}`,
    title: decodeHtmlEntities(raw.name),
    artist: artists || 'Featured Artist',
    album: raw.album?.name ? decodeHtmlEntities(raw.album.name) : 'Single',
    duration: durationSec,
    category: cat,
    coverUrl,
    audioUrl: bestAudio,
    accentColor: pickAccent(raw.id),
    genre: lang ? lang.charAt(0).toUpperCase() + lang.slice(1) : 'Music',
    year: raw.year ? String(raw.year) : undefined,
    language: lang || undefined,
    isFullLength: true,
    source: 'live',
  };
}

export function mapItunesTrack(
  raw: {
    trackId?: number;
    trackName?: string;
    artistName?: string;
    collectionName?: string;
    trackTimeMillis?: number;
    artworkUrl100?: string;
    artworkUrl60?: string;
    previewUrl?: string;
    primaryGenreName?: string;
  },
  fallbackCategory: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'> = 'trending'
): SongLabTrack | null {
  if (!raw.trackId || !raw.trackName || !raw.previewUrl) return null;
  return {
    id: `it-${raw.trackId}`,
    title: raw.trackName.trim(),
    artist: (raw.artistName || 'Unknown Artist').trim(),
    album: raw.collectionName?.trim() || 'Single',
    duration: Math.max(1, Math.round((raw.trackTimeMillis || 30_000) / 1000)),
    category: fallbackCategory,
    coverUrl: upgradeItunesArtwork(raw.artworkUrl100 || raw.artworkUrl60, 600),
    audioUrl: raw.previewUrl,
    accentColor: pickAccent(String(raw.trackId)),
    genre: raw.primaryGenreName || 'Music',
    isFullLength: false,
    source: 'live',
  };
}

export function mapDeezerTrack(
  raw: {
    id?: number | string;
    title?: string;
    duration?: number;
    preview?: string;
    artist?: { name?: string };
    album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
  },
  fallbackCategory: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'> = 'trending'
): SongLabTrack | null {
  if (!raw?.id || !raw?.title || !raw?.preview) return null;
  const cover =
    raw.album?.cover_xl ||
    raw.album?.cover_big ||
    raw.album?.cover_medium ||
    '/images/photo-lab/studio-audio.jpg';
  return {
    id: `dz-${raw.id}`,
    title: decodeHtmlEntities(raw.title),
    artist: decodeHtmlEntities(raw.artist?.name || 'Featured Artist'),
    album: raw.album?.title ? decodeHtmlEntities(raw.album.title) : 'Single',
    duration: Math.max(1, Math.round(Number(raw.duration) || 30)),
    category: fallbackCategory,
    coverUrl: cover,
    audioUrl: raw.preview,
    accentColor: pickAccent(String(raw.id)),
    genre: 'Music',
    isFullLength: false,
    source: 'live',
  };
}

export function mapAudiusTrack(
  raw: {
    id?: string;
    title?: string;
    duration?: number;
    genre?: string;
    artwork?: { '150x150'?: string; '480x480'?: string; '1000x1000'?: string } | null;
    user?: { name?: string; handle?: string } | null;
  },
  fallbackCategory: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'> = 'trending'
): SongLabTrack | null {
  if (!raw?.id || !raw?.title) return null;
  const cover =
    raw.artwork?.['480x480'] ||
    raw.artwork?.['1000x1000'] ||
    raw.artwork?.['150x150'] ||
    '/images/photo-lab/studio-audio.jpg';
  const durationSec = Math.max(1, Math.round(Number(raw.duration) || 180));
  return {
    id: `au-${raw.id}`,
    title: decodeHtmlEntities(raw.title),
    artist: decodeHtmlEntities(raw.user?.name || raw.user?.handle || 'Independent Artist'),
    album: raw.genre ? `${raw.genre} Release` : 'Single',
    duration: durationSec,
    category: fallbackCategory,
    coverUrl: cover,
    audioUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(raw.id))}/stream?app_name=ennvo`,
    accentColor: pickAccent(String(raw.id)),
    genre: raw.genre || 'Music',
    isFullLength: true,
    source: 'live',
  };
}

export function filterSongLabTracks(
  tracks: SongLabTrack[],
  query: string,
  category: SongLabCategory,
  savedIds: Set<string>
): SongLabTrack[] {
  const q = query.trim().toLowerCase();
  return tracks.filter((track) => {
    if (category === 'saved' && !savedIds.has(track.id)) return false;
    if (category !== 'all' && category !== 'saved' && category !== 'studio' && track.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      (track.album || '').toLowerCase().includes(q) ||
      (track.genre || '').toLowerCase().includes(q) ||
      track.category.toLowerCase().includes(q)
    );
  });
}

const SONG_AFFINITY_KEY = 'ennvo_song_affinity_v1';

export function recordSongAffinityTerms(terms: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SONG_AFFINITY_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    for (const t of terms) {
      const clean = normalizeSongLabQuery(t).toLowerCase();
      if (clean.length < 3) continue;
      map[clean] = Math.min(999, (map[clean] || 0) + 1);
    }
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18);
    localStorage.setItem(SONG_AFFINITY_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export function getTopSongAffinityTerms(limit = 3): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SONG_AFFINITY_KEY);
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
