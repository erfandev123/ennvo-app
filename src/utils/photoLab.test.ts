import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_PHOTO_LAB_ITEMS,
  buildRelatedQuery,
  decodeHtmlEntities,
  decodePhotoLabCursor,
  encodePhotoLabCursor,
  filterCuratedPhotos,
  formatVideoDuration,
  getTopPhotoAffinityTerms,
  interleaveMediaItems,
  isAllowedPhotoProxyHost,
  mapEnnvoLabPin,
  normalizePhotoCategory,
  normalizePhotoMediaFilter,
  parseByteRangeHeader,
  recordPhotoAffinityTerms,
  sanitizePhotoQuery,
} from './photoLab';

test('sanitizePhotoQuery trims, removes unsafe punctuation, collapses whitespace, and caps length', () => {
  assert.equal(sanitizePhotoQuery('  dhaka   <sunset> {river}  '), 'dhaka sunset river');
  assert.equal(sanitizePhotoQuery('a'.repeat(120)).length, 80);
});

test('normalizePhotoCategory and media filter handle valid and unknown values', () => {
  assert.equal(normalizePhotoCategory('VIDEOS'), 'videos');
  assert.equal(normalizePhotoCategory('bangladesh'), 'bangladesh');
  assert.equal(normalizePhotoCategory('unknown'), 'all');
  assert.equal(normalizePhotoMediaFilter('VIDEO'), 'video');
  assert.equal(normalizePhotoMediaFilter('invalid'), 'all');
});

test('decodeHtmlEntities and formatVideoDuration format cleanly', () => {
  assert.equal(decodeHtmlEntities('Dhaka &amp; &quot;Sylhet&quot;'), 'Dhaka & "Sylhet"');
  assert.equal(formatVideoDuration(8145), '0:08');
  assert.equal(formatVideoDuration(65000), '1:05');
  assert.equal(formatVideoDuration(0), 'Video');
});

test('mapEnnvoLabPin normalizes photo and video pins safely', () => {
  const video = mapEnnvoLabPin({
    id: 'pin-1',
    title: 'Bangladesh Boat &amp; Lilies',
    description: 'Beautiful river morning',
    image: 'https://i.pinimg.com/originals/a/b/c.jpg',
    medium: 'https://i.pinimg.com/736x/a/b/c.jpg',
    width: 1080,
    height: 1920,
    dominantColor: '#6c8642',
    isVideo: true,
    video: { hls: 'https://v1.pinimg.com/videos/test.m3u8', width: 720, height: 1280, durationMs: 12000 },
    pinner: { name: 'Virtuoso Travel', username: 'virtuoso' },
  });
  assert.ok(video);
  assert.equal(video.isVideo, true);
  assert.equal(video.category, 'videos');
  assert.equal(video.title, 'Bangladesh Boat & Lilies');
  assert.equal(video.videoHlsUrl, 'https://v1.pinimg.com/videos/test.m3u8');
  assert.equal(mapEnnvoLabPin({ id: 'missing-image' }), null);
});

test('filterCuratedPhotos filters by category, media, and query tokens', () => {
  const bd = filterCuratedPhotos(CURATED_PHOTO_LAB_ITEMS, 'dhaka', 'bangladesh');
  assert.ok(bd.length >= 1);
  assert.equal(bd[0].id, 'pl-dhaka-sunset');
  assert.equal(filterCuratedPhotos(CURATED_PHOTO_LAB_ITEMS, '', 'all', 'video').length, 0);
});

test('isAllowedPhotoProxyHost allows pinimg and stock hosts over HTTPS only', () => {
  assert.equal(isAllowedPhotoProxyHost('https://i.pinimg.com/736x/test.jpg'), true);
  assert.equal(isAllowedPhotoProxyHost('https://v1.pinimg.com/videos/test.m3u8'), true);
  assert.equal(isAllowedPhotoProxyHost('https://images.unsplash.com/photo-123'), true);
  assert.equal(isAllowedPhotoProxyHost('http://i.pinimg.com/736x/test.jpg'), false);
  assert.equal(isAllowedPhotoProxyHost('https://evil.example.com/a.jpg'), false);
});

test('buildRelatedQuery creates concise related search terms', () => {
  const q = buildRelatedQuery({ title: 'Bangladesh Sunset Boat', tags: ['bangladesh', 'sunset', 'river', 'boat'], category: 'bangladesh' });
  assert.equal(q, 'bangladesh sunset river boat');
});

test('encodePhotoLabCursor and decodePhotoLabCursor preserve long 2500+ char cursors and seed index accurately', () => {
  const longCursor = 'GQL_' + 'x'.repeat(2500) + '_END';
  const encoded = encodePhotoLabCursor({ mc: longCursor, vc: 'vid_cursor_123', hc: '2', si: 7, p: 3 });
  assert.ok(encoded.startsWith('c2:'));
  const decoded = decodePhotoLabCursor(encoded);
  assert.equal(decoded.mc, longCursor);
  assert.equal(decoded.vc, 'vid_cursor_123');
  assert.equal(decoded.hc, '2');
  assert.equal(decoded.si, 7);
  assert.equal(decoded.p, 3);
  assert.deepEqual(decodePhotoLabCursor('plain-token'), { mc: 'plain-token' });
});

test('interleaveMediaItems mixes photos and videos smoothly without duplicate IDs', () => {
  const photos = CURATED_PHOTO_LAB_ITEMS.slice(0, 5);
  const videos = [
    { ...CURATED_PHOTO_LAB_ITEMS[0], id: 'vid-1', isVideo: true, category: 'videos' as const },
    { ...CURATED_PHOTO_LAB_ITEMS[1], id: 'vid-2', isVideo: true, category: 'videos' as const },
    { ...CURATED_PHOTO_LAB_ITEMS[2], id: 'pl-dhaka-sunset', isVideo: true, category: 'videos' as const },
  ];
  const merged = interleaveMediaItems(photos, videos, 3);
  assert.equal(merged.length, 7);
  assert.ok(merged.some((x) => x.id === 'vid-1'));
  assert.ok(merged.some((x) => x.id === 'vid-2'));
});

test('recordPhotoAffinityTerms ranks frequent interests and skips stop words', () => {
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage: Partial<Storage> }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  try {
    recordPhotoAffinityTerms(['dhaka rain', 'the', 'sylhet', 'dhaka rain']);
    const top = getTopPhotoAffinityTerms(2);
    assert.equal(top[0], 'dhaka rain');
    assert.equal(top.includes('sylhet'), true);
    assert.equal(top.includes('the'), false);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  }
});

test('parseByteRangeHeader slices standard, open-ended, suffix, and unsatisfiable byte ranges accurately', () => {
  assert.deepEqual(parseByteRangeHeader('bytes=0-988', 50000), { start: 0, end: 988, length: 989 });
  assert.deepEqual(parseByteRangeHeader('bytes=989-', 2000), { start: 989, end: 1999, length: 1011 });
  assert.deepEqual(parseByteRangeHeader('bytes=-200', 1000), { start: 800, end: 999, length: 200 });
  assert.deepEqual(parseByteRangeHeader('bytes=50-99999', 100), { start: 50, end: 99, length: 50 });
  assert.equal(parseByteRangeHeader('bytes=5000-6000', 1000), 'unsatisfiable');
  assert.equal(parseByteRangeHeader(undefined, 1000), null);
});
