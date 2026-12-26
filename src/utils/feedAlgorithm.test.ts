import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FeedRankingItem,
  rankFeedPosts,
  scoreFeedPostBreakdown,
} from './feedAlgorithm';

test('rankFeedPosts filters hidden/removed items and honors boost/downrank lists', () => {
  const now = 1_700_000_000_000;
  const items: FeedRankingItem[] = [
    { id: 'hidden_1', status: 'hidden', createdAt: now },
    { id: 'removed_1', status: 'removed', createdAt: now },
    { id: 'down_1', authorId: 'u2', likesCount: 20, createdAt: now - 1000 },
    { id: 'boost_1', authorId: 'u1', likesCount: 2, createdAt: now - 3600_000 * 10 },
    { id: 'fresh_1', authorId: 'u3', likesCount: 8, createdAt: now - 60_000 },
  ];

  const ranked = rankFeedPosts(
    items,
    { recencyWeight: 35, boostList: ['boost_1'], downrankList: ['down_1'] },
    ['u3'],
    now
  );

  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].id, 'boost_1');
  assert.equal(ranked[ranked.length - 1].id, 'down_1');
  assert.ok(!ranked.some((p) => p.id === 'hidden_1' || p.id === 'removed_1'));
});

test('scoreFeedPostBreakdown adds affinity bonus for followed creators and keeps math exact', () => {
  const now = 1_700_000_000_000;
  const post: FeedRankingItem = {
    id: 'p1',
    authorId: 'followed_creator',
    likesCount: 10,
    commentsCount: 4,
    sharesCount: 2,
    createdAt: now - 3600_000,
  };

  const withFollow = scoreFeedPostBreakdown(post, { affinityWeight: 2 }, ['followed_creator'], now);
  const withoutFollow = scoreFeedPostBreakdown(post, { affinityWeight: 2 }, [], now);

  assert.ok(withFollow.affinity > 0);
  assert.equal(withoutFollow.affinity, 0);
  assert.ok(withFollow.total > withoutFollow.total);
  assert.equal(
    withFollow.total,
    withFollow.recency + withFollow.engagement + withFollow.affinity + withFollow.boost - withFollow.penalty
  );
});
