/**
 * Pure Multilingual Search Indexer & Frequent Search Suggester (English + Bengali)
 */

export interface SearchTrendEntry {
  term: string;
  count: number;
  lastSearchedAt: number;
}

export type PersistedSearchTrendStore = Record<string, SearchTrendEntry>;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'are', 'was', 'were',
  'your', 'you', 'our', 'not', 'but', 'all', 'can', 'will', 'just', 'about', 'into',
  'over', 'after', 'before', 'http', 'https', 'www', 'com', 'png', 'jpg', 'jpeg', 'webp',
  'mp4', 'mov', 'avi', 'img', 'vid', 'dsc', 'screenshot', 'ennvo', 'এবং', 'করে', 'থেকে',
  'জন্য', 'হয়ে', 'আছে', 'হবে', 'একটি', 'এই', 'সেই', 'তার',
]);

export function normalizeSearchTerm(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Extracts clean deduplicated keywords from titles, captions, OCR text, hashtags, and filenames.
 * Supports Unicode letters including Bengali script.
 */
export function extractSearchKeywords(parts: Array<string | string[] | undefined | null>, maxKeywords = 30): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    const text = Array.isArray(part) ? part.join(' ') : String(part);
    const normalized = text
      .toLowerCase()
      .replace(/[_./\\-]+/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}#\s]+/gu, ' ');

    for (const rawToken of normalized.split(/\s+/)) {
      const clean = rawToken.replace(/^#+/, '').trim();
      if (clean.length < 2 || clean.length > 36) continue;
      if (/^\d+$/.test(clean) && clean.length < 4) continue;
      if (STOP_WORDS.has(clean)) continue;
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
        if (out.length >= maxKeywords) return out;
      }
    }
  }

  return out;
}

export function inferCategoryFromText(text: string): string {
  const s = text.toLowerCase();
  if (/anime|manga|naruto|gojo|luffy|otaku|chibi|waifu/.test(s)) return 'anime';
  if (/bangla|dhaka|sylhet|chattogram|bd|padma|cox|বাংলা|ঢাকা/.test(s)) return 'bangladesh';
  if (/music|song|audio|beat|singer|guitar|concert|lofi|গান/.test(s)) return 'music';
  if (/travel|tour|beach|mountain|nature|sunset|sky|forest|hill/.test(s)) return 'nature';
  if (/tech|code|app|phone|laptop|ai|ui|design|web|coding/.test(s)) return 'tech';
  if (/food|recipe|cafe|coffee|tea|biryani|cake|pizza/.test(s)) return 'food';
  if (/car|bike|supercar|ride|road|street/.test(s)) return 'automotive';
  if (/wallpaper|aesthetic|minimal|dark|neon|art|illustration/.test(s)) return 'aesthetic';
  if (/cricket|football|sport|match|gym|fitness/.test(s)) return 'sports';
  return 'general';
}

export function recordSearchTermInStore(
  store: PersistedSearchTrendStore,
  rawQuery: string,
  now = Date.now()
): PersistedSearchTrendStore {
  const term = normalizeSearchTerm(rawQuery);
  if (term.length < 2) return store;

  const existing = store[term];
  store[term] = {
    term,
    count: (existing?.count || 0) + 1,
    lastSearchedAt: now,
  };

  // Bound store to top 200 most relevant entries
  const keys = Object.keys(store);
  if (keys.length > 240) {
    keys
      .sort((a, b) => store[b].count - store[a].count || store[b].lastSearchedAt - store[a].lastSearchedAt)
      .slice(200)
      .forEach((k) => delete store[k]);
  }
  return store;
}

export function suggestSearchTermsFromStore(
  store: PersistedSearchTrendStore,
  prefix = '',
  limit = 10
): SearchTrendEntry[] {
  const q = normalizeSearchTerm(prefix);
  const all = Object.values(store);
  const filtered = q
    ? all.filter((e) => e.term.includes(q))
    : all;

  return filtered
    .sort((a, b) => {
      if (q) {
        const aStarts = a.term.startsWith(q) ? 1 : 0;
        const bStarts = b.term.startsWith(q) ? 1 : 0;
        if (bStarts !== aStarts) return bStarts - aStarts;
      }
      if (b.count !== a.count) return b.count - a.count;
      return b.lastSearchedAt - a.lastSearchedAt;
    })
    .slice(0, limit);
}

export function matchesSearchIndexItem(item: Record<string, any>, rawQuery: string): boolean {
  const q = normalizeSearchTerm(rawQuery);
  if (!q) return true;
  const tokens = q.split(' ').filter((t) => t.length > 0);
  const haystack = [
    item.title,
    item.text,
    item.description,
    item.authorName,
    item.username,
    item.photographer,
    item.artist,
    item.album,
    item.category,
    item.detectedCategory,
    item.ocrText,
    Array.isArray(item.tags) ? item.tags.join(' ') : '',
    Array.isArray(item.autoTags) ? item.autoTags.join(' ') : '',
    Array.isArray(item.searchKeywords) ? item.searchKeywords.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return tokens.every((tok) => haystack.includes(tok));
}
