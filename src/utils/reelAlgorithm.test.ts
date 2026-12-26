import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_REEL_ALGO_STATE,
  MinimalReelItem,
  buildSmartReelQueue,
  recordReelInteraction,
  scoreReelForUser,
  scoreReelForUserBreakdown,
} from './reelAlgorithm';

test('recordReelInteraction updates completion ratio, creator affinity, and preserves max ratio', () => {
  const now = 1_700_000_000_000;
  let state = recordReelInteraction(EMPTY_REEL_ALGO_STATE, {
    reelId: 'r1',
    authorId: 'creatorA',
    completionRatio: 0.85,
    liked: true,
    now,
  });

  assert.equal(state.watched.r1.completionRatio, 0.85);
  assert.equal(state.watched.r1.liked, true);
  assert.equal(state.creatorAffinity.creatorA, 5); // +2 watch >=0.7, +3 liked

  // Re-watching with lower ratio should not reduce stored max or double-count like/watch bonus
  state = recordReelInteraction(state, {
    reelId: 'r1',
    authorId: 'creatorA',
    completionRatio: 0.3,
    liked: true,
    saved: true,
    now: now + 1000,
  });

  assert.equal(state.watched.r1.completionRatio, 0.85);
  assert.equal(state.watched.r1.saved, true);
  assert.equal(state.creatorAffinity.creatorA, 9); // +4 saved
});

test('scoreReelForUser favors fresh, high-affinity unwatched reels over watched reels', () => {
  const now = 1_700_000_000_000;
  const state = recordReelInteraction(EMPTY_REEL_ALGO_STATE, {
    reelId: 'old_watched',
    authorId: 'c1',
    completionRatio: 0.9,
    now: now - 10 * 60_000,
  });

  const watched = {
    id: 'old_watched',
    authorId: 'c1',
    createdAt: now - 3600_000,
    likesCount: 20,
  };
  const fresh = {
    id: 'fresh_unwatched',
    authorId: 'c1',
    createdAt: now - 1800_000,
    likesCount: 10,
  };
  const hidden = {
    id: 'hidden_reel',
    status: 'hidden',
    createdAt: now,
  };

  assert.ok(scoreReelForUser(fresh, state, now) > scoreReelForUser(watched, state, now));
  assert.equal(scoreReelForUser(hidden, state, now), -999999);
});

test('buildSmartReelQueue prioritizes real reels, weaves PhotoLab clips sparingly, and detects allCaughtUp', () => {
  const now = 1_700_000_000_000;
  const realReels: MinimalReelItem[] = [
    { id: 'r1', authorId: 'u1', createdAt: now - 1000, likesCount: 5 },
    { id: 'r2', authorId: 'u2', createdAt: now - 2000, likesCount: 3 },
    { id: 'r3', authorId: 'u3', createdAt: now - 3000, likesCount: 2 },
  ];
  const photoLabClips: MinimalReelItem[] = [
    { id: 'pl_1', isPhotoLabClip: true, createdAt: now - 500 },
    { id: 'pl_2', isPhotoLabClip: true, createdAt: now - 600 },
  ];

  const firstRun = buildSmartReelQueue({
    realReels,
    photoLabClips,
    state: EMPTY_REEL_ALGO_STATE,
    now,
  });

  assert.equal(firstRun.allCaughtUp, false);
  assert.equal(firstRun.unwatchedRealCount, 3);
  assert.equal(firstRun.queue[0].id, 'r1');
  assert.ok(firstRun.queue.some((x) => x.id === 'pl_1'));
  // PhotoLab clip should not appear before the first 2 real reels
  assert.equal(firstRun.queue[1].id, 'r2');
  assert.equal(firstRun.queue[2].id, 'pl_1');

  // Mark everything watched >= 0.7 -> allCaughtUp should flip to true
  let doneState = EMPTY_REEL_ALGO_STATE;
  for (const item of [...realReels, ...photoLabClips]) {
    doneState = recordReelInteraction(doneState, {
      reelId: item.id,
      completionRatio: 0.95,
      now,
    });
  }

  const finished = buildSmartReelQueue({
    realReels,
    photoLabClips,
    state: doneState,
    now: now + 5000,
  });

  assert.equal(finished.allCaughtUp, true);
  assert.equal(finished.unwatchedRealCount, 0);
});

test('scoreReelForUserBreakdown applies live admin weights, boostList, and downrankList', () => {
  const now = 1_700_000_000_000;
  const reelA: MinimalReelItem = {
    id: 'post_boosted',
    authorId: 'creator_1',
    createdAt: now - 3600_000 * 5,
    likesCount: 5,
    commentsCount: 2,
    sharesCount: 1,
  };
  const reelB: MinimalReelItem = {
    id: 'post_downranked',
    authorId: 'creator_2',
    createdAt: now - 3600_000 * 1,
    likesCount: 10,
    commentsCount: 4,
    sharesCount: 2,
  };

  const breakdownBoost = scoreReelForUserBreakdown(reelA, EMPTY_REEL_ALGO_STATE, now, {
    recencyWeight: 30,
    boostList: ['post_boosted'],
    downrankList: ['post_downranked'],
  });
  const breakdownDown = scoreReelForUserBreakdown(reelB, EMPTY_REEL_ALGO_STATE, now, {
    recencyWeight: 30,
    boostList: ['post_boosted'],
    downrankList: ['post_downranked'],
  });

  assert.equal(breakdownBoost.boost, 45);
  assert.equal(breakdownBoost.penalty, 0);
  assert.equal(breakdownDown.penalty, 55);
  assert.ok(breakdownBoost.total > breakdownDown.total);
  assert.equal(
    breakdownBoost.total,
    breakdownBoost.recency +
      breakdownBoost.engagement +
      breakdownBoost.affinity +
      breakdownBoost.boost -
      breakdownBoost.penalty
  );
});

