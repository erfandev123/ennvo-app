/**
 * Client side of the Ennvo push gateway.
 * Uses VITE_PUSH_API if provided, otherwise falls back to same-origin `/api/push`
 * so Web Ennvo hosted on Vercel works automatically with zero extra server setup.
 */
import { auth } from '../firebase';

const getPushEndpoint = (): string => {
  const configured = (import.meta as any)?.env?.VITE_PUSH_API as string | undefined;
  if (configured && configured.trim().length > 0) {
    const clean = configured.trim().replace(/\/+$/, '');
    return clean.endsWith('/api/push') ? clean : `${clean}/api/push`;
  }
  return '/api/push';
};

export type PushPayload = {
  targetUserId: string;
  recipientUid?: string;
  type: 'message' | 'call' | 'activity' | 'song';
  title?: string;
  body?: string;
  messageType?: string;
  avatar?: string;
  convId?: string;
  name?: string;
  callType?: string;
  callId?: string;
  postId?: string;
  songId?: string;
  commentId?: string;
  parentId?: string;
  activityType?: string;
  targetType?: string;
  postMedia?: string;
  url?: string;
};

export const notifyUser = (payload: PushPayload): void => {
  const endpoint = getPushEndpoint();
  const recipientUid = (payload.recipientUid || payload.targetUserId || '').trim();
  if (!recipientUid) return;

  (async () => {
    try {
      const user = auth.currentUser;
      if (!user || user.uid === recipientUid) return;
      const token = await user.getIdToken();
      await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...payload,
          recipientUid,
        }),
        keepalive: true,
      });
    } catch {
      // Non-critical background push
    }
  })();
};
