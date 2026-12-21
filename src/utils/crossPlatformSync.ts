export type CallStatusNormalized =
  | 'ringing'
  | 'accepted'
  | 'rejected'
  | 'ended'
  | 'missed';

export function buildCanonicalDmId(uidA: string, uidB: string): string {
  const sorted = [uidA.trim(), uidB.trim()].filter(Boolean).sort();
  return `dm_${sorted.join('_')}`;
}

export function getCandidateDirectConversationIds(uidA: string, uidB: string): string[] {
  const sorted = [uidA.trim(), uidB.trim()].filter(Boolean).sort();
  if (sorted.length < 2) return [];
  return [`dm_${sorted[0]}_${sorted[1]}`, `direct_${sorted[0]}_${sorted[1]}`];
}

export function inferPeerIdFromConversationId(convId: string, myUid: string): string | null {
  if (!convId || !myUid) return null;
  if (convId.startsWith('dm_') || convId.startsWith('direct_')) {
    const stripped = convId.replace(/^(dm_|direct_)/, '');
    if (stripped.startsWith(`${myUid}_`)) {
      return stripped.slice(myUid.length + 1) || null;
    }
    if (stripped.endsWith(`_${myUid}`)) {
      return stripped.slice(0, stripped.length - myUid.length - 1) || null;
    }
    const parts = stripped.split('_').filter(Boolean);
    const other = parts.find((p) => p !== myUid);
    return other || null;
  }
  return null;
}

export function isStoryOwner(
  story: { authorId?: string; authorUID?: string; userId?: string } | null | undefined,
  currentUid: string | null | undefined
): boolean {
  if (!story || !currentUid) return false;
  return (
    story.authorId === currentUid ||
    story.authorUID === currentUid ||
    story.userId === currentUid
  );
}

export function normalizeCallStatus(rawStatus: string | undefined | null): CallStatusNormalized {
  switch ((rawStatus || '').toLowerCase()) {
    case 'accepted':
    case 'connected':
    case 'active':
      return 'accepted';
    case 'rejected':
    case 'declined':
      return 'rejected';
    case 'missed':
      return 'missed';
    case 'ended':
      return 'ended';
    case 'ringing':
    default:
      return 'ringing';
  }
}

export function extractCallReceiverId(callData: {
  receiverId?: string;
  recipientId?: string;
} | null | undefined): string {
  if (!callData) return '';
  return (callData.receiverId || callData.recipientId || '').trim();
}

export function extractCallType(callData: {
  type?: string;
  isVideo?: boolean;
} | null | undefined): 'audio' | 'video' {
  if (!callData) return 'audio';
  if (callData.type === 'video' || callData.isVideo === true) return 'video';
  return 'audio';
}

export function buildCrossPlatformCallFields(input: {
  callerId: string;
  receiverId: string;
  type: 'audio' | 'video';
  status?: CallStatusNormalized;
}): Record<string, unknown> {
  const status = input.status || 'ringing';
  return {
    callerId: input.callerId,
    receiverId: input.receiverId,
    recipientId: input.receiverId,
    type: input.type,
    isVideo: input.type === 'video',
    status,
  };
}
