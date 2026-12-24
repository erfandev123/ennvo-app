import test from 'node:test';
import assert from 'node:assert/strict';
import { getEpochSeconds, isStoryActive, filterActiveUserStories } from '../src/utils/storyUtils.ts';
import { organizeCommentThreads, canSubmitComment } from '../src/utils/commentUtils.ts';

test('getEpochSeconds handles seconds, milliseconds, Date, and Timestamp-like objects', () => {
  assert.equal(getEpochSeconds(1700000000), 1700000000);
  assert.equal(getEpochSeconds(1700000000000), 1700000000);
  assert.equal(getEpochSeconds({ seconds: 1700000123 }), 1700000123);
  assert.equal(getEpochSeconds({ toMillis: () => 1700000456000 }), 1700000456);
  assert.equal(getEpochSeconds(new Date(1700000789000)), 1700000789);
  assert.equal(getEpochSeconds(null), null);
});

test('isStoryActive detects expired vs active stories accurately', () => {
  const now = 1700000000;
  assert.equal(isStoryActive({ expiresAt: { seconds: now + 3600 } }, now), true);
  assert.equal(isStoryActive({ expiresAt: { seconds: now - 10 } }, now), false);
  assert.equal(isStoryActive({ createdAt: { seconds: now - 1000 } }, now), true);
  assert.equal(isStoryActive({ createdAt: { seconds: now - 90000 } }, now), false);
  assert.equal(isStoryActive(null, now), false);
});

test('filterActiveUserStories returns only non-expired stories for target user sorted newest-first', () => {
  const now = 1700000000;
  const stories = [
    { id: '1', authorId: 'u1', createdAt: { seconds: now - 500 }, expiresAt: { seconds: now + 5000 } },
    { id: '2', authorId: 'u1', createdAt: { seconds: now - 100 }, expiresAt: { seconds: now + 8000 } },
    { id: '3', authorId: 'u1', createdAt: { seconds: now - 90000 }, expiresAt: { seconds: now - 10 } },
    { id: '4', authorId: 'u2', createdAt: { seconds: now - 50 }, expiresAt: { seconds: now + 9000 } },
  ];
  const res = filterActiveUserStories(stories, 'u1', now);
  assert.deepEqual(res.map((s) => s.id), ['2', '1']);
});

test('organizeCommentThreads groups replies and promotes highlighted thread', () => {
  const comments = [
    { id: 'c1', parentId: null, createdAt: 200 },
    { id: 'c2', parentId: null, createdAt: 100 },
    { id: 'r1', parentId: 'c2', createdAt: 300 },
    { id: 'r2', parentId: 'c2', createdAt: 400 },
  ];
  const { parentComments, repliesByParent } = organizeCommentThreads(comments, 'r2');
  assert.deepEqual(parentComments.map((c) => c.id), ['c2', 'c1']);
  assert.deepEqual(repliesByParent['c2'].map((r) => r.id), ['r2', 'r1']);
});

test('canSubmitComment validates text and attachment combinations', () => {
  assert.equal(canSubmitComment({ text: '   ' }), false);
  assert.equal(canSubmitComment({ text: 'Nice!' }), true);
  assert.equal(canSubmitComment({ text: '', selectedSticker: 'https://example.com/s.webp' }), true);
  assert.equal(canSubmitComment({ text: '', selectedImage: 'data:image/png;base64,abc' }), true);
  assert.equal(canSubmitComment({ text: '', recordedAudioUrl: 'data:audio/webm;base64,abc' }), true);
});
