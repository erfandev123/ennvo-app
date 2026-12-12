export interface StoryLike {
  id?: string;
  authorId?: string;
  authorUID?: string;
  userId?: string;
  createdAt?: any;
  expiresAt?: any;
}

const ONE_DAY_SECONDS = 24 * 60 * 60;

/**
 * Normalizes Firestore Timestamps, plain `{ seconds }`, ISO strings,
 * Date instances, or epoch numbers into Unix seconds.
 */
export function getEpochSeconds(ts: any): number | null {
  if (ts === null || ts === undefined) return null;
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts);
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000);
  }
  if (ts instanceof Date) {
    return Math.floor(ts.getTime() / 1000);
  }
  if (typeof ts.toMillis === 'function') {
    return Math.floor(ts.toMillis() / 1000);
  }
  if (typeof ts.seconds === 'number') {
    return Math.floor(ts.seconds);
  }
  return null;
}

/**
 * Returns true if a story has not expired yet at `nowSeconds`.
 */
export function isStoryActive(
  story: StoryLike | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!story) return false;
  const expSec = getEpochSeconds(story.expiresAt);
  if (expSec !== null) {
    return expSec >= nowSeconds;
  }
  const createdSec = getEpochSeconds(story.createdAt);
  if (createdSec !== null) {
    return createdSec + ONE_DAY_SECONDS >= nowSeconds;
  }
  return true;
}

/**
 * Filters active (non-expired) stories belonging to a specific user,
 * sorted newest-first.
 */
export function filterActiveUserStories<T extends StoryLike>(
  stories: T[],
  userId: string | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): T[] {
  if (!userId || !Array.isArray(stories)) return [];
  return stories
    .filter((s) => {
      const ownerId = s?.authorId || s?.authorUID || s?.userId;
      return ownerId === userId && isStoryActive(s, nowSeconds);
    })
    .sort((a, b) => {
      const aSec = getEpochSeconds(a.createdAt) ?? 0;
      const bSec = getEpochSeconds(b.createdAt) ?? 0;
      return bSec - aSec;
    });
}
