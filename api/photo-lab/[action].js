/**
 * Ennvo Photo Lab Vercel Serverless Proxy
 * Handles all /api/photo-lab/:action endpoints in a single serverless function.
 * Upstream API URL remains strictly server-side.
 */

const PHOTO_LAB_UPSTREAM = (
  process.env.PHOTO_LAB_UPSTREAM_URL || 'https://ennvo-api.vercel.app/api'
).replace(/\/+$/, '');

const DEFAULT_REGION = 'BD';

const PHOTO_CATEGORIES = {
  all: { query: 'bangladesh aesthetic photography', media: 'all' },
  trending: { query: 'aesthetic wallpaper south asia', media: 'all' },
  aesthetic: { query: 'aesthetic moody photography', media: 'all' },
  videos: { query: 'aesthetic video', media: 'video' },
  bangladesh: { query: 'dhaka bangladesh aesthetic', media: 'all' },
  nature: { query: 'nature misty river sunset', media: 'all' },
  style: { query: 'south asian street style outfit', media: 'all' },
  travel: { query: 'coxs bazar sylhet travel', media: 'all' },
};

const PHOTO_INFINITY_SEEDS = [
  'bangladesh street photography',
  'sylhet misty tea garden',
  'dhaka neon night',
  'coxs bazar ocean waves',
  'aesthetic moody portrait',
  'cinematic blue hour',
  'minimal cozy workspace',
  'south asian bridal fashion',
  'rainy window coffee aesthetic',
  'floral macro wallpaper',
  'mountain clouds sunrise',
  'vintage film camera aesthetic',
  'studio purple lighting',
  'architectural minimal sky',
];

function encodeCompositeCursor(payload) {
  const clean = {};
  if (payload?.mc) clean.mc = String(payload.mc).slice(0, 6000);
  if (payload?.vc) clean.vc = String(payload.vc).slice(0, 6000);
  if (payload?.hc) clean.hc = String(payload.hc).slice(0, 64);
  if (typeof payload?.si === 'number' && Number.isFinite(payload.si) && payload.si >= 0) {
    clean.si = Math.floor(payload.si);
  }
  if (typeof payload?.p === 'number' && Number.isFinite(payload.p) && payload.p > 0) {
    clean.p = Math.floor(payload.p);
  }
  if (!clean.mc && !clean.vc && !clean.hc && clean.si === undefined && !clean.p) return '';
  try {
    return `c2:${Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url')}`;
  } catch {
    return '';
  }
}

function decodeCompositeCursor(raw) {
  const str = String(raw ?? '').trim().slice(0, 12000);
  if (!str) return {};
  if (str.startsWith('c2:')) {
    try {
      const b64 = str.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      const parsed = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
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

function interleaveMediaItems(photos, videos, videoStride = 4) {
  const seen = new Set();
  const out = [];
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

function decodeHtmlEntities(input) {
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

function sanitizePhotoQuery(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[<>{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

function normalizePhotoCategory(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val in PHOTO_CATEGORIES || val === 'saved') return val;
  return 'all';
}

function normalizePhotoMediaFilter(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'photo' || val === 'video') return val;
  return 'all';
}

function isAllowedPhotoProxyHost(urlStr) {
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

function mapEnnvoLabPin(raw, fallbackCategory = 'aesthetic') {
  const imageUrl = raw?.image || raw?.medium || raw?.small || raw?.thumbnail;
  if (!raw?.id || !imageUrl) return null;
  const thumbUrl = raw.medium || raw.small || raw.image || raw.thumbnail || imageUrl;
  const rawW = Number(raw.video?.width || raw.width || 800);
  const rawH = Number(raw.video?.height || raw.height || 1000);
  const safeW = Number.isFinite(rawW) && rawW > 0 ? rawW : 800;
  const safeH = Number.isFinite(rawH) && rawH > 0 ? rawH : 1000;
  const ratio = Math.max(0.56, Math.min(1.85, safeW / safeH));
  const cleanTitle =
    decodeHtmlEntities(raw.title || raw.description || '').slice(0, 72) ||
    (raw.isVideo ? 'Trending Video' : 'Featured Pin');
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
    color: raw.dominantColor && /^#[0-9a-fA-F]{3,8}$/.test(raw.dominantColor) ? raw.dominantColor : '#0a84ff',
    aspect: `${Math.round(ratio * 100)} / 100`,
    isVideo,
    videoHlsUrl: isVideo ? raw.video.hls : undefined,
    durationMs: isVideo ? Number(raw.video?.durationMs || 0) : undefined,
    sourceUrl: raw.sourceUrl || undefined,
    pinUrl: raw.pinUrl || undefined,
    domain: raw.domain || undefined,
  };
}

function mapPinList(rawItems, fallbackCategory = 'aesthetic') {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set();
  const mapped = [];
  for (const raw of rawItems) {
    const item = mapEnnvoLabPin(raw, fallbackCategory);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      mapped.push(item);
    }
  }
  return mapped;
}

async function fetchUpstreamJson(endpointPath, timeoutMs = 8000) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${PHOTO_LAB_UPSTREAM}${endpointPath}`, {
        headers: {
          Accept: 'application/json',
          'X-Region': DEFAULT_REGION,
        },
        signal: controller.signal,
      });
      if (resp.ok) {
        return await resp.json();
      }
    } catch {
      // retry once cleanly on transient timeout/network error
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

const mediaBufferCache = new Map();
const MEDIA_CACHE_TTL_MS = 3 * 60 * 1000;
const MAX_SERVERLESS_MEDIA_BYTES = 10 * 1024 * 1024;

function setMediaBufferCache(key, contentType, buffer) {
  if (!buffer || buffer.length > MAX_SERVERLESS_MEDIA_BYTES) return;
  if (mediaBufferCache.size >= 8) {
    const firstKey = mediaBufferCache.keys().next().value;
    if (firstKey) mediaBufferCache.delete(firstKey);
  }
  mediaBufferCache.set(key, { expiresAt: Date.now() + MEDIA_CACHE_TTL_MS, contentType, buffer });
}

function parseByteRangeHeader(rangeHeader, totalLength) {
  if (!rangeHeader || typeof rangeHeader !== 'string' || totalLength <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  let start = 0;
  let end = totalLength - 1;
  if (rawStart === '') {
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
  return { start, end, length: end - start + 1 };
}

function sendRangedBuffer(req, res, buffer, contentType, cacheControl = 'public, s-maxage=3600, max-age=3600') {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Accept-Ranges', 'bytes');

  const rawRange = req.headers?.range;
  const rangeStr = Array.isArray(rawRange) ? rawRange[0] : rawRange;
  const parsed = parseByteRangeHeader(rangeStr, buffer.length);
  if (parsed === 'unsatisfiable') {
    res.setHeader('Content-Range', `bytes */${buffer.length}`);
    return res.status(416).end();
  }
  if (parsed) {
    res.setHeader('Content-Range', `bytes ${parsed.start}-${parsed.end}/${buffer.length}`);
    res.setHeader('Content-Length', String(parsed.length));
    return res.status(206).send(buffer.subarray(parsed.start, parsed.end + 1));
  }
  res.setHeader('Content-Length', String(buffer.length));
  return res.status(200).send(buffer);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Range, Content-Length, Content-Disposition');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const parsedUrl = new URL(req.url || '/api/photo-lab/featured', 'https://ennvo.vercel.app');
  const action = String(
    req.query?.action || parsedUrl.pathname.split('/').filter(Boolean).pop() || 'featured'
  ).toLowerCase();

  try {
    if (action === 'featured') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      const category = normalizePhotoCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const media = normalizePhotoMediaFilter(req.query?.media ?? parsedUrl.searchParams.get('media'));
      const rawAffinity = sanitizePhotoQuery(req.query?.affinity ?? parsedUrl.searchParams.get('affinity'));
      const rawCursor = String(req.query?.cursor ?? parsedUrl.searchParams.get('cursor') ?? '').trim().slice(0, 12000);
      const decoded = decodeCompositeCursor(rawCursor);
      const preset = PHOTO_CATEGORIES[category] || PHOTO_CATEGORIES.all;
      const effectiveMedia = media !== 'all' ? media : preset.media || 'all';
      const fallbackCat = category === 'all' || category === 'saved' ? 'bangladesh' : category;
      const isFirstPage = !rawCursor;
      const seedIdx = typeof decoded.si === 'number' ? decoded.si : 0;

      // 1. Unified "For You" feed: personalized affinity + BD aesthetic + global home + interleaved playable videos
      if (category === 'all' && effectiveMedia === 'all') {
        const homeCursor = decoded.hc || (decoded.mc && /^\d+$/.test(decoded.mc) ? decoded.mc : '') || (isFirstPage ? '0' : String(decoded.p || 1));
        const vidCursor = decoded.vc || '';

        if (isFirstPage) {
          const affinitySeed = rawAffinity
            ? `${rawAffinity.split(',').slice(0, 2).join(' ')} aesthetic`
            : 'bangladesh aesthetic photography';
          const [bdRes, homeRes, vidRes] = await Promise.all([
            fetchUpstreamJson(`/search?q=${encodeURIComponent(affinitySeed)}&limit=50&media=all`),
            fetchUpstreamJson('/home?limit=50&cursor=0'),
            fetchUpstreamJson(`/search?q=${encodeURIComponent('aesthetic video')}&limit=30&media=video`),
          ]);
          const bdItems = mapPinList(bdRes?.items, 'bangladesh');
          const homeItems = mapPinList(homeRes?.items, 'aesthetic');
          const vidItems = mapPinList(vidRes?.items, 'videos').filter((x) => x.isVideo);
          const mergedPhotos = interleaveMediaItems(homeItems, bdItems, 3);
          const merged = interleaveMediaItems(mergedPhotos, vidItems, 4);
          const nextCursor = encodeCompositeCursor({
            hc: String(homeRes?.cursor || '1'),
            vc: vidRes?.cursor ? String(vidRes.cursor) : '',
            si: 0,
            p: 2,
          });
          return res.status(200).json({
            items: merged,
            source: merged.length > 0 ? 'live' : 'empty',
            region: DEFAULT_REGION,
            cursor: merged.length > 0 ? nextCursor : '',
            hasMore: merged.length > 0,
          });
        }

        const nextPageNum = (decoded.p || 2) + 1;
        const rotSeed = PHOTO_INFINITY_SEEDS[seedIdx % PHOTO_INFINITY_SEEDS.length];
        const [homeRes, rotRes, vidRes] = await Promise.all([
          fetchUpstreamJson(`/home?limit=50&cursor=${encodeURIComponent(homeCursor)}`),
          fetchUpstreamJson(`/search?q=${encodeURIComponent(rotSeed)}&limit=36&media=all`),
          fetchUpstreamJson(
            `/search?q=${encodeURIComponent('aesthetic video')}&limit=30&media=video${
              vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ''
            }`
          ),
        ]);
        const homeItems = mapPinList(homeRes?.items, 'aesthetic');
        const rotItems = mapPinList(rotRes?.items, 'bangladesh');
        const combinedPhotos = interleaveMediaItems(homeItems, rotItems, 3);
        const vidItems = mapPinList(vidRes?.items, 'videos').filter((x) => x.isVideo);
        const merged = interleaveMediaItems(combinedPhotos, vidItems, 4);
        const nextHc = homeRes?.cursor ? String(homeRes.cursor) : String(nextPageNum);
        const nextVc = vidRes?.cursor ? String(vidRes.cursor) : '';
        const nextCursor = encodeCompositeCursor({
          hc: nextHc,
          vc: nextVc,
          si: seedIdx + 1,
          p: nextPageNum,
        });
        return res.status(200).json({
          items: merged,
          source: merged.length > 0 ? 'live' : 'empty',
          region: DEFAULT_REGION,
          cursor: merged.length > 0 ? nextCursor : '',
          hasMore: merged.length > 0 && nextPageNum < 60,
        });
      }

      // 2. Videos tab or Videos filter: endless rich video streams
      if (effectiveMedia === 'video') {
        const q1 = category === 'videos' ? 'aesthetic video' : `${preset.query || 'aesthetic'} video`;
        const q2 = category === 'videos' ? 'pinterest video' : 'short aesthetic clips';
        const c1 = decoded.mc || '';
        const c2 = decoded.vc || '';
        const videoSeeds = ['aesthetic video', 'pinterest video', 'nature video reel', 'short aesthetic clips', 'city rain video aesthetic'];
        const useRot = !isFirstPage && !c1 && !c2;
        const rq1 = useRot ? videoSeeds[seedIdx % videoSeeds.length] : q1;
        const rq2 = useRot ? videoSeeds[(seedIdx + 1) % videoSeeds.length] : q2;

        const [r1, r2] = await Promise.all([
          c1 || isFirstPage || useRot
            ? fetchUpstreamJson(`/search?q=${encodeURIComponent(rq1)}&limit=50&media=video${c1 ? `&cursor=${encodeURIComponent(c1)}` : ''}`)
            : Promise.resolve(null),
          c2 || isFirstPage || useRot
            ? fetchUpstreamJson(`/search?q=${encodeURIComponent(rq2)}&limit=50&media=video${c2 ? `&cursor=${encodeURIComponent(c2)}` : ''}`)
            : Promise.resolve(null),
        ]);
        const v1 = mapPinList(r1?.items, 'videos').filter((x) => x.isVideo);
        const v2 = mapPinList(r2?.items, 'videos').filter((x) => x.isVideo);
        const items = interleaveMediaItems(v1, v2, 2);
        const nextC1 = r1?.cursor ? String(r1.cursor) : '';
        const nextC2 = r2?.cursor ? String(r2.cursor) : '';
        const nextCursor = encodeCompositeCursor({
          mc: nextC1,
          vc: nextC2,
          si: useRot ? seedIdx + 2 : seedIdx,
          p: (decoded.p || 1) + 1,
        });
        return res.status(200).json({
          items,
          source: items.length > 0 ? 'live' : 'empty',
          region: DEFAULT_REGION,
          cursor: items.length > 0 ? nextCursor : '',
          hasMore: items.length > 0 && (decoded.p || 1) < 50,
        });
      }

      // 3. Specific category tabs with seamless endless continuation
      const baseQ = preset.query || 'bangladesh aesthetic photography';
      const rotatedQ = `${baseQ} ${PHOTO_INFINITY_SEEDS[seedIdx % PHOTO_INFINITY_SEEDS.length].split(' ')[0]}`;
      const mainCursor = decoded.mc || '';
      const vidCursor = decoded.vc || '';
      const useSeedFallback = !isFirstPage && !mainCursor;
      const activeQ = useSeedFallback ? rotatedQ : baseQ;
      const videoQuery = category === 'bangladesh' ? 'bangladesh aesthetic video' : 'aesthetic video';

      const [mainRes, vidRes] = await Promise.all([
        fetchUpstreamJson(
          `/search?q=${encodeURIComponent(activeQ)}&limit=50&media=${effectiveMedia}${
            mainCursor ? `&cursor=${encodeURIComponent(mainCursor)}` : ''
          }`
        ),
        effectiveMedia === 'all' && (isFirstPage || vidCursor || useSeedFallback)
          ? fetchUpstreamJson(
              `/search?q=${encodeURIComponent(videoQuery)}&limit=24&media=video${
                vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ''
              }`
            )
          : Promise.resolve(null),
      ]);

      let mainItems = mapPinList(mainRes?.items, fallbackCat);
      let nextMainCursor = mainRes?.cursor ? String(mainRes.cursor) : '';

      if (isFirstPage && mainItems.length < 28 && nextMainCursor) {
        const extraRes = await fetchUpstreamJson(
          `/search?q=${encodeURIComponent(activeQ)}&limit=50&media=${effectiveMedia}&cursor=${encodeURIComponent(nextMainCursor)}`
        );
        const extraItems = mapPinList(extraRes?.items, fallbackCat);
        mainItems = interleaveMediaItems(mainItems, extraItems, 2);
        nextMainCursor = extraRes?.cursor ? String(extraRes.cursor) : '';
      }

      if (mainItems.length === 0 && isFirstPage && effectiveMedia === 'all') {
        const fallbackHome = await fetchUpstreamJson('/home?limit=50&cursor=0');
        mainItems = mapPinList(fallbackHome?.items, fallbackCat);
        nextMainCursor = fallbackHome?.cursor ? String(fallbackHome.cursor) : '';
      }

      const vidItems = mapPinList(vidRes?.items, 'videos').filter((x) => x.isVideo);
      const items = effectiveMedia === 'all' ? interleaveMediaItems(mainItems, vidItems, 4) : mainItems;
      const nextVc = vidRes?.cursor ? String(vidRes.cursor) : '';
      const nextCursor = encodeCompositeCursor({
        mc: nextMainCursor,
        vc: nextVc,
        si: !nextMainCursor ? seedIdx + 1 : seedIdx,
        p: (decoded.p || 1) + 1,
      });

      return res.status(200).json({
        items,
        source: items.length > 0 ? 'live' : 'empty',
        region: DEFAULT_REGION,
        cursor: items.length > 0 ? nextCursor : '',
        hasMore: items.length > 0 && (decoded.p || 1) < 50,
      });
    }

    if (action === 'search') {
      res.setHeader('Cache-Control', 'public, s-maxage=90, stale-while-revalidate=240');
      const query = sanitizePhotoQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      const category = normalizePhotoCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const media = normalizePhotoMediaFilter(req.query?.media ?? parsedUrl.searchParams.get('media'));
      const rawCursor = String(req.query?.cursor ?? parsedUrl.searchParams.get('cursor') ?? '').trim().slice(0, 12000);
      const decoded = decodeCompositeCursor(rawCursor);
      const isFirstPage = !rawCursor;
      const seedIdx = typeof decoded.si === 'number' ? decoded.si : 0;

      const preset = PHOTO_CATEGORIES[category] || PHOTO_CATEGORIES.all;
      const effectiveMedia = media !== 'all' ? media : preset.media || 'all';
      const effectiveQuery = query || preset.query || 'bangladesh aesthetic';
      const fallbackCat = category === 'all' || category === 'saved' ? 'aesthetic' : category;

      const mainCursor = decoded.mc || '';
      const vidCursor = decoded.vc || '';
      const useRelatedExpansion = !isFirstPage && !mainCursor;
      const suffixes = ['aesthetic', 'photography', 'wallpaper', 'moody', 'art', 'portrait'];
      const expandedQ = useRelatedExpansion
        ? `${effectiveQuery} ${suffixes[seedIdx % suffixes.length]}`
        : effectiveQuery;

      const [mainRes, vidRes] = await Promise.all([
        fetchUpstreamJson(
          `/search?q=${encodeURIComponent(expandedQ)}&limit=50&media=${effectiveMedia}${
            mainCursor ? `&cursor=${encodeURIComponent(mainCursor)}` : ''
          }`
        ),
        effectiveMedia === 'all' && (vidCursor || isFirstPage)
          ? fetchUpstreamJson(
              `/search?q=${encodeURIComponent(effectiveQuery)}&limit=24&media=video${
                vidCursor ? `&cursor=${encodeURIComponent(vidCursor)}` : ''
              }`
            )
          : Promise.resolve(null),
      ]);

      let activeData = mainRes;
      let mainItems = mapPinList(activeData?.items, fallbackCat);
      let activeQuery = expandedQ;

      // If an overly narrow multi-word search returns 0 items on first page, broaden slightly
      if (mainItems.length === 0 && isFirstPage && effectiveQuery.includes(' ')) {
        const broadQuery = effectiveQuery.split(' ').slice(0, 2).join(' ');
        if (broadQuery && broadQuery !== effectiveQuery) {
          activeData = await fetchUpstreamJson(`/search?q=${encodeURIComponent(broadQuery)}&limit=50&media=${effectiveMedia}`);
          mainItems = mapPinList(activeData?.items, fallbackCat);
          activeQuery = broadQuery;
        }
      }

      let nextMainCursor = activeData?.cursor ? String(activeData.cursor) : '';

      // Immediately pull batch 2 on sparse search results (< 28 items) while keeping trailing cursor
      if (isFirstPage && mainItems.length < 28 && nextMainCursor) {
        const extraRes = await fetchUpstreamJson(
          `/search?q=${encodeURIComponent(activeQuery)}&limit=50&media=${effectiveMedia}&cursor=${encodeURIComponent(nextMainCursor)}`
        );
        const extraItems = mapPinList(extraRes?.items, fallbackCat);
        mainItems = interleaveMediaItems(mainItems, extraItems, 2);
        nextMainCursor = extraRes?.cursor ? String(extraRes.cursor) : '';
      }

      let vidItems = mapPinList(vidRes?.items, 'videos').filter((x) => x.isVideo);
      let nextVc = vidRes?.cursor ? String(vidRes.cursor) : '';

      // Ensure video search or 'all' media search includes playable videos even for niche queries
      if (isFirstPage && effectiveMedia === 'all' && vidItems.length < 4) {
        const altVidRes = await fetchUpstreamJson(
          `/search?q=${encodeURIComponent(`${activeQuery} video`)}&limit=24&media=video`
        );
        const altVids = mapPinList(altVidRes?.items, 'videos').filter((x) => x.isVideo);
        vidItems = interleaveMediaItems(vidItems, altVids, 2);
        if (altVidRes?.cursor) nextVc = String(altVidRes.cursor);
      }
      if (isFirstPage && effectiveMedia === 'video' && mainItems.length < 15) {
        const supVidRes = await fetchUpstreamJson(
          `/search?q=${encodeURIComponent(`${activeQuery} aesthetic`)}&limit=30&media=video`
        );
        const supVids = mapPinList(supVidRes?.items, 'videos').filter((x) => x.isVideo);
        mainItems = interleaveMediaItems(mainItems, supVids, 2);
        if (!nextMainCursor && supVidRes?.cursor) nextMainCursor = String(supVidRes.cursor);
      }

      const items = effectiveMedia === 'all' ? interleaveMediaItems(mainItems, vidItems, 4) : mainItems;
      const nextCursor = encodeCompositeCursor({
        mc: nextMainCursor,
        vc: nextVc,
        si: !nextMainCursor ? seedIdx + 1 : seedIdx,
        p: (decoded.p || 1) + 1,
      });

      return res.status(200).json({
        items,
        source: items.length > 0 ? 'live' : 'empty',
        region: DEFAULT_REGION,
        query,
        cursor: items.length > 0 ? nextCursor : '',
        hasMore: items.length > 0 && (decoded.p || 1) < 50,
      });
    }

    if (action === 'suggest') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      const q = sanitizePhotoQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      if (!q || q.length < 2) {
        return res.status(200).json({ suggestions: [] });
      }
      const data = await fetchUpstreamJson(`/suggest?q=${encodeURIComponent(q)}&limit=8`, 4500);
      const suggestions = Array.isArray(data?.suggestions)
        ? data.suggestions
            .filter((s) => typeof s?.text === 'string' && s.text.trim())
            .slice(0, 8)
            .map((s) => ({ text: s.text.trim(), label: s.label || '', image: s.image || '' }))
        : [];
      return res.status(200).json({ suggestions });
    }

    if (action === 'trending') {
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      const data = await fetchUpstreamJson('/trending', 4500);
      const bdDefaults = [
        'bangladesh aesthetic',
        'dhaka rain',
        'coxs bazar sunset',
        'sylhet green hills',
        'desi street style',
        'aesthetic video',
      ];
      const raw = Array.isArray(data?.trending) ? data.trending.slice(0, 12) : [];
      const merged = Array.from(new Set([...bdDefaults, ...raw])).slice(0, 16);
      return res.status(200).json({ trending: merged, region: DEFAULT_REGION });
    }

    if (action === 'related') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
      const q = sanitizePhotoQuery(req.query?.q ?? parsedUrl.searchParams.get('q')) || 'bangladesh aesthetic';
      const exclude = String(req.query?.exclude ?? parsedUrl.searchParams.get('exclude') ?? '').trim().slice(0, 160);
      const limit = Math.max(6, Math.min(24, Number(req.query?.limit ?? parsedUrl.searchParams.get('limit') ?? 14) || 14));
      const data = await fetchUpstreamJson(
        `/related?q=${encodeURIComponent(q)}${exclude ? `&exclude=${encodeURIComponent(exclude)}` : ''}&limit=${limit}`
      );
      let items = mapPinList(data?.items, 'aesthetic');
      if (items.length < 4) {
        const fallback = await fetchUpstreamJson(`/search?q=${encodeURIComponent(q)}&limit=${limit}`);
        items = mapPinList(fallback?.items, 'aesthetic').filter((p) => p.id !== exclude);
      }
      return res.status(200).json({ items, query: q });
    }

    if (action === 'image') {
      const target = String(req.query?.url ?? parsedUrl.searchParams.get('url') ?? '').trim();
      if (!target || !isAllowedPhotoProxyHost(target)) {
        return res.status(403).send('Host not allowed');
      }
      const upstream = await fetch(target, { headers: { Referer: 'https://www.pinterest.com/' } });
      if (!upstream.ok) return res.status(502).send('Upstream error');
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) return res.status(400).send('Invalid content');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buffer);
    }

    if (action === 'download') {
      const target = String(req.query?.url ?? parsedUrl.searchParams.get('url') ?? '').trim();
      const safeName =
        String(req.query?.name ?? parsedUrl.searchParams.get('name') ?? 'ennvo-photo')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 48) || 'ennvo-photo';
      if (!target || !isAllowedPhotoProxyHost(target)) {
        return res.status(403).send('Host not allowed');
      }
      const upstream = await fetch(target, { headers: { Referer: 'https://www.pinterest.com/' } });
      if (!upstream.ok) return res.status(502).send('Download error');
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (contentType.includes('text/html')) return res.status(400).send('Invalid media');
      const lowerUrl = target.toLowerCase();
      const ext = contentType.includes('mp4') || lowerUrl.includes('.mp4')
        ? 'mp4'
        : contentType.includes('webm')
        ? 'webm'
        : contentType.includes('png')
        ? 'png'
        : contentType.includes('webp')
        ? 'webp'
        : contentType.includes('gif')
        ? 'gif'
        : 'jpg';
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.${ext}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(buffer);
    }

    if (action === 'hls') {
      const target = String(req.query?.url ?? parsedUrl.searchParams.get('url') ?? '').trim();
      if (!target || !isAllowedPhotoProxyHost(target)) {
        return res.status(403).send('Host not allowed');
      }
      const isPlaylistTarget = target.toLowerCase().includes('.m3u8');
      const cached = !isPlaylistTarget ? mediaBufferCache.get(`hls:${target}`) : undefined;
      if (cached && cached.expiresAt > Date.now()) {
        return sendRangedBuffer(req, res, cached.buffer, cached.contentType);
      }

      const upstream = await fetch(`${PHOTO_LAB_UPSTREAM}/hls?url=${encodeURIComponent(target)}`);
      if (!upstream.ok) return res.status(502).send('Video stream unavailable');
      const contentType = upstream.headers.get('content-type') || '';
      if (contentType.includes('mpegurl') || isPlaylistTarget) {
        const playlist = await upstream.text();
        const rewritten = playlist.replace(/(?:https?:\/\/[^/\s"']+)?\/api\/hls\?url=/g, '/api/photo-lab/hls?url=');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'public, s-maxage=300, max-age=300');
        return res.status(200).send(rewritten);
      }
      const resolvedType =
        contentType || (target.toLowerCase().includes('.cmfv') || target.toLowerCase().includes('.mp4') ? 'video/mp4' : 'video/mp2t');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      setMediaBufferCache(`hls:${target}`, resolvedType, buffer);
      return sendRangedBuffer(req, res, buffer, resolvedType);
    }

    if (action === 'video') {
      const target = String(req.query?.url ?? parsedUrl.searchParams.get('url') ?? '').trim();
      const safeName =
        String(req.query?.name ?? parsedUrl.searchParams.get('name') ?? 'ennvo-video')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 48) || 'ennvo-video';
      const download = String(req.query?.download ?? parsedUrl.searchParams.get('download') ?? '') === '1';
      if (!target || !isAllowedPhotoProxyHost(target)) {
        return res.status(403).send('Host not allowed');
      }
      const cacheKey = `vid:${target}`;
      const cached = mediaBufferCache.get(cacheKey);
      let buffer;
      let resolvedType = 'video/mp4';

      if (cached && cached.expiresAt > Date.now()) {
        buffer = cached.buffer;
        resolvedType = cached.contentType;
      } else {
        const upstream = await fetch(
          `${PHOTO_LAB_UPSTREAM}/video?url=${encodeURIComponent(target)}&name=${encodeURIComponent(safeName)}`
        );
        if (!upstream.ok) return res.status(502).send('Video unavailable');
        resolvedType = upstream.headers.get('content-type') || 'video/mp4';
        buffer = Buffer.from(await upstream.arrayBuffer());
        setMediaBufferCache(cacheKey, resolvedType, buffer);
      }

      if (download) {
        res.setHeader('Content-Type', resolvedType);
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.mp4"`);
        res.setHeader('Content-Length', String(buffer.length));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.status(200).send(buffer);
      }
      res.setHeader('Content-Disposition', 'inline');
      return sendRangedBuffer(req, res, buffer, resolvedType);
    }

    return res.status(404).json({ error: 'Unknown Photo Lab action' });
  } catch (err) {
    console.error('Photo Lab serverless proxy error:', err);
    return res.status(502).json({ error: 'Photo Lab service unavailable' });
  }
}
