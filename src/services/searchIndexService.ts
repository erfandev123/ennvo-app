import { getApiEndpoint } from '../utils';
import {
  extractSearchKeywords,
  inferCategoryFromText,
  normalizeSearchTerm,
  type SearchTrendEntry,
} from '../utils/searchIndex';

const LOCAL_TRENDS_KEY = 'ennvo_local_search_trends_v1';

export interface ContentAnalysisResult {
  ocrText: string;
  autoTitle: string;
  autoTags: string[];
  detectedCategory: string;
  searchKeywords: string[];
  usedAi: boolean;
}

function readLocalTrends(): Record<string, SearchTrendEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_TRENDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function trackSearchQueryTerm(rawQuery: string): void {
  const term = normalizeSearchTerm(rawQuery);
  if (term.length < 2) return;

  try {
    const store = readLocalTrends();
    const prev = store[term];
    store[term] = {
      term,
      count: (prev?.count || 0) + 1,
      lastSearchedAt: Date.now(),
    };
    const entries = Object.values(store)
      .sort((a, b) => b.count - a.count || b.lastSearchedAt - a.lastSearchedAt)
      .slice(0, 80);
    const trimmed: Record<string, SearchTrendEntry> = {};
    entries.forEach((e) => {
      trimmed[e.term] = e;
    });
    localStorage.setItem(LOCAL_TRENDS_KEY, JSON.stringify(trimmed));
  } catch {}

  // Fire-and-forget server tracking
  try {
    fetch(getApiEndpoint('/api/search/track'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: term }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

export async function fetchTrendingSearchTerms(prefix = '', limit = 10): Promise<SearchTrendEntry[]> {
  const q = normalizeSearchTerm(prefix);
  const localMap = readLocalTrends();

  try {
    const url = getApiEndpoint(`/api/search/trending?q=${encodeURIComponent(q)}&limit=${limit}`);
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.terms) && data.terms.length > 0) {
        return data.terms as SearchTrendEntry[];
      }
    }
  } catch {}

  const list = Object.values(localMap);
  const filtered = q ? list.filter((e) => e.term.includes(q)) : list;
  return filtered
    .sort((a, b) => {
      if (q) {
        const aS = a.term.startsWith(q) ? 1 : 0;
        const bS = b.term.startsWith(q) ? 1 : 0;
        if (bS !== aS) return bS - aS;
      }
      return b.count - a.count || b.lastSearchedAt - a.lastSearchedAt;
    })
    .slice(0, limit);
}

export async function analyzeContentForSearchIndex(params: {
  title?: string;
  text?: string;
  fileName?: string;
  imageUrl?: string;
  category?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'post';
}): Promise<ContentAnalysisResult> {
  const fallbackKeywords = extractSearchKeywords([
    params.title,
    params.text,
    params.fileName,
    params.category,
  ]);
  const fallbackCat = params.category || inferCategoryFromText(`${params.title || ''} ${params.text || ''}`);
  const fallback: ContentAnalysisResult = {
    ocrText: '',
    autoTitle: (params.title || '').trim(),
    autoTags: fallbackKeywords.slice(0, 12),
    detectedCategory: fallbackCat,
    searchKeywords: fallbackKeywords,
    usedAi: false,
  };

  try {
    const res = await fetch(getApiEndpoint('/api/analyze-content'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const mergedKeywords = extractSearchKeywords([
      data?.ocrText,
      data?.autoTitle,
      data?.autoTags,
      params.title,
      params.text,
      data?.detectedCategory,
      params.category,
    ]);
    return {
      ocrText: String(data?.ocrText || '').slice(0, 1200),
      autoTitle: String(data?.autoTitle || params.title || '').trim(),
      autoTags: Array.isArray(data?.autoTags) && data.autoTags.length > 0 ? data.autoTags.slice(0, 15) : fallback.autoTags,
      detectedCategory: String(data?.detectedCategory || fallbackCat),
      searchKeywords: mergedKeywords.length > 0 ? mergedKeywords : fallbackKeywords,
      usedAi: Boolean(data?.usedAi),
    };
  } catch {
    return fallback;
  }
}

/**
 * TikTok-style automatic upload categorization using OCR text, title/caption, and clip metadata.
 * Call during photo, song, reel, or post creation so backend/Firestore stays cleanly categorized.
 */
export async function autoCategorizeUpload(params: {
  mediaType: 'image' | 'video' | 'audio' | 'post';
  title?: string;
  caption?: string;
  fileName?: string;
  imageUrl?: string;
  explicitCategory?: string;
}): Promise<{
  autoCategory: string;
  autoTags: string[];
  searchKeywords: string[];
  ocrText: string;
}> {
  const analysis = await analyzeContentForSearchIndex({
    title: params.title,
    text: params.caption,
    fileName: params.fileName,
    imageUrl: params.imageUrl,
    category: params.explicitCategory,
    mediaType: params.mediaType,
  });
  return {
    autoCategory: analysis.detectedCategory || params.explicitCategory || 'general',
    autoTags: analysis.autoTags,
    searchKeywords: analysis.searchKeywords,
    ocrText: analysis.ocrText,
  };
}

