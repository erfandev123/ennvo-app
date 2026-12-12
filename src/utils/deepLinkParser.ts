import type { PageType } from '../store';

export interface ParsedDeepLink {
  type: 'account' | 'post' | 'reel' | 'story' | 'chat' | 'page' | 'auth' | 'unknown';
  param?: string;
  originalUrl: string;
}

export const parseDeepLink = (rawUrl: string): ParsedDeepLink => {
  if (!rawUrl) return { type: 'unknown', originalUrl: '' };

  try {
    let path = rawUrl;
    if (rawUrl.includes('://')) {
      const parsed = new URL(rawUrl);
      path = parsed.protocol === 'http:' || parsed.protocol === 'https:'
        ? parsed.pathname
        : `/${parsed.host}${parsed.pathname}`;
    }

    const segments = path.replace(/^\//, '').split('/').filter(Boolean);
    if (segments.length === 0) {
      return { type: 'page', param: 'home', originalUrl: rawUrl };
    }

    const prefix = segments[0].toLowerCase();
    const param = segments[1];

    if (prefix === 'account' || prefix === 'profile' || prefix === 'user' || prefix === 'u') {
      if (param) {
        return { type: 'account', param: decodeURIComponent(param), originalUrl: rawUrl };
      }
      return { type: 'page', param: 'profile', originalUrl: rawUrl };
    }

    if (prefix === 'post' || prefix === 'p') {
      return { type: 'post', param: param || '', originalUrl: rawUrl };
    }

    if (prefix === 'story' || prefix === 'stories') {
      return { type: 'story', param: param || '', originalUrl: rawUrl };
    }

    if (prefix === 'reel' || prefix === 'reels' || prefix === 'r') {
      if (param) {
        return { type: 'reel', param: param || '', originalUrl: rawUrl };
      }
      return { type: 'page', param: 'home', originalUrl: rawUrl };
    }

    if (prefix === 'feed') {
      return { type: 'page', param: 'reels', originalUrl: rawUrl };
    }

    if (prefix === 'chat' || prefix === 'm' || prefix === 'messages' || prefix === 'massage') {
      return { type: 'chat', param: param ? decodeURIComponent(param) : '', originalUrl: rawUrl };
    }

    if (prefix === 'explore') {
      return { type: 'page', param: 'search', originalUrl: rawUrl };
    }

    if (prefix === 'signin' || prefix === 'singin' || prefix === 'login') {
      return { type: 'auth', param: 'signin', originalUrl: rawUrl };
    }

    if (prefix === 'signup' || prefix === 'singup' || prefix === 'register') {
      return { type: 'auth', param: 'signup', originalUrl: rawUrl };
    }

    if (prefix === 'admin') {
      return { type: 'page', param: 'admin', originalUrl: rawUrl };
    }

    const validPages: PageType[] = ['home', 'search', 'reels', 'messages', 'notifications', 'create', 'profile', 'settings', 'edit-profile'];
    if (validPages.includes(prefix as PageType)) {
      return { type: 'page', param: prefix, originalUrl: rawUrl };
    }

    return { type: 'unknown', originalUrl: rawUrl };
  } catch {
    return { type: 'unknown', originalUrl: rawUrl };
  }
};

export const getPageUrl = (page: PageType, viewingUser?: any, activeChat?: string | null): string => {
  if (page === 'profile') {
    if (viewingUser) {
      const idOrUser = viewingUser.username || viewingUser.uid;
      return `/user/${encodeURIComponent(idOrUser)}`;
    }
    return '/profile';
  }
  if (page === 'messages') {
    return activeChat ? `/messages/${encodeURIComponent(activeChat)}` : '/messages';
  }
  if (page === 'home') return '/home';
  if (page === 'reels') return '/feed';
  if (page === 'search') return '/search';
  if (page === 'notifications') return '/notifications';
  if (page === 'settings') return '/settings';
  if (page === 'create') return '/create';
  if (page === 'admin') return '/admin';
  if (page === 'edit-profile') return '/edit-profile';
  return '/home';
};
