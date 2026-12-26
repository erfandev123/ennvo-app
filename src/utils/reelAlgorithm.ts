/**
 * Pure Reel Feed Ranking, Watch-History Tracking & PhotoLab Interleaving Algorithm
 */

export interface ReelWatchRecord {
  id: string;
  watchedAt: number;
  completionRatio: number; // 0..1
  liked?: boolean;
  saved?: boolean;
  authorId?: string;
}

export interface ReelAlgorithmState {
  watched: Record<string, ReelWatchRecord>;
  creatorAffinity: Record<string, number>;
}

export interface MinimalReelItem {
  id: string;
  authorId?: string;
  createdAt?: any;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  viewsCount?: number;
  isPromoted?: boolean;
  isPinned?: boolean;
  isPhotoLabClip?: boolean;
  status?: string;
}

export const EMPTY_REEL_ALGO_STATE: ReelAlgorithmState = {
  watched: {},
  creatorAffinity: {},
};

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const p = Date.parse(ts);
    return Number.isNaN(p) ? 0 : p;
  }
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

export function recordReelInteraction(
  state: ReelAlgorithmState,
  event: {
    reelId: string;
    authorId?: string;
    completionRatio?: number;
    liked?: boolean;
    saved?: boolean;
    now?: number;
  }
): ReelAlgorithmState {
  const now = event.now ?? Date.now();
  const prev = state.watched[event.reelId];
  const nextRatio = Math.max(prev?.completionRatio ?? 0, Math.min(1, event.completionRatio ?? 0));
  const nextWatched: Record<string, ReelWatchRecord> = {
    ...state.watched,
    [event.reelId]: {
      id: event.reelId,
      watchedAt: now,
      completionRatio: nextRatio,
      liked: event.liked ?? prev?.liked,
      saved: event.saved ?? prev?.saved,
      authorId: event.authorId || prev?.authorId,
    },
  };

  // Prune to latest 250 records so storage stays tiny and fast
  const keys = Object.keys(nextWatched);
  if (keys.length > 250) {
    keys
      .sort((a, b) => nextWatched[b].watchedAt - nextWatched[a].watchedAt)
      .slice(250)
      .forEach((k) => delete nextWatched[k]);
  }

  const nextAffinity = { ...state.creatorAffinity };
  if (event.authorId) {
    let delta = 0;
    if (nextRatio >= 0.7 && (prev?.completionRatio ?? 0) < 0.7) delta += 2;
    if (event.liked && !prev?.liked) delta += 3;
    if (event.saved && !prev?.saved) delta += 4;
    if (delta > 0) {
      nextAffinity[event.authorId] = Math.min(50, (nextAffinity[event.authorId] || 0) + delta);
    }
  }

  return { watched: nextWatched, creatorAffinity: nextAffinity };
}

export interface ReelRankingWeights {
  recencyWeight?: number;
  likesWeight?: number;
  commentsWeight?: number;
  sharesWeight?: number;
  affinityWeight?: number;
  watchedPenalty?: number;
  photoLabMixSmallPool?: number;
  photoLabMixLargePool?: number;
  maxPhotoLabClips?: number;
  boostList?: string[];
  downrankList?: string[];
}

export function scoreReelForUserBreakdown(
  reel: MinimalReelItem,
  state: ReelAlgorithmState,
  now = Date.now(),
  weights?: ReelRankingWeights
): {
  total: number;
  recency: number;
  engagement: number;
  affinity: number;
  boost: number;
  penalty: number;
} {
  if (reel.status === 'hidden') {
    return { total: -999999, recency: 0, engagement: 0, affinity: 0, boost: 0, penalty: 999999 };
  }

  const wRecency = weights?.recencyWeight ?? 40;
  const wLikes = weights?.likesWeight ?? 1.4;
  const wComments = weights?.commentsWeight ?? 2.2;
  const wShares = weights?.sharesWeight ?? 3.0;
  const wAffinity = weights?.affinityWeight ?? 1.5;
  const wWatchedPenalty = weights?.watchedPenalty ?? 120;

  const watch = state.watched[reel.id];
  const createdMs = toMillis(reel.createdAt);
  const ageHours = createdMs > 0 ? Math.max(0, (now - createdMs) / 3_600_000) : 72;

  const recency = wRecency / (1 + ageHours / 18);

  const engagement = Math.min(
    45,
    (Number(reel.likesCount || 0) * wLikes +
      Number(reel.commentsCount || 0) * wComments +
      Number(reel.sharesCount || 0) * wShares) *
      0.6
  );

  const affinity = reel.authorId ? Math.min(25, (state.creatorAffinity[reel.authorId] || 0) * wAffinity) : 0;

  const boostSet = new Set(weights?.boostList || []);
  const downrankSet = new Set(weights?.downrankList || []);
  const isManualBoost = boostSet.has(reel.id) || (reel.authorId ? boostSet.has(reel.authorId) : false);
  const isManualDownrank = downrankSet.has(reel.id) || (reel.authorId ? downrankSet.has(reel.authorId) : false);

  const boost = (reel.isPromoted ? 60 : 0) + (reel.isPinned ? 25 : 0) + (isManualBoost ? 45 : 0);

  let penalty = isManualDownrank ? 55 : 0;
  if (watch) {
    const minsSinceWatch = (now - watch.watchedAt) / 60_000;
    if (watch.completionRatio >= 0.55) {
      penalty += minsSinceWatch < 120 ? wWatchedPenalty : Math.round(wWatchedPenalty * 0.54);
    } else if (watch.completionRatio >= 0.2) {
      penalty += Math.round(wWatchedPenalty * 0.375);
    }
  }

  return {
    total: recency + engagement + affinity + boost - penalty,
    recency,
    engagement,
    affinity,
    boost,
    penalty,
  };
}

export function scoreReelForUser(
  reel: MinimalReelItem,
  state: ReelAlgorithmState,
  now = Date.now(),
  weights?: ReelRankingWeights
): number {
  return scoreReelForUserBreakdown(reel, state, now, weights).total;
}

/**
 * Ranks real user reels first, weaves in curated PhotoLab vertical video clips sparingly
 * (more when real reels are scarce), and returns whether the user has finished all unwatched reels.
 */
export function buildSmartReelQueue<T extends MinimalReelItem>(params: {
  realReels: T[];
  photoLabClips: T[];
  state: ReelAlgorithmState;
  now?: number;
  maxPhotoLabClips?: number;
  weights?: ReelRankingWeights;
}): {
  queue: T[];
  unwatchedRealCount: number;
  allCaughtUp: boolean;
} {
  const { realReels, photoLabClips, state, now = Date.now(), weights } = params;
  const maxPhotoLabClips = weights?.maxPhotoLabClips ?? params.maxPhotoLabClips ?? 8;

  const visibleReal = realReels.filter((r) => r.status !== 'hidden');
  const unwatchedReal = visibleReal.filter((r) => {
    const w = state.watched[r.id];
    return !w || w.completionRatio < 0.7;
  });

  const sortedReal = [...visibleReal].sort((a, b) => {
    const sa = scoreReelForUser(a, state, now, weights);
    const sb = scoreReelForUser(b, state, now, weights);
    if (sb !== sa) return sb - sa;
    return toMillis(b.createdAt) - toMillis(a.createdAt);
  });

  const unseenClips = photoLabClips
    .filter((c) => {
      const w = state.watched[c.id];
      return !w || w.completionRatio < 0.7;
    })
    .slice(0, Math.max(0, maxPhotoLabClips));

  const realCount = sortedReal.length;
  const result: T[] = [];
  let clipIdx = 0;

  if (realCount === 0) {
    result.push(...unseenClips);
  } else {
    const smallInterval = Math.max(1, weights?.photoLabMixSmallPool ?? 2);
    const largeInterval = Math.max(1, weights?.photoLabMixLargePool ?? 4);
    const interval = realCount < 8 ? smallInterval : largeInterval;
    for (let i = 0; i < sortedReal.length; i++) {
      result.push(sortedReal[i]);
      const shouldInsertClip = (i + 1) % interval === 0 && clipIdx < unseenClips.length;
      if (shouldInsertClip) {
        result.push(unseenClips[clipIdx++]);
      }
    }
    const tailLimit = realCount < 5 ? Math.min(unseenClips.length, clipIdx + 4) : clipIdx;
    while (clipIdx < tailLimit) {
      result.push(unseenClips[clipIdx++]);
    }
  }

  const allCaughtUp = unwatchedReal.length === 0 && unseenClips.length === 0 && (realCount > 0 || photoLabClips.length > 0);
  return {
    queue: result,
    unwatchedRealCount: unwatchedReal.length,
    allCaughtUp,
  };
}
