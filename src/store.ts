import { create } from 'zustand';
import { User as AppUser } from './types';
import { persist, trimChatCache, trimReelsCache } from './utils/persist';
import {
  ThemePreference,
  EffectiveTheme,
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  getStoredThemePreference,
  getSystemPrefersDark,
  normalizeThemePreference,
  resolveEffectiveTheme,
} from './utils/theme';

export type PageType = 'home' | 'search' | 'reels' | 'messages' | 'notifications' | 'create' | 'profile' | 'settings' | 'edit-profile' | 'admin' | 'song-lab' | 'photo-lab';

export type Media = {
  type: 'post' | 'reel' | 'image' | 'video' | 'album';
  url: string;
  user?: { name: string; avatar: string };
  likes?: number;
  comments?: number;
  mediaList?: { type: 'image' | 'video'; url: string }[];
  initialIndex?: number;
};

export type CachedUser = {
  uid: string;
  name: string;
  avatar: string;
  username?: string;
  isVerified?: boolean;
};

type AppState = {
  currentPage: PageType;
  setCurrentPage: (page: PageType) => void;
  currentUser: AppUser | null;
  setCurrentUser: (user: AppUser | null) => void;
  userCache: Record<string, CachedUser>;
  setUserInCache: (user: Partial<CachedUser> & { uid: string }) => void;
  viewingUser: any | null;
  setViewingUser: (user: any | null) => void;
  viewingMedia: Media | null;
  setViewingMedia: (media: Media | null) => void;
  viewingPost: any | null;
  setViewingPost: (post: any | null) => void;
  chatTheme: string;
  setChatTheme: (theme: string) => void;
  viewingStory: any | null;
  setViewingStory: (story: any | null) => void;
  viewingReel: any | null;
  setViewingReel: (reel: any | null) => void;
  viewingReelList: any[] | null;
  setViewingReelList: (list: any[] | null) => void;
  viewingReelContext: 'all' | string; // 'all' or userId
  setViewingReelContext: (ctx: 'all' | string) => void;
  activeChat: string | null;
  setActiveChat: (chatId: string | null) => void;
  showCreatePost: boolean;
  setShowCreatePost: (show: boolean) => void;
  showReelCamera: boolean;
  setShowReelCamera: (show: boolean) => void;
  isAuthenticated: boolean;
  setIsAuthenticated: (val: boolean) => void;
  isAuthLoading: boolean;
  setIsAuthLoading: (val: boolean) => void;
  navigationStack: PageType[];
  pushPage: (page: PageType) => void;
  backPage: () => void;
  popPage: () => void;
  highlightedCommentId: string | null;
  setHighlightedCommentId: (id: string | null) => void;
  highlightedPostId: string | null;
  setHighlightedPostId: (id: string | null) => void;
  showLikesList: boolean;
  setShowLikesList: (show: boolean) => void;
  targetLikesPostId: string | null;
  setTargetLikesPostId: (id: string | null) => void;
  showViewsList: boolean;
  setShowViewsList: (show: boolean) => void;
  targetViewsPostId: string | null;
  setTargetViewsPostId: (id: string | null) => void;
  showAnalytics: boolean;
  setShowAnalytics: (show: boolean) => void;
  targetAnalyticsPostId: string | null;
  setTargetAnalyticsPostId: (id: string | null) => void;
  notificationCount: number;
  setNotificationCount: (count: number) => void;
  messageCount: number;
  setMessageCount: (count: number) => void;
  lastCheckedActivity: number;
  setLastCheckedActivity: (time: number) => void;
  lastCheckedFollowers: number;
  setLastCheckedFollowers: (time: number) => void;
  cachedFeed: any[];
  setCachedFeed: (posts: any[]) => void;
  cachedReels: any[];
  setCachedReels: (reels: any[]) => void;
  feedScrollY: number;
  setFeedScrollY: (y: number) => void;
  reelsScrollY: number;
  setReelsScrollY: (y: number) => void;
  globalMuted: boolean;
  setGlobalMuted: (val: boolean) => void;
  miniChatUser: any | null;
  setMiniChatUser: (user: any | null) => void;
  cachedChatMessages: Record<string, any[]>;
  setCachedChatMessages: (updater: (prev: Record<string, any[]>) => Record<string, any[]>) => void;
  cachedProfilePosts: Record<string, any[]>;
  setCachedProfilePosts: (id: string, posts: any[]) => void;
  cachedSavedPosts: Record<string, any[]>;
  setCachedSavedPosts: (id: string, posts: any[]) => void;
  cachedConversations: any[];
  setCachedConversations: (updater: any[] | ((prev: any[]) => any[])) => void;
  cachedNotifications: any[];
  setCachedNotifications: (notifs: any[]) => void;
  cachedDiscovery: any[];
  setCachedDiscovery: (items: any[]) => void;
  followingIds: string[];
  setFollowingIds: (ids: string[]) => void;
  followerIds: string[];
  setFollowerIds: (ids: string[]) => void;
  isBottomNavHidden: boolean;
  setIsBottomNavHidden: (val: boolean) => void;
  isReelsCleanZoom: boolean;
  setIsReelsCleanZoom: (val: boolean) => void;
  uploadTask: { id: string; progress: number; title: string; type: 'post' | 'reel' | 'story'; status: 'uploading' | 'completed' | 'error' } | null;
  setUploadTask: (task: any) => void;
  selectedCreateSong: any | null;
  setSelectedCreateSong: (song: any | null) => void;
  selectedCreatePhoto: { url: string; title?: string; photographer?: string } | null;
  setSelectedCreatePhoto: (photo: { url: string; title?: string; photographer?: string } | null) => void;
  selectedCreateMode: 'reel' | 'post' | 'story' | null;
  setSelectedCreateMode: (mode: 'reel' | 'post' | 'story' | null) => void;
  activeCallState: {
    callId: string;
    otherUid?: string;
    otherName: string;
    otherAvatar: string;
    type: 'audio' | 'video';
    status: 'ringing' | 'accepted' | 'rejected' | 'ended';
    isCaller: boolean;
  } | null;
  setActiveCallState: (state: any) => void;
  navStyle: 'classic' | 'glass';
  setNavStyle: (style: 'classic' | 'glass') => void;
  profileStyle: 'design1' | 'design2';
  setProfileStyle: (style: 'design1' | 'design2') => void;
  reelsStyle: 'design1' | 'design2' | 'tiktok';
  setReelsStyle: (style: 'design1' | 'design2' | 'tiktok') => void;
  showAccountSwitcherModal: boolean;
  setShowAccountSwitcherModal: (show: boolean) => void;
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  appTheme: EffectiveTheme;
  setAppTheme: (theme: ThemePreference) => void;
  syncSystemTheme: (prefersDark?: boolean) => void;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  fontScale: 'compact' | 'standard' | 'comfortable';
  setFontScale: (scale: 'compact' | 'standard' | 'comfortable') => void;
  autoplayMedia: 'always' | 'wifi_only' | 'off';
  setAutoplayMedia: (mode: 'always' | 'wifi_only' | 'off') => void;
  dataSaverMode: boolean;
  setDataSaverMode: (val: boolean) => void;
  highQualityUploads: boolean;
  setHighQualityUploads: (val: boolean) => void;
  enterToSend: boolean;
  setEnterToSend: (val: boolean) => void;
  showTypingIndicator: boolean;
  setShowTypingIndicator: (val: boolean) => void;
  readReceipts: boolean;
  setReadReceipts: (val: boolean) => void;
  hiddenKeywords: string[];
  setHiddenKeywords: (keywords: string[]) => void;
  allowIncomingCalls: 'everyone' | 'friends' | 'no_one';
  setAllowIncomingCalls: (mode: 'everyone' | 'friends' | 'no_one') => void;
  autoMuteOnJoin: boolean;
  setAutoMuteOnJoin: (val: boolean) => void;
  newUserWelcomeName: string | null;
  setNewUserWelcomeName: (name: string | null) => void;
  isDesktopReelCommentsOpen: boolean;
  setIsDesktopReelCommentsOpen: (open: boolean) => void;
  reelEngagement: Record<string, {
    liked?: boolean;
    likesCount?: number;
    saved?: boolean;
    reposted?: boolean;
    repostsCount?: number;
    commentsCount?: number;
  }>;
  patchReelEngagement: (reelId: string, patch: {
    liked?: boolean;
    likesCount?: number;
    saved?: boolean;
    reposted?: boolean;
    repostsCount?: number;
    commentsCount?: number;
  }) => void;
};

const URL_PAGE_MAP: Record<string, PageType> = {
  home: 'home',
  feed: 'reels',
  reels: 'reels',
  search: 'search',
  explore: 'search',
  messages: 'messages',
  chat: 'messages',
  massage: 'messages',
  m: 'messages',
  notifications: 'notifications',
  create: 'create',
  profile: 'profile',
  user: 'profile',
  u: 'profile',
  settings: 'settings',
  'edit-profile': 'edit-profile',
  admin: 'admin',
  'song-lab': 'song-lab',
  songlab: 'song-lab',
  music: 'song-lab',
  'photo-lab': 'photo-lab',
  photolab: 'photo-lab',
  photos: 'photo-lab',
};

const pageFromPath = (raw?: string): PageType | null => {
  if (!raw) return null;
  try {
    const path = raw.includes('://') ? new URL(raw).pathname : raw;
    const first = path.replace(/^\/+/, '').split(/[/?#]/)[0].toLowerCase();
    return URL_PAGE_MAP[first] || null;
  } catch (e) {
    return null;
  }
};

const getInitialPage = (): PageType => {
  if (typeof window !== 'undefined') {
    const first = window.location.pathname
      .replace(/^\/+/, '')
      .split('/')[0]
      .toLowerCase();
    if (URL_PAGE_MAP[first]) return URL_PAGE_MAP[first];
    if (first) return 'home';
  }
  return 'home';
};

const getInitialActiveChat = (): string | null => {
  if (typeof window !== 'undefined') {
    const parts = window.location.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    const prefix = parts[0]?.toLowerCase();
    if ((prefix === 'messages' || prefix === 'chat' || prefix === 'm' || prefix === 'massage') && parts[1]) {
      return decodeURIComponent(parts[1]);
    }
  }
  return null;
};

const getInitialUserCache = (): Record<string, CachedUser> => {
  try {
    const raw = localStorage.getItem('userCache');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const getInitialCachedFeed = (): any[] => {
  try {
    const raw = localStorage.getItem('cachedFeed');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getInitialCachedReels = (): any[] => {
  try {
    const raw = localStorage.getItem('cachedReels');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getInitialChatMessages = (): Record<string, any[]> => {
  try {
    const raw = localStorage.getItem('cachedChatMessages');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const getInitialConversations = (): any[] => {
  try {
    const raw = localStorage.getItem('cachedConversations');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getInitialFollowingIds = (): string[] => {
  try {
    const raw = localStorage.getItem('followingIds');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getInitialFollowerIds = (): string[] => {
  try {
    const raw = localStorage.getItem('followerIds');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getInitialCurrentUser = (): AppUser | null => {
  try {
    const raw = localStorage.getItem('ennvo_last_active_user_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.uid && parsed?.name) return parsed as AppUser;
    }
  } catch {}
  return null;
};

const syncUrl = (page: PageType, user?: any, chat?: string | null) => {
  if (typeof window === 'undefined') return;
  try {
    let target = '/home';
    if (page === 'profile') {
      const u = user?.username || user?.uid;
      target = u ? `/user/${encodeURIComponent(u)}` : '/profile';
    } else if (page === 'messages') {
      target = chat ? `/messages/${encodeURIComponent(chat)}` : '/messages';
    } else if (page === 'reels') {
      target = '/feed';
    } else if (page === 'home') {
      target = '/home';
    } else {
      target = `/${page}`;
    }
    if (window.location.pathname !== target) {
      window.history.pushState({ page, user: user?.uid, chat }, '', target);
    }
  } catch (e) {}
};

export const useAppStore = create<AppState>((set) => ({
  currentPage: getInitialPage(),
  setCurrentPage: (page) => {
    sessionStorage.setItem('lastVisitedPage', page);
    set((state) => {
      syncUrl(page, state.viewingUser, state.activeChat);
      return { currentPage: page };
    });
  },
  currentUser: getInitialCurrentUser(),
  setCurrentUser: (user) => set((state) => {
    let nextCache = state.userCache;
    if (user && user.uid) {
      nextCache = {
        ...state.userCache,
        [user.uid]: {
          uid: user.uid,
          name: user.name,
          avatar: user.avatar,
          username: user.username,
          isVerified: user.isVerified
        }
      };
      try {
        localStorage.setItem('userCache', JSON.stringify(nextCache));
      } catch (e) {}
    }
    return { currentUser: user, isAuthenticated: !!user, isAuthLoading: false, userCache: nextCache };
  }),
  userCache: getInitialUserCache(),
  setUserInCache: (user) => set((state) => {
    if (!user || !user.uid) return state;
    const existing = state.userCache[user.uid] || {};
    const updatedUser = { ...existing, ...user } as CachedUser;
    const nextCache = { ...state.userCache, [user.uid]: updatedUser };
    try {
      localStorage.setItem('userCache', JSON.stringify(nextCache));
    } catch (e) {}
    return { userCache: nextCache };
  }),
  viewingUser: null,
  setViewingUser: (user) => set((state) => {
    let nextCache = state.userCache;
    if (user && user.uid) {
      nextCache = {
        ...state.userCache,
        [user.uid]: {
          uid: user.uid,
          name: user.name,
          avatar: user.avatar,
          username: user.username,
          isVerified: user.isVerified
        }
      };
      try {
        localStorage.setItem('userCache', JSON.stringify(nextCache));
      } catch (e) {}
      if (state.currentPage === 'profile') {
        syncUrl('profile', user, null);
      }
    }
    return { viewingUser: user, userCache: nextCache };
  }),
  viewingMedia: null,
  setViewingMedia: (media) => {
    if (media) try { window.history.pushState({ modal: 'media' }, ''); } catch (e) {}
    set({ viewingMedia: media });
  },
  viewingPost: null,
  setViewingPost: (post) => {
    if (post) try { window.history.pushState({ modal: 'post' }, ''); } catch (e) {}
    set({ viewingPost: post });
  },
  chatTheme: (typeof window !== 'undefined' && localStorage.getItem('chatTheme')) || 'bg-image',
  setChatTheme: (theme) => {
    try { localStorage.setItem('chatTheme', theme); } catch (e) {}
    set({ chatTheme: theme });
  },
  viewingStory: null,
  setViewingStory: (story) => {
    if (story) try { window.history.pushState({ modal: 'story' }, ''); } catch (e) {}
    set({ viewingStory: story });
  },
  viewingReel: null,
  setViewingReel: (reel) => {
    if (reel) try { window.history.pushState({ modal: 'reel' }, ''); } catch (e) {}
    set({ viewingReel: reel });
  },
  viewingReelList: null,
  setViewingReelList: (list) => set({ viewingReelList: list }),
  viewingReelContext: 'all',
  setViewingReelContext: (ctx) => set({ viewingReelContext: ctx }),
  activeChat: getInitialActiveChat(),
  setActiveChat: (chatId) => {
    if (chatId) {
      syncUrl('messages', null, chatId);
    } else {
      set((state) => {
        if (state.currentPage === 'messages') syncUrl('messages', null, null);
        return { activeChat: null };
      });
      return;
    }
    set({ activeChat: chatId });
  },
  showCreatePost: false,
  setShowCreatePost: (show) => {
    if (show) try { window.history.pushState({ modal: 'create' }, ''); } catch (e) {}
    set({ showCreatePost: show });
  },
  showReelCamera: false,
  setShowReelCamera: (show) => {
    if (show) try { window.history.pushState({ modal: 'reel-camera' }, ''); } catch (e) {}
    set({ showReelCamera: show });
  },
  isAuthenticated: !!getInitialCurrentUser(),
  setIsAuthenticated: (val) => set({ isAuthenticated: val }),
  isAuthLoading: false,
  setIsAuthLoading: (val) => set({ isAuthLoading: val }),
  navigationStack: ['home'],
  // Real history stack: every push keeps the pages underneath it, so the Android
  // back button walks back exactly the way the user came in (page -> previous
  // page -> navigation tab -> home -> exit).
  pushPage: (page) => set((state) => {
    if (state.currentPage === page) return state;
    syncUrl(page, state.viewingUser, state.activeChat);
    const stack = (state.navigationStack || ['home']).filter(Boolean);
    let newStack: PageType[];
    if (page === 'home') {
      newStack = ['home'];
    } else if (stack.length === 0) {
      newStack = ['home', page];
    } else if (stack[stack.length - 1] === page) {
      newStack = stack;
    } else {
      newStack = [...stack, page];
    }
    return {
      currentPage: page,
      navigationStack: newStack,
    };
  }),
  // Step back one page in the stack without ever landing twice on the same page.
  backPage: () => set((state) => {
    const stack: PageType[] = (state.navigationStack || ['home']).filter(Boolean);
    const next: PageType[] = stack.length > 1 ? stack.slice(0, -1) : ['home'];
    const target: PageType = next[next.length - 1] || 'home';
    if (target === state.currentPage) {
      return { navigationStack: next };
    }
    syncUrl(target, state.viewingUser, state.activeChat);
    return { currentPage: target, navigationStack: next };
  }),
  popPage: () => set((state) => {
    if (state.currentPage === 'edit-profile') {
      sessionStorage.setItem('lastVisitedPage', 'profile');
      syncUrl('profile', state.viewingUser, null);
      return { currentPage: 'profile', navigationStack: ['home', 'profile'] as PageType[] };
    }
    sessionStorage.setItem('lastVisitedPage', 'home');
    syncUrl('home', null, null);
    return { currentPage: 'home', navigationStack: ['home'] as PageType[] };
  }),
  highlightedCommentId: null,
  setHighlightedCommentId: (id) => set({ highlightedCommentId: id }),
  highlightedPostId: null,
  setHighlightedPostId: (id) => set({ highlightedPostId: id }),
  showLikesList: false,
  setShowLikesList: (show) => set({ showLikesList: show }),
  targetLikesPostId: null,
  setTargetLikesPostId: (id) => set({ targetLikesPostId: id }),
  showViewsList: false,
  setShowViewsList: (show) => set({ showViewsList: show }),
  targetViewsPostId: null,
  setTargetViewsPostId: (id) => set({ targetViewsPostId: id }),
  showAnalytics: false,
  setShowAnalytics: (show) => set({ showAnalytics: show }),
  targetAnalyticsPostId: null,
  setTargetAnalyticsPostId: (id) => set({ targetAnalyticsPostId: id }),
  notificationCount: 0,
  setNotificationCount: (count) => set({ notificationCount: count }),
  messageCount: 0,
  setMessageCount: (count) => set({ messageCount: count }),
  lastCheckedActivity: Number(localStorage.getItem('lastCheckedActivity')) || 0,
  setLastCheckedActivity: (time) => {
    localStorage.setItem('lastCheckedActivity', time.toString());
    set({ lastCheckedActivity: time });
  },
  lastCheckedFollowers: Number(localStorage.getItem('lastCheckedFollowers')) || 0,
  setLastCheckedFollowers: (time) => {
    localStorage.setItem('lastCheckedFollowers', time.toString());
    set({ lastCheckedFollowers: time });
  },
  cachedFeed: getInitialCachedFeed(),
  setCachedFeed: (posts) => set(() => {
    try {
      localStorage.setItem('cachedFeed', JSON.stringify(posts.slice(0, 30)));
    } catch (e) {}
    return { cachedFeed: posts };
  }),
  cachedReels: getInitialCachedReels(),
  setCachedReels: (reels) => set(() => {
    // The base64 thumbnails made this cache megabytes big, which blocked the
    // main thread on every snapshot. They are dropped from the cache.
    persist('cachedReels', trimReelsCache(reels), 1500);
    return { cachedReels: reels };
  }),
  feedScrollY: 0,
  setFeedScrollY: (y) => {
    set({ feedScrollY: y });
  },
  reelsScrollY: 0,
  setReelsScrollY: (y) => {
    set({ reelsScrollY: y });
  },
  globalMuted: false,
  setGlobalMuted: (val) => set({ globalMuted: val }),
  miniChatUser: null,
  setMiniChatUser: (user) => set({ miniChatUser: user }),
  cachedChatMessages: getInitialChatMessages(),
  setCachedChatMessages: (updater) => set((state) => {
    const next = updater(state.cachedChatMessages);
    // Debounced + trimmed: a new message no longer serialises the whole chat
    // cache on the main thread.
    persist('cachedChatMessages', trimChatCache(next), 1200);
    return { cachedChatMessages: next };
  }),
  cachedConversations: getInitialConversations(),
  setCachedConversations: (updater) => set((state) => {
    const next = typeof updater === 'function' ? updater(state.cachedConversations) : updater;
    persist('cachedConversations', next, 1200);
    return { cachedConversations: next };
  }),
  cachedProfilePosts: {},
  setCachedProfilePosts: (id, posts) => set((state) => ({ cachedProfilePosts: { ...state.cachedProfilePosts, [id]: posts } })),
  cachedSavedPosts: {},
  setCachedSavedPosts: (id, posts) => set((state) => ({ cachedSavedPosts: { ...state.cachedSavedPosts, [id]: posts } })),
  cachedNotifications: [],
  setCachedNotifications: (notifs) => set({ cachedNotifications: notifs }),
  cachedDiscovery: [],
  setCachedDiscovery: (items) => set({ cachedDiscovery: items }),
  followingIds: getInitialFollowingIds(),
  setFollowingIds: (ids) => {
    try { localStorage.setItem('followingIds', JSON.stringify(ids)); } catch (e) {}
    set({ followingIds: ids });
  },
  followerIds: getInitialFollowerIds(),
  setFollowerIds: (ids) => {
    try { localStorage.setItem('followerIds', JSON.stringify(ids)); } catch (e) {}
    set({ followerIds: ids });
  },
  isBottomNavHidden: false,
  setIsBottomNavHidden: (val) => set({ isBottomNavHidden: val }),
  isReelsCleanZoom: false,
  setIsReelsCleanZoom: (val) => set({ isReelsCleanZoom: val }),
  uploadTask: null,
  setUploadTask: (task) => set((state) => ({ uploadTask: typeof task === 'function' ? task(state.uploadTask) : task })),
  selectedCreateSong: null,
  setSelectedCreateSong: (song) => set({ selectedCreateSong: song }),
  selectedCreatePhoto: null,
  setSelectedCreatePhoto: (photo) => set({ selectedCreatePhoto: photo }),
  selectedCreateMode: null,
  setSelectedCreateMode: (mode) => set({ selectedCreateMode: mode }),
  activeCallState: null,
  setActiveCallState: (state) => set({ activeCallState: state }),
  navStyle: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_nav_style') as 'classic' | 'glass')) || 'glass',
  setNavStyle: (style) => {
    try { localStorage.setItem('ennvo_nav_style', style); } catch (e) {}
    set({ navStyle: style });
  },
  profileStyle: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_profile_style') as 'design1' | 'design2')) || 'design1',
  setProfileStyle: (style) => {
    try { localStorage.setItem('ennvo_profile_style', style); } catch (e) {}
    set({ profileStyle: style });
  },
  reelsStyle: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_reels_style') as 'design1' | 'design2' | 'tiktok')) || 'design1',
  setReelsStyle: (style) => {
    try { localStorage.setItem('ennvo_reels_style', style); } catch (e) {}
    set({ reelsStyle: style });
  },
  showAccountSwitcherModal: false,
  setShowAccountSwitcherModal: (show) => set({ showAccountSwitcherModal: show }),
  themePreference: getStoredThemePreference(),
  setThemePreference: (pref) => {
    const normalized = normalizeThemePreference(pref);
    const effective = resolveEffectiveTheme(normalized, getSystemPrefersDark());
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
      applyDocumentTheme(effective);
    } catch (e) {}
    set({ themePreference: normalized, appTheme: effective });
  },
  appTheme: resolveEffectiveTheme(getStoredThemePreference(), getSystemPrefersDark()),
  setAppTheme: (theme) => {
    const normalized = normalizeThemePreference(theme);
    const effective = resolveEffectiveTheme(normalized, getSystemPrefersDark());
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
      applyDocumentTheme(effective);
    } catch (e) {}
    set({ themePreference: normalized, appTheme: effective });
  },
  syncSystemTheme: (prefersDark) => {
    set((state) => {
      if (state.themePreference !== 'system') return state;
      const effective = resolveEffectiveTheme('system', prefersDark ?? getSystemPrefersDark());
      applyDocumentTheme(effective);
      return state.appTheme === effective ? state : { appTheme: effective };
    });
  },
  reducedMotion: typeof window !== 'undefined' && localStorage.getItem('ennvo_reduced_motion') === 'true',
  setReducedMotion: (val) => {
    try {
      localStorage.setItem('ennvo_reduced_motion', String(val));
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('reduce-motion', val);
      }
    } catch (e) {}
    set({ reducedMotion: val });
  },
  fontScale: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_font_scale') as 'compact' | 'standard' | 'comfortable')) || 'standard',
  setFontScale: (scale) => {
    try {
      localStorage.setItem('ennvo_font_scale', scale);
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-font-scale', scale);
      }
    } catch (e) {}
    set({ fontScale: scale });
  },
  autoplayMedia: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_autoplay_media') as 'always' | 'wifi_only' | 'off')) || 'always',
  setAutoplayMedia: (mode) => {
    try { localStorage.setItem('ennvo_autoplay_media', mode); } catch (e) {}
    set({ autoplayMedia: mode });
  },
  dataSaverMode: typeof window !== 'undefined' && localStorage.getItem('ennvo_data_saver') === 'true',
  setDataSaverMode: (val) => {
    try { localStorage.setItem('ennvo_data_saver', String(val)); } catch (e) {}
    set({ dataSaverMode: val });
  },
  highQualityUploads: typeof window !== 'undefined' ? localStorage.getItem('ennvo_hq_uploads') !== 'false' : true,
  setHighQualityUploads: (val) => {
    try { localStorage.setItem('ennvo_hq_uploads', String(val)); } catch (e) {}
    set({ highQualityUploads: val });
  },
  enterToSend: typeof window !== 'undefined' ? localStorage.getItem('ennvo_enter_to_send') !== 'false' : true,
  setEnterToSend: (val) => {
    try { localStorage.setItem('ennvo_enter_to_send', String(val)); } catch (e) {}
    set({ enterToSend: val });
  },
  showTypingIndicator: typeof window !== 'undefined' ? localStorage.getItem('ennvo_show_typing') !== 'false' : true,
  setShowTypingIndicator: (val) => {
    try { localStorage.setItem('ennvo_show_typing', String(val)); } catch (e) {}
    set({ showTypingIndicator: val });
  },
  readReceipts: typeof window !== 'undefined' ? localStorage.getItem('ennvo_read_receipts') !== 'false' : true,
  setReadReceipts: (val) => {
    try { localStorage.setItem('ennvo_read_receipts', String(val)); } catch (e) {}
    set({ readReceipts: val });
  },
  hiddenKeywords: (() => {
    try {
      if (typeof window === 'undefined') return [];
      const raw = localStorage.getItem('ennvo_hidden_keywords');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  })(),
  setHiddenKeywords: (keywords) => {
    try { localStorage.setItem('ennvo_hidden_keywords', JSON.stringify(keywords)); } catch (e) {}
    set({ hiddenKeywords: keywords });
  },
  allowIncomingCalls: (typeof window !== 'undefined' && (localStorage.getItem('ennvo_allow_calls') as 'everyone' | 'friends' | 'no_one')) || 'everyone',
  setAllowIncomingCalls: (mode) => {
    try { localStorage.setItem('ennvo_allow_calls', mode); } catch (e) {}
    set({ allowIncomingCalls: mode });
  },
  autoMuteOnJoin: typeof window !== 'undefined' && localStorage.getItem('ennvo_auto_mute_call') === 'true',
  setAutoMuteOnJoin: (val) => {
    try { localStorage.setItem('ennvo_auto_mute_call', String(val)); } catch (e) {}
    set({ autoMuteOnJoin: val });
  },
  newUserWelcomeName: typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('ennvo_new_user_welcome') : null,
  setNewUserWelcomeName: (name) => {
    try {
      if (name) sessionStorage.setItem('ennvo_new_user_welcome', name);
      else sessionStorage.removeItem('ennvo_new_user_welcome');
    } catch (e) {}
    set({ newUserWelcomeName: name });
  },
  isDesktopReelCommentsOpen: false,
  setIsDesktopReelCommentsOpen: (open) => set({ isDesktopReelCommentsOpen: open }),
  reelEngagement: {},
  patchReelEngagement: (reelId, patch) => set((state) => ({
    reelEngagement: {
      ...state.reelEngagement,
      [reelId]: {
        ...(state.reelEngagement[reelId] || {}),
        ...patch,
      },
    },
  })),
}));


