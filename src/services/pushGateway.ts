/**
 * Client side of the Ennvo push gateway (no-op unless VITE_PUSH_API is configured).
 */
import { auth } from '../firebase';

const getPushEndpoint = (): string | null => {
  const configured = (import.meta as any)?.env?.VITE_PUSH_API as string | undefined;
  if (configured && configured.trim().length > 0) {
    return `${configured.replace(/\/+$/, '')}/api/push`;
  }
  return null;
};

export type PushPayload = {
  targetUserId: string;
  type: 'message' | 'call' | 'activity';
  title?: string;
  body?: string;
  messageType?: string;
  avatar?: string;
  convId?: string;
  name?: string;
  callType?: string;
  callId?: string;
  url?: string;
};

export const notifyUser = (payload: PushPayload): void => {
  const endpoint = getPushEndpoint();
  if (!endpoint) return;

  (async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
        keepalive: true,
      });
    } catch {
      // Non-critical background push
    }
  })();
};
