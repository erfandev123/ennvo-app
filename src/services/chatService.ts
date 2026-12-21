import { 
  collection, 
  addDoc, 
  setDoc, 
  doc, 
  getDoc,
  getDocFromCache,
  deleteDoc,
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp, 
  updateDoc, 
  increment,
  getDocs,
  writeBatch,
  limit,
  startAfter,
  Timestamp
} from 'firebase/firestore';
import { notifyUser } from './pushGateway';
import { db, auth } from '../firebase';
import { Conversation, Message } from '../types';
import { persist } from '../utils/persist';

/**
 * The newest copy of every conversation the user is part of.
 *
 * The conversation list already streams this data, so keeping it in memory
 * means an outgoing message never has to read the conversation document
 * again - that read was the reason a message could take seconds to appear on
 * the other phone.
 */
const conversationCache = new Map<string, any>();
const messageMemoryCache = new Map<string, Message[]>();
const conversationListMemoryCache = new Map<string, Conversation[]>();

/** Idempotent message id used as the Firestore document id. */
export const createClientMessageId = (uid: string) =>
  `msg_${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/**
 * One short label for a message, shared by the conversation list, the in-app
 * toast and the push notification so all three always say the same thing.
 */
export const messagePreview = (
  type: string,
  content: string,
  itemCount = 0,
  fileName?: string
): string => {
  if (itemCount > 1) return `Sent ${itemCount} photos/videos`;
  switch (type) {
    case 'text':
      return content || 'New message';
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'voice':
    case 'audio':
      return 'Voice message';
    case 'sticker':
      return 'Sticker';
    case 'document':
      return fileName || 'Document';
    case 'album':
      return 'Album';
    case 'reel':
      return 'Shared a reel';
    case 'post':
      return 'Shared a post';
    default:
      return content || 'New message';
  }
};

/**
 * A message must survive a flaky mobile connection. The write is idempotent
 * (the client message id is the document id), so retrying is always safe.
 */
const withRetry = async <T>(run: () => Promise<T>, attempts = 3): Promise<T> => {
  let lastError: any;
  for (let i = 0; i < attempts; i++) {
    try {
      return await run();
    } catch (err: any) {
      lastError = err;
      const code = String(err?.code || '');
      // A permission or validation error will never succeed on a retry.
      if (code.includes('permission-denied') || code.includes('invalid-argument')) break;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500 * Math.pow(2, i)));
      }
    }
  }
  throw lastError;
};

/**
 * Compress base64 image strings to ensure they stay well under Firestore's 1,048,487 byte document limit.
 */
export const compressChatImageBase64 = async (dataUrl: string, maxDim = 900, quality = 0.7): Promise<string> => {
  if (!dataUrl || typeof dataUrl !== 'string') return dataUrl;
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  if (dataUrl.length < 120000) return dataUrl; // Already tiny (< 120 KB)

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch (e) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

export const createGroupConversation = async (creatorId: string, participantIds: string[], groupName: string, groupAvatar?: string) => {
  try {
    const allIds = [creatorId, ...participantIds];
    const unreadCount: { [uid: string]: number } = {};
    const participantNames: { [uid: string]: string } = {};
    const participantAvatars: { [uid: string]: string } = {};

    // For groups, we should really fetch user names from db. Let's do it right.
    const { getDoc } = await import('firebase/firestore');
    
    await Promise.all(allIds.map(async (id) => {
      unreadCount[id] = 0;
      try {
        const userDoc = await getDoc(doc(db, 'users', id));
        if (userDoc.exists()) {
          const name = userDoc.data().name || userDoc.data().username || 'User';
          participantNames[id] = name;
          participantAvatars[id] = userDoc.data().avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=random`;
        }
      } catch (e) {}
    }));

    const docRef = await addDoc(collection(db, 'conversations'), {
      participantIds: allIds,
      participantNames,
      participantAvatars,
      groupName, // Store properly
      groupAvatar: groupAvatar || null,
      isGroup: true,
      lastMessage: 'Group created',
      unreadCount,
      updatedAt: serverTimestamp(),
    });

    return docRef.id;
  } catch (error: any) {
    throw new Error(error.message);
  }
}

export const createConversation = async (
  participantIds: string[], 
  participants: { [uid: string]: { name: string, avatar: string } },
  options?: { isRequest?: boolean; requestTo?: string; requestFrom?: string }
) => {
  try {
    // Check if conversation already exists using current user ID for Firestore rule compliance
    const currentUid = auth.currentUser?.uid || participantIds[0];

    // Everything below used to run one after another: up to six network round
    // trips before the chat screen could open, which is why "Message" felt dead
    // on mobile data. The conversation lookup and all privacy reads now start at
    // the same time, so the whole thing finishes in one round trip.
    const otherId = participantIds.length === 2
      ? participantIds.find((id) => id !== currentUid)
      : undefined;

    const conversationsQuery = getDocs(
      query(collection(db, 'conversations'), where('participantIds', 'array-contains', currentUid))
    ).catch(() => null);

    const privacyCheck = (async () => {
      if (!otherId) return;
      const [theirBlockedSnap, myBlockedSnap, targetSnap] = await Promise.all([
        getDoc(doc(db, 'users', otherId, 'blockedUsers', currentUid)).catch(() => null),
        getDoc(doc(db, 'users', currentUid, 'blockedUsers', otherId)).catch(() => null),
        getDoc(doc(db, 'users', otherId)).catch(() => null),
      ]);
      if (theirBlockedSnap?.exists?.()) throw new Error('You cannot send messages to this account.');
      if (myBlockedSnap?.exists?.()) throw new Error('You have blocked this user. Unblock them first to send a message.');
      const tData = targetSnap?.exists?.() ? targetSnap.data() : null;
      if (!tData) return;
      if (tData.whoCanMessage === 'no_one') throw new Error("This user doesn't allow direct messages.");
      if (tData.whoCanMessage === 'friends') {
        const [myFollow, theirFollow] = await Promise.all([
          getDoc(doc(db, 'users', currentUid, 'following', otherId)).catch(() => null),
          getDoc(doc(db, 'users', otherId, 'following', currentUid)).catch(() => null),
        ]);
        if (!myFollow?.exists?.() || !theirFollow?.exists?.()) {
          throw new Error('Only friends can send direct messages to this user.');
        }
      }
    })().catch((privErr: any) => {
      if (privErr?.message?.includes('cannot') || privErr?.message?.includes('blocked') || privErr?.message?.includes('messages') || privErr?.message?.includes('friends')) {
        throw privErr;
      }
    });

    await privacyCheck;
    const querySnapshot = await conversationsQuery;
    const existing = querySnapshot
      ? querySnapshot.docs
          .filter((docSnap) => {
            const data = docSnap.data();
            return (data.participantIds?.length === participantIds.length) &&
                   participantIds.every(id => data.participantIds?.includes(id));
          })
          .sort((a, b) => {
            const aData = a.data();
            const bData = b.data();
            const aHas = aData.lastMessage ? 1 : 0;
            const bHas = bData.lastMessage ? 1 : 0;
            if (aHas !== bHas) return bHas - aHas;
            return getConversationTime(bData) - getConversationTime(aData);
          })[0]
      : null;

    if (existing) {
      const convRef = doc(db, 'conversations', existing.id);
      const participantNames: { [uid: string]: string } = {};
      const participantAvatars: { [uid: string]: string } = {};
      Object.entries(participants).forEach(([uid, data]) => {
        participantNames[uid] = data.name;
        participantAvatars[uid] = data.avatar;
      });
      await updateDoc(convRef, { participantNames, participantAvatars }).catch(() => {});
      return existing.id;
    }

    if (participantIds.length === 2) {
      const { getCandidateDirectConversationIds } = await import('../utils/crossPlatformSync');
      const candidates = getCandidateDirectConversationIds(participantIds[0], participantIds[1]);
      for (const candidateId of candidates) {
        try {
          const snap = await getDoc(doc(db, 'conversations', candidateId));
          if (snap.exists()) {
            return candidateId;
          }
        } catch {}
      }
    }

    const unreadCount: { [uid: string]: number } = {};
    const participantNames: { [uid: string]: string } = {};
    const participantAvatars: { [uid: string]: string } = {};
    
    participantIds.forEach(id => {
      unreadCount[id] = 0;
      if (participants[id]) {
        participantNames[id] = participants[id].name;
        participantAvatars[id] = participants[id].avatar;
      }
    });

    // Check if message request should be flagged
    let isRequest = options?.isRequest || false;
    let requestTo = options?.requestTo;
    let requestFrom = options?.requestFrom || currentUid;

    if (!isRequest && participantIds.length === 2) {
      const otherId = participantIds.find(id => id !== currentUid);
      if (otherId) {
        try {
          // Check if target user is following current user
          const followerCheck = await getDoc(doc(db, 'users', otherId, 'followers', currentUid));
          if (!followerCheck.exists()) {
            isRequest = true;
            requestTo = otherId;
            requestFrom = currentUid;
          }
        } catch (e) {
          // Default to non-request if check fails
        }
      }
    }

    const convPayload: any = {
      participantIds,
      participantNames,
      participantAvatars,
      lastMessage: '',
      unreadCount,
      updatedAt: serverTimestamp(),
    };

    if (isRequest && requestTo) {
      convPayload.isRequest = true;
      convPayload.requestTo = requestTo;
      convPayload.requestFrom = requestFrom;
      convPayload.requestStatus = 'pending';
      convPayload.requestMessageCount = 0;
    }

    // Direct chats get a deterministic id derived from both participant uids.
    // Retries, double taps and flaky networks can no longer create a second
    // conversation between the same two friends.
    if (participantIds.length === 2) {
      const directId = `dm_${[...participantIds].sort().join('_')}`;
      const directRef = doc(db, 'conversations', directId);
      // Never overwrite live counters such as unreadCount / lastMessage when
      // the other device created the conversation a moment earlier.
      const {
        unreadCount: _unreadCount,
        lastMessage: _lastMessage,
        requestMessageCount: _requestMessageCount,
        ...safePayload
      } = convPayload;
      try {
        await setDoc(directRef, safePayload, { merge: true });
        return directId;
      } catch (e) {
        console.warn('Deterministic conversation create failed, falling back:', e);
      }
    }

    const docRef = await addDoc(collection(db, 'conversations'), convPayload);

    return docRef.id;
  } catch (error: any) {
    throw new Error(error.message);
  }
};

export const sendMessage = async (
  conversationId: string, 
  senderId: string, 
  type: Message['type'], 
  content: string, 
  mediaUrl?: string, 
  postId?: string, 
  replyTo?: any,
  extra?: {
    mediaUrls?: string[];
    mediaItems?: { type: 'image' | 'video'; url: string }[];
    clientMessageId?: string;
    duration?: number;
    fileName?: string;
    fileSize?: string;
    fileExt?: string;
  }
) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    let convData: any = conversationCache.get(conversationId) || null;
    try {
      // The newest conversation metadata is already in memory (the
      // conversation list streams it), so an outgoing message never waits for
      // a server round trip. Only a completely unknown conversation falls back
      // to the cached document and then to the server.
      let convSnap;
      if (!convData) {
        try {
          convSnap = await getDocFromCache(convRef);
        } catch {
          convSnap = null;
        }
        if (!convSnap || !convSnap.exists()) {
          convSnap = await getDoc(convRef).catch(() => null);
        }
        if (convSnap && convSnap.exists()) {
          convData = convSnap.data();
        }
      }
      if (convData) {

        // Check if blocked
        if (convData.participantIds?.length === 2) {
          const otherParticipantId = convData.participantIds.find((id: string) => id !== senderId);
          if (otherParticipantId) {
            // Cache-first block checks: never let two extra server reads delay
            // an outgoing message on a weak connection.
            const blockedCheck = await getDocFromCache(
              doc(db, 'users', otherParticipantId, 'blockedUsers', senderId)
            ).catch(() => null);
            if (blockedCheck?.exists()) {
              throw new Error("You cannot send messages to this account.");
            }
            const myBlockedCheck = await getDocFromCache(
              doc(db, 'users', senderId, 'blockedUsers', otherParticipantId)
            ).catch(() => null);
            if (myBlockedCheck?.exists()) {
              throw new Error("You have blocked this user. Unblock them first to send a message.");
            }
          }
        }

        // A message request has no message cap any more: the conversation
        // behaves like a normal chat while the recipient decides. They can
        // accept, decline or block from the request banner.
      }
    } catch (e: any) {
      if (e.message?.includes('blocked') || e.message?.includes('cannot send')) {
        throw e;
      }
    }

    let processedMediaUrl = mediaUrl || null;
    if (processedMediaUrl && processedMediaUrl.startsWith('data:image/')) {
      processedMediaUrl = await compressChatImageBase64(processedMediaUrl);
    }

    let processedMediaUrls = extra?.mediaUrls ? [...extra.mediaUrls] : undefined;
    if (processedMediaUrls && processedMediaUrls.length > 0) {
      processedMediaUrls = await Promise.all(
        processedMediaUrls.map(async (u) => u.startsWith('data:image/') ? await compressChatImageBase64(u) : u)
      );
    }

    let processedMediaItems = extra?.mediaItems ? [...extra.mediaItems] : undefined;
    if (processedMediaItems && processedMediaItems.length > 0) {
      processedMediaItems = await Promise.all(
        processedMediaItems.map(async (m) => ({
          ...m,
          url: m.url?.startsWith('data:image/') ? await compressChatImageBase64(m.url) : m.url
        }))
      );
    }

    const { inferPeerIdFromConversationId } = await import('../utils/crossPlatformSync');
    const inferredPeerId = !convData ? inferPeerIdFromConversationId(conversationId, senderId) : null;

    if (!convData && inferredPeerId) {
      const baseParticipants = [senderId, inferredPeerId].sort();
      try {
        await setDoc(
          convRef,
          {
            participantIds: baseParticipants,
            isGroup: false,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        convData = { participantIds: baseParticipants, isGroup: false };
        conversationCache.set(conversationId, convData);
      } catch {}
    }

    const messageData: any = {
      senderId,
      type,
      content: content || '',
      mediaUrl: processedMediaUrl,
      createdAt: serverTimestamp(),
      status: 'sent'
    };
    
    if (type === 'sticker') {
      messageData.stickerUrl = processedMediaUrl;
    }
    
    if (postId) messageData.postId = postId;
    if (replyTo) {
      messageData.replyTo = replyTo;
      if (replyTo.id) messageData.replyToId = replyTo.id;
      if (replyTo.content || replyTo.text) messageData.replyToText = replyTo.content || replyTo.text;
      if (replyTo.senderName || replyTo.sender) messageData.replyToSender = replyTo.senderName || replyTo.sender;
      if (replyTo.type) messageData.replyToType = replyTo.type;
    }
    if (typeof extra?.duration === 'number') {
      messageData.duration = extra.duration;
      messageData.audioDurationSec = extra.duration;
    }
    if (extra?.fileName) messageData.fileName = extra.fileName;
    if (extra?.fileSize) messageData.fileSize = extra.fileSize;
    if (extra?.fileExt) messageData.fileExt = extra.fileExt;
    if (processedMediaUrls && processedMediaUrls.length > 0) {
      messageData.mediaUrls = processedMediaUrls;
      messageData.albumUrls = processedMediaUrls;
    }
    if (processedMediaItems && processedMediaItems.length > 0) {
      messageData.mediaItems = processedMediaItems;
      if (!messageData.mediaUrls) {
        messageData.mediaUrls = processedMediaItems.map(m => m.url);
        messageData.albumUrls = messageData.mediaUrls;
      }
    }

    const clientMessageId =
      extra?.clientMessageId || createClientMessageId(senderId);
    messageData.clientMessageId = clientMessageId;

    const totalItemsCount = extra?.mediaUrls?.length || extra?.mediaItems?.length || 0;
    const lastMsgLabel = messagePreview(type, content, totalItemsCount, extra?.fileName);

    const writeMsgPromise = withRetry(() =>
      setDoc(
        doc(db, 'conversations', conversationId, 'messages', clientMessageId),
        messageData,
        { merge: true }
      )
    );

    // Fire conversation preview update + FCM push in parallel with the message write
    // so recipients receive alerts immediately without waiting for sequential round-trips.
    const updateAndPushPromise = (async () => {
      if (!convData) return;
      try {
        const updatePayload: any = {
          lastMessage: lastMsgLabel,
          lastMessageType: type,
          lastSenderId: senderId,
          lastMessageTime: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const otherParticipants = (convData.participantIds || []).filter(
          (id: string) => id !== senderId
        );
        otherParticipants.forEach((id: string) => {
          updatePayload[`unreadCount.${id}`] = increment(1);
        });

        if (
          convData.isRequest &&
          convData.requestStatus === 'pending' &&
          convData.requestFrom === senderId
        ) {
          updatePayload.requestMessageCount = increment(1);
        }

        const senderName = convData.participantNames?.[senderId] || 'Friend';
        const senderAvatar = convData.participantAvatars?.[senderId] || '';

        otherParticipants.forEach((otherId: string) => {
          if (convData.mutedBy?.[otherId]) return;
          notifyUser({
            targetUserId: otherId,
            recipientUid: otherId,
            type: 'message',
            title: senderName,
            body: lastMsgLabel,
            messageType: type,
            avatar: senderAvatar,
            convId: conversationId,
          });
        });

        const cachedConv = conversationCache.get(conversationId);
        if (cachedConv) {
          conversationCache.set(conversationId, {
            ...cachedConv,
            lastMessage: lastMsgLabel,
            lastSenderId: senderId,
            lastMessageTime: Date.now(),
          });
        }

        await updateDoc(convRef, updatePayload);
      } catch (updateErr) {
        console.warn("Failed updating conversation lastMessage:", updateErr);
      }
    })();

    await writeMsgPromise;
    // Keep conversation update non-blocking after message commits
    void updateAndPushPromise;
  } catch (error: any) {
    console.error("SendMessage Error:", error);
    // Tell the open chat that this bubble never reached the server, so it can
    // show "Not sent · tap to retry" instead of looking delivered forever.
    try {
      if (typeof window !== 'undefined' && extra?.clientMessageId) {
        window.dispatchEvent(
          new CustomEvent('ennvo:message-failed', {
            detail: {
              conversationId,
              clientMessageId: extra.clientMessageId,
              message: String(error?.message || error || ''),
            },
          })
        );
      }
    } catch (e) {}
    throw new Error(error.message);
  }
};

export const acceptConversationRequest = async (conversationId: string) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    await updateDoc(convRef, {
      isRequest: false,
      requestStatus: 'accepted',
      updatedAt: serverTimestamp()
    });
  } catch (err: any) {
    console.error("acceptConversationRequest error:", err);
    throw new Error(err.message);
  }
};

export const declineConversationRequest = async (conversationId: string) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    await updateDoc(convRef, {
      requestStatus: 'declined',
      updatedAt: serverTimestamp()
    });
  } catch (err: any) {
    console.error("declineConversationRequest error:", err);
    throw new Error(err.message);
  }
};

export const markMessagesDelivered = async (conversationId: string, userId: string) => {
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('senderId', '!=', userId),
      where('status', '==', 'sent')
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach(d => {
        batch.update(d.ref, { status: 'delivered' });
      });
      await batch.commit();
    }
  } catch (error: any) {
    console.error(error);
  }
};

/**
 * Messages that still have to be marked as "seen".
 *
 * Marking every incoming message straight away used to run a 25 document
 * read plus a 25 document write for every single new message, which delayed
 * the next snapshot and made the chat feel slow. The ids are collected here
 * and flushed in one small batch instead.
 */
const pendingSeen = new Map<string, Set<string>>();
let seenFlushTimer: any = null;

export const markConversationRead = async (conversationId: string, userId: string, messageIds?: string[]) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    updateDoc(convRef, {
      [`unreadCount.${userId}`]: 0
    }).catch(() => {});

    if (!messageIds || messageIds.length === 0) return;

    const ids = pendingSeen.get(conversationId) || new Set<string>();
    messageIds.forEach((id) => ids.add(id));
    pendingSeen.set(conversationId, ids);

    if (seenFlushTimer) return;
    seenFlushTimer = setTimeout(async () => {
      seenFlushTimer = null;
      const entries = Array.from(pendingSeen.entries());
      pendingSeen.clear();
      for (const [convId, ids] of entries) {
        if (!ids.size) continue;
        try {
          const batch = writeBatch(db);
          Array.from(ids).slice(0, 30).forEach((id) => {
            batch.update(doc(db, 'conversations', convId, 'messages', id), { status: 'seen' });
          });
          await batch.commit();
        } catch (e) {}
      }
    }, 700);
  } catch (error: any) {
    console.error(error);
  }
};

/**
 * Loads the messages that come before the oldest one on screen.
 *
 * The live subscription always listens to the newest messages. Older ones are
 * fetched with a cursor, so scrolling back does not re-download the whole
 * history and does not re-register the listener.
 */
export const loadOlderMessages = async (
  conversationId: string,
  before: any,
  count = 20
): Promise<Message[]> => {
  try {
    // The cursor has to be a real Timestamp, the same type the documents are
    // ordered by.
    let cursor: any = before;
    if (cursor && typeof cursor.toMillis === 'function') cursor = Timestamp.fromMillis(cursor.toMillis());
    else if (typeof cursor === 'number') cursor = Timestamp.fromMillis(cursor);
    if (!cursor || typeof cursor.toMillis !== 'function') return [];

    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      startAfter(cursor),
      limit(count)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as Message))
      .reverse();
  } catch (e) {
    console.warn('[ChatService] Older messages could not be loaded:', e);
    return [];
  }
};

/**
 * Fetches the newest messages once.
 *
 * The live stream can take a moment to connect after a cold start (the app
 * was opened from a notification). This fetch shows the history right away
 * instead of an empty chat.
 */
export const refreshMessages = async (conversationId: string, count = 30): Promise<Message[]> => {
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(count)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as Message))
      .reverse();
  } catch (e) {
    return [];
  }
};

/**
 * Deleted message ids per conversation.
 *
 * The chat cache keeps older messages so scrolling back is instant. Without a
 * tombstone a message that was deleted (by either side) came back from that
 * cache the next time the chat was opened, especially when it deleted the
 * oldest message of the live window or a message that had been paged in.
 */
// Scoped per account: two accounts on the same phone must not hide each
// other's messages in the same conversation.
const deletedKey = (conversationId: string, uid?: string) =>
  `ennvo_deleted_msgs_${uid || 'guest'}_${conversationId}`;
const deletedCache = new Map<string, Set<string>>();

const deletedFor = (conversationId: string, uid?: string): Set<string> => {
  const key = deletedKey(conversationId, uid);
  let set = deletedCache.get(key);
  if (set) return set;
  set = new Set<string>();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) parsed.forEach((id) => set!.add(String(id)));
  } catch (e) {}
  deletedCache.set(key, set);
  return set;
};

export const rememberDeletedMessages = (
  conversationId: string,
  ids: string[],
  uid?: string
): void => {
  if (!conversationId || !ids.length) return;
  const key = deletedKey(conversationId, uid);
  const set = deletedFor(conversationId, uid);
  ids.forEach((id) => id && set.add(id));
  // Keep the list bounded; only recent tombstones matter for the cache.
  const kept = Array.from(set).slice(-300);
  deletedCache.set(key, new Set(kept));
  try {
    localStorage.setItem(key, JSON.stringify(kept));
  } catch (e) {}
};

/** Ids this account has deleted (or seen deleted) in a conversation. */
export const getDeletedMessageIds = (
  conversationId: string,
  uid?: string
): string[] => Array.from(deletedFor(conversationId, uid));

/** Drops every local trace of a conversation (offline cache + tombstones). */
export const forgetConversationCache = (conversationId: string, uid?: string): void => {
  if (!conversationId) return;
  try {
    localStorage.removeItem(`ennvo_offline_msgs_${conversationId}`);
  } catch (e) {}
  const key = deletedKey(conversationId, uid);
  try {
    localStorage.removeItem(key);
  } catch (e) {}
  deletedCache.delete(key);
};

export const subscribeMessages = (
  conversationId: string,
  callback: (messages: Message[], removedIds?: string[]) => void,
  limitCount: number = 20,
  uid?: string
) => {
  const tombstones = deletedFor(conversationId, uid);
  const visible = (list: any[]) => list.filter((m) => m && m.id && !tombstones.has(m.id));

  // 1. Instant synchronous memory cache hit (zero JSON.parse cost on chat switch)
  const memMsgs = messageMemoryCache.get(conversationId);
  if (memMsgs && memMsgs.length > 0) {
    callback(visible(memMsgs));
  } else {
    // 2. Fallback to offline localStorage cache on first open
    try {
      const cached = localStorage.getItem(`ennvo_offline_msgs_${conversationId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const restored = visible(parsed).map((m: any) =>
            m && (m.pending || String(m.id || '').startsWith('temp_'))
              ? { ...m, status: 'failed' }
              : m
          );
          messageMemoryCache.set(conversationId, restored);
          callback(restored);
        }
      }
    } catch (e) {}
  }

  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(Math.max(limitCount, 30))
  );
  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data({ serverTimestamps: 'estimate' }),
    } as Message));

    const addedCount = snapshot.docChanges().filter((c) => c.type === 'added').length;
    const removedIds =
      addedCount === 0
        ? snapshot.docChanges().filter((c) => c.type === 'removed').map((c) => c.doc.id)
        : [];
    if (removedIds.length) rememberDeletedMessages(conversationId, removedIds, uid);

    const lastLegacyTime = new Map<string, number>();
    const deduped = messages.filter((m: any) => {
      if (m.clientMessageId) return true;
      const time = m.createdAt?.toMillis?.() || 0;
      if (time <= 0) return true;
      const key = `${m.senderId}|${m.type}|${m.content}|${m.mediaUrl || ''}`;
      const previous = lastLegacyTime.get(key);
      if (previous !== undefined && Math.abs(previous - time) < 4000) return false;
      lastLegacyTime.set(key, time);
      return true;
    });

    const reversed = visible(deduped).reverse();
    messageMemoryCache.set(conversationId, reversed);
    persist(`ennvo_offline_msgs_${conversationId}`, reversed.slice(-50), 1200);
    callback(reversed, removedIds);
  }, (err) => {
    console.warn("Firestore messages snapshot notice:", err);
  });
};

// Collapse empty duplicate direct chats left behind by older builds.
// Threads that actually contain messages are never hidden.
const dedupeConversations = (list: any[]) => {
  const groups = new Map<string, any[]>();
  const deduped: any[] = [];
  list.forEach((c: any) => {
    if (c.isGroup || c.participantIds?.length !== 2) {
      deduped.push(c);
      return;
    }
    const requestKey = c.isRequest && c.requestStatus === 'pending' ? '|request' : '|chat';
    const key = `${[...c.participantIds].sort().join('|')}${requestKey}`;
    const group = groups.get(key) || [];
    group.push(c);
    groups.set(key, group);
  });
  groups.forEach((group) => {
    const withMessages = group.filter((c) => c.lastMessage);
    if (withMessages.length === 0) {
      deduped.push([...group].sort((a, b) => getConversationTime(b) - getConversationTime(a))[0]);
    } else {
      deduped.push(...withMessages);
    }
  });
  return deduped;
};

const getConversationTime = (item: any) => {
  if (typeof item.updatedAt?.toMillis === 'function') return item.updatedAt.toMillis();
  if (typeof item.lastMessageTime === 'number') return item.lastMessageTime;
  if (typeof item.lastMessageTime?.toMillis === 'function') return item.lastMessageTime.toMillis();
  if (typeof item.createdAt?.toMillis === 'function') return item.createdAt.toMillis();
  if (typeof item.createdAt === 'number') return item.createdAt;
  return 0;
};

export const subscribeConversations = (userId: string, callback: (conversations: Conversation[]) => void) => {
  // 1. Instant synchronous memory cache hit
  const memConvs = conversationListMemoryCache.get(userId);
  if (memConvs && memConvs.length > 0) {
    callback(memConvs);
  } else {
    // 2. Offline localStorage fallback
    try {
      const cached = localStorage.getItem(`ennvo_offline_convs_${userId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sorted = dedupeConversations(parsed).sort((a: any, b: any) => getConversationTime(b) - getConversationTime(a));
          conversationListMemoryCache.set(userId, sorted);
          callback(sorted);
        }
      }
    } catch (e) {}
  }

  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', userId)
  );

  return onSnapshot(q, (snapshot) => {
    const conversations = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Conversation));
    const deduped = dedupeConversations(conversations);
    deduped.sort((a: any, b: any) => getConversationTime(b) - getConversationTime(a));
    deduped.forEach((c: any) => conversationCache.set(c.id, c));
    conversationListMemoryCache.set(userId, deduped);
    persist(`ennvo_offline_convs_${userId}`, deduped, 1200);
    callback(deduped);
  }, (err) => {
    console.warn("Firestore conversations snapshot notice:", err);
  });
};

export const logCallMessageInChat = async (
  caller: { uid: string; name: string; avatar: string },
  receiver: { uid: string; name: string; avatar: string },
  callType: 'audio' | 'video',
  status: 'accepted' | 'rejected' | 'ended' | 'missed',
  durationSecs: number = 0
) => {
  try {
    const convId = await createConversation(
      [caller.uid, receiver.uid],
      {
        [caller.uid]: { name: caller.name, avatar: caller.avatar },
        [receiver.uid]: { name: receiver.name, avatar: receiver.avatar }
      }
    );

    const typeLabel = callType === 'video' ? 'Video call' : 'Audio call';
    let text = '';

    const mins = Math.floor(durationSecs / 60);
    const secs = durationSecs % 60;
    let durationFormatted = '';
    if (mins > 0 && secs > 0) {
      durationFormatted = `${mins}m ${secs}s`;
    } else if (mins > 0) {
      durationFormatted = `${mins}m`;
    } else {
      durationFormatted = `${secs}s`;
    }

    if (status === 'missed') {
      text = `Missed ${typeLabel.toLowerCase()}`;
    } else if (status === 'rejected') {
      text = `Declined ${typeLabel.toLowerCase()}`;
    } else {
      text = `${typeLabel} • ${durationFormatted}`;
    }

    await sendMessage(convId, caller.uid, 'text', text);
  } catch (err) {
    console.error('Failed to log call message in chat:', err);
  }
};

export const leaveGroup = async (conversationId: string, userId: string, userName?: string) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) return;
    const data = convSnap.data();

    const currentParticipants: string[] = data.participantIds || [];
    const updatedParticipants = currentParticipants.filter(id => id !== userId);

    if (updatedParticipants.length === 0) {
      await deleteDoc(convRef);
      return;
    }

    const participantNames = { ...(data.participantNames || {}) };
    const participantAvatars = { ...(data.participantAvatars || {}) };
    const unreadCount = { ...(data.unreadCount || {}) };

    delete participantNames[userId];
    delete participantAvatars[userId];
    delete unreadCount[userId];

    await updateDoc(convRef, {
      participantIds: updatedParticipants,
      participantNames,
      participantAvatars,
      unreadCount,
      lastMessage: `${userName || 'A member'} left the group`,
      updatedAt: serverTimestamp()
    });

    // Send system message in chat
    await sendMessage(conversationId, userId, 'text', `🚪 ${userName || 'User'} left the group`);
  } catch (err: any) {
    console.error('Failed to leave group:', err);
    throw new Error(err.message);
  }
};

export const deleteConversation = async (conversationId: string) => {
  try {
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'conversations', conversationId));
  } catch (err: any) {
    console.error('Failed to delete conversation:', err);
    throw new Error(err.message);
  }
};

export const clearConversationMessages = async (conversationId: string) => {
  try {
    const messagesRef = collection(db, 'conversations', conversationId, 'messages');
    const snap = await getDocs(messagesRef);
    const docs = snap.docs;
    // Firestore allows at most 500 writes in one batch. A long chat used to
    // fail silently at the 500th message, so it is deleted in chunks.
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await updateDoc(doc(db, 'conversations', conversationId), {
      lastMessage: '',
      lastMessageType: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err: any) {
    console.error('Failed to clear conversation messages:', err);
    throw new Error(err.message);
  }
};

export const addParticipantsToGroup = async (conversationId: string, newParticipantIds: string[]) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    const convSnap = await getDoc(convRef);
    if (!convSnap.exists()) return;
    const data = convSnap.data();

    const currentIds: string[] = data.participantIds || [];
    const combined = Array.from(new Set([...currentIds, ...newParticipantIds]));

    const participantNames = { ...(data.participantNames || {}) };
    const participantAvatars = { ...(data.participantAvatars || {}) };
    const unreadCount = { ...(data.unreadCount || {}) };

    await Promise.all(newParticipantIds.map(async (id) => {
      unreadCount[id] = 0;
      try {
        const userDoc = await getDoc(doc(db, 'users', id));
        if (userDoc.exists()) {
          const u = userDoc.data();
          const name = u.name || u.username || 'User';
          participantNames[id] = name;
          participantAvatars[id] = u.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=random`;
        }
      } catch (e) {}
    }));

    await updateDoc(convRef, {
      participantIds: combined,
      participantNames,
      participantAvatars,
      unreadCount,
      updatedAt: serverTimestamp()
    });
  } catch (err: any) {
    console.error('Failed to add members to group:', err);
    throw new Error(err.message);
  }
};

export const updateConversationTheme = async (
  conversationId: string,
  theme: string,
  userName?: string,
  userId?: string,
  themeBlur?: boolean,
  themeBrightness?: number
) => {
  try {
    const convRef = doc(db, 'conversations', conversationId);
    const updatePayload: any = {
      theme,
      updatedAt: serverTimestamp()
    };
    if (typeof themeBlur === 'boolean') {
      updatePayload.themeBlur = themeBlur;
    }
    if (typeof themeBrightness === 'number') {
      updatePayload.themeBrightness = themeBrightness;
    }
    await updateDoc(convRef, updatePayload);

    if (userId) {
      await sendMessage(conversationId, userId, 'system', `Wallpaper changed by ${userName || 'User'}`);
    }
  } catch (err: any) {
    console.error('Failed to update conversation theme:', err);
    throw new Error(err.message);
  }
};

export const setTypingStatus = async (conversationId: string, userId: string, isTyping: boolean) => {
  if (!conversationId || !userId) return;
  try {
    const convRef = doc(db, 'conversations', conversationId);
    if (isTyping) {
      await updateDoc(convRef, {
        [`typing.${userId}`]: Date.now()
      }).catch(() => {});
    } else {
      const { deleteField } = await import('firebase/firestore');
      await updateDoc(convRef, {
        [`typing.${userId}`]: deleteField()
      }).catch(() => {});
    }
  } catch (e) {
    // Ignore non-critical typing errors
  }
};

export const subscribeTypingStatus = (conversationId: string, callback: (typingUserIds: string[]) => void) => {
  if (!conversationId) return () => {};
  const convRef = doc(db, 'conversations', conversationId);
  
  return onSnapshot(convRef, (snapshot) => {
    if (!snapshot.exists()) {
      callback([]);
      return;
    }
    const data = snapshot.data();
    const typingMap = data.typing || {};
    const now = Date.now();
    const activeTypingUids: string[] = [];

    Object.keys(typingMap).forEach((uid) => {
      const timestamp = typingMap[uid];
      if (timestamp && (now - timestamp < 4000)) {
        activeTypingUids.push(uid);
      }
    });

    callback(activeTypingUids);
  }, (err) => {
    callback([]);
  });
};


