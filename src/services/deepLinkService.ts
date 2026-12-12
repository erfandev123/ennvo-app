/**
 * Ennvo Web Deep Link & URL Router Service
 */
import { useAppStore, PageType } from '../store';
import { getPost } from './postService';
import { getUserByUsernameOrId } from './userService';
import { shareContent } from './shareService';
import { parseDeepLink, getPageUrl, type ParsedDeepLink } from '../utils/deepLinkParser';

export { parseDeepLink, getPageUrl, type ParsedDeepLink };

export const syncBrowserUrl = (page: PageType, viewingUser?: any, activeChat?: string | null, replace: boolean = false) => {
  if (typeof window === 'undefined') return;
  const targetUrl = getPageUrl(page, viewingUser, activeChat);
  if (window.location.pathname === targetUrl) return;
  try {
    if (replace) {
      window.history.replaceState({ page, viewingUser: viewingUser?.uid, activeChat }, '', targetUrl);
    } else {
      window.history.pushState({ page, viewingUser: viewingUser?.uid, activeChat }, '', targetUrl);
    }
  } catch {
    // Graceful fallback for environments with restricted history
  }
};

export const openFromLink = async (rawUrl: string): Promise<boolean> => {
  const parsed = parseDeepLink(rawUrl);
  const store = useAppStore.getState();

  try {
    if (parsed.type === 'account' && parsed.param) {
      const user = await getUserByUsernameOrId(parsed.param);
      if (user) {
        store.setViewingUser(user);
        store.setCurrentPage('profile');
        syncBrowserUrl('profile', user, null, true);
        return true;
      }
    } else if (parsed.type === 'post' && parsed.param) {
      const post = await getPost(parsed.param);
      if (post) {
        if (post.type === 'reel') {
          store.setViewingReel(post);
        } else {
          store.setViewingPost(post);
        }
        return true;
      }
    } else if (parsed.type === 'reel' && parsed.param) {
      const post = await getPost(parsed.param);
      if (post) {
        store.setViewingReel(post);
        return true;
      }
    } else if (parsed.type === 'story' && parsed.param) {
      const { getStory } = await import('./storyService');
      const story = await getStory(parsed.param);
      if (story) {
        store.setViewingStory(story);
        return true;
      }
    } else if (parsed.type === 'chat') {
      if (parsed.param) {
        store.setActiveChat(parsed.param);
      }
      store.setCurrentPage('messages');
      syncBrowserUrl('messages', null, parsed.param || null, true);
      return true;
    } else if (parsed.type === 'auth') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ennvoAuthNavigate', { detail: { screen: parsed.param } }));
      }
      return true;
    } else if (parsed.type === 'page' && parsed.param) {
      store.setCurrentPage(parsed.param as PageType);
      syncBrowserUrl(parsed.param as PageType, null, null, true);
      return true;
    }
  } catch (err) {
    console.warn('[DeepLink] Failed to handle link:', rawUrl, err);
  }
  return false;
};

export const shareUserProfile = async (usernameOrId: string, name?: string): Promise<boolean> => {
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  const profileUrl = `${base}/user/${encodeURIComponent(usernameOrId)}`;
  const title = name ? `${name} on Ennvo` : `@${usernameOrId} on Ennvo`;
  const text = `Connect with ${name || usernameOrId} on Ennvo:`;
  const result = await shareContent({ title, text, url: profileUrl });
  return !!result;
};

export const initDeepLinkListeners = () => {
  if (typeof window !== 'undefined') {
    (window as any).__ennvoOpenLink = (url: string) => {
      if (!url) return;
      openFromLink(url).catch(() => {});
    };

    const currentPath = window.location.pathname;
    if (currentPath && currentPath !== '/' && currentPath !== '/index.html') {
      openFromLink(currentPath);
    }
  }
};
