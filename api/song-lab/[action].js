/**
 * Ennvo Song Lab Vercel Serverless Proxy
 * Handles /api/song-lab/featured and /api/song-lab/search on Vercel deployment.
 * Multi-provider live pipeline (Saavn full-length -> Deezer -> iTunes BD) with pagination.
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

const POPULAR_DISCOVERY_ROTATION = [
  { query: 'tahsan', cat: 'bangla' },
  { query: 'arijit singh', cat: 'hindi' },
  { query: 'pritom hasan', cat: 'trending' },
  { query: 'habib wahid', cat: 'bangla' },
  { query: 'atif aslam', cat: 'hindi' },
  { query: 'anuv jain', cat: 'lofi' },
  { query: 'minar rahman', cat: 'bangla' },
  { query: 'shreya ghoshal', cat: 'hindi' },
  { query: 'coke studio bangla', cat: 'acoustic' },
  { query: 'the weeknd', cat: 'pop' },
  { query: 'arnob', cat: 'bangla' },
  { query: 'imran mahmudul', cat: 'bangla' },
  { query: 'james nagar baul', cat: 'bangla' },
  { query: 'artcell', cat: 'bangla' },
  { query: 'darshan raval', cat: 'hindi' },
  { query: 'jubin nautiyal', cat: 'hindi' },
  { query: 'balam', cat: 'bangla' },
  { query: 'armaan malik', cat: 'hindi' },
  { query: 'warfaze', cat: 'bangla' },
  { query: 'shironamhin', cat: 'bangla' },
  { query: 'coldplay', cat: 'pop' },
  { query: 'ed sheeran', cat: 'pop' },
  { query: 'ap dhillon', cat: 'trending' },
  { query: 'tanveer evan', cat: 'lofi' },
];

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

function normalizePage(raw) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(100, Math.floor(parsed));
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

function mapDeezerTrack(raw, fallbackCategory = 'trending') {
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

function mapAudiusTrack(raw, fallbackCategory = 'trending') {
  if (!raw?.id || !raw?.title) return null;
  const cover =
    raw.artwork?.['480x480'] ||
    raw.artwork?.['1000x1000'] ||
    raw.artwork?.['150x150'] ||
    '/images/photo-lab/studio-audio.jpg';
  return {
    id: `au-${raw.id}`,
    title: decodeHtmlEntities(raw.title),
    artist: decodeHtmlEntities(raw.user?.name || raw.user?.handle || 'Independent Artist'),
    album: raw.genre ? `${raw.genre} Release` : 'Single',
    duration: Math.max(1, Math.round(Number(raw.duration) || 180)),
    category: fallbackCategory,
    coverUrl: cover,
    audioUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(raw.id))}/stream?app_name=ennvo`,
    accentColor: pickAccent(String(raw.id)),
    genre: raw.genre || 'Music',
    isFullLength: true,
    source: 'live',
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 6500) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFullLengthSongs(term, fallbackCategory, limit = 30, page = 1) {
  const safeLimit = Math.min(30, Math.max(8, limit));
  const safePage = normalizePage(page);

  // 1. Primary: Saavn full-length (320kbps) with 1 fast retry
  const saavnUrl = `${MUSIC_LAB_UPSTREAM}/search/songs?query=${encodeURIComponent(term)}&limit=${safeLimit}&page=${safePage}`;
  let saavnItems = [];
  let saavnTotal = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const json = await fetchJsonWithTimeout(saavnUrl, 7000);
    const rawResults = json?.data?.results || [];
    saavnItems = rawResults.map((r) => mapSaavnTrack(r, fallbackCategory)).filter(Boolean);
    saavnTotal = Number(json?.data?.total || 0);
    if (saavnItems.length > 0) break;
  }

  // Supplement sparse English/electronic/global results on page 1 with full-length Audius streams
  if (saavnItems.length < 10 && safePage === 1) {
    const audiusUrl = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(term)}&app_name=ennvo`;
    const auJson = await fetchJsonWithTimeout(audiusUrl, 5000);
    if (Array.isArray(auJson?.data)) {
      const auItems = auJson.data
        .map((r) => mapAudiusTrack(r, fallbackCategory))
        .filter(Boolean)
        .slice(0, 15);
      if (auItems.length > 0) {
        const seen = new Set(saavnItems.map((t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`));
        for (const t of auItems) {
          const k = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
          if (!seen.has(k)) {
            seen.add(k);
            saavnItems.push(t);
          }
        }
      }
    }
  }

  if (saavnItems.length > 0) {
    const hasMore = saavnTotal > safePage * safeLimit || saavnItems.length >= Math.min(10, safeLimit);
    return { items: saavnItems, source: 'live', hasMore };
  }

  // 2. Secondary: Deezer live catalog with offset index
  const dzIndex = (safePage - 1) * safeLimit;
  const dzUrl = `https://api.deezer.com/search?q=${encodeURIComponent(term)}&index=${dzIndex}&limit=${Math.min(25, safeLimit)}`;
  const dzJson = await fetchJsonWithTimeout(dzUrl, 6000);
  if (Array.isArray(dzJson?.data)) {
    const items = dzJson.data.map((r) => mapDeezerTrack(r, fallbackCategory)).filter(Boolean);
    if (items.length > 0) {
      return { items, source: 'live', hasMore: Boolean(dzJson.next) || items.length >= 12 };
    }
  }

  // 3. Tertiary: iTunes BD + US fallback
  for (const country of ['BD', 'US']) {
    const offset = (safePage - 1) * safeLimit;
    const itunesUrl = `https://itunes.apple.com/search?media=music&entity=song&country=${country}&offset=${offset}&limit=${Math.min(24, safeLimit)}&term=${encodeURIComponent(term)}`;
    const data = await fetchJsonWithTimeout(itunesUrl, 5500);
    if (Array.isArray(data?.results)) {
      const items = data.results.map((r) => mapItunesTrack(r, fallbackCategory)).filter(Boolean);
      if (items.length > 0) {
        return { items, source: 'live', hasMore: items.length >= 12 };
      }
    }
  }

  return { items: [], source: 'empty', hasMore: false };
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
  const page = normalizePage(req.query?.page ?? parsedUrl.searchParams.get('page'));

  try {
    if (action === 'featured') {
      res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
      const rawCat = normalizeCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const rawAffinity = normalizeQuery(req.query?.affinity ?? parsedUrl.searchParams.get('affinity'));
      const category = rawCat === 'all' || rawCat === 'saved' || rawCat === 'studio' ? 'bangla' : rawCat;

      if (rawCat === 'all') {
        const startIdx = ((page - 1) * 3) % POPULAR_DISCOVERY_ROTATION.length;
        const picks = [
          POPULAR_DISCOVERY_ROTATION[startIdx % POPULAR_DISCOVERY_ROTATION.length],
          POPULAR_DISCOVERY_ROTATION[(startIdx + 1) % POPULAR_DISCOVERY_ROTATION.length],
          POPULAR_DISCOVERY_ROTATION[(startIdx + 2) % POPULAR_DISCOVERY_ROTATION.length],
        ];
        if (page === 1 && rawAffinity) {
          const affTerm = rawAffinity.split(',')[0]?.trim();
          if (affTerm && affTerm.length >= 3) {
            picks[0] = { query: affTerm, cat: 'bangla' };
          }
        }
        const subPage = Math.max(1, Math.ceil((page * 3) / POPULAR_DISCOVERY_ROTATION.length));

        const results = await Promise.all(
          picks.map((p) => fetchFullLengthSongs(p.query, p.cat, 14, subPage))
        );
        const merged = [];
        const seen = new Set();
        const maxLen = Math.max(...results.map((r) => r.items.length), 0);
        for (let i = 0; i < maxLen; i += 1) {
          for (const resGroup of results) {
            const candidate = resGroup.items[i];
            if (candidate && !seen.has(candidate.id)) {
              seen.add(candidate.id);
              merged.push(candidate);
            }
          }
        }
        return res.status(200).json({
          items: merged,
          source: merged.length > 0 ? 'live' : 'empty',
          region: DEFAULT_REGION,
          category: rawCat,
          page,
          hasMore: page < 80 && merged.length > 0,
        });
      }

      const preset = CATEGORY_PRESETS[rawCat] || CATEGORY_PRESETS.bangla;
      const result = await fetchFullLengthSongs(preset.query, category, 30, page);
      return res.status(200).json({
        items: result.items,
        source: result.source,
        region: DEFAULT_REGION,
        category: rawCat,
        page,
        hasMore: result.hasMore && page < 80,
      });
    }

    if (action === 'search') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      const query = normalizeQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      const rawCat = normalizeCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const category = rawCat === 'all' || rawCat === 'saved' || rawCat === 'studio' ? 'bangla' : rawCat;
      const preset = CATEGORY_PRESETS[rawCat] || CATEGORY_PRESETS.bangla;
      const term = query || preset.query || 'tahsan';
      let result = await fetchFullLengthSongs(term, category, 30, page);

      // Broaden query slightly on page 1 if a multi-word search was overly narrow
      if (result.items.length === 0 && page === 1 && term.includes(' ')) {
        const shortTerm = term.split(' ').slice(0, 2).join(' ');
        if (shortTerm && shortTerm !== term) {
          result = await fetchFullLengthSongs(shortTerm, category, 30, 1);
        }
      }

      return res.status(200).json({
        items: result.items,
        source: result.source,
        region: DEFAULT_REGION,
        query,
        page,
        hasMore: result.hasMore && page < 80,
      });
    }

    if (action === 'suggest') {
      res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=400');
      const q = normalizeQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      if (!q || q.length < 2) {
        return res.status(200).json({ suggestions: [] });
      }
      const json = await fetchJsonWithTimeout(
        `${MUSIC_LAB_UPSTREAM}/search/songs?query=${encodeURIComponent(q)}&limit=6&page=1`,
        4500
      );
      const rawResults = json?.data?.results || [];
      const suggestions = rawResults
        .map((r) => mapSaavnTrack(r, 'bangla'))
        .filter(Boolean)
        .slice(0, 6)
        .map((t) => ({ text: t.title, subtitle: t.artist, image: t.coverUrl }));
      return res.status(200).json({ suggestions });
    }

    return res.status(404).json({ error: 'Unknown Song Lab action' });
  } catch (err) {
    console.error('Song Lab serverless proxy error:', err);
    return res.status(502).json({ error: 'Song Lab service unavailable' });
  }
}
