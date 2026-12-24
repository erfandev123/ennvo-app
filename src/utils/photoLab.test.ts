import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_PHOTO_LAB_ITEMS,
  buildRelatedQuery,
  decodeHtmlEntities,
  filterCuratedPhotos,
  formatVideoDuration,
  isAllowedPhotoProxyHost,
  mapEnnvoLabPin,
  normalizePhotoCategory,
  normalizePhotoMediaFilter,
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
