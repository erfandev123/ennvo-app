export interface ThreadCommentLike {
  id?: string;
  parentId?: string | null;
  createdAt?: any;
}

function getCommentMs(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

export interface OrganizedThreads<T extends ThreadCommentLike> {
  parentComments: T[];
  repliesByParent: Record<string, T[]>;
}

/**
 * Organizes flat comments into parent threads and chronologically sorted replies,
 * bringing any highlighted comment (or its parent thread) to the top without
 * mutating the input array.
 */
export function organizeCommentThreads<T extends ThreadCommentLike>(
  comments: T[],
  highlightedCommentId?: string | null
): OrganizedThreads<T> {
  const parents: T[] = [];
  const repliesByParent: Record<string, T[]> = {};

  for (const c of comments) {
    if (!c.parentId) {
      parents.push(c);
    } else {
      if (!repliesByParent[c.parentId]) repliesByParent[c.parentId] = [];
      repliesByParent[c.parentId].push(c);
    }
  }

  let targetParentId: string | undefined;
  if (highlightedCommentId) {
    const target = comments.find((c) => c.id === highlightedCommentId);
    targetParentId = target?.parentId || target?.id;
  }

  const parentComments = targetParentId
    ? [...parents].sort((a, b) => {
        if (a.id === targetParentId) return -1;
        if (b.id === targetParentId) return 1;
        return 0;
      })
    : parents;

  for (const parentId of Object.keys(repliesByParent)) {
    repliesByParent[parentId] = [...repliesByParent[parentId]].sort((a, b) => {
      if (highlightedCommentId && a.id === highlightedCommentId) return -1;
      if (highlightedCommentId && b.id === highlightedCommentId) return 1;
      return getCommentMs(a.createdAt) - getCommentMs(b.createdAt);
    });
  }

  return { parentComments, repliesByParent };
}

export function canSubmitComment(input: {
  text: string;
  selectedImage?: string | null;
  selectedSticker?: string | null;
  recordedAudioUrl?: string | null;
}): boolean {
  return Boolean(
    input.text.trim() ||
      input.selectedImage ||
      input.selectedSticker ||
      input.recordedAudioUrl
  );
}
