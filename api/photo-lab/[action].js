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
  videos: { query: 'bangladesh aesthetic video', media: 'video' },
  bangladesh: { query: 'dhaka bangladesh aesthetic', media: 'all' },
  nature: { query: 'nature misty river sunset', media: 'all' },
  style: { query: 'south asian street style outfit', media: 'all' },
  travel: { query: 'coxs bazar sylhet travel', media: 'all' },
};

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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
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
      const cursor = String(req.query?.cursor ?? parsedUrl.searchParams.get('cursor') ?? '').trim().slice(0, 120);
      const preset = PHOTO_CATEGORIES[category] || PHOTO_CATEGORIES.all;
      const effectiveMedia = media !== 'all' ? media : preset.media || 'all';
      const fallbackCat = category === 'all' || category === 'saved' ? 'bangladesh' : category;

      if (category === 'all' && effectiveMedia === 'all' && !cursor) {
        const [bdRes, homeRes] = await Promise.all([
          fetchUpstreamJson(`/search?q=${encodeURIComponent('bangladesh aesthetic photography')}&limit=24&media=all`),
          fetchUpstreamJson('/home?limit=24&cursor=0'),
        ]);
        const bdItems = mapPinList(bdRes?.items, 'bangladesh');
        const homeItems = mapPinList(homeRes?.items, 'aesthetic');
        const merged = [];
        const seen = new Set();
        const maxLen = Math.max(bdItems.length, homeItems.length);
        for (let i = 0; i < maxLen; i += 1) {
          for (const candidate of [bdItems[i], homeItems[i]]) {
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
          cursor: merged.length > 0 ? String(homeRes?.cursor || '1') : '',
          hasMore: merged.length > 0 ? Boolean(homeRes?.hasMore ?? true) : false,
        });
      }

      const q = preset.query || 'bangladesh aesthetic photography';
      const isHomeFeed = category === 'all' && effectiveMedia === 'all';
      const endpoint = isHomeFeed
        ? `/home?limit=24&cursor=${encodeURIComponent(cursor || '1')}`
        : `/search?q=${encodeURIComponent(q)}&limit=24&media=${effectiveMedia}${
            cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
          }`;

      let data = await fetchUpstreamJson(endpoint);
      let items = mapPinList(data?.items, fallbackCat);
      if (items.length === 0 && !cursor && effectiveMedia === 'all') {
        data = await fetchUpstreamJson('/home?limit=24&cursor=0');
        items = mapPinList(data?.items, fallbackCat);
      }
      const nextCursor = data?.cursor
        ? String(data.cursor)
        : isHomeFeed && items.length > 0
          ? String((Number(cursor || 0) || 0) + 1)
          : '';
      return res.status(200).json({
        items,
        source: items.length > 0 ? 'live' : 'empty',
        region: DEFAULT_REGION,
        cursor: nextCursor,
        hasMore: items.length > 0 ? Boolean(data?.hasMore ?? Boolean(nextCursor)) : false,
      });
    }

    if (action === 'search') {
      res.setHeader('Cache-Control', 'public, s-maxage=90, stale-while-revalidate=240');
      const query = sanitizePhotoQuery(req.query?.q ?? parsedUrl.searchParams.get('q'));
      const category = normalizePhotoCategory(req.query?.category ?? parsedUrl.searchParams.get('category'));
      const media = normalizePhotoMediaFilter(req.query?.media ?? parsedUrl.searchParams.get('media'));
      const cursor = String(req.query?.cursor ?? parsedUrl.searchParams.get('cursor') ?? '').trim().slice(0, 120);
      const preset = PHOTO_CATEGORIES[category] || PHOTO_CATEGORIES.all;
      const effectiveMedia = media !== 'all' ? media : preset.media || 'all';
      const effectiveQuery = query || preset.query || 'bangladesh aesthetic';
      const fallbackCat = category === 'all' || category === 'saved' ? 'aesthetic' : category;

      const endpoint = `/search?q=${encodeURIComponent(effectiveQuery)}&limit=24&media=${effectiveMedia}${
        cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      }`;
      let data = await fetchUpstreamJson(endpoint);
      let items = mapPinList(data?.items, fallbackCat);

      // If an overly narrow multi-word search returns 0 items on first page, broaden slightly
      if (items.length === 0 && !cursor && effectiveQuery.includes(' ')) {
        const broadQuery = effectiveQuery.split(' ').slice(0, 2).join(' ');
        if (broadQuery && broadQuery !== effectiveQuery) {
          data = await fetchUpstreamJson(`/search?q=${encodeURIComponent(broadQuery)}&limit=24&media=${effectiveMedia}`);
          items = mapPinList(data?.items, fallbackCat);
        }
      }

      return res.status(200).json({
        items,
        source: items.length > 0 ? 'live' : 'empty',
        region: DEFAULT_REGION,
        query,
        cursor: data?.cursor ? String(data.cursor) : '',
        hasMore: items.length > 0 ? Boolean(data?.hasMore ?? Boolean(data?.cursor)) : false,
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
      const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.${ext}"`);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buffer);
    }

    if (action === 'hls') {
      const target = String(req.query?.url ?? parsedUrl.searchParams.get('url') ?? '').trim();
      if (!target || !isAllowedPhotoProxyHost(target)) {
        return res.status(403).send('Host not allowed');
      }
      const upstream = await fetch(`${PHOTO_LAB_UPSTREAM}/hls?url=${encodeURIComponent(target)}`);
      if (!upstream.ok) return res.status(502).send('Video stream unavailable');
      const contentType = upstream.headers.get('content-type') || '';
      if (contentType.includes('mpegurl') || target.toLowerCase().includes('.m3u8')) {
        const playlist = await upstream.text();
        const rewritten = playlist.replace(/\/api\/hls\?url=/g, '/api/photo-lab/hls?url=');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'public, s-maxage=300, max-age=300');
        return res.status(200).send(rewritten);
      }
      res.setHeader('Content-Type', contentType || 'video/mp2t');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=3600');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buffer);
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
      const upstream = await fetch(
        `${PHOTO_LAB_UPSTREAM}/video?url=${encodeURIComponent(target)}&name=${encodeURIComponent(safeName)}`
      );
      if (!upstream.ok) return res.status(502).send('Video unavailable');
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader(
        'Content-Disposition',
        download ? `attachment; filename="${safeName}.mp4"` : 'inline'
      );
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(buffer);
    }

    return res.status(404).json({ error: 'Unknown Photo Lab action' });
  } catch (err) {
    console.error('Photo Lab serverless proxy error:', err);
    return res.status(502).json({ error: 'Photo Lab service unavailable' });
  }
}
