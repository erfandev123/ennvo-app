import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAffinityEvent,
  createEmptyAffinityProfile,
  getTopAffinityTerms,
  mergeAffinityProfiles,
  pickRefreshDiscoveryQuery,
  rankDiscoveryItems,
} from './mediaAffinity';
import { mergeUploadFirstSongs } from './songOfflineCache';
import { getReelActionColors } from './reelColors';

test('applyAffinityEvent weights saves and searches higher than passive views', () => {
  let profile = createEmptyAffinityProfile();
  profile = applyAffinityEvent(profile, { domain: 'photo', signal: 'view', terms: ['sunset'], itemId: 'p1' });
  profile = applyAffinityEvent(profile, { domain: 'photo', signal: 'save', terms: ['anime sky'], itemId: 'p2' });
  profile = applyAffinityEvent(profile, { domain: 'song', signal: 'search', terms: ['arijit singh'] });

  assert.equal(profile.photoTerms.anime, 4.5);
  assert.equal(profile.photoTerms.sunset, 1);
  assert.equal(profile.songTerms.arijit, 3.5);
  assert.deepEqual(getTopAffinityTerms(profile.photoTerms, 1), ['anime']);
});

test('mergeAffinityProfiles keeps highest affinity scores across device and account', () => {
  const local = applyAffinityEvent(createEmptyAffinityProfile(), {
    domain: 'photo',
    signal: 'click',
    terms: ['anime'],
    itemId: 'a1',
  });
  const remote = applyAffinityEvent(createEmptyAffinityProfile(), {
    domain: 'photo',
    signal: 'save',
    terms: ['dhaka'],
    itemId: 'r1',
  });
  const merged = mergeAffinityProfiles(local, remote);
  assert.equal(merged.photoTerms.anime, 2);
  assert.equal(merged.photoTerms.dhaka, 4.5);
  assert.ok(merged.seenIds.includes('a1'));
  assert.ok(merged.seenIds.includes('r1'));
});

test('rankDiscoveryItems rotates order across refresh seeds and boosts unseen affinity hits', () => {
  const items = [
    { id: '1', title: 'Random Desk', category: 'other' },
    { id: '2', title: 'Anime Sky Aesthetic', category: 'anime' },
    { id: '3', title: 'Sweet Pastel Room', category: 'aesthetic' },
    { id: '4', title: 'Old Sunset View', category: 'nature' },
  ];
  let profile = createEmptyAffinityProfile();
  profile = applyAffinityEvent(profile, {
    domain: 'photo',
    signal: 'save',
    terms: ['anime'],
    category: 'anime',
    itemId: '1',
  });

  const first = rankDiscoveryItems(items, profile, 1);
  const second = rankDiscoveryItems(items, profile, 99);
  assert.equal(first[0].id, '2');
  assert.ok(second.length === items.length);
  assert.notEqual(pickRefreshDiscoveryQuery(['anime', 'cozy'], 0), pickRefreshDiscoveryQuery(['anime', 'cozy'], 1));
});

test('mergeUploadFirstSongs puts admin picks and user uploads strictly before API results', () => {
  const admin = [{ id: 'a1', title: 'Admin Song', artist: 'A', audioUrl: 'https://e/a1.mp3', coverUrl: '', duration: 100, category: 'bangla' as const, album: '', accentColor: '#000', genre: '', isFullLength: true, source: 'uploaded' as const }];
  const uploads = [{ id: 'u1', title: 'User Upload', artist: 'U', audioUrl: 'https://e/u1.mp3', coverUrl: '', duration: 120, category: 'bangla' as const, album: '', accentColor: '#000', genre: '', isFullLength: true, source: 'uploaded' as const }];
  const api = [
    { id: 'u1', title: 'Duplicate', artist: 'U', audioUrl: 'https://e/u1.mp3', coverUrl: '', duration: 120, category: 'bangla' as const, album: '', accentColor: '#000', genre: '', isFullLength: true, source: 'live' as const },
    { id: 's1', title: 'API Song', artist: 'S', audioUrl: 'https://e/s1.mp3', coverUrl: '', duration: 150, category: 'bangla' as const, album: '', accentColor: '#000', genre: '', isFullLength: true, source: 'live' as const },
  ];
  const merged = mergeUploadFirstSongs(admin, uploads, api);
  assert.deepEqual(
    merged.map((t) => t.id),
    ['a1', 'u1', 's1']
  );
});

test('getReelActionColors returns deterministic multi-color accents per reel', () => {
  const ids = ['reel_alpha_1', 'reel_beta_2', 'reel_gamma_3', 'reel_delta_4', 'reel_epsilon_5', 'reel_zeta_6'];
  const likeColors = new Set(ids.map((id) => getReelActionColors(id).likeHex));
  const favColors = new Set(ids.map((id) => getReelActionColors(id).favHex));
  assert.ok(likeColors.size >= 3, 'Expected multiple Like button colors across reels');
  assert.ok(favColors.size >= 3, 'Expected multiple Favorite button colors across reels');
  assert.deepEqual(getReelActionColors('reel_alpha_1'), getReelActionColors('reel_alpha_1'));
});
