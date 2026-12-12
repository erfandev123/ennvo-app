import test from 'node:test';
import assert from 'node:assert/strict';
import { activityBody } from './activityText';
import { activityUrl } from './activityLink';
import { trimChatCache, trimReelsCache } from './persist';
import { formatCount, formatFileSize, isMediaVideo, isValidImageUrl } from '../utils';
import { parseDeepLink, getPageUrl } from './deepLinkParser';
import { validateApplySubmission, generateApplicationId, isSafeHttpUrl } from './applyValidation';
import { isStaticPagePath } from './staticRoutes';

test('parseDeepLink resolves web routes, user profiles, posts, reels, and chats', () => {
  assert.deepEqual(parseDeepLink('/'), { type: 'page', param: 'home', originalUrl: '/' });
  assert.deepEqual(parseDeepLink('/feed'), { type: 'page', param: 'reels', originalUrl: '/feed' });
  assert.deepEqual(parseDeepLink('/explore'), { type: 'page', param: 'search', originalUrl: '/explore' });
  assert.deepEqual(parseDeepLink('https://ennvo.app/user/erfan_dev'), {
    type: 'account',
    param: 'erfan_dev',
    originalUrl: 'https://ennvo.app/user/erfan_dev',
  });
  assert.deepEqual(parseDeepLink('/post/abc123'), {
    type: 'post',
    param: 'abc123',
    originalUrl: '/post/abc123',
  });
  assert.deepEqual(parseDeepLink('/messages/conv_99'), {
    type: 'chat',
    param: 'conv_99',
    originalUrl: '/messages/conv_99',
  });
  assert.deepEqual(parseDeepLink('/signup'), {
    type: 'auth',
    param: 'signup',
    originalUrl: '/signup',
  });
});

test('getPageUrl builds canonical browser paths', () => {
  assert.equal(getPageUrl('home'), '/home');
  assert.equal(getPageUrl('reels'), '/feed');
  assert.equal(getPageUrl('profile', { username: 'rita', uid: 'u1' }), '/user/rita');
  assert.equal(getPageUrl('messages', null, 'chat-1'), '/messages/chat-1');
  assert.equal(getPageUrl('messages', null, null), '/messages');
});

test('activityBody formats notification copy consistently', () => {
  assert.equal(activityBody('like', { targetType: 'reel' }), 'liked your reel');
  assert.equal(activityBody('like', { targetType: 'story' }), 'liked your story');
  assert.equal(activityBody('comment', { targetType: 'story' }), 'replied to your story');
  assert.equal(activityBody('follow'), 'started following you');
  assert.equal(activityBody('custom', { content: 'Welcome to Ennvo' }), 'Welcome to Ennvo');
});

test('activityUrl routes to post, user profile, or notifications fallback', () => {
  assert.equal(activityUrl({ postId: 'p 1' }), '/post/p%201');
  assert.equal(activityUrl({ type: 'follow', actorId: 'user-7' }), '/user/user-7');
  assert.equal(activityUrl({ type: 'system' }), '/notifications');
  assert.equal(activityUrl({ url: '/feed' }), '/feed');
});

test('persist cache trimmers cap stored chat & reels footprints', () => {
  const largeChats: Record<string, number[]> = {};
  for (let i = 0; i < 20; i++) {
    largeChats[`c${i}`] = Array.from({ length: 60 }, (_, idx) => idx);
  }
  const trimmedChats = trimChatCache(largeChats);
  assert.equal(Object.keys(trimmedChats).length, 14);
  assert.equal(trimmedChats.c19.length, 40);
  assert.equal(trimmedChats.c19[0], 20);

  const rawReels = Array.from({ length: 30 }, (_, idx) => ({
    id: `r${idx}`,
    thumbnailUrl: idx % 2 === 0 ? 'data:image/jpeg;base64,AAA' : 'https://cdn.example.com/thumb.jpg',
  }));
  const trimmedReels = trimReelsCache(rawReels);
  assert.equal(trimmedReels.length, 24);
  assert.equal('thumbnailUrl' in trimmedReels[0], false);
  assert.equal(trimmedReels[1].thumbnailUrl, 'https://cdn.example.com/thumb.jpg');
});

test('media and formatting helpers behave deterministically', () => {
  assert.equal(isMediaVideo('https://cdn.example.com/clip.mp4'), true);
  assert.equal(isMediaVideo('https://cdn.example.com/photo.webp'), false);
  assert.equal(isValidImageUrl('https://cdn.example.com/photo.webp'), true);
  assert.equal(formatCount(1250), '1.3K');
  assert.equal(formatCount(2000000), '2M');
  assert.equal(formatFileSize(1536), '1.5 KB');
});

test('applyValidation validates and normalizes partnership and work applications', () => {
  const valid = validateApplySubmission({
    name: '  Tanvir Ahmed ',
    email: ' TANVIR@Example.com ',
    applicationType: 'partnership',
    skillTrack: 'Creators & Reels Partners',
    experienceLevel: 'Intermediate (1-3 yrs)',
    skills: 'Short video editing, community storytelling',
    portfolioUrl: 'https://ennvo.vercel.app/@tanvir',
    availability: 'Part-time',
    message: 'We produce weekly tech and campus reels and want to partner with Ennvo creators.',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.name, 'Tanvir Ahmed');
    assert.equal(valid.data.email, 'tanvir@example.com');
    assert.equal(valid.data.applicationType, 'partnership');
  }

  const badEmail = validateApplySubmission({
    name: 'Tanvir',
    email: 'not-an-email',
    skillTrack: 'Engineering & Web Dev',
    skills: 'TypeScript',
    message: 'I build fast React web interfaces and real-time chat clients.',
  });
  assert.equal(badEmail.ok, false);

  const badUrl = validateApplySubmission({
    name: 'Tanvir',
    email: 'tanvir@example.com',
    skillTrack: 'Engineering & Web Dev',
    skills: 'TypeScript',
    portfolioUrl: 'javascript:alert(1)',
    message: 'I build fast React web interfaces and real-time chat clients.',
  });
  assert.equal(badUrl.ok, false);

  assert.equal(isSafeHttpUrl('https://github.com/user'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.match(generateApplicationId(new Date('2026-11-30T10:00:00Z')), /^APP-20261130-[A-Z2-9]{4}$/);
});

test('isStaticPagePath recognizes /apply, /careers, /partners and existing static routes', () => {
  assert.equal(isStaticPagePath('/apply'), true);
  assert.equal(isStaticPagePath('/careers'), true);
  assert.equal(isStaticPagePath('/partners'), true);
  assert.equal(isStaticPagePath('/about'), true);
  assert.equal(isStaticPagePath('/blog/what-is-ennvo'), true);
  assert.equal(isStaticPagePath('/feed'), false);
});

