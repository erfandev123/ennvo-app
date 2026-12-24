import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCanonicalDmId,
  getCandidateDirectConversationIds,
  inferPeerIdFromConversationId,
  isStoryOwner,
  normalizeCallStatus,
  extractCallReceiverId,
  extractCallType,
  buildCrossPlatformCallFields,
} from '../src/utils/crossPlatformSync.ts';

describe('crossPlatformSync', () => {
  it('generates canonical dm_ IDs and infers peer IDs across Web dm_ and APK direct_ prefixes', () => {
    assert.equal(buildCanonicalDmId('userB', 'userA'), 'dm_userA_userB');
    assert.deepEqual(getCandidateDirectConversationIds('userB', 'userA'), [
      'dm_userA_userB',
      'direct_userA_userB',
    ]);
    assert.equal(inferPeerIdFromConversationId('dm_userA_userB', 'userA'), 'userB');
    assert.equal(inferPeerIdFromConversationId('direct_userA_userB', 'userB'), 'userA');
    assert.equal(inferPeerIdFromConversationId('group_123', 'userA'), null);
  });

  it('validates story ownership across authorId, authorUID, and userId', () => {
    assert.equal(isStoryOwner({ authorId: 'u1' }, 'u1'), true);
    assert.equal(isStoryOwner({ authorUID: 'u1' }, 'u1'), true);
    assert.equal(isStoryOwner({ userId: 'u1' }, 'u1'), true);
    assert.equal(isStoryOwner({ authorId: 'u2' }, 'u1'), false);
    assert.equal(isStoryOwner(null, 'u1'), false);
  });

  it('normalizes Web and Android APK call fields and statuses', () => {
    assert.equal(normalizeCallStatus('connected'), 'accepted');
    assert.equal(normalizeCallStatus('accepted'), 'accepted');
    assert.equal(normalizeCallStatus('declined'), 'rejected');
    assert.equal(normalizeCallStatus('rejected'), 'rejected');
    assert.equal(normalizeCallStatus('ringing'), 'ringing');
    assert.equal(normalizeCallStatus('ended'), 'ended');

    assert.equal(extractCallReceiverId({ recipientId: 'u2' }), 'u2');
    assert.equal(extractCallReceiverId({ receiverId: 'u3', recipientId: 'u2' }), 'u3');

    assert.equal(extractCallType({ isVideo: true }), 'video');
    assert.equal(extractCallType({ type: 'video' }), 'video');
    assert.equal(extractCallType({ type: 'audio', isVideo: false }), 'audio');

    const payload = buildCrossPlatformCallFields({
      callerId: 'u1',
      receiverId: 'u2',
      type: 'video',
    });
    assert.equal(payload.receiverId, 'u2');
    assert.equal(payload.recipientId, 'u2');
    assert.equal(payload.type, 'video');
    assert.equal(payload.isVideo, true);
    assert.equal(payload.status, 'ringing');
  });
});
