/**
 * Client side of the Ennvo push gateway.
 *
 * The old code called `/api/native/send-push` on a server that does not exist
 * on the deployment (and resolves to https://localhost inside the APK), so a
 * message sent from the web or from the app never woke the other phone.
 *
 * This always talks to the real deployed gateway (Vercel serverless function)
 * and authenticates with the signed-in user's Firebase ID token.
 */
import { auth } from '../firebase';

const DEFAULT_GATEWAY = 'https://ennvo.vercel.app';
const gatewayBase = (): string => {
  const configured = (import.meta as any)?.env?.VITE_PUSH_API as string | undefined;
  if (configured) return configured.replace(/\/+$/, '');
  // The Android shell serves the app from https://localhost, so a relative URL
  // would never reach the server. Always use the public deployment.
  if (typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    return DEFAULT_GATEWAY;
  }
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    return window.location.origin.includes('vercel.app') ? window.location.origin : DEFAULT_GATEWAY;
  }
  return DEFAULT_GATEWAY;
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
  /** In-app path for an activity notification (post / reel / profile). */
  url?: string;
};

/** Fire and forget: push must never slow down sending a message or a call. */
export const notifyUser = (payload: PushPayload): void => {
  (async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      const res = await fetch(`${gatewayBase()}/api/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
        keepalive: true,
      });

      if (!res.ok) {
        console.warn('[push] the gateway answered', res.status);
        return;
      }

      const data = await res.json().catch(() => null);
      if (data && data.sent === 0 && data.reason === 'no device tokens') {
        // The other phone has no device token yet (fresh install, first launch
        // after an update, or a token that is still being written). Retry a few
        // times with backoff instead of dropping the message notification.
        // A muted chat / disabled mode is never retried.
        console.warn('[push] no device took the push, scheduling retries');
        [4000, 12000, 30000].forEach((delay) => {
          setTimeout(() => {
            fetch(`${gatewayBase()}/api/push`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify(payload),
              keepalive: true,
            }).catch(() => {});
          }, delay);
        });
      } else if (!res.ok && res.status >= 500) {
        // A transient server error is worth one retry as well.
        setTimeout(() => {
          fetch(`${gatewayBase()}/api/push`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(payload),
            keepalive: true,
          }).catch(() => {});
        }, 3000);
      }
    } catch (err) {
      console.warn('[push] gateway notice:', err);
    }
  })();
};
