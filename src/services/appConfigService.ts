/**
 * Ennvo Web App Configuration, Full Page Pause Controls, Scoped Maintenance Mode,
 * Global Popup Notices, Song Lab Home Picks, Live Ranking Weights & Platform Settings
 * (Real-Time Firestore Sync).
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

export interface RemoteFeatureFlags {
  // Page-level pause / stop controls
  homeEnabled: boolean;
  reelsEnabled: boolean;
  searchEnabled: boolean;
  messagesEnabled: boolean;
  notificationsEnabled: boolean;
  createEnabled: boolean;
  profileEnabled: boolean;
  photoLabEnabled: boolean;
  songLabEnabled: boolean;
  // Feature controls
  callsEnabled: boolean;
  reelsUploadEnabled: boolean;
  storiesEnabled: boolean;
  aiChatEnabled: boolean;
  signupsEnabled: boolean;
  commentsEnabled: boolean;
  adsEnabled: boolean;
  // Optional custom message displayed when a page is paused
  disabledPageMessages?: Record<string, string>;
}

export interface GlobalPlatformNotice {
  id: string;
  enabled: boolean;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'urgent';
  displayType: 'banner' | 'modal';
  targetPlatform: 'all' | 'web' | 'android';
  actionLabel?: string;
  actionUrl?: string;
  imageUrl?: string;
  badgeText?: string;
  showEveryOpen?: boolean;
  createdAt?: number;
  updatedAt?: any;
}

export interface SongLabHomeConfig {
  featuredSongIds: string[];
  featuredTracks: Array<{
    id: string;
    title: string;
    artist: string;
    coverUrl?: string;
    audioUrl?: string;
    album?: string;
    duration?: number;
    category?: string;
    source?: string;
    accentColor?: string;
    genre?: string;
  }>;
  heroLabel?: string;
  updatedAt?: number;
}

export interface RankingAlgorithmConfig {
  presetName: 'balanced' | 'viral' | 'fresh' | 'creator' | 'custom';
  recencyWeight: number;
  likesWeight: number;
  commentsWeight: number;
  sharesWeight: number;
  affinityWeight: number;
  watchedPenalty: number;
  photoLabMixSmallPool: number;
  photoLabMixLargePool: number;
  maxPhotoLabClips: number;
  boostList: string[];
  downrankList: string[];
  updatedAt?: number;
}

export interface MaintenanceConfig {
  enabled: boolean;
  scope?: 'full' | 'web' | 'android' | 'website';
  title?: string;
  message: string;
  estimatedEndAt?: string;
  allowAdminAccess?: boolean;
}

export interface PlatformSettingsConfig {
  platformName: string;
  platformDescription: string;
  supportEmail: string;
  websiteUrl: string;
  maxImageSizeMb: number;
  maxVideoSizeMb: number;
  maxReelDurationSec: number;
  registrationEnabled: boolean;
  emailVerificationRequired: boolean;
  autoFlagThreshold: number;
  updatedAt?: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsConfig = {
  platformName: 'Ennvo',
  platformDescription: 'Next-generation social media, reels, photo lab & song lab platform.',
  supportEmail: 'ennvoapp@gmail.com',
  websiteUrl: 'https://ennvo.vercel.app',
  maxImageSizeMb: 15,
  maxVideoSizeMb: 120,
  maxReelDurationSec: 120,
  registrationEnabled: true,
  emailVerificationRequired: false,
  autoFlagThreshold: 5,
};

export const DEFAULT_RANKING_CONFIG: RankingAlgorithmConfig = {
  presetName: 'balanced',
  recencyWeight: 40,
  likesWeight: 1.4,
  commentsWeight: 2.2,
  sharesWeight: 3.0,
  affinityWeight: 1.5,
  watchedPenalty: 120,
  photoLabMixSmallPool: 2,
  photoLabMixLargePool: 4,
  maxPhotoLabClips: 8,
  boostList: [],
  downrankList: [],
};

export interface CuratedMediaItem {
  id: string;
  title: string;
  mediaType: 'image' | 'video';
  imageUrl: string;
  thumbUrl: string;
  videoUrl?: string;
  videoHlsUrl?: string;
  category?: string;
  authorName?: string;
}

export interface CuratedFeedConfig {
  enabled: boolean;
  injectEveryNPosts: number;
  curatedFeedPosts: CuratedMediaItem[];
  curatedStories: CuratedMediaItem[];
  updatedAt?: number;
}

export const DEFAULT_CURATED_FEED_CONFIG: CuratedFeedConfig = {
  enabled: true,
  injectEveryNPosts: 4,
  curatedFeedPosts: [],
  curatedStories: [],
};

export interface WebAppConfig {
  apiBaseUrl?: string;
  maintenance: MaintenanceConfig;
  rtc?: {
    iceServers: RTCIceServer[];
  };
  flags: RemoteFeatureFlags;
  notice: GlobalPlatformNotice | null;
  noticesList: GlobalPlatformNotice[];
  songLabConfig: SongLabHomeConfig;
  rankingConfig: RankingAlgorithmConfig;
  platformSettings: PlatformSettingsConfig;
  curatedFeed: CuratedFeedConfig;
  lastSyncedAt?: number;
}

export const DEFAULT_FEATURE_FLAGS: RemoteFeatureFlags = {
  homeEnabled: true,
  reelsEnabled: true,
  searchEnabled: true,
  messagesEnabled: true,
  notificationsEnabled: true,
  createEnabled: true,
  profileEnabled: true,
  photoLabEnabled: true,
  songLabEnabled: true,
  callsEnabled: true,
  reelsUploadEnabled: true,
  storiesEnabled: true,
  aiChatEnabled: true,
  signupsEnabled: true,
  commentsEnabled: true,
  adsEnabled: false,
  disabledPageMessages: {},
};

const DEFAULT_CONFIG: WebAppConfig = {
  apiBaseUrl: '',
  maintenance: {
    enabled: false,
    scope: 'full',
    title: 'Ennvo Under Maintenance',
    message: 'Ennvo is undergoing scheduled maintenance for speed improvements. We will be back shortly!',
    estimatedEndAt: '',
    allowAdminAccess: true,
  },
  rtc: {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
      { urls: ['stun:global.stun.twilio.com:3478'] },
    ],
  },
  flags: { ...DEFAULT_FEATURE_FLAGS },
  notice: null,
  noticesList: [],
  songLabConfig: {
    featuredSongIds: [],
    featuredTracks: [],
    heroLabel: 'Admin Pick',
  },
  rankingConfig: { ...DEFAULT_RANKING_CONFIG },
  platformSettings: { ...DEFAULT_PLATFORM_SETTINGS },
  curatedFeed: { ...DEFAULT_CURATED_FEED_CONFIG },
};

let currentConfig: WebAppConfig = DEFAULT_CONFIG;

type ConfigSubscriber = (config: WebAppConfig) => void;
const subscribers = new Set<ConfigSubscriber>();

const notifySubscribers = () => {
  currentConfig = { ...currentConfig, lastSyncedAt: Date.now() };
  subscribers.forEach((sub) => sub(currentConfig));
};

export const getCachedAppConfig = (): WebAppConfig => currentConfig;

export const subscribeAppConfig = (cb: ConfigSubscriber) => {
  subscribers.add(cb);
  cb(currentConfig);

  const unsubAndroid = onSnapshot(
    doc(db, 'appConfig', 'android'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<WebAppConfig>;
        const remoteApi = typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.trim().replace(/\/$/, '') : '';
        if (typeof window !== 'undefined') {
          try {
            if (remoteApi && remoteApi.startsWith('http')) {
              localStorage.setItem('ennvo_backend_url', remoteApi);
            } else {
              localStorage.removeItem('ennvo_backend_url');
            }
          } catch {}
        }
        currentConfig = {
          ...currentConfig,
          apiBaseUrl: remoteApi,
          maintenance: { ...DEFAULT_CONFIG.maintenance, ...(data.maintenance || {}) },
          rtc: data.rtc?.iceServers ? data.rtc : currentConfig.rtc,
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] android snapshot notice:', err)
  );

  const unsubFlags = onSnapshot(
    doc(db, 'appConfig', 'flags'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<RemoteFeatureFlags>;
        currentConfig = {
          ...currentConfig,
          flags: {
            ...DEFAULT_FEATURE_FLAGS,
            ...data,
            disabledPageMessages: data.disabledPageMessages || {},
          },
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] flags snapshot notice:', err)
  );

  const unsubNotices = onSnapshot(
    doc(db, 'appConfig', 'notices'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as any;
        const savedList: GlobalPlatformNotice[] = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.notices)
          ? data.notices
          : [];

        let active: GlobalPlatformNotice | null = null;
        if (data?.enabled && data?.message) {
          active = {
            id: String(data.id || 'notice'),
            enabled: true,
            title: String(data.title || 'Ennvo Announcement'),
            message: String(data.message || ''),
            severity: (data.severity as any) || 'info',
            displayType: (data.displayType as any) || 'modal',
            targetPlatform: (data.targetPlatform as any) || 'all',
            actionLabel: data.actionLabel || '',
            actionUrl: data.actionUrl || '',
            imageUrl: data.imageUrl || '',
            badgeText: data.badgeText || '',
            showEveryOpen: Boolean(data.showEveryOpen),
            updatedAt: data.updatedAt,
          };
        } else {
          const found = savedList.find((n) => n && n.enabled && n.message);
          if (found) active = found;
        }

        currentConfig = {
          ...currentConfig,
          notice: active,
          noticesList: savedList,
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] notices snapshot notice:', err)
  );

  const unsubSongLab = onSnapshot(
    doc(db, 'appConfig', 'songLab'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<SongLabHomeConfig>;
        currentConfig = {
          ...currentConfig,
          songLabConfig: {
            featuredSongIds: Array.isArray(data.featuredSongIds) ? data.featuredSongIds : [],
            featuredTracks: Array.isArray(data.featuredTracks) ? data.featuredTracks : [],
            heroLabel: data.heroLabel || 'Admin Pick',
            updatedAt: data.updatedAt,
          },
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] songLab snapshot notice:', err)
  );

  const unsubRanking = onSnapshot(
    doc(db, 'appConfig', 'ranking'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<RankingAlgorithmConfig>;
        currentConfig = {
          ...currentConfig,
          rankingConfig: {
            ...DEFAULT_RANKING_CONFIG,
            ...data,
            boostList: Array.isArray(data.boostList) ? data.boostList : [],
            downrankList: Array.isArray(data.downrankList) ? data.downrankList : [],
          },
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] ranking snapshot notice:', err)
  );

  const unsubPlatform = onSnapshot(
    doc(db, 'appConfig', 'platform'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<PlatformSettingsConfig>;
        currentConfig = {
          ...currentConfig,
          platformSettings: {
            ...DEFAULT_PLATFORM_SETTINGS,
            ...data,
          },
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] platform snapshot notice:', err)
  );

  const unsubCuratedFeed = onSnapshot(
    doc(db, 'appConfig', 'curatedFeed'),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<CuratedFeedConfig>;
        currentConfig = {
          ...currentConfig,
          curatedFeed: {
            enabled: data.enabled !== false,
            injectEveryNPosts: Math.max(2, Math.min(12, Number(data.injectEveryNPosts) || 4)),
            curatedFeedPosts: Array.isArray(data.curatedFeedPosts) ? data.curatedFeedPosts : [],
            curatedStories: Array.isArray(data.curatedStories) ? data.curatedStories : [],
            updatedAt: data.updatedAt,
          },
        };
        notifySubscribers();
      }
    },
    (err) => console.warn('[AppConfig] curatedFeed snapshot notice:', err)
  );

  return () => {
    subscribers.delete(cb);
    unsubAndroid();
    unsubFlags();
    unsubNotices();
    unsubSongLab();
    unsubRanking();
    unsubPlatform();
    unsubCuratedFeed();
  };
};
