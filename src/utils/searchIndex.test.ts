import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSearchKeywords,
  inferCategoryFromText,
  matchesSearchIndexItem,
  normalizeSearchTerm,
  recordSearchTermInStore,
  suggestSearchTermsFromStore,
} from './searchIndex';

test('normalizeSearchTerm and extractSearchKeywords support English and Bengali text', () => {
  assert.equal(normalizeSearchTerm('  Dhaka   SUNSET\nVibes  '), 'dhaka sunset vibes');

  const keywords = extractSearchKeywords([
    'Beautiful #Sunset over Dhaka_River.jpg',
    'বাংলা গান লফাই বিট',
    ['anime', 'sunset', 'the', 'and'],
  ]);

  assert.ok(keywords.includes('sunset'));
  assert.ok(keywords.includes('dhaka'));
  assert.ok(keywords.includes('river'));
  assert.ok(keywords.includes('বাংলা'));
  assert.ok(keywords.includes('গান'));
  assert.ok(keywords.includes('anime'));
  assert.ok(!keywords.includes('the'));
  assert.ok(!keywords.includes('jpg'));
  // Deduplicated
  assert.equal(keywords.filter((k) => k === 'sunset').length, 1);
});

test('inferCategoryFromText categorizes multilingual content accurately', () => {
  assert.equal(inferCategoryFromText('Gojo Satoru Anime wallpaper'), 'anime');
  assert.equal(inferCategoryFromText('ঢাকা শহরের রাত'), 'bangladesh');
  assert.equal(inferCategoryFromText('Best lo-fi song guitar beat'), 'music');
  assert.equal(inferCategoryFromText('Minimal dark aesthetic neon art'), 'aesthetic');
  assert.equal(inferCategoryFromText('Unrelated random note'), 'general');
});

test('recordSearchTermInStore and suggestSearchTermsFromStore rank prefix matches by frequency', () => {
  let store = {};
  store = recordSearchTermInStore(store, 'anime wallpaper', 100);
  store = recordSearchTermInStore(store, 'anime wallpaper', 200);
  store = recordSearchTermInStore(store, 'anime wallpaper', 300);
  store = recordSearchTermInStore(store, 'anime edit', 400);
  store = recordSearchTermInStore(store, 'dark anime aesthetic', 500);
  store = recordSearchTermInStore(store, 'a', 600); // ignored (<2 chars)

  const suggested = suggestSearchTermsFromStore(store, 'ani', 5);
  assert.equal(suggested.length, 3);
  assert.equal(suggested[0].term, 'anime wallpaper'); // startsWith + highest count (3)
  assert.equal(suggested[0].count, 3);
  assert.equal(suggested[1].term, 'anime edit'); // startsWith before substring match
  assert.equal(suggested[2].term, 'dark anime aesthetic'); // substring match
});

test('matchesSearchIndexItem searches across title, OCR text, autoTags, and searchKeywords', () => {
  const item = {
    title: 'Night Drive',
    ocrText: 'SYLHET TEA GARDEN',
    autoTags: ['aesthetic', 'neon'],
    searchKeywords: ['bangla', 'vibe', 'drive'],
  };

  assert.equal(matchesSearchIndexItem(item, 'sylhet'), true);
  assert.equal(matchesSearchIndexItem(item, 'neon drive'), true);
  assert.equal(matchesSearchIndexItem(item, 'bangla tea'), true);
  assert.equal(matchesSearchIndexItem(item, 'football'), false);
  assert.equal(matchesSearchIndexItem(item, ''), true);
});
