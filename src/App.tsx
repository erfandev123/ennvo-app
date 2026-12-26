import React, { useState, useCallback, memo, useEffect, useRef, lazy, Suspense } from 'react';
import { X, Heart, MessageCircle, Share2, Play, Pause, ArrowLeft, MoreHorizontal, Send, Bookmark, VolumeX, Volume2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Globe, ImageIcon, UserPlus, MapPin, Share, Trash2, Download, Music, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import GlobalSongPlayerBar from './components/GlobalSongPlayerBar';

// Heavy pages are split into their own chunks so a new user on a slow network
// never has to download the entire app before seeing anything.
const Home = lazy(() => import('./pages/Home'));
const Reels = lazy(() => import('./pages/Reels'));
const Messages = lazy(() => import('./pages/Messages'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const EditProfile = lazy(() => import('./pages/EditProfile'));
const Create = lazy(() => import('./pages/Create'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const Settings = lazy(() => import('./pages/Settings'));
const SongLab = lazy(() => import('./pages/SongLab'));
const PhotoLab = lazy(() => import('./pages/PhotoLab'));
import Auth from './pages/Auth';
// The admin console lives in its own folder (admin-console/) and is only ever
// downloaded when an administrator opens the admin screen. Normal users never
// receive this code, which keeps the app bundle small and the panel separate.
const AdminApp = lazy(() => import('../admin-console/src/AdminApp'));

import { CallOverlay } from './components/CallOverlay';
import { AccountSwitcherModal } from './components/AccountSwitcherModal';
import { SetPasswordModal } from './components/SetPasswordModal';
import { useAppStore, PageType } from './store';
import { onAuthChange } from './services/authService';
import { 
  FacebookPostSkeleton, 
  FacebookStorySkeleton, 
  FacebookReelSkeleton, 
  FacebookProfileSkeleton, 
  FacebookEditProfileSkeleton,
  FacebookMessageListSkeleton,
  FacebookNotificationSkeleton,
  FacebookSearchSkeleton,
  SongLabSkeleton,
  PhotoLabSkeleton,
  CreatePageSkeleton,
  SettingsSkeleton
} from './components/Skeletons';
import { setOnline } from './services/presenceService';
import { deleteStory } from './services/storyService';
import { subscribeReels } from './services/postService';
import { deviceNotification } from './services/deviceNotification';
import { formatTime, downloadMediaFile } from './utils';
import { buildStoryReplyPayload, createFloatingEmojiSpec, FloatingEmojiSpec } from './utils/pcUiUtils';
import { doc, onSnapshot, collection, query, where, limit } from 'firebase/firestore';
import { db, auth } from './firebase';
const ReelItem = lazy(() => import('./components/ReelItem').then(m => ({ default: m.ReelItem })));
const DesktopReelCommentsDrawer = lazy(() => import('./components/ReelItem').then(m => ({ default: m.DesktopReelCommentsDrawer })));
const SharePortal = lazy(() => import('./components/ReelItem').then(m => ({ default: m.SharePortal })));
const LikesList = lazy(() => import('./components/LikesList').then(m => ({ default: m.LikesList })));
const AnalyticsModal = lazy(() => import('./components/AnalyticsModal').then(m => ({ default: m.AnalyticsModal })));
const ReelCameraModal = lazy(() => import('./components/ReelCameraModal').then(m => ({ default: m.ReelCameraModal })));
const MediaViewerModal = lazy(() => import('./components/MediaViewerModal').then(m => ({ default: m.MediaViewerModal })));
const MiniChat = lazy(() => import('./components/MiniChat'));
import { UploadProgressBar } from './components/UploadProgressBar';
import { getPost } from './services/postService';
import { 
  startNotificationCenter, 
  stopNotificationCenter, 
  setInAppToastListener, 
  setActiveChatInCenter 
} from './services/notificationCenter';
import { initDeepLinkListeners } from './services/deepLinkService';
import { subscribeAppConfig, WebAppConfig } from './services/appConfigService';
import { PlatformNoticeHost } from './components/PlatformNoticeHost';
import { initTelemetryTracker, trackPageView, trackAuthLogin } from './utils/analyticsTracker';
import { ErrorBoundary, initGlobalErrorHandlers } from './components/ErrorBoundary';
import { 
  BannedSuspendedModal, 
  MaintenanceScreen, 
  BannedInfo 
} from './components/AppStatusModals';
import { applyRouteSEO } from './services/seoService';
import { shareContent } from './services/shareService';

import { playNotificationSound } from './services/soundService';

const playNotifChime = () => {
  playNotificationSound();
};

const InAppToaster = memo(() => {
  const { currentUser, setViewingMedia, setViewingReel, pushPage, setViewingUser, setHighlightedCommentId, setHighlightedPostId, setActiveChat, activeChat } = useAppStore(useShallow((s: any) => ({ currentUser: s.currentUser, setViewingMedia: s.setViewingMedia, setViewingReel: s.setViewingReel, pushPage: s.pushPage, setViewingUser: s.setViewingUser, setHighlightedCommentId: s.setHighlightedCommentId, setHighlightedPostId: s.setHighlightedPostId, setActiveChat: s.setActiveChat, activeChat: s.activeChat })));
  const [toast, setToast] = useState<any | null>(null);
  const timeoutRef = React.useRef<any>(null);

  const isUserTyping = useCallback(() => {
    if (typeof document === 'undefined') return false;
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') return true;
    if ((active as HTMLElement).isContentEditable) return true;
    return false;
  }, []);

  const lastToastRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const showToast = useCallback((t: any) => {
    // Suppress in-app toast if the user is actively typing, or if it's a
    // typing indicator event.
    if (!t || isUserTyping() || t.type === 'typing') return;
    // The conversation listener and the FCM forwarding can both announce the
    // same message. One toast per chat per 3 seconds is enough.
    const key = t.conversationId || t.url || `${t.actorName}|${t.content}`;
    const now = Date.now();
    if (key && lastToastRef.current.key === key && now - lastToastRef.current.at < 3000) return;
    lastToastRef.current = { key, at: now };
    setToast(t);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setToast(null), 4500);
  }, [isUserTyping]);

  useEffect(() => {
    setInAppToastListener(showToast);
    return () => setInAppToastListener(null);
  }, [showToast]);

  // Optional live in-app push event forwarding while the app is open.
  useEffect(() => {
    const handler = (event: Event) => {
      const d: any = (event as CustomEvent).detail || {};
      if (d.type === 'call') {
        // Instant full-screen incoming call, straight from the push. The
        // Firestore listener is the fallback when the push is delayed.
        try {
          (window as any).handleIncomingCall?.(
            d.name || d.title || 'Ennvo User',
            d.avatar || '',
            d.callType === 'video' ? 'video' : 'audio',
            d.callId || ''
          );
        } catch (e) {}
        return;
      }
      const isMessage = d.type === 'message';
      showToast({
        id: `${d.convId || d.url || 'fcm'}-${Date.now()}`,
        type: isMessage ? 'message' : 'activity',
        actorName: d.title || 'Ennvo',
        actorAvatar: d.avatar || '',
        content: d.body || '',
        conversationId: d.convId,
        url: d.url,
      });
    };
    (window as any).onFcmMessage = (raw: string) => {
      try {
        window.dispatchEvent(new CustomEvent('ennvo:fcm-inapp', { detail: JSON.parse(raw) }));
      } catch (e) {}
    };
    window.addEventListener('ennvo:fcm-inapp', handler);
    return () => {
      window.removeEventListener('ennvo:fcm-inapp', handler);
      try { delete (window as any).onFcmMessage; } catch (e) {}
    };
  }, [showToast]);

  if (!toast) return null;

  const hasMedia = toast.postMedia || toast.mediaUrl;
  const isVideo = hasMedia && (toast.postMedia?.includes('.mp4') || toast.postMedia?.includes('video') || toast.mediaUrl?.includes('.mp4') || toast.mediaUrl?.includes('video'));

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ y: -70, opacity: 0, scale: 0.92 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: -70, opacity: 0, scale: 0.92 }}
        transition={{ type: 'spring', damping: 24, stiffness: 340, mass: 0.6 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.35}
        onDragEnd={(_, info) => {
          if (info.offset.y < -20 || info.velocity.y < -250) {
            setToast(null);
          }
        }}
        className="fixed top-[max(calc(var(--app-safe-top)+8px),12px)] left-0 right-0 z-[350] flex justify-center pointer-events-none px-3 sm:px-4"
      >
        <div 
          className="bg-white/95 dark:bg-[#121824]/95 text-neutral-900 dark:text-white shadow-[0_16px_40px_rgba(14,165,233,0.18),0_4px_16px_rgba(0,0,0,0.06)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)] border border-sky-200/90 dark:border-sky-500/25 rounded-[26px] p-3.5 pointer-events-auto cursor-pointer max-w-[400px] w-full transition-transform relative overflow-hidden group backdrop-blur-2xl transform-gpu select-none"
          onClick={async () => {
             setToast(null);
             if (toast.type === 'message' || toast.type === 'typing') {
               setActiveChat(toast.conversationId);
               pushPage('messages');
             } else if (toast.postId) {
               try {
                 const post = await getPost(toast.postId);
                 if (toast.type === 'comment' || toast.type === 'reply' || toast.type === 'like' || toast.type === 'comment_like') {
                   setHighlightedPostId(toast.postId);
                   setHighlightedCommentId(toast.targetId);
                 }
                 if (post) {
                   if (post.type === 'reel' || post.media?.[0]?.includes('.mp4') || post.media?.[0]?.includes('video')) {
                      setViewingReel({ ...post, single: true });
                   } else if (post.media && post.media.length > 0) {
                      setViewingMedia({ url: post.media[0], type: 'post', user: { name: post.authorName, avatar: post.authorAvatar } });
                   } else {
                      pushPage('reels');
                   }
                 }
               } catch (e) {
                 console.error(e);
               }
             } else if (toast.url) {
               try {
                 const open = (window as any).__ennvoOpenLink;
                 if (typeof open === 'function') open(toast.url);
                 else window.location.assign(toast.url);
               } catch (e) {}
             } else {
               if (toast.actorId) {
                 setViewingUser({ uid: toast.actorId, name: toast.actorName, avatar: toast.actorAvatar });
                 pushPage('profile');
               }
             }
          }}
        >
          {/* Soft Sky Blue Ambient Backlight Glow */}
          <div className="absolute -top-12 -left-12 w-36 h-36 bg-sky-400/20 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-12 -right-12 w-36 h-36 bg-blue-500/15 rounded-full blur-2xl pointer-events-none" />

          {/* Pull-Up Grabber Bar */}
          <div className="w-8 h-1 rounded-full bg-sky-300/60 dark:bg-sky-500/40 mx-auto -mt-1 mb-2 pointer-events-none" />

          {/* Top App Brand Bar */}
          <div className="flex items-center justify-between px-0.5 mb-2 pointer-events-none">
            <div className="flex items-center space-x-1.5">
              <img 
                src="/icon-192.png?v=8" 
                alt="Ennvo" 
                className="w-4 h-4 rounded-full object-cover ring-1 ring-sky-300/40 shadow-xs" 
              />
              <span className="text-[10.5px] font-medium tracking-widest text-sky-600 dark:text-sky-400 uppercase">ENNVO</span>
            </div>
            <div className="flex items-center space-x-1">
              <span className="text-[10px] font-normal text-neutral-400 dark:text-neutral-400">now</span>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center min-w-0 flex-1">
              <div className="relative shrink-0 mr-3">
                <img 
                  src={toast.actorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(toast.actorName || 'User')}&background=random`} 
                  className="w-11 h-11 rounded-full object-cover border-2 border-white dark:border-neutral-800 shadow-sm ring-2 ring-sky-400/40" 
                  alt="avatar" 
                  referrerPolicy="no-referrer"
                />
                <div className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 bg-white dark:bg-neutral-900 rounded-full flex items-center justify-center shadow-xs border border-sky-100 dark:border-neutral-800 scale-95">
                  {toast.type === 'typing' ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-ping" />
                  ) : toast.type === 'message' ? (
                    <MessageCircle className="w-2.5 h-2.5 text-sky-500 fill-sky-500" />
                  ) : toast.type === 'like' ? (
                    <Heart className="w-2.5 h-2.5 text-[#0a84ff] fill-[#0a84ff]" />
                  ) : (
                    <Sparkles className="w-2.5 h-2.5 text-sky-500 fill-sky-500" />
                  )}
                </div>
              </div>

              {toast.type === 'typing' ? (
                <div className="flex-1 min-w-0 pr-2">
                  <h4 className="text-[13.5px] font-medium text-neutral-900 dark:text-white leading-tight truncate">
                    {toast.actorName || 'Friend'}
                  </h4>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <span className="text-[12px] font-normal text-sky-600 dark:text-sky-400 truncate">
                      typing a message...
                    </span>
                    <div className="flex items-center space-x-1 bg-sky-100 dark:bg-sky-950/60 px-1.5 py-0.5 rounded-full">
                      <span className="w-1 h-1 rounded-full bg-sky-500 animate-bounce [animation-delay:0ms]" />
                      <span className="w-1 h-1 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                      <span className="w-1 h-1 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
                    </div>
                  </div>
                </div>
              ) : toast.type === 'message' ? (
                <div className="flex-1 min-w-0 pr-2">
                  <h4 className="text-[13.5px] font-medium text-neutral-900 dark:text-white leading-tight truncate">
                    {toast.actorName || 'User'}
                  </h4>
                  <p className="text-[12px] font-normal text-neutral-600 dark:text-neutral-200 truncate leading-tight mt-0.5">
                    {toast.content}
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-w-0 pr-2">
                  <h4 className="text-[13.5px] font-medium text-neutral-900 dark:text-white leading-tight truncate">
                    {toast.actorName || 'User'}
                  </h4>
                  <p className="text-[12px] text-neutral-600 dark:text-neutral-200 font-normal leading-snug mt-0.5 truncate">
                    {toast.type === 'like' && 'liked your post'}
                    {toast.type === 'comment' && `commented: ${toast.content}`}
                    {toast.type === 'follow' && 'started following you'}
                    {toast.type === 'mention' && 'mentioned you'}
                    {toast.type === 'favorite' && 'saved your post'}
                    {(toast.type as string) === 'repost' && 'reposted your video'}
                    {!['like', 'comment', 'follow', 'mention', 'favorite', 'repost'].includes(toast.type as string) && (toast.content || 'New notification')}
                  </p>
                </div>
              )}
            </div>

            {/* Right Action / Media Box */}
            {toast.type === 'message' ? (
              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setToast(null);
                  setActiveChat(toast.conversationId);
                  pushPage('messages');
                }}
                className="text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 font-semibold text-[11.5px] px-3.5 py-1.5 rounded-full shrink-0 ml-2 transition-transform shadow-sm shadow-sky-500/25"
              >
                Reply
              </button>
            ) : hasMedia ? (
              <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-black/60 overflow-hidden relative shrink-0 ml-2 border border-sky-200/80 dark:border-white/20 shadow-xs flex items-center justify-center">
                {isVideo ? (
                  <>
                    <video 
                      src={`${hasMedia}#t=0.001`} 
                      className="w-full h-full object-cover" 
                      preload="metadata" 
                      muted 
                      playsInline
                    />
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center pointer-events-none">
                      <Play className="w-3.5 h-3.5 text-white fill-white drop-shadow-md" />
                    </div>
                  </>
                ) : (
                  <img 
                    src={hasMedia} 
                    className="w-full h-full object-cover" 
                    alt="Thumbnail" 
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>
            ) : null}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
});

import { useShallow } from 'zustand/react/shallow';

export default function App() {
  const { 
    currentPage, pushPage, 
    viewingMedia, setViewingMedia, 
    viewingStory, setViewingStory, 
    viewingReel, setViewingReel, 
    viewingReelList, setViewingReelList,
    viewingReelContext, setViewingReelContext,
    activeChat, showCreatePost, showReelCamera,
    showLikesList, showAnalytics, miniChatUser,
    isAuthenticated, isAuthLoading, 
    currentUser, setCurrentUser, 
    setNotificationCount,
    setMessageCount,
    isBottomNavHidden,
    popPage,
    cachedReels,
    appTheme,
    themePreference,
    syncSystemTheme,
    reducedMotion,
    fontScale
  } = useAppStore(useShallow((s: any) => ({
    currentPage: s.currentPage,
    pushPage: s.pushPage,
    viewingMedia: s.viewingMedia,
    setViewingMedia: s.setViewingMedia,
    viewingStory: s.viewingStory,
    setViewingStory: s.setViewingStory,
    viewingReel: s.viewingReel,
    setViewingReel: s.setViewingReel,
    viewingReelList: s.viewingReelList,
    setViewingReelList: s.setViewingReelList,
    viewingReelContext: s.viewingReelContext,
    setViewingReelContext: s.setViewingReelContext,
    activeChat: s.activeChat,
    showCreatePost: s.showCreatePost,
    showReelCamera: s.showReelCamera,
    showLikesList: s.showLikesList,
    showAnalytics: s.showAnalytics,
    miniChatUser: s.miniChatUser,
    isAuthenticated: s.isAuthenticated,
    isAuthLoading: s.isAuthLoading,
    currentUser: s.currentUser,
    setCurrentUser: s.setCurrentUser,
    setNotificationCount: s.setNotificationCount,
    setMessageCount: s.setMessageCount,
    isBottomNavHidden: s.isBottomNavHidden,
    popPage: s.popPage,
    cachedReels: s.cachedReels,
    appTheme: s.appTheme,
    themePreference: s.themePreference,
    syncSystemTheme: s.syncSystemTheme,
    reducedMotion: s.reducedMotion,
    fontScale: s.fontScale,
  })))

  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Network online/offline listener for TikTok/Facebook style offline browsing
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Tell the pages that are still mounted (the reels feed for example) that
  // they are not visible any more, so they can stop their sound.
  useEffect(() => {
    if (currentPage === 'home') return;
    try {
      window.dispatchEvent(new CustomEvent('ennvo:page-hidden'));
    } catch (e) {}
  }, [currentPage]);

  useEffect(() => {
    (window as any).openChat = (convId: string) => {
      if (!convId) return;
      const store = useAppStore.getState();
      store.pushPage('messages');
      store.setActiveChat(convId);
    };
  }, []);

  // Prefetch the next likely tab only on a healthy connection. On 2G/3G or
  // data-saver we skip this entirely so it never competes with real requests.
  useEffect(() => {
    if (!isAuthenticated) return;
    const conn = (navigator as any).connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;

    const timer = setTimeout(() => {
      if (currentPage === 'home') import('./pages/Messages');
      else if (currentPage === 'messages') import('./pages/Notifications');
    }, 4000);
    return () => clearTimeout(timer);
  }, [isAuthenticated, currentPage]);

  const [showGoogleSetPasswordModal, setShowGoogleSetPasswordModal] = useState(false);

  // Auto-prompt Google users who do not have a password set yet
  useEffect(() => {
    if (currentUser && isAuthenticated && (currentUser.authProvider === 'google' || !currentUser.hasPassword)) {
      const hasPrompted = sessionStorage.getItem(`ennvo_pw_prompt_${currentUser.uid}`);
      if (!hasPrompted && !currentUser.hasPassword) {
        sessionStorage.setItem(`ennvo_pw_prompt_${currentUser.uid}`, 'true');
        const timer = setTimeout(() => {
          setShowGoogleSetPasswordModal(true);
        }, 1800);
        return () => clearTimeout(timer);
      }
    }
  }, [currentUser, isAuthenticated]);

  // Live OS / Browser dark-mode synchronization when preference is 'system'
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    syncSystemTheme(mq.matches);
    const onChange = (e: MediaQueryListEvent) => syncSystemTheme(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [themePreference, syncSystemTheme]);

  // Meta theme-color synchronization for browsers
  useEffect(() => {
    const isDark = appTheme === 'dark' || currentPage === 'home' || currentPage === 'create' || !!viewingReel || !!viewingMedia;
    const targetColor = isDark ? '#000000' : '#ffffff';

    let metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (!metaThemeColor) {
      metaThemeColor = document.createElement('meta');
      metaThemeColor.setAttribute('name', 'theme-color');
      document.head.appendChild(metaThemeColor);
    }
    metaThemeColor.setAttribute('content', targetColor);
  }, [currentPage, appTheme, viewingReel, viewingMedia]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('reduce-motion', Boolean(reducedMotion));
    document.documentElement.setAttribute('data-font-scale', fontScale || 'standard');
  }, [reducedMotion, fontScale]);

  const [appConfig, setAppConfig] = useState<WebAppConfig | null>(null);
  const [bannedInfo, setBannedInfo] = useState<BannedInfo | null>(null);

  // 1. Initialize Error Handlers, Deep Links & Zero-Lag Telemetry
  useEffect(() => {
    initGlobalErrorHandlers();
    initDeepLinkListeners();
    return initTelemetryTracker(currentPage);
  }, []);

  const lastTrackedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (isAuthenticated && currentUser?.uid && lastTrackedUidRef.current !== currentUser.uid) {
      lastTrackedUidRef.current = currentUser.uid;
      trackAuthLogin(currentUser.authProvider || 'session', currentUser.uid);
    } else if (!isAuthenticated) {
      lastTrackedUidRef.current = null;
    }
  }, [isAuthenticated, currentUser?.uid, currentUser?.authProvider]);

  useEffect(() => {
    trackPageView(currentPage, currentUser?.uid);
  }, [currentPage, currentUser?.uid]);

  // 2. Listen for Remote Maintenance, Feature Flags, Global Notices & RTC Config
  useEffect(() => {
    const unsub = subscribeAppConfig((cfg) => {
      setAppConfig(cfg);
    });
    return () => unsub();
  }, []);

  // 3. Centralized Notification Center
  useEffect(() => {
    if (currentUser?.uid) {
      startNotificationCenter(currentUser.uid);
    } else {
      stopNotificationCenter();
    }
    return () => {
      stopNotificationCenter();
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    setActiveChatInCenter(activeChat);
  }, [activeChat]);

  // 4. Banned and Disabled Accounts Enforcement (PROMPT-1 Task 11)
  useEffect(() => {
    if (!currentUser?.uid) return;
    if (String(currentUser.uid).startsWith('demo-') || String(currentUser.uid).startsWith('demo_')) return;
    const unsub = onSnapshot(doc(db, 'users', currentUser.uid), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const status = data?.status;
        const bannedUntil = data?.bannedUntil;
        const isSuspended = status === 'suspended' && (!bannedUntil || bannedUntil > Date.now());
        const isBanned = status === 'banned';

        if (isBanned || isSuspended) {
          setBannedInfo({
            status: isBanned ? 'banned' : 'suspended',
            bannedUntil: bannedUntil,
            reason: data?.banReason || 'Violation of community safety standards',
          });
          auth.signOut();
        }
      }
    });
    return () => unsub();
  }, [currentUser?.uid]);

  useEffect(() => {
    // Keep history state stack populated for hardware back button (Capacitor & Web popstate)
    if (typeof window !== 'undefined' && !window.history.state) {
      window.history.pushState({ page: 'init' }, '');
    }

    const handleNavigationBack = () => {
      const store = useAppStore.getState();

      // 0. Dispatch custom 'appBackPress' event for open inline modals / sheets / comment boxes / share boxes
      const customEvent = new CustomEvent('appBackPress', { cancelable: true });
      const isHandled = !window.dispatchEvent(customEvent);
      if (isHandled) {
        // A modal or sheet handled the back press and closed itself!
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 1. Check viewing profile overlay
      if (store.viewingUser) {
        store.setViewingUser(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 2. Fullscreen overlays & modals
      if (store.viewingMedia) {
        store.setViewingMedia(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.viewingStory) {
        store.setViewingStory(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.viewingReel) {
        store.setViewingReel(null);
        store.setViewingReelList(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.showCreatePost) {
        store.setShowCreatePost(false);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.showReelCamera) {
        store.setShowReelCamera(false);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.showLikesList) {
        store.setShowLikesList(false);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.showViewsList) {
        store.setShowViewsList(false);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.showAnalytics) {
        store.setShowAnalytics(false);
        window.history.pushState({ page: 'init' }, '');
        return;
      }
      if (store.miniChatUser) {
        store.setMiniChatUser(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 3. If inside active chat in Messages -> return to chats list
      if (store.currentPage === 'messages' && store.activeChat) {
        store.setActiveChat(null);
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 4. Sub-pages / Detail views (e.g. edit-profile)
      if (store.currentPage === 'edit-profile') {
        store.popPage();
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 5. Walk back through the real page stack first (profile -> settings ->
      //    the tab the user came from ...), then fall through to home.
      const stack: string[] = (store.navigationStack || ['home']).filter(Boolean);
      if (stack.length > 1) {
        store.backPage();
        window.history.pushState({ page: 'init' }, '');
        return;
      }

      // 6. Main Navigation Tabs
      if (store.currentPage !== 'home') {
        store.backPage();
        window.history.pushState({ page: 'init' }, '');
      }
    };

    window.addEventListener('popstate', handleNavigationBack);
    return () => {
      window.removeEventListener('popstate', handleNavigationBack);
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !currentUser?.uid) return;
    if (String(currentUser.uid).startsWith('demo-') || String(currentUser.uid).startsWith('demo_')) return;
    
    // Request the device permission once. Push itself is delivered by the
    // native FCM service on Android and by the gateway; the old web FCM call
    // used a placeholder VAPID key and could never produce a working token.
    deviceNotification.requestPermission().catch(() => {});

    // NotificationCenter owns live activity notification dispatch (with the
    // actor avatar + exact target URL). This listener only keeps the tab badge
    // count in sync, so activities are never announced twice.
    const unsubscribeNotifs = onSnapshot(
      query(collection(db, 'notifications', currentUser.uid, 'items'), where('isRead', '==', false)),
      (snap) => setNotificationCount(snap.size),
      (err) => console.warn('Notif count error:', err)
    );

    const unsubscribeMessages = onSnapshot(query(collection(db, 'conversations'), where('participantIds', 'array-contains', currentUser.uid)), (snap) => {
      let total = 0;
      snap.docs.forEach(doc => {
        const data = doc.data();
        const unread = data.unreadCount?.[currentUser.uid] || 0;
        total += unread;

      });

      setMessageCount(total);
    }, (err) => console.warn('Msg count error:', err));

    const unsubscribeFollowing = onSnapshot(collection(db, 'users', currentUser.uid, 'following'), (snap) => {
      const ids = snap.docs.map(d => d.id);
      useAppStore.getState().setFollowingIds(ids);
    }, (err) => console.warn('Following count error:', err));

    const unsubscribeFollowers = onSnapshot(collection(db, 'users', currentUser.uid, 'followers'), (snap) => {
      const ids = snap.docs.map(d => d.id);
      useAppStore.getState().setFollowerIds(ids);
    }, (err) => console.warn('Followers count error:', err));

    return () => {
      unsubscribeNotifs();
      unsubscribeMessages();
      unsubscribeFollowing();
      unsubscribeFollowers();
    };
  }, [isAuthenticated, currentUser?.uid, setNotificationCount, setMessageCount]);

  useEffect(() => {
    const isAutostart = typeof window !== 'undefined' && (
      new URLSearchParams(window.location.search).get('autostart') === '1' ||
      sessionStorage.getItem('ennvo_autostart') === '1'
    );
    if (isAutostart && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('ennvo_autostart', '1');
    }

    const unsubscribe = onAuthChange((user) => {
      if (!user && isAutostart) {
        const store = useAppStore.getState();
        const demoUser: any = {
          uid: 'demo-preview-user',
          name: 'Alex Morgan',
          username: 'alexmorgan',
          email: 'alex@ennvo.app',
          avatar: 'https://ui-avatars.com/api/?name=Alex+Morgan&background=0a84ff&color=fff',
          bio: 'Exploring Ennvo',
          location: 'Dhaka, Bangladesh',
          locationCity: 'Dhaka',
          locationCountry: 'Bangladesh',
          locationCoords: { lat: 23.8103, lng: 90.4125 },
          followersCount: 120,
          followingCount: 45,
          isVerified: true,
          hasPassword: true,
          authProvider: 'password',
          highlights: [
            'https://picsum.photos/seed/ennvohl1/720/1280',
            'https://picsum.photos/seed/ennvohl2/720/1280',
          ],
          statusNote: 'Building clean interfaces in Dhaka',
        };
        const demoReels = [
          {
            id: 'demo-reel-1',
            authorId: 'demo-creator-1',
            authorName: 'Maya Lin',
            authorUsername: 'mayalin',
            authorAvatar: 'https://ui-avatars.com/api/?name=Maya+Lin&background=0ea5e9&color=fff',
            authorIsVerified: true,
            type: 'reel',
            location: 'Dhaka, Bangladesh',
            text: 'Morning sky glow & smooth 2D UI vibes ✨ #ennvo #design',
            media: ['https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'],
            thumbnailUrl: 'https://picsum.photos/seed/ennvoreel1/540/960',
            likes: ['u1', 'u2'],
            likesCount: 42,
            commentsCount: 3,
            repostsCount: 5,
            viewsCount: 1240,
            createdAt: { seconds: Math.floor(Date.now() / 1000) },
          },
          {
            id: 'demo-reel-2',
            authorId: 'demo-creator-2',
            authorName: 'Rafiul Islam',
            authorUsername: 'rafiul',
            authorAvatar: 'https://ui-avatars.com/api/?name=Rafiul+Islam&background=2563eb&color=fff',
            type: 'reel',
            location: 'Brahmanbaria, Bangladesh',
            text: 'City sunset cruise & evening breeze 🌊 #travel #reels',
            media: ['https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'],
            thumbnailUrl: 'https://picsum.photos/seed/ennvoreel2/540/960',
            likes: [],
            likesCount: 18,
            commentsCount: 1,
            repostsCount: 2,
            viewsCount: 680,
            createdAt: { seconds: Math.floor(Date.now() / 1000) - 3600 },
          },
          {
            id: 'demo-reel-3',
            authorId: 'demo-creator-3',
            authorName: 'Nadia Rahman',
            authorUsername: 'nadiarahman',
            authorAvatar: 'https://ui-avatars.com/api/?name=Nadia+Rahman&background=0284c7&color=fff',
            authorIsVerified: true,
            type: 'reel',
            location: 'Sylhet, Bangladesh',
            text: 'Minimal studio sound session & ambient beats 🎧 #music #studio',
            media: ['https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4'],
            thumbnailUrl: 'https://picsum.photos/seed/ennvoreel3/540/960',
            likes: ['u1'],
            likesCount: 95,
            commentsCount: 7,
            repostsCount: 11,
            viewsCount: 3420,
            createdAt: { seconds: Math.floor(Date.now() / 1000) - 7200 },
          },
        ];
        const demoPosts = [
          {
            id: 'demo-post-1',
            authorId: 'demo-creator-1',
            authorName: 'Maya Lin',
            authorUsername: 'mayalin',
            authorAvatar: '/images/ennvo-circle-64.png',
            authorIsVerified: true,
            type: 'post',
            location: 'Dhaka, Bangladesh',
            text: 'Three quiet frames from the morning — hills, desk, and golden river light. #photography #ennvo',
            media: [
              '/images/photo-lab/dhaka-sunset.jpg',
              '/images/photo-lab/minimal-desk.jpg',
              '/images/photo-lab/misty-hills.jpg',
            ],
            likes: [],
            likesCount: 42,
            commentsCount: 6,
            repostsCount: 4,
            createdAt: { seconds: Math.floor(Date.now() / 1000) - 600 },
          },
          {
            id: 'demo-post-2',
            authorId: 'demo-creator-2',
            authorName: 'Rafiul Islam',
            authorUsername: 'rafiul',
            authorAvatar: '/images/erfan.avif',
            type: 'post',
            location: 'Brahmanbaria, Bangladesh',
            text: 'Weekend set edited inside Photo Lab — rain reflections, studio warmth, coast breeze, and sunset boats.',
            media: [
              '/images/photo-lab/city-rain.jpg',
              '/images/photo-lab/studio-audio.jpg',
              '/images/photo-lab/coastal-waves.jpg',
              '/images/photo-lab/dhaka-sunset.jpg',
            ],
            likes: ['u1'],
            likesCount: 87,
            commentsCount: 12,
            repostsCount: 9,
            createdAt: { seconds: Math.floor(Date.now() / 1000) - 1800 },
          },
        ];
        const nowMs = Date.now();
        const demoConversations = [
          {
            id: 'demo-conv-1',
            participantIds: ['demo-preview-user', 'demo-creator-1'],
            participantNames: {
              'demo-preview-user': 'Alex Morgan',
              'demo-creator-1': 'Maya Lin',
            },
            participantAvatars: {
              'demo-preview-user': demoUser.avatar,
              'demo-creator-1': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
            },
            lastMessage: 'Just pushed the clean UI update — let me know how the glass input feels!',
            lastMessageType: 'text',
            lastSenderId: 'demo-creator-1',
            lastMessageTime: nowMs - 120_000,
            updatedAt: { toMillis: () => nowMs - 120_000 },
            unreadCount: { 'demo-preview-user': 1 },
          },
          {
            id: 'demo-conv-2',
            participantIds: ['demo-preview-user', 'demo-creator-2'],
            participantNames: {
              'demo-preview-user': 'Alex Morgan',
              'demo-creator-2': 'Rafiul Islam',
            },
            participantAvatars: {
              'demo-preview-user': demoUser.avatar,
              'demo-creator-2': 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
            },
            lastMessage: 'Riverfront sunset photos are ready whenever you want to review.',
            lastMessageType: 'text',
            lastSenderId: 'demo-creator-2',
            lastMessageTime: nowMs - 18 * 60_000,
            updatedAt: { toMillis: () => nowMs - 18 * 60_000 },
            unreadCount: { 'demo-preview-user': 0 },
          },
        ];
        const demoChatMessages: Record<string, any[]> = {
          'demo-conv-1': [
            {
              id: 'demo-msg-1',
              senderId: 'demo-creator-1',
              type: 'text',
              content: 'Hey Alex! Welcome back to Ennvo desktop.',
              createdAt: nowMs - 300_000,
              status: 'seen',
            },
            {
              id: 'demo-msg-2',
              senderId: 'demo-preview-user',
              type: 'text',
              content: 'Testing the draggable pane divider and smooth glass chat composer right now.',
              createdAt: nowMs - 210_000,
              status: 'seen',
            },
            {
              id: 'demo-msg-3',
              senderId: 'demo-creator-1',
              type: 'text',
              content: 'Just pushed the clean UI update — let me know how the glass input feels!',
              createdAt: nowMs - 120_000,
              status: 'delivered',
            },
          ],
          'demo-conv-2': [
            {
              id: 'demo-msg-4',
              senderId: 'demo-creator-2',
              type: 'text',
              content: 'Riverfront sunset photos are ready whenever you want to review.',
              createdAt: nowMs - 18 * 60_000,
              status: 'seen',
            },
          ],
        };
        if (store.cachedReels.length === 0) {
          store.setCachedReels(demoReels);
        }
        if (store.cachedFeed.length === 0) {
          store.setCachedFeed(demoPosts);
        }
        if (store.cachedDiscovery.length === 0) {
          store.setCachedDiscovery([...demoPosts, ...demoReels]);
        }
        const needsDemoChats =
          store.cachedConversations.length === 0 ||
          store.cachedConversations.some((c: any) => String(c.id).startsWith('demo-conv-') && !c.participantNames);
        if (needsDemoChats) {
          store.setCachedConversations(demoConversations);
          store.setCachedChatMessages(() => demoChatMessages);
        }
        setCurrentUser(demoUser);
        return;
      }

      setCurrentUser(user);
      if (user) {
        const privacy = localStorage.getItem('privacyMode');
        if (privacy !== 'private') {
          setOnline(user.uid);
        }
      }
    });
    return () => unsubscribe();
  }, [setCurrentUser]);

  const isNavHidden = isBottomNavHidden || 
    currentPage === 'create' || 
    currentPage === 'edit-profile' ||
    currentPage === 'settings' ||
    currentPage === 'admin' ||
    showCreatePost || 
    showReelCamera ||
    !!viewingStory || 
    !!viewingMedia || 
    !!viewingReel || 
    (currentPage === 'messages' && activeChat !== null && window.innerWidth < 768) ||
    currentPage === 'song-lab' ||
    currentPage === 'photo-lab' ||
    ((currentPage === 'search' || currentPage === 'notifications') && window.innerWidth < 768);

  const isSidebarHidden =
    currentPage === 'edit-profile' ||
    currentPage === 'admin' ||
    !!viewingStory || 
    !!viewingMedia || 
    !!viewingReel;

  const isReelsPage = currentPage === 'home';

  // Instant boot: only mount active page first; visited pages persist on navigation
  const [visitedPages, setVisitedPages] = useState<Set<PageType>>(
    () => new Set([currentPage])
  );

  useEffect(() => {
    setVisitedPages(prev => {
      if (prev.has(currentPage)) return prev;
      const updated = new Set(prev);
      updated.add(currentPage);
      return updated;
    });
  }, [currentPage]);

  // Synchronize SEO metadata and robots directives with SPA navigation
  useEffect(() => {
    applyRouteSEO(currentPage, {
      userName: currentUser?.name,
      isAuth: isAuthenticated,
    });
  }, [currentPage, currentUser?.name, isAuthenticated]);

  const getTopBarBgClass = useCallback(() => {
    if (viewingStory || viewingMedia || viewingReel || currentPage === 'home' || currentPage === 'create') {
      return 'bg-black';
    }
    if (appTheme === 'dark') {
      return 'bg-black';
    }
    return 'bg-white dark:bg-black';
  }, [viewingStory, viewingMedia, viewingReel, currentPage, appTheme]);

  const getBottomBarBgClass = useCallback(() => {
    if (viewingStory || viewingMedia || viewingReel || currentPage === 'home' || currentPage === 'create') {
      return 'bg-black';
    }
    if (appTheme === 'dark') {
      return 'bg-black';
    }
    return 'bg-white dark:bg-black';
  }, [viewingStory, viewingMedia, viewingReel, currentPage, appTheme]);

  if (!isAuthenticated && !isAuthLoading) {
    if (currentPage === 'admin') {
      return (
        <ErrorBoundary screenName="Ennvo Admin Console">
          <Suspense
            fallback={
              <div className="h-[100dvh] w-full flex items-center justify-center bg-slate-50 dark:bg-[#090b10] text-xs font-bold text-slate-500">
                Loading Ennvo Admin Console...
              </div>
            }
          >
            <AdminApp onExitAdmin={() => pushPage('home')} />
          </Suspense>
        </ErrorBoundary>
      );
    }
    return <Auth />;
  }

  return (
    <ErrorBoundary screenName="Ennvo">
      <div className="flex flex-col h-[100dvh] w-full text-neutral-900 dark:text-white overflow-hidden font-sans relative antialiased bg-black md:bg-white dark:md:bg-black select-none">
        
        {/* Main Middle Content Area */}
        <div className={`flex-1 w-full h-full flex overflow-hidden relative ${isReelsPage ? 'bg-black md:bg-white dark:md:bg-[#08080a]' : 'bg-white dark:bg-black'}`}>
          {/* Offline Status Pill - Informative TikTok/FB style banner */}
          {!isOnline && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[9999] px-3 py-1 bg-amber-500/90 backdrop-blur-md text-white text-[11px] font-semibold rounded-full shadow-md flex items-center space-x-1.5 pointer-events-none animate-in fade-in slide-in-from-top-2 duration-300">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>Offline Mode • Viewing Saved Content</span>
            </div>
          )}

          {!isSidebarHidden && (
            <Sidebar currentPage={currentPage} />
          )}
          {/* The messages screen owns a fixed, full-screen chat pane. A
              transform / will-change on an ancestor would make that `fixed`
              element relative to the page box, so the pane stopped short of
              the bottom and jumped when the nav bar disappeared. */}
          <main className={`w-full flex-1 h-full overflow-hidden relative ${currentPage === 'messages' ? '' : 'gpu-accelerated'}`}>
            <Suspense fallback={
              currentPage === 'home' ? (
                <FacebookReelSkeleton />
              ) : currentPage === 'profile' ? (
                <FacebookProfileSkeleton dark={appTheme === 'dark'} />
              ) : currentPage === 'edit-profile' ? (
                <FacebookEditProfileSkeleton dark={appTheme === 'dark'} />
              ) : currentPage === 'messages' ? (
                <div className="w-full h-full bg-white dark:bg-black max-w-[480px]">
                  <FacebookMessageListSkeleton dark={appTheme === 'dark'} />
                </div>
              ) : currentPage === 'search' ? (
                <div className="w-full h-full bg-white dark:bg-[#080a0f] md:pl-24 lg:pl-28">
                  <FacebookSearchSkeleton dark={appTheme === 'dark'} />
                </div>
              ) : currentPage === 'notifications' ? (
                <div className="w-full h-full bg-[#F3F8FF] dark:bg-black md:pl-28 lg:pl-32 pt-4">
                  <FacebookNotificationSkeleton dark={appTheme === 'dark'} />
                </div>
              ) : currentPage === 'song-lab' ? (
                <SongLabSkeleton dark={appTheme === 'dark'} />
              ) : currentPage === 'photo-lab' ? (
                <PhotoLabSkeleton dark={appTheme === 'dark'} />
              ) : currentPage === 'create' ? (
                <CreatePageSkeleton dark={appTheme === 'dark'} />
              ) : currentPage === 'settings' ? (
                <SettingsSkeleton dark={appTheme === 'dark'} />
              ) : (
                <div className="w-full h-full overflow-hidden bg-white dark:bg-black max-w-[620px] mx-auto pt-2 px-3 space-y-4">
                  <FacebookStorySkeleton dark={appTheme === 'dark'} />
                  <FacebookPostSkeleton dark={appTheme === 'dark'} />
                </div>
              )
            }>
              {Array.from(visitedPages).map((pageKey) => {
                const isActive = currentPage === pageKey;
                const pageFlagMap: Record<string, { flag: keyof NonNullable<WebAppConfig['flags']>; label: string }> = {
                  home: { flag: 'reelsEnabled', label: 'Reels' },
                  reels: { flag: 'homeEnabled', label: 'Home Feed' },
                  search: { flag: 'searchEnabled', label: 'Search' },
                  messages: { flag: 'messagesEnabled', label: 'Messages' },
                  notifications: { flag: 'notificationsEnabled', label: 'Notifications' },
                  create: { flag: 'createEnabled', label: 'Create & Upload' },
                  profile: { flag: 'profileEnabled', label: 'Profile' },
                  'song-lab': { flag: 'songLabEnabled', label: 'Song Lab' },
                  'photo-lab': { flag: 'photoLabEnabled', label: 'Photo Lab' },
                };
                const meta = pageFlagMap[pageKey];
                const isPagePaused = Boolean(
                  meta &&
                  appConfig?.flags &&
                  appConfig.flags[meta.flag] === false &&
                  !currentUser?.isAdmin
                );
                const pausedMessage =
                  (meta && appConfig?.flags?.disabledPageMessages?.[meta.flag]) ||
                  `Administrators have temporarily paused ${meta?.label || 'this page'} for updates.`;
                return (
                  <div 
                    key={pageKey} 
                    style={{ display: isActive ? 'block' : 'none', opacity: isActive ? 1 : 0 }}
                    className={`w-full h-full absolute inset-0 ${isActive ? 'z-10 pointer-events-auto opacity-100' : 'z-0 pointer-events-none opacity-0 hidden'} ${pageKey === 'messages' ? '' : 'transform-gpu'} ${pageKey === 'admin' ? 'overflow-y-auto' : ''}`}
                  >
                    {isPagePaused ? (
                      <div className="h-full flex items-center justify-center p-6 text-center bg-slate-50 dark:bg-[#090b10] text-slate-700 dark:text-slate-200">
                        <div className="max-w-sm bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-sm space-y-2.5">
                          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto text-lg font-black">
                            !
                          </div>
                          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{meta?.label} Paused</h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{pausedMessage}</p>
                        </div>
                      </div>
                    ) : (
                      <>
                        {pageKey === 'home' && <Reels />}
                        {pageKey === 'search' && <SearchPage />}
                        {pageKey === 'reels' && <Home />}
                        {pageKey === 'messages' && <Messages />}
                        {pageKey === 'notifications' && <Notifications />}
                        {pageKey === 'create' && (isActive ? <Create /> : null)}
                        {pageKey === 'profile' && <Profile />}
                        {pageKey === 'edit-profile' && (isActive ? <EditProfile /> : null)}
                        {pageKey === 'settings' && (isActive ? <Settings /> : null)}
                        {pageKey === 'song-lab' && <SongLab />}
                        {pageKey === 'photo-lab' && <PhotoLab />}
                        {pageKey === 'admin' && (isActive ? <AdminApp onExitAdmin={() => popPage()} /> : null)}
                      </>
                    )}
                  </div>
                );
              })}
            </Suspense>
          </main>
          {!isNavHidden && <BottomNav />}
          <GlobalSongPlayerBar currentPage={currentPage} />
        </div>

        <AccountSwitcherModal />
        <PlatformNoticeHost notice={appConfig?.notice} hidden={currentPage === 'admin'} />

      {/* Banned or Suspended Account Screen (PROMPT-1 Task 11) */}
      {bannedInfo && (
        <BannedSuspendedModal
          info={bannedInfo}
          onDismiss={() => {
            setBannedInfo(null);
            localStorage.clear();
            window.location.reload();
          }}
        />
      )}

      {/* Full-Screen / Scoped Maintenance Mode Screen */}
      {(() => {
        const maint = appConfig?.maintenance;
        if (!maint?.enabled || currentPage === 'admin') return null;
        if (maint.allowAdminAccess !== false && currentUser?.isAdmin) return null;
        const scope = maint.scope || 'full';
        const isAndroid =
          typeof window !== 'undefined' &&
          Boolean((window as any).Capacitor?.isNativePlatform?.() || /Android.*wv/i.test(navigator.userAgent));
        const applies =
          scope === 'full' ||
          (scope === 'android' && isAndroid) ||
          (scope === 'web' && !isAndroid);
        if (!applies) return null;
        return (
          <MaintenanceScreen
            title={maint.title}
            message={maint.message}
            estimatedEndAt={maint.estimatedEndAt}
            scope={scope}
          />
        );
      })()}

      {/* Global Media Viewer */}
      {viewingMedia && (
        <Suspense fallback={null}>
          <MediaViewerModal
            media={viewingMedia}
            onClose={() => setViewingMedia(null)}
          />
        </Suspense>
      )}

      {/* Global Story Viewer */}
      {viewingStory && (
        <StoryViewer story={viewingStory} onClose={() => setViewingStory(null)} />
      )}

      <InAppToaster />
      <UploadProgressBar />
      <Suspense fallback={null}>
        {showReelCamera && <ReelCameraModal />}
        {showLikesList && <LikesList />}
        {showAnalytics && <AnalyticsModal />}
        {miniChatUser && <MiniChat />}
      </Suspense>
      <ViewsList />
      <CallOverlay />
      <SetPasswordModal 
        isOpen={showGoogleSetPasswordModal} 
        onClose={() => setShowGoogleSetPasswordModal(false)} 
      />

      {/* Global Reel Viewer (Modal) */}
      {viewingReel && (
        <Suspense fallback={<div className="fixed inset-0 z-[100] bg-black" />}>
        <div className="fixed inset-0 z-[100] bg-black md:bg-[#f7faff] dark:md:bg-[#080a0f] flex items-center justify-center animate-in fade-in duration-200">
          <div
            className="hidden md:block pointer-events-none fixed top-0 left-0 right-0 h-[260px] bg-gradient-to-b from-sky-400/[0.12] via-blue-500/[0.04] to-transparent dark:from-blue-600/[0.18] dark:via-blue-900/[0.05] dark:to-transparent z-0"
            aria-hidden="true"
          />
          {/* Always visible prominent close button for PC & Mobile in top-left */}
          <button 
            type="button"
            onClick={() => {
              useAppStore.getState().setIsDesktopReelCommentsOpen(false);
              setViewingReel(null);
              setViewingReelList(null);
            }}
            className="fixed top-[max(calc(var(--app-safe-top)+12px),16px)] left-4 sm:top-6 sm:left-6 z-[160] p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md border border-white/20 transition-transform cursor-pointer flex items-center justify-center group"
            title="Close Reel"
            aria-label="Close Reel"
          >
            <X className="w-5.5 h-5.5 text-white stroke-[2.5]" />
          </button>
          <GlobalReelModalContent
            viewingReel={viewingReel}
            viewingReelList={viewingReelList}
            viewingReelContext={viewingReelContext}
            cachedReels={cachedReels}
            onClose={() => {
              useAppStore.getState().setIsDesktopReelCommentsOpen(false);
              setViewingReel(null);
              setViewingReelList(null);
            }}
          />
        </div>
        </Suspense>
      )}
      </div>
    </ErrorBoundary>
  );
}

function ViewsList() {
  const { showViewsList, setShowViewsList, targetViewsPostId, setTargetViewsPostId, setViewingUser, pushPage } = useAppStore(useShallow((s: any) => ({ showViewsList: s.showViewsList, setShowViewsList: s.setShowViewsList, targetViewsPostId: s.targetViewsPostId, setTargetViewsPostId: s.setTargetViewsPostId, setViewingUser: s.setViewingUser, pushPage: s.pushPage })));
  const [viewers, setViewers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (showViewsList && targetViewsPostId) {
      setLoading(true);
      const fetchViewers = async () => {
        try {
          const { getDocs, collection, doc, getDoc } = await import('firebase/firestore');
          const viewsCol = collection(db, 'posts', targetViewsPostId, 'views');
          const snapshot = await getDocs(viewsCol);
          const userIds = snapshot.docs.map(d => d.id);
          
          const userPromises = userIds.map(async (uid) => {
            const userDoc = await getDoc(doc(db, 'users', uid));
            const data = userDoc.data();
            return data ? { uid, ...data } : null;
          });
          
          const users = (await Promise.all(userPromises)).filter(Boolean);
          setViewers(users as any[]);
        } catch (err) {
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      fetchViewers();
    }
  }, [showViewsList, targetViewsPostId]);

  return (
    <AnimatePresence>
      {showViewsList && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setShowViewsList(false)}>
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white rounded-3xl w-full max-w-sm h-full max-h-[500px] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-gray-50 bg-white">
              <div className="flex items-center space-x-2">
                <Play className="w-5 h-5 text-blue-500 fill-blue-500" />
                <h3 className="font-normal text-gray-900 tracking-tight">Views</h3>
              </div>
              <button onClick={() => setShowViewsList(false)} className="p-2 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 animate-pulse">
                  <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
                  <p className="text-sm text-gray-400">Loading viewers...</p>
                </div>
              ) : viewers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                  <Globe className="w-12 h-12 opacity-10 mb-2" />
                  <p className="text-sm">No views yet</p>
                </div>
              ) : (
                viewers.map((user) => (
                  <div key={user.uid} className="flex items-center space-x-3 p-3 hover:bg-gray-50 rounded-2xl cursor-pointer" onClick={() => { setViewingUser(user); pushPage('profile'); setShowViewsList(false); }}>
                    <img src={user.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=random`} className="w-11 h-11 rounded-full object-cover" alt={user.name} referrerPolicy="no-referrer" />
                    <span className="font-normal text-gray-900">{user.name}</span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

const StoryViewer = memo(({ story, onClose }: { story: any, onClose: () => void }) => {
  const [storiesList, setStoriesList] = useState<any[]>([story]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const { currentUser, pushPage, setActiveChat } = useAppStore(useShallow((s: any) => ({ currentUser: s.currentUser, pushPage: s.pushPage, setActiveChat: s.setActiveChat })));
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const [duration, setDuration] = useState(15000); // Default 15s
  const [replyText, setReplyText] = useState('');
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmojiSpec[]>([]);
  const [isLiked, setIsLiked] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [isSongSaved, setIsSongSaved] = useState(false);
  const [songToast, setSongToast] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);
  const emojiSeedRef = useRef(0);

  const spawnFloatingEmojiBurst = useCallback((emoji: string, count = 3) => {
    const newSpecs: FloatingEmojiSpec[] = [];
    for (let i = 0; i < count; i++) {
      emojiSeedRef.current += 1;
      newSpecs.push(createFloatingEmojiSpec(emoji, emojiSeedRef.current));
    }
    setFloatingEmojis((prev) => [...prev.slice(-15), ...newSpecs]);
    const maxDuration = Math.max(...newSpecs.map((s) => s.durationMs));
    setTimeout(() => {
      const ids = new Set(newSpecs.map((s) => s.id));
      setFloatingEmojis((prev) => prev.filter((item) => !ids.has(item.id)));
    }, maxDuration + 120);
  }, []);

  useEffect(() => {
    const uid = String(currentUser?.uid || '');
    if (uid.startsWith('demo-') || uid.startsWith('demo_') || String(story?.id || '').startsWith('demo-')) {
      return;
    }
    let unsub: (() => void) | null = null;
    import('./services/storyService').then((s) => {
      unsub = s.subscribeStories((fetchedStories) => {
        if (fetchedStories && fetchedStories.length > 0) {
          const targetAuthorId = story.authorId || story.authorUID || story.userId;
          const authorStories = fetchedStories.filter((st) => {
            const stAuthorId = st.authorId || (st as any).authorUID || (st as any).userId;
            return targetAuthorId && stAuthorId && targetAuthorId === stAuthorId;
          });

          const finalGroup = authorStories.length > 0 ? authorStories : [story];
          setStoriesList(finalGroup);
          const foundIdx = finalGroup.findIndex((st) => st.id === story.id);
          if (foundIdx !== -1) {
            setCurrentIndex(foundIdx);
          }
        }
      });
    });
    return () => {
      if (unsub) unsub();
    };
  }, [story.id, story.authorId, currentUser?.uid]);

  const currentStory = storiesList[currentIndex] || story;

  const handleSaveSong = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const songTitle = currentStory.songTitle || currentStory.songInfo?.title || 'Story Audio';
    const songUrl = currentStory.songUrl || currentStory.songInfo?.url;
    if (!songUrl) return;

    try {
      const { toggleSongFavorite } = await import('./services/postService');
      const songId = currentStory.songId || currentStory.songInfo?.id || `story_song_${currentStory.id}`;
      const newSaved = !isSongSaved;
      setIsSongSaved(newSaved);
      if (currentUser?.uid) {
        await toggleSongFavorite(songId, currentUser.uid, {
          title: songTitle,
          artist: currentStory.authorName || 'Artist',
          url: songUrl
        });
      }
      setSongToast(newSaved ? '🎵 Song saved to library!' : 'Song removed from library');
      setTimeout(() => setSongToast(null), 2500);
    } catch (err) {
      console.error('Failed to save song:', err);
    }
  };

  const handleNext = useCallback(() => {
    if (currentIndex < storiesList.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setProgress(0);
    } else {
      onClose();
    }
  }, [currentIndex, storiesList.length, onClose]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [currentIndex]);

  const handleDelete = async () => {
    if (!currentStory?.id) return;
    try {
      const { deleteStory } = await import('./services/storyService');
      await deleteStory(currentStory.id);
      if (storiesList.length > 1) {
        handleNext();
      } else {
        onClose();
      }
    } catch (err: any) {
      setSongToast(err?.message || 'Failed to delete story. Please try again.');
      setTimeout(() => setSongToast(null), 3000);
    }
  };

  const handleSendReply = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || !currentUser || currentUser.uid === currentStory.authorId) return;
    try {
      const { createConversation, sendMessage, createClientMessageId } = await import('./services/chatService');
      const convId = await createConversation(
        [currentUser.uid, currentStory.authorId],
        {
          [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
          [currentStory.authorId]: { name: currentStory.authorName || currentStory.name, avatar: currentStory.authorAvatar || currentStory.avatar }
        }
      );
      const storyReplyAttachment = buildStoryReplyPayload(currentStory);
      await sendMessage(
        convId,
        currentUser.uid,
        'text',
        trimmed,
        undefined,
        undefined,
        storyReplyAttachment,
        { clientMessageId: createClientMessageId(currentUser.uid) }
      );
      setReplyText('');
      setActiveChat(convId);
      pushPage('messages');
      onClose();
    } catch (e) {
      console.error(e);
    }
  };

  const handleReact = async () => {
    if (!currentUser || currentUser.uid === currentStory.authorId) return;
    setIsLiked(prev => !prev);
    spawnFloatingEmojiBurst('❤️', 4);
    try {
      const { createConversation, sendMessage, createClientMessageId } = await import('./services/chatService');
      const convId = await createConversation(
        [currentUser.uid, currentStory.authorId],
        {
          [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
          [currentStory.authorId]: { name: currentStory.authorName || currentStory.name, avatar: currentStory.authorAvatar || currentStory.avatar }
        }
      );
      const storyReplyAttachment = buildStoryReplyPayload(currentStory);
      await sendMessage(
        convId,
        currentUser.uid,
        'text',
        '❤️',
        undefined,
        undefined,
        storyReplyAttachment,
        { clientMessageId: createClientMessageId(currentUser.uid) }
      );
    } catch (_) {}
  };

  const handleShare = async () => {
    const mode = await shareContent({
      title: `Story by ${currentStory.authorName || currentStory.name}`,
      text: currentStory.text || 'Check out this story on Ennvo!',
      url: `https://ennvo.vercel.app/story/${currentStory.id || ''}`,
    });
    if (!mode) setShowShareModal(true);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && !isTypingTarget) {
        handleNext();
      } else if (e.key === 'ArrowLeft' && !isTypingTarget) {
        handlePrev();
      } else if (e.key === ' ' && !isTypingTarget) {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };
    const handleBack = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('appBackPress', handleBack);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('appBackPress', handleBack);
    };
  }, [onClose, handleNext, handlePrev]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
      if (isPaused) {
        videoRef.current.pause();
      } else {
        videoRef.current.play().catch(() => {});
      }
    }
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
      if (isPaused) {
        audioRef.current.pause();
      } else {
        audioRef.current.play().catch(() => {});
      }
    }
  }, [isPaused, isMuted, currentIndex]);

  useEffect(() => {
    if (isPaused) return;
    let interval: any;
    const startOffset = (progress / 100) * duration;
    const startTime = Date.now() - startOffset;
    
    interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const newProgress = (elapsed / duration) * 100;
      if (newProgress >= 100) {
        clearInterval(interval);
        handleNext();
      } else {
        setProgress(newProgress);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [handleNext, duration, currentIndex, isPaused]);

  const onVideoLoaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    setDuration(e.currentTarget.duration * 1000);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const deltaX = touchEndX - touchStartX.current;
    touchStartX.current = null;
    if (deltaX < -40) {
      handleNext();
    } else if (deltaX > 40) {
      handlePrev();
    }
  };

  const hasSong = Boolean(currentStory.songTitle || currentStory.songInfo?.title || currentStory.songArtist);

  const quickEmojis = ['❤️', '🔥', '😂', '👏', '😍', '😮'];

  const handleQuickEmoji = async (emoji: string) => {
    spawnFloatingEmojiBurst(emoji, 3);
    if (!currentUser || currentUser.uid === currentStory.authorId) return;
    try {
      const { createConversation, sendMessage, createClientMessageId } = await import('./services/chatService');
      const convId = await createConversation(
        [currentUser.uid, currentStory.authorId],
        {
          [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
          [currentStory.authorId]: { name: currentStory.authorName || currentStory.name, avatar: currentStory.authorAvatar || currentStory.avatar }
        }
      );
      const storyReplyAttachment = buildStoryReplyPayload(currentStory);
      await sendMessage(
        convId,
        currentUser.uid,
        'text',
        emoji,
        undefined,
        undefined,
        storyReplyAttachment,
        { clientMessageId: createClientMessageId(currentUser.uid) }
      );
    } catch (_) {}
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black sm:bg-neutral-950/90 sm:backdrop-blur-2xl p-0 sm:p-6 select-none"
    >
      {/* Toast for Song Saved */}
      {songToast && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[150] bg-neutral-900/95 text-white text-xs font-normal px-4 py-2 rounded-full shadow-xl border border-white/15 backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200">
          {songToast}
        </div>
      )}

      {/* PC Floating Close Button */}
      <button 
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }} 
        className="hidden sm:flex fixed top-6 right-6 z-[160] w-10 h-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 shadow-lg backdrop-blur-xl transition-colors cursor-pointer"
        title="Close Story (Esc)"
        aria-label="Close Story"
      >
        <X className="w-5 h-5 stroke-[2]" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:w-auto flex items-center justify-center sm:gap-5 relative"
      >
        {/* PC Left Previous Chevron */}
        {currentIndex > 0 && (
          <button
            type="button"
            onClick={handlePrev}
            className="hidden sm:flex w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 backdrop-blur-xl items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Previous Story"
            aria-label="Previous Story"
          >
            <ChevronLeft className="w-5 h-5 stroke-[2]" />
          </button>
        )}

        {/* Main Full-Bleed Story Canvas (Mobile edge-to-edge, PC crisp rounded glass frame) */}
        <div 
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className="w-full h-full sm:w-[400px] md:w-[420px] sm:h-[min(calc(100vh-48px),820px)] sm:max-h-[92vh] bg-black sm:rounded-[32px] overflow-hidden relative shadow-[0_24px_64px_rgba(0,0,0,0.45)] sm:border sm:border-white/15 flex flex-col justify-between my-auto mx-auto"
        >
          {/* Top Segmented Progress Bar */}
          <div className="absolute top-[max(calc(var(--app-safe-top)+8px),12px)] left-3 right-3 flex space-x-1.5 z-40">
            {storiesList.map((st, idx) => (
              <div key={st.id || idx} className="h-[3px] bg-white/25 rounded-full flex-1 overflow-hidden backdrop-blur-xs">
                <div 
                  className="h-full bg-white rounded-full transition-all duration-50" 
                  style={{ 
                    width: idx < currentIndex ? '100%' : idx === currentIndex ? `${progress}%` : '0%' 
                  }}
                />
              </div>
            ))}
          </div>

          {/* Top Header: Creator Info & Controls */}
          <div className="absolute top-[max(calc(var(--app-safe-top)+20px),24px)] left-3 right-3 flex items-center justify-between z-40">
            {/* Creator Pill */}
            <div className="flex items-center space-x-2 bg-black/40 backdrop-blur-md border border-white/15 pl-1.5 pr-3 py-1.5 rounded-full shadow-sm max-w-[80%] min-w-0">
              <div className="p-[1.5px] rounded-full bg-gradient-to-tr from-sky-400 via-[#0a84ff] to-indigo-500 shrink-0">
                <img 
                  src={currentStory.authorAvatar || currentStory.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentStory.authorName || currentStory.name)}&background=random`} 
                  className="w-7 h-7 rounded-full border border-black/40 object-cover" 
                  alt="Avatar" 
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="flex flex-col min-w-0 pr-1">
                <span className="text-white font-medium text-[13px] truncate">{currentStory.authorName || currentStory.name}</span>
                <span className="text-white/70 text-[10px] font-normal">{currentStory.createdAt ? formatTime(currentStory.createdAt) : 'Just now'}</span>
              </div>

              {/* Song Pill */}
              {hasSong && (
                <button
                  type="button"
                  onClick={handleSaveSong}
                  className="flex items-center space-x-1 bg-white/20 hover:bg-white/30 backdrop-blur-md px-2 py-0.5 rounded-full border border-white/25 text-white transition-transform shrink-0 cursor-pointer shadow-xs max-w-[120px]"
                  title="Click to save song"
                >
                  <Music className="w-2.5 h-2.5 text-sky-300 animate-spin [animation-duration:5s] shrink-0" />
                  <span className="text-[10px] font-normal truncate max-w-[70px]">
                    {currentStory.songTitle || currentStory.songInfo?.title || 'Audio'}
                  </span>
                  <Bookmark className={`w-2.5 h-2.5 shrink-0 ${isSongSaved ? 'text-amber-300 fill-amber-300' : 'text-white/80'}`} />
                </button>
              )}
            </div>

            {/* Right Header Controls */}
            <div className="flex items-center space-x-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPaused((prev) => !prev);
                }}
                title={isPaused ? 'Play Story (Space)' : 'Pause Story (Space)'}
                aria-label={isPaused ? 'Play Story' : 'Pause Story'}
                className="w-8 h-8 bg-black/40 hover:bg-white/25 rounded-full flex items-center justify-center transition-all text-white backdrop-blur-md border border-white/15 shadow-sm cursor-pointer"
              >
                {isPaused ? <Play className="w-3.5 h-3.5 fill-white" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMuted((prev) => !prev);
                }}
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                className="w-8 h-8 bg-black/40 hover:bg-white/25 rounded-full flex items-center justify-center transition-all text-white backdrop-blur-md border border-white/15 shadow-sm cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              {(currentUser?.uid && (currentUser.uid === currentStory.authorId || currentUser.uid === currentStory.authorUID || currentUser.uid === currentStory.userId)) && (
                <button 
                  type="button"
                  onClick={handleDelete} 
                  title="Delete Story" 
                  aria-label="Delete Story"
                  className="w-8 h-8 bg-black/40 hover:bg-red-500/80 rounded-full flex items-center justify-center transition-all text-white backdrop-blur-md border border-white/15 shadow-sm cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button 
                type="button"
                onClick={onClose} 
                title="Close" 
                aria-label="Close Story"
                className="w-8 h-8 bg-black/40 hover:bg-white/25 rounded-full flex items-center justify-center transition-all text-white backdrop-blur-md border border-white/15 shadow-sm cursor-pointer sm:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Audio Element if Story has music */}
          {currentStory.songUrl && currentStory.type !== 'video' && (
            <audio ref={audioRef} src={currentStory.songUrl} autoPlay loop playsInline muted={isMuted} className="hidden" />
          )}

          {/* Story Media */}
          {currentStory.type === 'video' || (currentStory.mediaUrl && (currentStory.mediaUrl.match(/\.(mp4|webm|mov|m4v|ogg|3gp)($|#|\?)/i) || currentStory.mediaUrl.includes('/stories/') || currentStory.mediaUrl.includes('video'))) ? (
            <video 
              ref={videoRef}
              src={currentStory.mediaUrl || currentStory.bg} 
              autoPlay 
              playsInline 
              muted={isMuted}
              // @ts-ignore
              webkit-playsinline="true"
              // @ts-ignore
              x5-playsinline="true"
              poster={currentStory.thumbnailUrl || undefined}
              preload="auto"
              onLoadedMetadata={onVideoLoaded}
              onCanPlay={() => {
                if (!isPaused) videoRef.current?.play().catch(() => {});
              }}
              className="w-full h-full object-cover" 
            />
          ) : !currentStory.mediaUrl && !currentStory.bg && currentStory.text ? (
            <div className="w-full h-full flex flex-col items-center justify-center px-8 py-20 text-center bg-gradient-to-br from-[#0a84ff] via-blue-600 to-indigo-700 relative overflow-hidden">
              <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-white/15 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-64 h-64 rounded-full bg-sky-300/20 blur-3xl pointer-events-none" />
              <div className="relative z-10 max-w-[320px] rounded-[28px] bg-white/12 backdrop-blur-xl border border-white/20 px-6 py-7 shadow-[0_20px_50px_rgba(0,0,0,0.22)]">
                <p className="text-white text-[22px] sm:text-[24px] leading-relaxed font-medium tracking-[-0.01em] break-words">
                  {currentStory.text}
                </p>
              </div>
            </div>
          ) : (
            <img 
              src={currentStory.mediaUrl || currentStory.bg || `https://picsum.photos/seed/${currentStory.id}/800/1600`} 
              className="w-full h-full object-cover" 
              alt="Story content" 
              referrerPolicy="no-referrer"
            />
          )}

          {/* Left / Right Tap Zones for Navigation */}
          <div className="absolute inset-0 flex z-20 pointer-events-auto">
            <div onClick={handlePrev} className="w-[35%] h-[75%] my-auto cursor-pointer" title="Previous Story" />
            <div className="w-[30%] h-[75%] my-auto" />
            <div onClick={handleNext} className="w-[35%] h-[75%] my-auto cursor-pointer" title="Next Story" />
          </div>

          {/* Smooth 60fps Compositor-Only Floating Reaction Emojis */}
          {floatingEmojis.length > 0 && (
            <div className="absolute inset-0 z-[60] pointer-events-none overflow-hidden">
              {floatingEmojis.map((item) => (
                <span
                  key={item.id}
                  className="story-emoji-float absolute bottom-28 text-4xl sm:text-[42px] select-none"
                  style={{
                    left: `${item.xPercent}%`,
                    ['--drift-x' as any]: `${item.driftX}px`,
                    ['--float-duration' as any]: `${item.durationMs}ms`,
                    ['--emoji-scale' as any]: item.scale,
                  }}
                >
                  {item.emoji}
                </span>
              ))}
            </div>
          )}

          {/* Bottom Floating Area: Quick Emojis + Modern Reply Input Bar */}
          <div className="absolute bottom-0 left-0 right-0 z-30 pb-[max(calc(var(--app-safe-bottom)+10px),14px)] px-3 sm:px-4 space-y-2.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-10">
            {/* Quick Reaction Emojis */}
            <div className="flex items-center justify-around px-2">
              {quickEmojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleQuickEmoji(emoji)}
                  className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 hover:scale-110 active:scale-95 backdrop-blur-md border border-white/15 flex items-center justify-center text-lg transition-transform duration-150 cursor-pointer shadow-xs"
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* Reply Form */}
            <div className="flex items-center space-x-2">
              <div className="flex-1 bg-white/15 hover:bg-white/20 focus-within:bg-white/25 backdrop-blur-xl border border-white/20 rounded-full px-4 py-2 flex items-center shadow-lg transition-all">
                <input 
                  type="text" 
                  value={replyText}
                  onFocus={() => setIsPaused(true)}
                  onBlur={() => setIsPaused(false)}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendReply();
                  }}
                  placeholder={`Reply to ${currentStory.authorName || currentStory.name}...`} 
                  className="flex-1 bg-transparent text-white placeholder-white/70 text-[13.5px] focus:outline-none font-normal" 
                />
                {replyText.trim() && (
                  <button onClick={handleSendReply} className="p-1 text-[#0a84ff] hover:text-sky-300 transition-colors shrink-0 cursor-pointer">
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button 
                onClick={handleReact} 
                className="w-10 h-10 bg-black/45 backdrop-blur-xl border border-white/15 rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-all shrink-0 shadow-lg cursor-pointer"
              >
                <Heart className={`w-5 h-5 ${isLiked ? 'fill-[#0a84ff] text-[#0a84ff]' : 'text-white'}`} />
              </button>

              <button 
                onClick={handleShare} 
                className="w-10 h-10 bg-black/45 backdrop-blur-xl border border-white/15 rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-all shrink-0 shadow-lg cursor-pointer"
              >
                <Share2 className="w-5 h-5 text-white" />
              </button>
            </div>
          </div>

          {showShareModal && (
            <Suspense fallback={null}>
              <SharePortal reel={currentStory} onClose={() => setShowShareModal(false)} />
            </Suspense>
          )}
        </div>

        {/* PC Right Next Chevron */}
        {currentIndex < storiesList.length - 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="hidden sm:flex w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 backdrop-blur-xl items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Next Story"
            aria-label="Next Story"
          >
            <ChevronRight className="w-5 h-5 stroke-[2]" />
          </button>
        )}
      </div>
    </div>
  );
});

const GlobalReelItem = memo(({ reel }: { reel: any }) => {
  const [liked, setLiked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [likesCount, setLikesCount] = useState(reel.likesCount || 0);
  const [commentsCount, setCommentsCount] = useState(reel.commentsCount || 0);
  const [saved, setSaved] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<{ id: number, x: number, y: number, color: string }[]>([]);
  const { setViewingUser, setCurrentPage, setViewingReel, currentUser } = useAppStore(useShallow((s: any) => ({ setViewingUser: s.setViewingUser, setCurrentPage: s.setCurrentPage, setViewingReel: s.setViewingReel, currentUser: s.currentUser })));
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'posts', reel.id), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setLikesCount(data.likesCount || 0);
        setCommentsCount(data.commentsCount || 0);
      }
    }, () => {});

    if (currentUser) {
      import('firebase/firestore').then(m => {
        const likeRef = m.doc(db, 'posts', reel.id, 'likes', currentUser.uid);
        const favRef = m.doc(db, 'users', currentUser.uid, 'favorites', reel.id);
        const followRef = m.doc(db, 'users', currentUser.uid, 'following', reel.authorId || reel.authorUID);

        m.onSnapshot(likeRef, (s) => setLiked(s.exists()), () => {});
        m.onSnapshot(favRef, (s) => setSaved(s.exists()), () => {});
        m.onSnapshot(followRef, (s) => setIsFollowingUser(s.exists()), () => {});
      });
    }
    return () => unsub();
  }, [reel.id, currentUser]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setPlaying(true);
            import('./services/postService').then(m => m.incrementViewCount(reel.id, currentUser?.uid || 'anonymous'));
          } else {
            setPlaying(false);
            if (videoRef.current) {
              videoRef.current.pause();
              videoRef.current.currentTime = 0;
            }
          }
        });
      },
      { threshold: 0.8 }
    );

    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [reel.id]);

  useEffect(() => {
    if (videoRef.current) {
      if (playing) videoRef.current.play().catch(() => setPlaying(false));
      else videoRef.current.pause();
    }
  }, [playing]);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const p = (videoRef.current.currentTime / videoRef.current.duration) * 100;
      setProgress(p);
    }
  };

  const handleLike = async () => {
    if (!currentUser) return;
    try {
      const { toggleLike } = await import('./services/postService');
      const { sendNotification } = await import('./services/notificationService');
      const newLiked = !liked;
      setLiked(newLiked);
      setLikesCount(prev => newLiked ? prev + 1 : prev - 1);
      await toggleLike(reel.id, currentUser.uid);
      if (newLiked) {
        await sendNotification(reel.authorId || reel.authorUID, 'like', currentUser, reel.id, reel.id, reel.media?.[0]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleVideoClick = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    if (e.detail === 1) {
      setPlaying(!playing);
    } else {
      const colors = ['#0a84ff', '#38bdf8', '#2563eb', '#60a5fa', '#0284c7'];
      const newHeart = {
        id: Date.now() + Math.random(),
        x,
        y,
        color: colors[Math.floor(Math.random() * colors.length)]
      };
      setFloatingHearts(prev => [...prev, newHeart]);
      if (!liked) handleLike();
      setTimeout(() => setFloatingHearts(prev => prev.filter(h => h.id !== newHeart.id)), 1000);
    }
  };

  const isCurrentUser = currentUser?.uid === (reel.authorId || reel.authorUID);
  const { setHighlightedCommentId, highlightedCommentId, highlightedPostId, setHighlightedPostId } = useAppStore(useShallow((s: any) => ({ setHighlightedCommentId: s.setHighlightedCommentId, highlightedCommentId: s.highlightedCommentId, highlightedPostId: s.highlightedPostId, setHighlightedPostId: s.setHighlightedPostId })));

  useEffect(() => {
    if (highlightedPostId === reel.id && highlightedCommentId && currentUser) {
      setShowComments(true);
    }
  }, [highlightedCommentId, highlightedPostId, reel.id, currentUser]);

  useEffect(() => {
    return () => {
      if (highlightedPostId === reel.id) {
        setHighlightedPostId(null);
        setHighlightedCommentId(null);
      }
    };
  }, [reel.id, highlightedPostId, setHighlightedPostId, setHighlightedCommentId]);

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    try {
      const { deletePost } = await import('./services/postService');
      await deletePost(reel.id, currentUser!.uid);
      setViewingReel(null);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div ref={containerRef} className="w-full h-full snap-start snap-always flex items-center justify-center relative">
      {/* Main Video Container - Slim/Compact */}
      <div 
        onClick={handleVideoClick}
        className="relative w-full h-full sm:h-[90%] sm:max-h-[850px] sm:w-[340px] aspect-[9/16] bg-black sm:rounded-[40px] overflow-hidden flex shadow-2xl shrink-0 border border-white/5 cursor-pointer"
      >
          <video 
            ref={videoRef}
            src={reel.media?.[0]} 
            loop 
            muted={muted}
            playsInline
            preload="metadata"
            onTimeUpdate={handleTimeUpdate}
            className={`w-full h-full object-contain transition-opacity duration-200 ${playing ? 'opacity-100' : 'opacity-80'}`}
          />
          
          {/* Clean view without giant play overlay */}

          <AnimatePresence>
            {floatingHearts.map(heart => (
              <motion.div
                key={heart.id}
                initial={{ opacity: 1, scale: 0.5, y: 0 }}
                animate={{ opacity: 0, scale: 2.5, y: -200, rotate: (Math.random() - 0.5) * 60 }}
                className="absolute z-50 pointer-events-none"
                style={{ left: heart.x - 20, top: heart.y - 20 }}
              >
                <Heart className="w-12 h-12 fill-current drop-shadow-[0_0_10px_rgba(0,0,0,0.5)]" style={{ color: heart.color }} />
              </motion.div>
            ))}
          </AnimatePresence>

          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/80 pointer-events-none"></div>
          
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20 z-30">
            <div className="h-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] transition-all duration-50" style={{ width: `${progress}%` }}></div>
          </div>

          <div className="absolute bottom-6 left-6 right-16 z-10">
            <div className="flex items-center space-x-3 mb-4">
              <img 
                onClick={(e) => { e.stopPropagation(); setViewingUser({ uid: reel.authorId, name: reel.authorName, avatar: reel.authorAvatar }); setViewingReel(null); setCurrentPage('profile'); }}
                src={reel.authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(reel.authorName || 'User')}&background=random`} 
                className="w-11 h-11 rounded-full border-2 border-white shadow-lg object-cover cursor-pointer" 
                alt="avatar" 
                referrerPolicy="no-referrer"
              />
              <span onClick={(e) => { e.stopPropagation(); setViewingUser({ uid: reel.authorId, name: reel.authorName, avatar: reel.authorAvatar }); setViewingReel(null); setCurrentPage('profile'); }} className="text-white font-normal text-[16px] drop-shadow-lg cursor-pointer">{reel.authorName}</span>
              {!isCurrentUser && (
                <button 
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!currentUser) return;
                    const { followUser, unfollowUser } = await import('./services/followService');
                    if (isFollowingUser) {
                      await unfollowUser(currentUser.uid, reel.authorId || reel.authorUID);
                    } else {
                      await followUser(currentUser, { uid: reel.authorId, name: reel.authorName, avatar: reel.authorAvatar });
                    }
                  }}
                  className={`px-4 py-1.5 rounded-xl text-[13px] font-normal transition-all backdrop-blur-md border ${isFollowingUser ? 'bg-white/10 border-white/30 text-white' : 'bg-white border-white text-black'}`}
                >
                  {isFollowingUser ? 'Following' : 'Follow'}
                </button>
              )}
            </div>
            <p className="text-white text-[14px] leading-relaxed drop-shadow-lg font-normal mb-4 line-clamp-3">
              {reel.text}
            </p>
          </div>

          <div 
            onClick={(e) => { e.stopPropagation(); setMuted(!muted); }}
            className="absolute bottom-4 right-4 p-2 bg-black/40 rounded-full backdrop-blur-sm cursor-pointer hover:bg-black/60 transition-colors z-20"
          >
            {muted ? <VolumeX className="w-4 h-4 text-white" /> : <Play className="w-4 h-4 text-white" />}
          </div>

          <div className="absolute right-4 bottom-20 flex flex-col items-center space-y-7 z-20">
            <button onClick={(e) => { e.stopPropagation(); handleLike(); }} className="flex flex-col items-center group">
              <Heart className={`w-[28px] h-[28px] drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform  ${liked ? 'fill-[#0a84ff] text-[#0a84ff]' : 'text-white'}`} strokeWidth={2.5} />
              <span className="text-xs font-normal mt-1 text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{likesCount}</span>
            </button>
            <button onClick={(e) => { e.stopPropagation(); setShowComments(true); }} className="flex flex-col items-center group">
              <MessageCircle className="w-[28px] h-[28px] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]" strokeWidth={2.5} />
              <span className="text-xs font-normal mt-1 text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{commentsCount}</span>
            </button>
            <button onClick={(e) => { e.stopPropagation(); setShowShare(true); }} className="flex flex-col items-center group">
              <Share className="w-[28px] h-[28px] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]" strokeWidth={2.5} />
            </button>
            {isCurrentUser && (
              <button onClick={(e) => { e.stopPropagation(); handleDelete(); }} className={`flex flex-col items-center group ${confirmDelete ? 'text-red-600' : 'text-red-500'}`}>
                <Trash2 className="w-[28px] h-[28px] drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]" strokeWidth={2.5} />
                <span className="text-[9px] font-normal mt-1 text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] leading-tight text-center">{confirmDelete ? 'Confirm?' : ''}</span>
              </button>
            )}
          </div>

          {showComments && (
            <div onClick={(e) => e.stopPropagation()} className="absolute bottom-0 left-0 right-0 h-[70%] z-50 bg-white rounded-t-3xl animate-in slide-in-from-bottom duration-300 flex flex-col shadow-2xl">
              <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mt-3 mb-1"></div>
              <div className="flex items-center justify-between p-4 border-b border-gray-50">
                <span className="font-normal text-gray-900">Comments</span>
                <button onClick={() => setShowComments(false)} className="p-2 hover:bg-gray-100 rounded-full transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <CommentsFeed postId={reel.id} />
              </div>
            </div>
          )}
          {showShare && (
            <Suspense fallback={null}>
              <SharePortal reel={reel} onClose={() => setShowShare(false)} />
            </Suspense>
          )}
        </div>
      </div>
  );
});

const GlobalReelModalContent = ({
  viewingReel,
  viewingReelList,
  viewingReelContext,
  cachedReels,
  onClose,
}: {
  viewingReel: any;
  viewingReelList: any[] | null;
  viewingReelContext: string | null;
  cachedReels: any[] | null;
  onClose: () => void;
}) => {
  const { isDesktopReelCommentsOpen, setIsDesktopReelCommentsOpen } = useAppStore(
    useShallow((s: any) => ({
      isDesktopReelCommentsOpen: s.isDesktopReelCommentsOpen,
      setIsDesktopReelCommentsOpen: s.setIsDesktopReelCommentsOpen,
    }))
  );
  const [modalActiveIndex, setModalActiveIndex] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const scrollTickingRef = useRef(false);
  const programmaticTargetRef = useRef<{ index: number; until: number } | null>(null);
  const REEL_WINDOW = 1;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktopViewport(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const sortedReels = React.useMemo(() => {
    if (viewingReel?.single) return [viewingReel];
    let reelsList: any[] = [];
    if (viewingReelList && viewingReelList.length > 0) {
      reelsList = viewingReelList;
    } else if (viewingReelContext && viewingReelContext !== 'all') {
      reelsList = (cachedReels || []).filter((r: any) => r.authorId === viewingReelContext);
    } else {
      reelsList = cachedReels || [];
    }
    const activeIndex = viewingReel ? reelsList.findIndex((r: any) => r.id === viewingReel.id) : 0;
    return activeIndex > -1
      ? [...reelsList.slice(activeIndex), ...reelsList.slice(0, activeIndex)]
      : reelsList;
  }, [viewingReel, viewingReelList, viewingReelContext, cachedReels]);

  useEffect(() => {
    setModalActiveIndex(0);
    if (modalContainerRef.current) {
      modalContainerRef.current.scrollTop = 0;
    }
  }, [viewingReel?.id]);

  const scrollToModalIndex = useCallback((targetIdx: number) => {
    const c = modalContainerRef.current;
    if (!c) return;
    const h = c.clientHeight || window.innerHeight;
    const clamped = Math.max(0, Math.min(sortedReels.length - 1, targetIdx));
    programmaticTargetRef.current = { index: clamped, until: Date.now() + 450 };
    setModalActiveIndex(clamped);
    c.scrollTo({ top: clamped * h, behavior: 'smooth' });
  }, [sortedReels.length]);

  const handlePrevModalReel = useCallback(() => {
    scrollToModalIndex(Math.max(0, modalActiveIndex - 1));
  }, [modalActiveIndex, scrollToModalIndex]);

  const handleNextModalReel = useCallback(() => {
    scrollToModalIndex(Math.min(sortedReels.length - 1, modalActiveIndex + 1));
  }, [modalActiveIndex, sortedReels.length, scrollToModalIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevModalReel();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextModalReel();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrevModalReel, handleNextModalReel, onClose]);

  const activeModalReel = sortedReels[modalActiveIndex] || sortedReels[0];
  const showDesktopDrawer = isDesktopViewport && isDesktopReelCommentsOpen && !!activeModalReel;

  if (sortedReels.length === 0) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-white md:text-slate-900 dark:md:text-white bg-black md:bg-transparent">
        <p className="mb-4">No reels found</p>
        <button type="button" onClick={onClose} className="px-6 py-2 bg-[#0a84ff] text-white rounded-full hover:bg-[#0077ed] transition-colors cursor-pointer">
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden relative z-10">
      {sortedReels.length > 1 && (
        <div className="hidden md:flex flex-col items-center fixed right-4 lg:right-7 top-1/2 -translate-y-1/2 z-[150] reels-pc-glass-nav p-1 rounded-full select-none shadow-none pointer-events-auto">
          <button
            type="button"
            onClick={handlePrevModalReel}
            disabled={modalActiveIndex <= 0}
            title="Previous Reel (Arrow Up)"
            aria-label="Previous Reel"
            className="w-9.5 h-9.5 rounded-full flex items-center justify-center text-slate-800 dark:text-white hover:bg-sky-50 dark:hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ChevronUp className="w-5 h-5 stroke-[2.1]" />
          </button>
          <div className="w-4 h-[1px] bg-sky-200/70 dark:bg-white/10 my-0.5" />
          <button
            type="button"
            onClick={handleNextModalReel}
            disabled={modalActiveIndex >= sortedReels.length - 1}
            title="Next Reel (Arrow Down)"
            aria-label="Next Reel"
            className="w-9.5 h-9.5 rounded-full flex items-center justify-center text-slate-800 dark:text-white hover:bg-sky-50 dark:hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ChevronDown className="w-5 h-5 stroke-[2.1]" />
          </button>
        </div>
      )}

      <div className="flex-1 min-w-0 h-full">
        <div
          id="global-modal-reels-container"
          ref={modalContainerRef}
          onScroll={(e) => {
            const c = e.currentTarget;
            if (!scrollTickingRef.current) {
              scrollTickingRef.current = true;
              requestAnimationFrame(() => {
                scrollTickingRef.current = false;
                const h = c.clientHeight || window.innerHeight;
                if (h > 0) {
                  const idx = Math.round(c.scrollTop / h);
                  const pending = programmaticTargetRef.current;
                  if (pending && Date.now() < pending.until && idx !== pending.index) {
                    return;
                  }
                  if (pending && idx === pending.index) {
                    programmaticTargetRef.current = null;
                  }
                  setModalActiveIndex((prev) => (prev === idx ? prev : idx));
                }
              });
            }
          }}
          className="h-full w-full overflow-y-auto reels-scroll-viewport no-scrollbar overscroll-y-contain overflow-x-hidden"
          style={{ scrollSnapType: 'y mandatory', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        >
          {sortedReels.map((reel: any, index: number) => {
            const inWindow = Math.abs(index - modalActiveIndex) <= REEL_WINDOW;
            return (
              <div key={reel.id} className="reel-snap-item w-full h-full shrink-0 reel-cv" style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}>
                {inWindow ? (
                  <ReelItem reel={reel} isNext={index === modalActiveIndex + 1} isModal onClose={onClose} />
                ) : (
                  <div className="w-full h-full bg-black md:bg-transparent" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {showDesktopDrawer && activeModalReel && (
          <motion.aside
            key="modal-desktop-reel-comments"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 478, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: 'width, opacity' }}
            className="hidden md:flex shrink-0 h-full items-center justify-end overflow-hidden pr-[96px] lg:pr-[118px] z-30"
          >
            <motion.div
              initial={{ x: 18 }}
              animate={{ x: 0 }}
              exit={{ x: 18 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{ willChange: 'transform' }}
              className="w-[336px] lg:w-[360px] h-full shrink-0 py-4"
            >
              <DesktopReelCommentsDrawer
                reel={activeModalReel}
                onClose={() => setIsDesktopReelCommentsOpen(false)}
              />
            </motion.div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
};

const CommentsFeed = ({ postId }: { postId: string }) => {
  const [comments, setComments] = useState<any[]>([]);
  const { currentUser } = useAppStore(useShallow((s: any) => ({ currentUser: s.currentUser })));

  useEffect(() => {
    import('./services/postService').then(m => m.getComments(postId)).then(setComments);
  }, [postId]);

  const handleDeleteComment = async (commentId: string) => {
    if (!currentUser) return;
    try {
      const { deleteComment } = await import('./services/postService');
      await deleteComment(postId, commentId);
      setComments(prev => prev.filter(c => c.id !== commentId));
    } catch (e) {
      console.error(e);
    }
  };

  if (comments.length === 0) return <div className="text-center text-gray-400 py-10">No comments yet</div>;

  return (
    <>
      {comments.map(comment => (
        <div key={comment.id} className="flex space-x-3 group relative">
          <img src={comment.authorAvatar} className="w-8 h-8 rounded-full object-cover" alt="" referrerPolicy="no-referrer" />
          <div className="flex-1">
            <div className="flex justify-between items-start">
              <p className="text-[13px] font-normal text-gray-900">{comment.authorName}</p>
              {currentUser?.uid === comment.authorId && (
                <button onClick={() => handleDeleteComment(comment.id)} className="text-[10px] text-gray-400 hover:text-red-500 uppercase font-normal">Delete</button>
              )}
            </div>
            {comment.text && <p className="text-[14px] text-gray-800 leading-snug">{comment.text}</p>}
            {comment.stickerUrl && (() => {
              let stkUrl = comment.stickerUrl;
              if (stkUrl.includes('/uploads/')) {
                stkUrl = `/uploads/${stkUrl.split('/uploads/')[1]}`;
              }
              const isVid = stkUrl.endsWith('.mp4') || stkUrl.endsWith('.webm') || stkUrl.endsWith('.mov');
              const isImg = stkUrl.startsWith('http') || stkUrl.startsWith('/') || stkUrl.startsWith('data:') || stkUrl.endsWith('.webp') || stkUrl.endsWith('.png') || stkUrl.endsWith('.gif') || stkUrl.endsWith('.jpg') || stkUrl.endsWith('.jpeg');
              return (
                <div className="my-1">
                  {isVid ? (
                    <video src={stkUrl} autoPlay loop muted playsInline className="h-16 w-16 object-contain rounded-xl shadow-xs" />
                  ) : isImg ? (
                    <img 
                      src={stkUrl} 
                      className="h-16 w-16 object-contain rounded-xl shadow-xs" 
                      alt="Sticker" 
                      referrerPolicy="no-referrer" 
                      onError={(e) => {
                        const el = e.currentTarget;
                        if (stkUrl.includes('/uploads/') && !el.dataset.retried) {
                          el.dataset.retried = 'true';
                          el.src = `/uploads/${stkUrl.split('/uploads/')[1]}`;
                        }
                      }}
                    />
                  ) : (
                    <span className="text-2xl">{stkUrl}</span>
                  )}
                </div>
              );
            })()}
            {comment.imageUrl && (
              <img src={comment.imageUrl} className="mt-1 max-h-36 max-w-[180px] rounded-xl object-cover border border-gray-100" alt="Attachment" />
            )}
          </div>
        </div>
      ))}
    </>
  );
};
