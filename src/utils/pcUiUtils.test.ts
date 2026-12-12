import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterUsersFast,
  buildStoryReplyPayload,
  buildNoteReplyPayload,
  isStoryReplyAttachment,
  createFloatingEmojiSpec,
  applyOptimisticToggle,
  buildOptimisticComment,
  prependOptimisticComment,
  reconcileOptimisticComment,
  removeOptimisticComment,
  getCommentComposerActionMode,
  mergeReelEngagement,
  upsertBoundedCommentCache,
  resolveShareTargetPayload,
  classifyReelAspectPreset,
  resolveAuthorVerified,
  resolveLocationMeta,
  calculateDistanceKm,
  formatDistanceLabel,
  rankNearbyUsers,
  filterDiscoveryItems,
} from './pcUiUtils';

test('filterUsersFast ranks exact username, prefix, and substring matches and strips @', () => {
  const users = [
    { uid: 'u1', name: 'Tanvir Ahmed', username: 'tanvir_dev' },
    { uid: 'u2', name: 'Rita Akter', username: 'rita' },
    { uid: 'u3', name: 'Alex Morgan', username: 'alex_rita' },
    { uid: 'u4', name: 'Erfan Sarker', username: 'erfan' },
    { uid: 'u2', name: 'Rita Duplicate', username: 'rita' },
  ];

  const exactAt = filterUsersFast(users, '@rita');
  assert.equal(exactAt.length, 2);
  assert.equal(exactAt[0].uid, 'u2');
  assert.equal(exactAt[1].uid, 'u3');

  const prefix = filterUsersFast(users, 'Tan');
  assert.equal(prefix.length, 1);
  assert.equal(prefix[0].uid, 'u1');

  const empty = filterUsersFast(users, '   ');
  assert.deepEqual(empty, []);
});

test('buildStoryReplyPayload and isStoryReplyAttachment preserve story context without misclassifying regular replies', () => {
  const payload = buildStoryReplyPayload({
    id: 'st_42',
    text: 'Sunset over Dhaka',
    mediaUrl: 'https://cdn.example.com/story.jpg',
    authorId: 'u9',
    authorName: 'Nadia',
    authorAvatar: 'https://cdn.example.com/a.jpg',
  });

  assert.equal(payload.id, 'st_42');
  assert.equal(payload.type, 'story');
  assert.equal(payload.mediaType, 'image');
  assert.equal(payload.isStoryReply, true);
  assert.equal(payload.mediaUrl, 'https://cdn.example.com/story.jpg');
  assert.equal(isStoryReplyAttachment(payload), true);

  const notePayload = buildNoteReplyPayload({
    userId: 'u7',
    authorName: 'Siam',
    noteText: 'Working late on beats',
  });
  assert.equal(notePayload.type, 'status_note');
  assert.equal(isStoryReplyAttachment(notePayload), true);

  assert.equal(
    isStoryReplyAttachment({ id: 'm1', content: 'Nice photo', type: 'image' }),
    false
  );
  assert.equal(isStoryReplyAttachment(null), false);
});

test('createFloatingEmojiSpec returns bounded compositor-safe parameters', () => {
  const spec = createFloatingEmojiSpec('🔥', 3);
  assert.equal(spec.emoji, '🔥');
  assert.ok(spec.xPercent >= 20 && spec.xPercent <= 80);
  assert.ok(spec.durationMs >= 1500 && spec.durationMs <= 2100);
  assert.ok(spec.scale >= 0.9 && spec.scale <= 1.3);
});

test('applyOptimisticToggle updates state and count immediately without negative underflow', () => {
  assert.deepEqual(applyOptimisticToggle(false, 0), { active: true, count: 1 });
  assert.deepEqual(applyOptimisticToggle(true, 10), { active: false, count: 9 });
  assert.deepEqual(applyOptimisticToggle(true, 0), { active: false, count: 0 });
  assert.deepEqual(applyOptimisticToggle(false, -3), { active: true, count: 1 });
});

test('optimistic comment helpers prepend, deduplicate on snapshot reconcile, and roll back cleanly', () => {
  const existing = [
    buildOptimisticComment({
      tempId: 'c_1',
      userId: 'u2',
      username: 'Nadia',
      userAvatar: '',
      text: 'Existing comment',
      createdAt: 1000,
    }),
  ];
  const optimistic = buildOptimisticComment({
    tempId: 'temp_99',
    userId: 'u1',
    username: 'Rafiq',
    userAvatar: '',
    text: 'Instant comment',
    createdAt: 2000,
  });

  const prepended = prependOptimisticComment(existing, optimistic);
  assert.equal(prepended.length, 2);
  assert.equal(prepended[0].id, 'temp_99');
  assert.equal(prepended[0].isOptimistic, true);

  // Reconcile before snapshot arrives swaps ID smoothly
  const reconciled = reconcileOptimisticComment(prepended, 'temp_99', 'srv_55');
  assert.equal(reconciled.length, 2);
  assert.equal(reconciled[0].id, 'srv_55');
  assert.equal(reconciled[0].isOptimistic, false);

  // Reconcile when Firestore snapshot already inserted srv_55 deduplicates temp_99
  const withDupSnapshot = [
    ...prepended,
    { ...optimistic, id: 'srv_55', isOptimistic: false },
  ];
  const deduplicated = reconcileOptimisticComment(withDupSnapshot, 'temp_99', 'srv_55');
  assert.equal(deduplicated.filter((c) => c.id === 'srv_55').length, 1);
  assert.equal(deduplicated.some((c) => c.id === 'temp_99'), false);

  // Rollback removes failed optimistic comment cleanly
  const rolledBack = removeOptimisticComment(prepended, 'temp_99');
  assert.equal(rolledBack.length, 1);
  assert.equal(rolledBack[0].id, 'c_1');
});

test('getCommentComposerActionMode toggles single slot between voice and send', () => {
  assert.equal(getCommentComposerActionMode(false), 'voice');
  assert.equal(getCommentComposerActionMode(true), 'send');
});

test('mergeReelEngagement applies overrides cleanly without negative counts', () => {
  const merged = mergeReelEngagement(
    { liked: false, likesCount: 42, saved: false, reposted: false, repostsCount: 5, commentsCount: 3 },
    { liked: true, likesCount: 43, commentsCount: 4 }
  );
  assert.deepEqual(merged, {
    liked: true,
    likesCount: 43,
    saved: false,
    reposted: false,
    repostsCount: 5,
    commentsCount: 4,
  });

  const clamped = mergeReelEngagement({ likesCount: -4 }, { likesCount: -1 });
  assert.equal(clamped.likesCount, 0);
});

test('upsertBoundedCommentCache evicts oldest entry when exceeding maxEntries', () => {
  const cache = new Map<string, string[]>();
  upsertBoundedCommentCache(cache, 'r1', ['c1'], 2);
  upsertBoundedCommentCache(cache, 'r2', ['c2'], 2);
  upsertBoundedCommentCache(cache, 'r1', ['c1-updated'], 2); // refresh r1 recency
  upsertBoundedCommentCache(cache, 'r3', ['c3'], 2);

  assert.equal(cache.has('r2'), false);
  assert.deepEqual(cache.get('r1'), ['c1-updated']);
  assert.deepEqual(cache.get('r3'), ['c3']);
});

test('resolveShareTargetPayload routes direct friends to createConversation and existing chats directly', () => {
  const existing = resolveShareTargetPayload({ id: 'conv_99', isDirectFriend: false }, 'u_me');
  assert.deepEqual(existing, { mode: 'existing_conversation', conversationId: 'conv_99' });

  const direct = resolveShareTargetPayload(
    {
      id: 'u_friend',
      isDirectFriend: true,
      participantIds: ['u_me', 'u_friend'],
      participantNames: { u_friend: 'Maya Lin' },
      participantAvatars: { u_friend: 'https://cdn.example.com/maya.jpg' },
    },
    'u_me'
  );
  assert.deepEqual(direct, {
    mode: 'create_dm',
    recipientId: 'u_friend',
    recipientName: 'Maya Lin',
    recipientAvatar: 'https://cdn.example.com/maya.jpg',
  });
});

test('classifyReelAspectPreset maps portrait, 4:5, square, landscape, and fallback dimensions cleanly', () => {
  assert.equal(classifyReelAspectPreset(1080, 1920), '9:16');
  assert.equal(classifyReelAspectPreset(1080, 1350), '4:5');
  assert.equal(classifyReelAspectPreset(1080, 1080), '1:1');
  assert.equal(classifyReelAspectPreset(1920, 1080), '16:9');
  assert.equal(classifyReelAspectPreset(0, 0), '9:16');
  assert.equal(classifyReelAspectPreset(undefined, undefined), '9:16');
});

test('resolveAuthorVerified resolves verified status from payload or userCache', () => {
  assert.equal(resolveAuthorVerified({ authorIsVerified: true }), true);
  assert.equal(resolveAuthorVerified({ isVerified: true }), true);
  assert.equal(resolveAuthorVerified({ authorId: 'u1' }, { isVerified: true }), true);
  assert.equal(resolveAuthorVerified({ authorId: 'u2' }, { isVerified: false }), false);
});

test('resolveLocationMeta extracts city, country, and preset coordinates when GPS coords are absent', () => {
  const fromPreset = resolveLocationMeta('Dhaka, Bangladesh');
  assert.equal(fromPreset.location, 'Dhaka, Bangladesh');
  assert.equal(fromPreset.locationCity, 'Dhaka');
  assert.equal(fromPreset.locationCountry, 'Bangladesh');
  assert.deepEqual(fromPreset.locationCoords, { lat: 23.8103, lng: 90.4125 });

  const withGps = resolveLocationMeta('Gulshan, Dhaka, Bangladesh', { lat: 23.7925, lng: 90.4078 });
  assert.equal(withGps.locationCity, 'Gulshan');
  assert.equal(withGps.locationCountry, 'Bangladesh');
  assert.deepEqual(withGps.locationCoords, { lat: 23.7925, lng: 90.4078 });
});

test('calculateDistanceKm and formatDistanceLabel compute accurate Haversine distances', () => {
  const sameSpot = calculateDistanceKm(23.8103, 90.4125, 23.8103, 90.4125);
  assert.equal(sameSpot, 0);
  assert.equal(formatDistanceLabel(sameSpot), 'Within 200 m');

  const nearby = calculateDistanceKm(23.8103, 90.4125, 23.835, 90.4125);
  assert.ok(nearby > 2.5 && nearby < 3.0);
  assert.equal(formatDistanceLabel(nearby), `${nearby.toFixed(1)} km away`);
  assert.equal(formatDistanceLabel(null), 'Nearby');
});

test('rankNearbyUsers excludes self, ranks closest first, and honors maxRadiusKm and query', () => {
  const me = {
    uid: 'u_me',
    location: 'Dhaka, Bangladesh',
    locationCoords: { lat: 23.8103, lng: 90.4125 },
  };
  const candidates = [
    { uid: 'u_me', name: 'Me', location: 'Dhaka, Bangladesh', locationCoords: { lat: 23.8103, lng: 90.4125 } },
    { uid: 'u_far', name: 'Sylhet Friend', location: 'Sylhet, Bangladesh' },
    { uid: 'u_close', name: 'Banani Friend', location: 'Dhaka, Bangladesh', locationCoords: { lat: 23.7937, lng: 90.4066 } },
    { uid: 'u_mid', name: 'Brahmanbaria Friend', location: 'Brahmanbaria, Bangladesh' },
    { uid: 'u_city_only', name: 'City Only', location: 'Dhaka, Bangladesh', locationCoords: null },
  ];

  const allRanked = rankNearbyUsers(me, candidates);
  assert.equal(allRanked.some((r) => r.user.uid === 'u_me'), false);
  assert.equal(allRanked[0].user.uid, 'u_city_only'); // resolved preset Dhaka center vs Banani (~1.9km)
  // Both Dhaka entries rank well ahead of Brahmanbaria & Sylhet
  assert.equal(allRanked[allRanked.length - 1].user.uid, 'u_far');

  const within25 = rankNearbyUsers(me, candidates, { maxRadiusKm: 25 });
  assert.deepEqual(
    within25.map((r) => r.user.uid),
    ['u_city_only', 'u_close']
  );

  const queryMatch = rankNearbyUsers(me, candidates, { query: 'sylhet' });
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0].user.uid, 'u_far');
});

test('filterDiscoveryItems separates Posts and Reels and filters by text, @author, or location', () => {
  const items = [
    { id: 'p1', type: 'post', text: 'Minimal UI inspiration #design', authorName: 'Maya Lin', location: 'Dhaka' },
    { id: 'r1', type: 'reel', text: 'Evening skyline ride #travel', authorName: 'Rafi', location: 'Sylhet' },
    { id: 'p2', type: 'post', text: 'Coffee notes', authorName: 'Alex' },
  ];

  assert.equal(filterDiscoveryItems(items, { tab: 'Posts' }).length, 2);
  assert.equal(filterDiscoveryItems(items, { tab: 'Reels' }).length, 1);
  assert.equal(filterDiscoveryItems(items, { query: '@maya', tab: 'Posts' })[0].id, 'p1');
  assert.equal(filterDiscoveryItems(items, { query: 'sylhet', tab: 'Reels' })[0].id, 'r1');
});

test('clampMessagesSidebarWidth enforces min, max, and minimum chat pane width', async () => {
  const { clampMessagesSidebarWidth } = await import('./pcUiUtils');
  assert.equal(clampMessagesSidebarWidth(200, 1440), 320);
  assert.equal(clampMessagesSidebarWidth(700, 1440), 620);
  assert.equal(clampMessagesSidebarWidth(580, 900, 320, 620, 360), 540);
  assert.equal(clampMessagesSidebarWidth(NaN, 1200), 320);
});

test('resolveChatThemeSurface accurately classifies wallpapers, solid dark colors, and light themes', async () => {
  const { resolveChatThemeSurface } = await import('./pcUiUtils');
  assert.deepEqual(resolveChatThemeSurface('bg-white', 'light', 1), {
    isImageWallpaper: false,
    isDarkSurface: false,
    isDimmed: false,
  });
  assert.equal(resolveChatThemeSurface('bg-[#0F172A]', 'light', 1).isDarkSurface, true);
  assert.equal(resolveChatThemeSurface('bg-[#2563EB]', 'light', 1).isDarkSurface, true);
  assert.equal(resolveChatThemeSurface('bg-[#EBF5FF]', 'light', 1).isDarkSurface, false);
  assert.equal(resolveChatThemeSurface('/chat-background.jpg', 'light', 1).isImageWallpaper, true);
  assert.equal(resolveChatThemeSurface('/chat-background.jpg', 'light', 0.6).isDarkSurface, true);
  assert.equal(resolveChatThemeSurface('', 'dark', 1).isDarkSurface, true);
});

test('formatPresenceSubtitle formats typing, AI, groups, online, and lastSeen timestamps cleanly', async () => {
  const { formatPresenceSubtitle } = await import('./pcUiUtils');
  const now = 1_700_000_000_000;
  assert.equal(formatPresenceSubtitle({ isTyping: true, isOnline: true }), 'typing…');
  assert.equal(formatPresenceSubtitle({ isAi: true }), 'AI Assistant · Active now');
  assert.equal(formatPresenceSubtitle({ isGroup: true, memberCount: 5 }), '5 members');
  assert.equal(formatPresenceSubtitle({ isOnline: true }), 'Active now');
  assert.equal(formatPresenceSubtitle({ lastSeen: now - 45_000, nowMs: now }), 'Last seen just now');
  assert.equal(formatPresenceSubtitle({ lastSeen: now - 12 * 60_000, nowMs: now }), 'Last seen 12m ago');
  assert.equal(formatPresenceSubtitle({ lastSeen: now - 3 * 3600_000, nowMs: now }), 'Last seen 3h ago');
  assert.equal(formatPresenceSubtitle({}), 'Offline');
});

test('stepHighlightIndex wraps smoothly forward and backward', async () => {
  const { stepHighlightIndex } = await import('./pcUiUtils');
  assert.equal(stepHighlightIndex(0, -1, 4), 3);
  assert.equal(stepHighlightIndex(3, 1, 4), 0);
  assert.equal(stepHighlightIndex(1, 1, 4), 2);
  assert.equal(stepHighlightIndex(0, 1, 0), 0);
});

test('resolveBubbleHoldMenuCoords clamps context menu inside desktop and mobile viewports', async () => {
  const { resolveBubbleHoldMenuCoords } = await import('./pcUiUtils');
  assert.deepEqual(resolveBubbleHoldMenuCoords(500, 400, 1440, 900, 280, 270), { x: 500, y: 400 });
  assert.deepEqual(resolveBubbleHoldMenuCoords(1420, 880, 1440, 900, 280, 270), { x: 1148, y: 618 });
  assert.deepEqual(resolveBubbleHoldMenuCoords(2, 10, 390, 844, 280, 270), { x: 16, y: 70 });
});

test('calculateAccountSecurityScore returns score, level, and missing recommendations', async () => {
  const { calculateAccountSecurityScore } = await import('./pcUiUtils');
  const full = calculateAccountSecurityScore({
    hasEmail: true,
    hasPhone: true,
    hasPassword: true,
    twoFactorAuth: true,
    passkeyEnabled: true,
    isPrivate: true,
  });
  assert.equal(full.score, 100);
  assert.equal(full.level, 'Strong');
  assert.equal(full.recommendations.length, 0);

  const partial = calculateAccountSecurityScore({ hasEmail: true });
  assert.equal(partial.score, 35);
  assert.equal(partial.level, 'Needs Attention');
  assert.ok(partial.recommendations.includes('Enable 2-step verification'));
});

test('calculateLocalStorageUsage categorizes cached entries accurately', async () => {
  const { calculateLocalStorageUsage } = await import('./pcUiUtils');
  const summary = calculateLocalStorageUsage([
    ['cachedFeed', 'x'.repeat(200)],
    ['cachedChatMessages', 'y'.repeat(300)],
    ['ennvo_offline_wallpaper_b64', 'z'.repeat(1000)],
  ]);
  assert.ok(summary.totalBytes > 0);
  const feedCat = summary.categories.find((c) => c.id === 'feed_reels');
  const msgCat = summary.categories.find((c) => c.id === 'messages');
  const wallCat = summary.categories.find((c) => c.id === 'wallpapers');
  assert.ok((feedCat?.bytes || 0) > 0);
  assert.ok((msgCat?.bytes || 0) > 0);
  assert.ok((wallCat?.bytes || 0) > 0);
});

test('parseHiddenKeywords and searchSettingsCatalog normalize inputs cleanly', async () => {
  const { parseHiddenKeywords, searchSettingsCatalog } = await import('./pcUiUtils');
  assert.deepEqual(parseHiddenKeywords('Spam, spoiler\nSPAM , crypto '), ['spam', 'spoiler', 'crypto']);

  const matches = searchSettingsCatalog(
    [
      { id: '1', screen: 'direct_messages', section: 'Chat', label: 'Enter to send', description: 'Send with Enter key', keywords: ['keyboard'] },
      { id: '2', screen: 'display_theme', section: 'Display', label: 'Dark mode', description: 'Switch to dark theme' },
    ],
    'keyboard'
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, '1');
});






