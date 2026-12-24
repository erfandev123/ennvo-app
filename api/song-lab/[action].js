/**
 * Ennvo Song Lab Vercel Serverless Proxy
 * Handles /api/song-lab/featured and /api/song-lab/search on Vercel deployment.
 * Returns full-length Bangla, Hindi & Global tracks with BD storefront defaults.
 */

const MUSIC_LAB_UPSTREAM = (
  process.env.MUSIC_LAB_UPSTREAM_URL || 'https://saavn.sumit.co/api'
).replace(/\/+$/, '');

const DEFAULT_REGION = 'BD';
const ACCENT_PALETTE = ['#0ea5e9', '#3b82f6', '#38bdf8', '#6366f1', '#60a5fa', '#2563eb', '#0284c7'];

const CATEGORY_PRESETS = {
  all: { query: 'tahsan', cat: 'bangla' },
  bangla: { query: 'tahsan', cat: 'bangla' },
  hindi: { query: 'arijit singh', cat: 'hindi' },
  trending: { query: 'pritom hasan', cat: 'trending' },
  lofi: { query: 'anuv jain', cat: 'lofi' },
  acoustic: { query: 'coke studio bangla', cat: 'acoustic' },
  pop: { query: 'the weeknd', cat: 'pop' },
};

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function normalizeQuery(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[<>{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

function normalizeCategory(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val in CATEGORY_PRESETS || val === 'saved' || val === 'studio') return val;
  return 'all';
}

function pickAccent(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length];
}

function mapSaavnTrack(raw, fallbackCategory = 'bangla') {
  if (!raw?.id || !raw?.name) return null;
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
    ? raw.artists.primary
        .map((a) => decodeHtmlEntities(a.name || ''))
        .filter(Boolean)
        .join(', ')
    : '';
  const durationSec = Math.max(1, Math.round(Number(raw.duration) || 180));
  const lang = String(raw.language || '').trim().toLowerCase();
  const cat = lang === 'bengali' ? 'bangla' : lang === 'hindi' ? 'hindi' : fallbackCategory;

  return {
    id: `sv-${raw.id}`,
    title: decodeHtmlEntities(raw.name),
    artist: artists || 'Featured Artist',
    album: raw.album?.name ? decodeHtmlEntities(raw.album.name) : 'Single',
    duration: durationSec,
    category: cat,
    coverUrl,
    audioUrl: bestAudio,
    accentColor: pickAccent(String(raw.id)),
    genre: lang ? lang.charAt(0).toUpperCase() + lang.slice(1) : 'Music',
    year: raw.year ? String(raw.year) : undefined,
    language: lang || undefined,
    isFullLength: true,
    source: 'live',
  };
}

function mapItunesTrack(raw, fallbackCategory = 'trending') {
  if (!raw?.trackId || !raw?.trackName || !raw?.previewUrl) return null;
  const art = raw.artworkUrl100 || raw.artworkUrl60 || '/images/photo-lab/studio-audio.jpg';
  return {
    id: `it-${raw.trackId}`,
    title: raw.trackName.trim(),
    artist: (raw.artistName || 'Unknown Artist').trim(),
    album: raw.collectionName?.trim() || 'Single',
    duration: Math.max(1, Math.round((raw.trackTimeMillis || 30_000) / 1000)),
    category: fallbackCategory,
    coverUrl: art.replace(/\/\d+x\d+bb\./i, '/600x600bb.'),
    audioUrl: raw.previewUrl,
    accentColor: pickAccent(String(raw.trackId)),
    genre: raw.primaryGenreName || 'Music',
    isFullLength: false,
    source: 'live',
  };
}

async function fetchFullLengthSongs(term, fallbackCategory, limit = 22) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const saavnUrl = `${MUSIC_LAB_UPSTREAM}/search/songs?query=${encodeURIComponent(term)}&limit=${Math.min(
      30,
      Math.max(8, limit)
    )}`;
    const resp = await fetch(saavnUrl, { signal: controller.signal });
    if (resp.ok) {
      const json = await resp.json();
      const rawResults = json?.data?.results || [];
      const items = rawResults.map((r) => mapSaavnTrack(r, fallbackCategory)).filter(Boolean);
      if (items.length > 0) {
        return { items, source: 'live' };
      }
    }
  } catch {
    // fallback below
  } finally {
    clearTimeout(timeout);
  }

  try {
    const itunesUrl = `https://itunes.apple.com/search?media=music&entity=song&country=BD&limit=${Math.min(
      24,
      limit
    )}&term=${encodeURIComponent(term)}`;
    const resp = await fetch(itunesUrl);
    if (resp.ok) {
      const data = await resp.json();
      const items = (data.results || []).map((r) => mapItunesTrack(r, fallbackCategory)).filter(Boolean);
      if (items.length > 0) {
        return { items, source: 'live' };
      }
    }
  } catch {
    // return empty for client fallback
  }

  return { items: [], source: 'curated' };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const parsedUrl = new URL(req.url || '/api/song-lab/featured', 'https://ennvo.vercel.app');
  const action = String(
    req.query?.action || parsedUrl.pathname.split('/').filter(Boolean).pop() || 'featured'
  ).toLowerCase();

  try {
    if (action === 'featured') {
      res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
      const rawCat = normalizeCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const category = rawCat === 'all' || rawCat === 'saved' || rawCat === 'studio' ? 'bangla' : rawCat;

      if (rawCat === 'all') {
        const [bangla, hindi, pritom] = await Promise.all([
          fetchFullLengthSongs('tahsan', 'bangla', 10),
          fetchFullLengthSongs('arijit singh', 'hindi', 12),
          fetchFullLengthSongs('pritom hasan', 'bangla', 10),
        ]);
        const merged = [];
        const seen = new Set();
        const maxLen = Math.max(bangla.items.length, hindi.items.length, pritom.items.length);
        for (let i = 0; i < maxLen; i += 1) {
          for (const candidate of [bangla.items[i], hindi.items[i], pritom.items[i]]) {
            if (candidate && !seen.has(candidate.id)) {
              seen.add(candidate.id);
              merged.push(candidate);
            }
          }
        }
        return res.status(200).json({
          items: merged,
          source: merged.length > 0 ? 'live' : 'curated',
          region: DEFAULT_REGION,
          category: rawCat,
        });
      }

      const preset = CATEGORY_PRESETS[rawCat] || CATEGORY_PRESETS.bangla;
      const result = await fetchFullLengthSongs(preset.query, category, 24);
      return res.status(200).json({
        items: result.items,
        source: result.source,
        region: DEFAULT_REGION,
        category: rawCat,
      });
    }

    if (action === 'search') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      const query = normalizeQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      const rawCat = normalizeCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const category = rawCat === 'all' || rawCat === 'saved' || rawCat === 'studio' ? 'bangla' : rawCat;
      const preset = CATEGORY_PRESETS[rawCat] || CATEGORY_PRESETS.bangla;
      const term = query || preset.query || 'tahsan';
      const result = await fetchFullLengthSongs(term, category, 24);
      return res.status(200).json({
        items: result.items,
        source: result.source,
        region: DEFAULT_REGION,
        query,
      });
    }

    return res.status(404).json({ error: 'Unknown Song Lab action' });
  } catch (err) {
    console.error('Song Lab serverless proxy error:', err);
    return res.status(502).json({ error: 'Song Lab service unavailable' });
  }
}
