import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_CURATED_TRACKS,
  clampBpm,
  filterSongLabTracks,
  formatTrackDuration,
  getStepIntervalMs,
  getTopSongAffinityTerms,
  mapAudiusTrack,
  mapItunesTrack,
  mapSaavnTrack,
  normalizeSongLabCategory,
  normalizeSongLabQuery,
  recordSongAffinityTerms,
  upgradeItunesArtwork,
} from './songLab';

test('formatTrackDuration formats seconds cleanly and handles invalid inputs', () => {
  assert.equal(formatTrackDuration(0), '0:00');
  assert.equal(formatTrackDuration(236), '3:56');
  assert.equal(formatTrackDuration(Number.NaN), '0:00');
});

test('clampBpm and getStepIntervalMs stay bounded and accurate', () => {
  assert.equal(clampBpm(30), 60);
  assert.equal(clampBpm(240), 160);
  assert.equal(getStepIntervalMs(120, 2), 250);
});

test('normalizeSongLabCategory and normalizeSongLabQuery sanitize inputs', () => {
  assert.equal(normalizeSongLabCategory('BANGLA'), 'bangla');
  assert.equal(normalizeSongLabCategory('HINDI'), 'hindi');
  assert.equal(normalizeSongLabCategory('unknown'), 'all');
  assert.equal(normalizeSongLabQuery('  arijit <singh>  '), 'arijit singh');
});

test('mapSaavnTrack picks highest bitrate full-length stream and decodes entities', () => {
  const track = mapSaavnTrack({
    id: 'abc123',
    name: 'Tu Mil Jaaye &amp; &quot;More&quot;',
    duration: 315,
    language: 'bengali',
    year: '2026',
    album: { name: 'KING &amp; Sound' },
    artists: { primary: [{ name: 'Arijit Singh' }, { name: 'Tahsan' }] },
    image: [
      { quality: '150x150', url: 'https://c.saavncdn.com/150.jpg' },
      { quality: '500x500', url: 'https://c.saavncdn.com/500.jpg' },
    ],
    downloadUrl: [
      { quality: '96kbps', url: 'https://aac.saavncdn.com/96.mp4' },
      { quality: '320kbps', url: 'https://aac.saavncdn.com/320.mp4' },
    ],
  });
  assert.ok(track);
  assert.equal(track.id, 'sv-abc123');
  assert.equal(track.title, 'Tu Mil Jaaye & "More"');
  assert.equal(track.artist, 'Arijit Singh, Tahsan');
  assert.equal(track.audioUrl, 'https://aac.saavncdn.com/320.mp4');
  assert.equal(track.coverUrl, 'https://c.saavncdn.com/500.jpg');
  assert.equal(track.isFullLength, true);
  assert.equal(track.category, 'bangla');
  assert.equal(mapSaavnTrack({ id: 'x', name: 'No Audio' }), null);
});

test('mapAudiusTrack maps full-length stream metadata safely', () => {
  const track = mapAudiusTrack({
    id: 'track999',
    title: 'Midnight &amp; Lights',
    duration: 245,
    genre: 'Electronic',
    artwork: { '480x480': 'https://creatornode.audius.co/art.jpg' },
    user: { name: 'Nova Wave' },
  }, 'pop');
  assert.ok(track);
  assert.equal(track.id, 'au-track999');
  assert.equal(track.title, 'Midnight & Lights');
  assert.equal(track.artist, 'Nova Wave');
  assert.equal(track.isFullLength, true);
  assert.equal(
    track.audioUrl,
    'https://discoveryprovider.audius.co/v1/tracks/track999/stream?app_name=ennvo'
  );
  assert.equal(mapAudiusTrack({ id: 'missing-title' }), null);
});

test('upgradeItunesArtwork and mapItunesTrack remain valid fallback helpers', () => {
  assert.equal(
    upgradeItunesArtwork('https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg', 600),
    'https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg'
  );
  const track = mapItunesTrack({
    trackId: 99,
    trackName: 'Sky',
    previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
  });
  assert.ok(track);
  assert.equal(track.isFullLength, false);
});

test('filterSongLabTracks filters by saved and search query', () => {
  const saved = new Set([LOCAL_CURATED_TRACKS[1].id]);
  assert.equal(filterSongLabTracks(LOCAL_CURATED_TRACKS, '', 'saved', saved).length, 1);
  assert.equal(filterSongLabTracks(LOCAL_CURATED_TRACKS, 'dhaka', 'all', saved).length, 1);
});

test('recordSongAffinityTerms tracks top listened artists', () => {
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage: Partial<Storage> }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  try {
    recordSongAffinityTerms(['Tahsan', 'Arijit Singh', 'Tahsan']);
    const top = getTopSongAffinityTerms(2);
    assert.equal(top[0], 'tahsan');
    assert.equal(top[1], 'arijit singh');
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  }
});
