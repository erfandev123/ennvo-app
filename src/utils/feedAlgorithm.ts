/**
 * Pure Feed Post Ranking & Scoring Breakdown Engine
 * Synchronizes directly with Admin Console Algorithm & Ranking Center weights.
 */

export interface FeedRankingItem {
  id: string;
  authorId?: string;
  createdAt?: any;
  likesCount?: number;
  commentsCount?: number;
  repostsCount?: number;
  sharesCount?: number;
  viewsCount?: number;
  isPromoted?: boolean;
  promoted?: boolean;
  isPinned?: boolean;
  status?: string;
}

export interface FeedRankingWeights {
  recencyWeight?: number;
  likesWeight?: number;
  commentsWeight?: number;
  sharesWeight?: number;
  affinityWeight?: number;
  boostList?: string[];
  downrankList?: string[];
}

export interface FeedScoreBreakdown {
  total: number;
  recency: number;
  engagement: number;
  affinity: number;
  boost: number;
  penalty: number;
}

function toMs(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

export function scoreFeedPostBreakdown(
  post: FeedRankingItem,
  weights?: FeedRankingWeights,
  followingIds: Set<string> | string[] = [],
  now = Date.now()
): FeedScoreBreakdown {
  if (post.status === 'hidden' || post.status === 'removed' || post.status === 'deleted') {
    return { total: -999999, recency: 0, engagement: 0, affinity: 0, boost: 0, penalty: 999999 };
  }

  const wRecency = weights?.recencyWeight ?? 40;
  const wLikes = weights?.likesWeight ?? 1.4;
  const wComments = weights?.commentsWeight ?? 2.2;
  const wShares = weights?.sharesWeight ?? 3.0;
  const wAffinity = weights?.affinityWeight ?? 1.5;

  const createdMs = toMs(post.createdAt);
  const ageHours = createdMs > 0 ? Math.max(0, (now - createdMs) / 3_600_000) : 72;
  const recency = wRecency / (1 + ageHours / 18);

  const likes = Number(post.likesCount || 0);
  const comments = Number(post.commentsCount || 0);
  const shares = Number(post.sharesCount || post.repostsCount || 0);
  const engagement = Math.min(48, (likes * wLikes + comments * wComments + shares * wShares) * 0.6);

  const followSet = followingIds instanceof Set ? followingIds : new Set(followingIds);
  const isFollowingAuthor = Boolean(post.authorId && followSet.has(post.authorId));
  const affinity = isFollowingAuthor ? Math.min(28, 10 * wAffinity) : 0;

  const boostSet = new Set(weights?.boostList || []);
  const downrankSet = new Set(weights?.downrankList || []);
  const isBoosted = boostSet.has(post.id) || (post.authorId ? boostSet.has(post.authorId) : false);
  const isDownranked = downrankSet.has(post.id) || (post.authorId ? downrankSet.has(post.authorId) : false);

  const boost =
    (post.isPromoted || post.promoted ? 60 : 0) +
    (post.isPinned ? 25 : 0) +
    (isBoosted ? 45 : 0);

  const penalty = isDownranked ? 55 : 0;

  return {
    total: recency + engagement + affinity + boost - penalty,
    recency,
    engagement,
    affinity,
    boost,
    penalty,
  };
}

export function rankFeedPosts<T extends FeedRankingItem>(
  posts: T[],
  weights?: FeedRankingWeights,
  followingIds: Set<string> | string[] = [],
  now = Date.now()
): T[] {
  const followSet = followingIds instanceof Set ? followingIds : new Set(followingIds);
  return posts
    .filter((p) => p.status !== 'hidden' && p.status !== 'removed' && p.status !== 'deleted')
    .map((post) => ({
      post,
      score: scoreFeedPostBreakdown(post, weights, followSet, now).total,
      ts: toMs(post.createdAt),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.ts - a.ts;
    })
    .map((entry) => entry.post);
}
