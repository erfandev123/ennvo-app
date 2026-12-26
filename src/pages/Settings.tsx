import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  User, Shield, Share2, Lock, UserX, MessageSquare, AtSign, Send,
  Download, Users, Heart, Eye, Moon, Sun, Trash2, Smartphone,
  Check, ChevronRight, ArrowLeft, CheckCircle2, AlertTriangle, Loader2,
  KeyRound, ShieldCheck, Mail, EyeOff, Fingerprint, BadgeCheck,
  ShieldAlert, Info, Copy, FileText, RefreshCw, Film, Sparkles,
  Palette, UserCheck, Play, Headphones, Bell, BellOff, Search, X,
  PhoneCall, VolumeX, Gauge, Type, HardDrive, Plus, Monitor
} from 'lucide-react';
import { doc, updateDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAppStore } from '../store';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { CommunityGuidelinesModal } from '../components/CommunityGuidelinesModal';
import { AccountVerificationModal } from '../components/settings/AccountVerificationModal';
import { DeactivateDeleteModal } from '../components/settings/DeactivateDeleteModal';
import { SecurityCheckupModal } from '../components/settings/SecurityCheckupModal';
import { BlockedUsersModal } from '../components/settings/BlockedUsersModal';
import { AccountInfoScreen } from '../components/settings/AccountInfoScreen';
import { VerificationScreen } from '../components/settings/VerificationScreen';
import { BlockedAccountsScreen } from '../components/settings/BlockedAccountsScreen';
import { changeUserPassword, sendPasswordReset, setUserPassword, logout } from '../services/authService';
import { saveAccount } from '../services/accountService';
import { shareUserProfile } from '../services/deepLinkService';
import { shareContent } from '../services/shareService';
import { setOnline, setOffline } from '../services/presenceService';
import {
  calculateAccountSecurityScore,
  calculateLocalStorageUsage,
  parseHiddenKeywords,
  searchSettingsCatalog,
  SearchableSettingEntry,
} from '../utils/pcUiUtils';
import { useShallow } from 'zustand/react/shallow';

type NotifMode = 'on' | 'off' | 'secret';

type SettingsScreen =
  | 'main'
  | 'account'
  | 'account_info'
  | 'password'
  | 'security_permissions'
  | 'security_overview'
  | 'manage_devices'
  | 'private_account'
  | 'hidden_words'
  | 'notifications'
  | 'comments'
  | 'mentions'
  | 'direct_messages'
  | 'reuse_content'
  | 'following_list'
  | 'liked_videos'
  | 'media_playback'
  | 'free_up_space'
  | 'display_theme'
  | 'ui_customize'
  | 'verification'
  | 'blocked_accounts'
  | 'help_center';

const isDemoUid = (uid?: string | null): boolean =>
  typeof uid === 'string' && (uid.startsWith('demo-') || uid.startsWith('demo_'));

function FlatToggle({
  enabled,
  onChange,
  label,
}: {
  enabled: boolean;
  onChange: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label || 'Toggle setting'}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={`relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full transition-colors duration-150 cursor-pointer focus:outline-none ${
        enabled ? 'bg-[#0a84ff]' : 'bg-slate-300 dark:bg-white/20'
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white transition-transform duration-150 ${
          enabled ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

function FlatSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11.5px] font-medium uppercase tracking-[0.07em] text-slate-400 dark:text-slate-500 pb-2 pt-1">
      {children}
    </p>
  );
}

function SubPageHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  backLabel?: string;
}) {
  return (
    <>
      <div className="md:hidden sticky top-0 z-20 bg-white/95 dark:bg-[#0b0d11]/95 backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center px-4 pt-6 pb-3">
        <button
          onClick={onBack}
          type="button"
          className="p-1.5 -ml-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-full transition-colors cursor-pointer"
          title="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[16px] font-medium text-slate-900 dark:text-white ml-2">{title}</h1>
      </div>

      <div className="hidden md:flex items-end justify-between pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
        <div>
          <h2 className="text-[20px] font-medium text-slate-900 dark:text-white tracking-tight">{title}</h2>
          {subtitle && (
            <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        {backLabel && (
          <button
            onClick={onBack}
            type="button"
            className="text-[13px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
          >
            {backLabel}
          </button>
        )}
      </div>
    </>
  );
}

function RadioChoiceRow({
  label,
  description,
  selected,
  onSelect,
}: {
  label: string;
  description?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full py-3.5 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">{label}</span>
        {description && (
          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5">{description}</span>
        )}
      </div>
      {selected ? (
        <span className="w-5 h-5 rounded-full bg-[#0a84ff] text-white flex items-center justify-center shrink-0">
          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
      ) : (
        <span className="w-5 h-5 rounded-full border border-slate-300 dark:border-white/25 shrink-0" />
      )}
    </button>
  );
}

const SETTINGS_SEARCH_CATALOG: SearchableSettingEntry[] = [
  { id: 'overview', screen: 'account', section: 'Account', label: 'Account Overview & Security Score', description: 'Profile summary, security health, data export and sign out', keywords: ['score', 'health', 'logout', 'export', 'business', 'legacy'] },
  { id: 'info', screen: 'account_info', section: 'Account', label: 'Account Information', description: 'Name, @username, phone number, location, birthday and bio', keywords: ['profile', 'name', 'username', 'phone', 'location', 'bio'] },
  { id: 'pw', screen: 'password', section: 'Account', label: 'Password & Login Reset', description: 'Update account password or request reset email', keywords: ['password', 'reset', 'login'] },
  { id: 'verify', screen: 'verification', section: 'Account', label: 'Verification Request', description: 'Apply for the official blue verification badge', keywords: ['blue', 'badge', 'verify'] },
  { id: 'sec', screen: 'security_permissions', section: 'Security', label: 'Security, Passkey & 2FA', description: 'Two-factor authentication, WebAuthn passkey and saved login info', keywords: ['passkey', '2fa', 'two factor', 'biometric', 'fingerprint'] },
  { id: 'devices', screen: 'manage_devices', section: 'Security', label: 'Active Devices & Sessions', description: 'Inspect current browser, OS and sign out remote sessions', keywords: ['devices', 'sessions', 'browser', 'logout'] },
  { id: 'privacy', screen: 'private_account', section: 'Privacy', label: 'Private Account & Activity Status', description: 'Private profile, online presence visibility and view history', keywords: ['private', 'online', 'active status', 'presence', 'history'] },
  { id: 'blocked', screen: 'blocked_accounts', section: 'Privacy', label: 'Blocked Accounts', description: 'Block or unblock accounts from contacting you', keywords: ['block', 'unblock'] },
  { id: 'keywords', screen: 'hidden_words', section: 'Privacy', label: 'Hidden Keywords & Content Filter', description: 'Filter comments and messages containing specific words', keywords: ['filter', 'words', 'mute', 'keywords', 'offensive'] },
  { id: 'dm', screen: 'direct_messages', section: 'Messaging & Calls', label: 'Messages, Enter to Send & Calling', description: 'Who can message you, typing indicator, read receipts, Enter key send & incoming calls', keywords: ['enter', 'send', 'typing', 'read receipts', 'seen', 'call', 'mute', 'incoming'] },
  { id: 'comments', screen: 'comments', section: 'Interactions', label: 'Comments Permissions', description: 'Control who can comment and toggle automatic offensive filtering', keywords: ['comment', 'reply'] },
  { id: 'mentions', screen: 'mentions', section: 'Interactions', label: 'Mentions & Tags', description: 'Control who can @mention or tag you', keywords: ['mention', 'tag'] },
  { id: 'reuse', screen: 'reuse_content', section: 'Interactions', label: 'Reuse of Content & Downloads', description: 'Allow duets, stitches, downloads and attribution', keywords: ['duet', 'stitch', 'download', 'reuse'] },
  { id: 'following', screen: 'following_list', section: 'Interactions', label: 'Following List Visibility', description: 'Choose who can see the people you follow', keywords: ['following', 'followers'] },
  { id: 'liked', screen: 'liked_videos', section: 'Interactions', label: 'Liked Videos Visibility', description: 'Choose who can see posts and reels you liked', keywords: ['likes', 'liked'] },
  { id: 'notif', screen: 'notifications', section: 'Preferences', label: 'Push Notifications & Quiet Hours', description: 'On / Secret / Off mode, channels and night quiet hours', keywords: ['push', 'notifications', 'secret', 'quiet'] },
  { id: 'media', screen: 'media_playback', section: 'Preferences', label: 'Media, Autoplay & Data Saver', description: 'Mute audio by default, autoplay reels, data saver and HD uploads', keywords: ['mute', 'sound', 'autoplay', 'data saver', 'hd', 'quality', 'upload', 'video'] },
  { id: 'theme', screen: 'display_theme', section: 'Appearance', label: 'Theme, Font Size & Reduced Motion', description: 'Light/Dark theme, Compact/Standard/Comfortable text size and animations', keywords: ['dark', 'light', 'theme', 'font', 'text size', 'motion', 'animation', 'accessibility'] },
  { id: 'ui', screen: 'ui_customize', section: 'Appearance', label: 'Navigation & Layout Styles', description: 'Glass vs Classic navigation bar, profile layout and reels mode', keywords: ['glass', 'navigation', 'layout', 'reels', 'profile'] },
  { id: 'storage', screen: 'free_up_space', section: 'Storage', label: 'Storage & Cache Analyzer', description: 'Inspect real local storage usage and clear feed, chat or media caches', keywords: ['cache', 'space', 'storage', 'clear', 'mb', 'kb'] },
  { id: 'help', screen: 'help_center', section: 'Support', label: 'Customer Care, Terms & Help', description: '24/7 support contact details and privacy policy', keywords: ['help', 'support', 'email', 'hotline', 'privacy policy', 'terms'] },
];

export default function Settings() {
  const [currentScreen, setCurrentScreen] = useState<SettingsScreen>('main');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const {
    setIsAuthenticated,
    currentUser,
    setCurrentUser,
    popPage,
    pushPage,
    setShowAccountSwitcherModal,
    navStyle,
    setNavStyle,
    profileStyle,
    setProfileStyle,
    reelsStyle,
    setReelsStyle,
    appTheme,
    setAppTheme,
    themePreference,
    setThemePreference,
    reducedMotion,
    setReducedMotion,
    fontScale,
    setFontScale,
    autoplayMedia,
    setAutoplayMedia,
    dataSaverMode,
    setDataSaverMode,
    highQualityUploads,
    setHighQualityUploads,
    enterToSend,
    setEnterToSend,
    showTypingIndicator,
    setShowTypingIndicator,
    readReceipts,
    setReadReceipts,
    hiddenKeywords,
    setHiddenKeywords,
    allowIncomingCalls,
    setAllowIncomingCalls,
    autoMuteOnJoin,
    setAutoMuteOnJoin,
    globalMuted,
    setGlobalMuted,
  } = useAppStore(
    useShallow((s: any) => ({
      setIsAuthenticated: s.setIsAuthenticated,
      currentUser: s.currentUser,
      setCurrentUser: s.setCurrentUser,
      popPage: s.popPage,
      pushPage: s.pushPage,
      setShowAccountSwitcherModal: s.setShowAccountSwitcherModal,
      navStyle: s.navStyle,
      setNavStyle: s.setNavStyle,
      profileStyle: s.profileStyle,
      setProfileStyle: s.setProfileStyle,
      reelsStyle: s.reelsStyle,
      setReelsStyle: s.setReelsStyle,
      appTheme: s.appTheme,
      setAppTheme: s.setAppTheme,
      themePreference: s.themePreference,
      setThemePreference: s.setThemePreference,
      reducedMotion: s.reducedMotion,
      setReducedMotion: s.setReducedMotion,
      fontScale: s.fontScale,
      setFontScale: s.setFontScale,
      autoplayMedia: s.autoplayMedia,
      setAutoplayMedia: s.setAutoplayMedia,
      dataSaverMode: s.dataSaverMode,
      setDataSaverMode: s.setDataSaverMode,
      highQualityUploads: s.highQualityUploads,
      setHighQualityUploads: s.setHighQualityUploads,
      enterToSend: s.enterToSend,
      setEnterToSend: s.setEnterToSend,
      showTypingIndicator: s.showTypingIndicator,
      setShowTypingIndicator: s.setShowTypingIndicator,
      readReceipts: s.readReceipts,
      setReadReceipts: s.setReadReceipts,
      hiddenKeywords: s.hiddenKeywords,
      setHiddenKeywords: s.setHiddenKeywords,
      allowIncomingCalls: s.allowIncomingCalls,
      setAllowIncomingCalls: s.setAllowIncomingCalls,
      autoMuteOnJoin: s.autoMuteOnJoin,
      setAutoMuteOnJoin: s.setAutoMuteOnJoin,
      globalMuted: s.globalMuted,
      setGlobalMuted: s.setGlobalMuted,
    }))
  );

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const effectiveScreen: SettingsScreen =
    isDesktop && currentScreen === 'main' ? 'account' : currentScreen;

  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const confirmLogout = async () => {
    setShowLogoutModal(false);
    try {
      if (currentUser) saveAccount(currentUser);
    } catch {}
    try {
      localStorage.removeItem('ennvo_last_active_user_v1');
    } catch {}
    try {
      await logout();
    } catch {}
    setCurrentUser(null);
    setIsAuthenticated(false);
    setShowAccountSwitcherModal(false);
  };

  const handleSwitchAccount = () => {
    if (currentUser) saveAccount(currentUser);
    setShowAccountSwitcherModal(true);
  };

  // Modals state
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showGuidelinesModal, setShowGuidelinesModal] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [showSecurityCheckupModal, setShowSecurityCheckupModal] = useState(false);
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showBusinessModal, setShowBusinessModal] = useState(false);
  const [showLegacyModal, setShowLegacyModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Business Account upgrade state
  const [businessCategory, setBusinessCategory] = useState('Creator & Media');
  const [businessEmail, setBusinessEmail] = useState(currentUser?.email || '');
  const [isUpgradingBusiness, setIsUpgradingBusiness] = useState(false);
  const [businessUpgradeSuccess, setBusinessUpgradeSuccess] = useState(false);

  // Legacy Contact state
  const [legacyContact, setLegacyContact] = useState('');
  const [legacySuccess, setLegacySuccess] = useState(false);

  // Password Management State
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isChangingPw, setIsChangingPw] = useState(false);
  const [pwSuccessMsg, setPwSuccessMsg] = useState<string | null>(null);
  const [pwErrorMsg, setPwErrorMsg] = useState<string | null>(null);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);
  const [resetEmailSentMsg, setResetEmailSentMsg] = useState<string | null>(null);

  // Passkey State
  const [isPasskeyEnabled, setIsPasskeyEnabled] = useState(
    typeof window !== 'undefined' && localStorage.getItem('ennvo_passkey_enabled') === 'true'
  );

  // Storage & Cache live state
  const [storageRefreshKey, setStorageRefreshKey] = useState(0);
  const [clearingCategory, setClearingCategory] = useState<string | null>(null);

  const storageSummary = useMemo(() => {
    void storageRefreshKey;
    if (typeof window === 'undefined' || !window.localStorage) {
      return calculateLocalStorageUsage([]);
    }
    const entries: Array<[string, string | null]> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key) entries.push([key, window.localStorage.getItem(key)]);
    }
    return calculateLocalStorageUsage(entries);
  }, [storageRefreshKey]);

  const clearStorageKeys = (keys: string[], label: string, catId: string) => {
    setClearingCategory(catId);
    setTimeout(() => {
      try {
        keys.forEach((k) => window.localStorage.removeItem(k));
        window.localStorage.setItem('ennvo_cache_size', '0.0');
      } catch {}
      setStorageRefreshKey((k) => k + 1);
      setClearingCategory(null);
      showToast('ok', `${label} cleared.`);
    }, 300);
  };

  const clearAllCache = () => {
    setClearingCategory('all');
    setTimeout(() => {
      try {
        storageSummary.categories.forEach((c) => {
          c.keys.forEach((k) => window.localStorage.removeItem(k));
        });
        window.localStorage.setItem('ennvo_cache_size', '0.0');
      } catch {}
      setStorageRefreshKey((k) => k + 1);
      setClearingCategory(null);
      showToast('ok', 'All temporary caches cleared. Your login and settings are untouched.');
    }, 360);
  };

  // Hidden keyword input
  const [keywordInput, setKeywordInput] = useState('');

  // Comprehensive User Settings synced to Firestore / local fallback
  const [userSettings, setUserSettings] = useState<any>(() => ({
    isPrivate: false,
    showActivity: typeof window !== 'undefined' ? localStorage.getItem('privacyMode') !== 'true' : true,
    whoCanMessage: 'everyone',
    whoCanComment: 'everyone',
    whoCanMention: 'everyone',
    reuseOfContent: 'everyone',
    displayProfileWhenSharing: true,
    downloadsAllowed: true,
    followingListPrivacy: 'everyone',
    likedVideosPrivacy: 'only_you',
    viewersEnabled: true,
    suggestToContacts: true,
    offensiveFilter: true,
    readReceipts: true,
    saveLoginInfo: typeof window !== 'undefined' ? localStorage.getItem('ennvo_save_login_info') !== 'false' : true,
    twoFactorAuth: false,
    appTheme: appTheme || 'light',
  }));

  // Notification channels
  const [notifChannels, setNotifChannels] = useState(() => {
    try {
      const saved = localStorage.getItem('ennvo_notif_channels');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      likes: true,
      comments: true,
      messages: true,
      followers: true,
      calls: true,
      quietHours: false,
    };
  });

  const toggleNotifChannel = (key: keyof typeof notifChannels) => {
    setNotifChannels((prev: any) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('ennvo_notif_channels', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Real device detection
  const detectedDevice = useMemo(() => {
    const ua = navigator.userAgent;
    let browser = 'Web Browser';
    if (ua.includes('Chrome') && !ua.includes('Edg')) browser = 'Google Chrome';
    else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Apple Safari';
    else if (ua.includes('Firefox')) browser = 'Mozilla Firefox';
    else if (ua.includes('Edg')) browser = 'Microsoft Edge';

    let os = 'Desktop Browser';
    if (/android/i.test(ua)) os = 'Android Device';
    else if (/iPad|iPhone|iPod/.test(ua)) os = 'iOS Device';
    else if (/windows/i.test(ua)) os = 'Windows PC';
    else if (/macintosh|mac os x/i.test(ua)) os = 'macOS';
    else if (/linux/i.test(ua)) os = 'Linux PC';

    const resolution = typeof window !== 'undefined' ? `${window.screen.width}×${window.screen.height}` : '';
    return { browser, os, resolution };
  }, []);

  const [devices, setDevices] = useState(() => [
    {
      id: 'current_device',
      name: `${detectedDevice.os} · ${detectedDevice.browser}`,
      detail: detectedDevice.resolution ? `Display ${detectedDevice.resolution}` : 'Active web session',
      method: 'Current authenticated session',
      date: 'Active now',
      isCurrent: true,
    },
    {
      id: 'mobile_companion',
      name: 'Ennvo Mobile Companion',
      detail: 'Mobile push session',
      method: 'Password / Google login',
      date: 'Recent session',
      isCurrent: false,
    },
  ]);
  const [confirmDeviceId, setConfirmDeviceId] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser?.uid || isDemoUid(currentUser.uid)) return;
    const unsub = onSnapshot(
      doc(db, 'users', currentUser.uid),
      (docObj) => {
        if (docObj.exists()) {
          const data = docObj.data();
          setUserSettings((prev: any) => ({ ...prev, ...data }));
        }
      },
      () => {}
    );
    return () => unsub();
  }, [currentUser?.uid]);

  const toggleSetting = async (key: string) => {
    if (!currentUser) return;
    const newValue = !userSettings[key];
    setUserSettings((prev: any) => ({ ...prev, [key]: newValue }));
    setCurrentUser({ ...currentUser, [key]: newValue });

    if (key === 'saveLoginInfo') {
      try { localStorage.setItem('ennvo_save_login_info', String(newValue)); } catch {}
    }
    if (key === 'showActivity') {
      try {
        localStorage.setItem('privacyMode', newValue ? 'false' : 'true');
        if (!isDemoUid(currentUser.uid)) {
          if (newValue) setOnline(currentUser.uid);
          else setOffline(currentUser.uid);
        }
      } catch {}
    }

    if (isDemoUid(currentUser.uid)) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { [key]: newValue });
    } catch (err) {
      console.error(err);
    }
  };

  const updateSettingValue = async (key: string, value: any) => {
    if (!currentUser) return;
    setUserSettings((prev: any) => ({ ...prev, [key]: value }));
    setCurrentUser({ ...currentUser, [key]: value });
    if (isDemoUid(currentUser.uid)) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { [key]: value });
    } catch (err) {
      console.error(err);
    }
  };

  const [notifMode, setNotifModeState] = useState<NotifMode>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('ennvo_notif_mode') : null;
    return (currentUser?.notifMode as NotifMode) || (saved as NotifMode) || 'on';
  });

  const handleSelectNotifMode = async (mode: NotifMode) => {
    setNotifModeState(mode);
    try { localStorage.setItem('ennvo_notif_mode', mode); } catch {}
    if (currentUser?.uid) {
      setCurrentUser({ ...currentUser, notifMode: mode });
      if (!isDemoUid(currentUser.uid)) {
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), { notifMode: mode });
        } catch (e) {
          console.warn('Failed saving notifMode to profile:', e);
        }
      }
    }
  };

  const handleBack = () => {
    if (currentScreen === 'main') {
      popPage();
    } else if (
      currentScreen === 'account_info' ||
      currentScreen === 'password' ||
      currentScreen === 'verification'
    ) {
      setCurrentScreen('account');
    } else if (currentScreen === 'security_overview' || currentScreen === 'manage_devices') {
      setCurrentScreen('security_permissions');
    } else if (currentScreen === 'hidden_words') {
      setCurrentScreen('private_account');
    } else {
      setCurrentScreen(isDesktop ? 'account' : 'main');
    }
  };

  const handleTogglePasskey = async () => {
    if (!currentUser) return;
    const next = !isPasskeyEnabled;
    if (next) {
      try {
        if (typeof window !== 'undefined' && window.PublicKeyCredential && navigator.credentials?.create) {
          const challenge = new Uint8Array(32);
          window.crypto.getRandomValues(challenge);
          const userId = new TextEncoder().encode(currentUser.uid);
          await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: { name: 'Ennvo' },
              user: {
                id: userId,
                name: currentUser.email || currentUser.username || 'user',
                displayName: currentUser.name || 'User',
              },
              pubKeyCredParams: [
                { alg: -7, type: 'public-key' },
                { alg: -257, type: 'public-key' },
              ],
              authenticatorSelection: { userVerification: 'preferred' },
              timeout: 60000,
            },
          });
        }
      } catch {}
      setIsPasskeyEnabled(true);
      try { localStorage.setItem('ennvo_passkey_enabled', 'true'); } catch {}
      if (!isDemoUid(currentUser.uid)) {
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), {
            passkeyEnabled: true,
            passkeyDevice: detectedDevice.os,
            passkeyRegisteredAt: Date.now(),
          });
        } catch {}
      }
      setCurrentUser({ ...currentUser, passkeyEnabled: true });
      showToast('ok', `Passkey activated for ${detectedDevice.os}.`);
    } else {
      setIsPasskeyEnabled(false);
      try { localStorage.setItem('ennvo_passkey_enabled', 'false'); } catch {}
      if (!isDemoUid(currentUser.uid)) {
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), { passkeyEnabled: false });
        } catch {}
      }
      setCurrentUser({ ...currentUser, passkeyEnabled: false });
      showToast('ok', 'Device passkey removed.');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErrorMsg(null);
    setPwSuccessMsg(null);

    if (currentUser?.hasPassword && !currentPw) {
      setPwErrorMsg('Please enter your current password');
      return;
    }
    if (newPw.length < 6) {
      setPwErrorMsg('New password must be at least 6 characters');
      return;
    }
    if (newPw !== confirmPw) {
      setPwErrorMsg('New passwords do not match');
      return;
    }

    setIsChangingPw(true);
    try {
      if (!isDemoUid(currentUser?.uid)) {
        if (currentUser?.hasPassword) {
          await changeUserPassword(currentPw, newPw, currentUser?.email);
        } else {
          await setUserPassword(newPw, currentUser?.email);
        }
      }
      if (currentUser) {
        setCurrentUser({ ...currentUser, hasPassword: true, authProvider: 'both' });
      }
      setPwSuccessMsg(
        currentUser?.hasPassword
          ? 'Password updated successfully.'
          : 'Password set successfully. You can now sign in with password.'
      );
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setTimeout(() => {
        setPwSuccessMsg(null);
        setCurrentScreen('account');
      }, 1200);
    } catch (err: any) {
      setPwErrorMsg(err.message || 'Failed to update password');
    } finally {
      setIsChangingPw(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!currentUser?.email) return;
    if (isDemoUid(currentUser.uid)) {
      setResetEmailSentMsg(`Demo preview: password reset link prepared for ${currentUser.email}.`);
      setTimeout(() => setResetEmailSentMsg(null), 4000);
      return;
    }
    setIsSendingResetEmail(true);
    try {
      await sendPasswordReset(currentUser.email);
      setResetEmailSentMsg(`Reset email sent to ${currentUser.email}.`);
      setTimeout(() => setResetEmailSentMsg(null), 4000);
    } catch (err: any) {
      showToast('err', err.message || 'Failed to send reset email');
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  const handleDownloadMyData = () => {
    if (!currentUser) return;
    const exportData = {
      profile: {
        uid: currentUser.uid,
        name: currentUser.name,
        username: currentUser.username,
        email: currentUser.email,
        mobile: currentUser.mobileNumber,
        location: currentUser.location,
        bio: currentUser.bio,
        isVerified: currentUser.isVerified,
        createdAt: currentUser.createdAt,
      },
      preferences: {
        appTheme,
        fontScale,
        reducedMotion,
        autoplayMedia,
        dataSaverMode,
        highQualityUploads,
        enterToSend,
        showTypingIndicator,
        readReceipts,
        allowIncomingCalls,
        autoMuteOnJoin,
        hiddenKeywords,
      },
      settings: userSettings,
      exportedAt: new Date().toISOString(),
      platform: 'Ennvo',
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `ennvo_user_data_${currentUser.username || 'export'}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('ok', 'Your Ennvo data archive is downloading.');
  };

  const handleUpgradeToBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setIsUpgradingBusiness(true);
    try {
      if (!isDemoUid(currentUser.uid)) {
        await updateDoc(doc(db, 'users', currentUser.uid), {
          accountType: 'business',
          businessCategory,
          businessEmail,
        });
      }
      setCurrentUser({ ...currentUser, accountType: 'business' });
      setBusinessUpgradeSuccess(true);
      setTimeout(() => {
        setBusinessUpgradeSuccess(false);
        setShowBusinessModal(false);
      }, 1200);
    } catch (err: any) {
      showToast('err', err.message || 'Upgrade failed');
    } finally {
      setIsUpgradingBusiness(false);
    }
  };

  const handleSaveLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !legacyContact) return;
    try {
      if (!isDemoUid(currentUser.uid)) {
        await updateDoc(doc(db, 'users', currentUser.uid), { legacyContact });
      }
      setLegacySuccess(true);
      setTimeout(() => {
        setLegacySuccess(false);
        setShowLegacyModal(false);
      }, 1200);
    } catch (err: any) {
      showToast('err', err.message || 'Failed to set legacy contact');
    }
  };

  const handleAddKeywords = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseHiddenKeywords(keywordInput);
    if (!parsed.length) return;
    const merged = Array.from(new Set([...hiddenKeywords, ...parsed]));
    setHiddenKeywords(merged);
    setKeywordInput('');
    showToast('ok', `Added ${parsed.length} filter ${parsed.length === 1 ? 'keyword' : 'keywords'}.`);
  };

  const handleRemoveKeyword = (word: string) => {
    setHiddenKeywords(hiddenKeywords.filter((w: string) => w !== word));
  };

  const securityScore = useMemo(
    () =>
      calculateAccountSecurityScore({
        hasEmail: Boolean(currentUser?.email),
        hasPhone: Boolean(currentUser?.mobileNumber || currentUser?.phoneNumber),
        hasPassword: Boolean(currentUser?.hasPassword),
        twoFactorAuth: Boolean(userSettings.twoFactorAuth),
        passkeyEnabled: isPasskeyEnabled,
        isPrivate: Boolean(userSettings.isPrivate),
      }),
    [
      currentUser?.email,
      currentUser?.mobileNumber,
      currentUser?.phoneNumber,
      currentUser?.hasPassword,
      userSettings.twoFactorAuth,
      userSettings.isPrivate,
      isPasskeyEnabled,
    ]
  );

  const searchResults = useMemo(
    () => searchSettingsCatalog(SETTINGS_SEARCH_CATALOG, searchQuery),
    [searchQuery]
  );

  const navGroups = useMemo(
    () => [
      {
        title: 'Account & Security',
        items: [
          { id: 'account', label: 'Account overview', icon: User },
          { id: 'account_info', label: 'Account information', icon: Info },
          { id: 'password', label: 'Password & reset', icon: KeyRound },
          { id: 'security_permissions', label: 'Security & passkey', icon: Shield, badge: `${securityScore.score}%` },
          { id: 'manage_devices', label: 'Active devices', icon: Smartphone, badge: `${devices.length}` },
          { id: 'verification', label: 'Verification request', icon: BadgeCheck },
        ],
      },
      {
        title: 'Privacy & Safety',
        items: [
          { id: 'private_account', label: 'Privacy & activity', icon: Lock, badge: userSettings.isPrivate ? 'Private' : 'Public' },
          { id: 'hidden_words', label: 'Hidden keywords', icon: EyeOff, badge: hiddenKeywords.length ? `${hiddenKeywords.length}` : undefined },
          { id: 'blocked_accounts', label: 'Blocked accounts', icon: UserX },
          {
            id: 'share_profile',
            label: 'Share profile',
            icon: Share2,
            action: () => {
              if (currentUser?.username) shareUserProfile(currentUser.username);
              else setShowShareModal(true);
            },
          },
        ],
      },
      {
        title: 'Messaging & Interactions',
        items: [
          { id: 'direct_messages', label: 'Messages & calling', icon: Send },
          { id: 'comments', label: 'Comments', icon: MessageSquare },
          { id: 'mentions', label: 'Mentions & tags', icon: AtSign },
          { id: 'reuse_content', label: 'Reuse of content', icon: Film },
          { id: 'following_list', label: 'Following list', icon: Users },
          { id: 'liked_videos', label: 'Liked videos', icon: Heart },
        ],
      },
      {
        title: 'Experience & Storage',
        items: [
          { id: 'notifications', label: 'Push notifications', icon: Bell, badge: notifMode === 'secret' ? 'Secret' : notifMode === 'off' ? 'Off' : 'On' },
          { id: 'media_playback', label: 'Media & playback', icon: Gauge, badge: dataSaverMode ? 'Saver' : undefined },
          { id: 'display_theme', label: 'Theme & accessibility', icon: Sun, badge: appTheme === 'dark' ? 'Dark' : 'Light' },
          { id: 'ui_customize', label: 'Navigation & layout', icon: Palette, badge: navStyle === 'glass' ? 'Glass' : 'Classic' },
          { id: 'free_up_space', label: 'Storage & cache', icon: HardDrive, badge: storageSummary.formattedTotal },
        ],
      },
      {
        title: 'Support & Admin',
        items: [
          { id: 'help_center', label: 'Help center & policies', icon: Headphones },
          {
            id: 'community_guidelines',
            label: 'Community guidelines',
            icon: ShieldCheck,
            action: () => setShowGuidelinesModal(true),
          },
          {
            id: 'admin_panel',
            label: 'Company admin panel',
            icon: ShieldAlert,
            action: () => pushPage('admin'),
          },
        ],
      },
    ],
    [
      securityScore.score,
      devices.length,
      userSettings.isPrivate,
      hiddenKeywords.length,
      notifMode,
      dataSaverMode,
      appTheme,
      navStyle,
      storageSummary.formattedTotal,
      currentUser?.username,
      pushPage,
    ]
  );

  return (
    <div className="h-full w-full overflow-y-auto overscroll-y-contain bg-white dark:bg-[#0b0d11] text-slate-900 dark:text-slate-100 font-sans antialiased md:pl-[92px] lg:pl-[104px] transition-colors">
      {/* Inline Status Toast */}
      {toastMsg && (
        <div
          className={`fixed bottom-20 md:bottom-6 right-4 md:right-8 z-[450] px-4 py-2.5 rounded-xl border text-[13px] font-medium flex items-center gap-2 shadow-md transition-all ${
            toastMsg.type === 'ok'
              ? 'bg-white dark:bg-[#141821] border-sky-200 dark:border-sky-500/30 text-slate-900 dark:text-white'
              : 'bg-rose-50 dark:bg-rose-950/90 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200'
          }`}
        >
          {toastMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#0a84ff] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Flat Top Header & Search Bar (Sticky across canvas) */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0b0d11]/95 backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-[60px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[17px] md:text-[18px] font-medium text-slate-900 dark:text-white tracking-tight truncate">
              Settings
            </h1>
          </div>

          {/* Instant Settings Search */}
          <div className="flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. theme, enter, cache, calls)..."
              aria-label="Search settings"
              className="w-full pl-9 pr-8 py-1.5 rounded-full bg-slate-100/90 dark:bg-white/[0.07] border border-transparent focus:border-[#0a84ff] focus:bg-white dark:focus:bg-[#14171f] text-[13.5px] font-normal text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Flat User Identity Summary on Desktop */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <img
              src={currentUser?.avatar || 'https://picsum.photos/seed/myprofile/120/120'}
              alt="Avatar"
              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/15"
            />
            <div className="leading-tight">
              <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate max-w-[140px]">
                {currentUser?.name || 'Ennvo User'}
              </p>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                @{currentUser?.username || 'user'}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Flat Workspace */}
      <div className="max-w-6xl mx-auto px-4 md:px-8 pb-24">
        {searchQuery.trim() ? (
          /* Instant Global Search Results — Flat Hairline List */
          <div className="max-w-3xl py-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/[0.08]">
              <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {searchResults.length} {searchResults.length === 1 ? 'result' : 'results'} for “{searchQuery.trim()}”
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[12.5px] text-[#0a84ff] font-medium hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>
            {searchResults.length === 0 ? (
              <div className="py-16 text-center space-y-1.5">
                <p className="text-[15px] font-medium text-slate-800 dark:text-slate-200">No matching settings</p>
                <p className="text-[13px] text-slate-400">Try searching for theme, enter, cache, password, privacy, or calls.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
                {searchResults.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCurrentScreen(item.screen as SettingsScreen);
                      setSearchQuery('');
                    }}
                    className="w-full py-3.5 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-[#0a84ff] block">
                        {item.section}
                      </span>
                      <span className="text-[15px] font-normal text-slate-900 dark:text-white block mt-0.5">
                        {item.label}
                      </span>
                      <span className="text-[12.5px] text-slate-500 dark:text-slate-400 block mt-0.5">
                        {item.description}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="md:flex md:items-start md:gap-10">
            {/* Desktop Flat Left Sidebar (No box card) */}
            <aside className="hidden md:block w-[250px] shrink-0 sticky top-[60px] max-h-[calc(100vh-64px)] overflow-y-auto no-scrollbar py-6 pr-5 border-r border-slate-200/70 dark:border-white/[0.08] space-y-6">
              {navGroups.map((group) => (
                <div key={group.title}>
                  <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-slate-400 dark:text-slate-500 px-2.5 pb-1.5">
                    {group.title}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive =
                        effectiveScreen === item.id ||
                        (item.id === 'private_account' && effectiveScreen === 'hidden_words') ||
                        (item.id === 'security_permissions' && effectiveScreen === 'security_overview');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.action) item.action();
                            else setCurrentScreen(item.id as SettingsScreen);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-[13.5px] transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-sky-50/90 dark:bg-[#0a84ff]/15 text-[#0a84ff] font-medium'
                              : 'text-slate-700 dark:text-slate-300 font-normal hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-[#0a84ff]' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.badge && (
                            <span
                              className={`text-[11px] tabular-nums shrink-0 ml-2 ${
                                isActive ? 'text-[#0a84ff]' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </aside>

            {/* Right Flat Content Canvas */}
            <main className="flex-1 min-w-0 max-w-3xl md:py-6">
              {/* 1. MOBILE MAIN LIST (Flat Hairline Sections — zero card boxes) */}
              {effectiveScreen === 'main' && (
                <div className="md:hidden py-4 space-y-7">
                  {navGroups.map((group) => (
                    <section key={group.title}>
                      <FlatSectionTitle>{group.title}</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                if (item.action) item.action();
                                else setCurrentScreen(item.id as SettingsScreen);
                              }}
                              className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <Icon className="w-[18px] h-[18px] text-[#0a84ff] shrink-0" />
                                <span className="text-[14.5px] font-normal text-slate-900 dark:text-white truncate">
                                  {item.label}
                                </span>
                              </span>
                              <span className="flex items-center gap-2 shrink-0 ml-2">
                                {item.badge && (
                                  <span className="text-[12px] text-slate-400 dark:text-slate-500 tabular-nums">
                                    {item.badge}
                                  </span>
                                )}
                                <ChevronRight className="w-4 h-4 text-slate-400" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}

                  {/* Quick Log Out on Mobile */}
                  <div className="pt-2 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      className="w-full py-3.5 px-1 flex items-center justify-between text-left text-[14.5px] font-normal text-slate-900 dark:text-white cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <RefreshCw className="w-[18px] h-[18px] text-[#0a84ff]" />
                        <span>Switch account</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLogoutModal(true)}
                      className="w-full py-3.5 px-1 flex items-center justify-between text-left text-[14.5px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <UserX className="w-[18px] h-[18px]" />
                        <span>Log out</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-rose-400" />
                    </button>
                  </div>
                </div>
              )}

              {/* 2. ACCOUNT OVERVIEW */}
              {effectiveScreen === 'account' && (
                <div>
                  <SubPageHeader
                    title="Account overview"
                    subtitle="Profile health, account actions, export and authentication"
                    onBack={handleBack}
                    backLabel={isDesktop ? '' : 'Back'}
                  />

                  <div className="py-5 space-y-7">
                    {/* Flat Account Security Health Strip */}
                    <section className="pb-6 border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div className="flex items-center justify-between gap-4 mb-2.5">
                        <div className="flex items-center gap-2.5">
                          <ShieldCheck className="w-5 h-5 text-[#0a84ff]" />
                          <div>
                            <p className="text-[14.5px] font-medium text-slate-900 dark:text-white">
                              Account security score
                            </p>
                            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                              Status: <span className="text-[#0a84ff] font-medium">{securityScore.level}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-[20px] font-medium text-slate-900 dark:text-white tabular-nums">
                          {securityScore.score}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0a84ff] transition-all duration-300"
                          style={{ width: `${securityScore.score}%` }}
                        />
                      </div>
                      {securityScore.recommendations.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                          {securityScore.recommendations.slice(0, 3).map((rec) => (
                            <button
                              key={rec}
                              type="button"
                              onClick={() =>
                                setCurrentScreen(
                                  rec.includes('passkey') || rec.includes('2-step')
                                    ? 'security_permissions'
                                    : rec.includes('password')
                                    ? 'password'
                                    : 'account_info'
                                )
                              }
                              className="text-[#0a84ff] hover:underline cursor-pointer"
                            >
                              + {rec}
                            </button>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Identity & Credentials */}
                    <section>
                      <FlatSectionTitle>Identity & credentials</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => setCurrentScreen('account_info')}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Account information</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              @{currentUser?.username || 'user'} · {currentUser?.location || 'Set location'}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setCurrentScreen('password')}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Password</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              {currentUser?.hasPassword ? 'Change your account password' : 'Set a password for email sign-in'}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setCurrentScreen('verification')}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Verification badge</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              {currentUser?.isVerified
                                ? 'Verified official account'
                                : currentUser?.verificationStatus === 'pending'
                                ? 'Application under review'
                                : 'Request blue checkmark verification'}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                      </div>
                    </section>

                    {/* Account Tools */}
                    <section>
                      <FlatSectionTitle>Account tools & data</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => setShowBusinessModal(true)}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">
                              {currentUser?.accountType === 'business' ? 'Business Account (Active)' : 'Switch to Business Account'}
                            </span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Access analytics and creator business contact tools
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowLegacyModal(true)}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Account legacy contact</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Choose a trusted friend to manage your memorialized account
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={handleDownloadMyData}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Download your data (JSON)</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Export your profile details, preferences and settings
                            </span>
                          </div>
                          <Download className="w-4 h-4 text-[#0a84ff]" />
                        </button>
                      </div>
                    </section>

                    {/* Session & Danger Actions */}
                    <section>
                      <FlatSectionTitle>Session & account state</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <button
                          type="button"
                          onClick={handleSwitchAccount}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <span className="text-[14.5px] font-normal text-slate-900 dark:text-white">Switch account</span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowDeactivateModal(true)}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <span className="text-[14.5px] font-normal text-slate-900 dark:text-white">Deactivate or delete account</span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowLogoutModal(true)}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-rose-50/50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <span className="text-[14.5px] font-medium text-rose-600 dark:text-rose-400">Log out</span>
                          <ChevronRight className="w-4 h-4 text-rose-400" />
                        </button>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 3. ACCOUNT INFO SCREEN */}
              {effectiveScreen === 'account_info' && (
                <AccountInfoScreen onBack={handleBack} />
              )}

              {/* 4. VERIFICATION SCREEN */}
              {effectiveScreen === 'verification' && (
                <VerificationScreen onBack={handleBack} />
              )}

              {/* 5. BLOCKED ACCOUNTS SCREEN */}
              {effectiveScreen === 'blocked_accounts' && (
                <BlockedAccountsScreen onBack={handleBack} />
              )}

              {/* 6. PASSWORD CHANGE FORM */}
              {effectiveScreen === 'password' && (
                <div>
                  <SubPageHeader
                    title="Password & reset"
                    subtitle="Update your sign-in password or send a recovery email"
                    onBack={handleBack}
                    backLabel="Back to Account"
                  />

                  <div className="py-5 space-y-5">
                    {pwSuccessMsg && (
                      <div className="py-2.5 px-3 border-l-2 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[13px] font-medium flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{pwSuccessMsg}</span>
                      </div>
                    )}
                    {pwErrorMsg && (
                      <div className="py-2.5 px-3 border-l-2 border-rose-500 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[13px] font-medium flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{pwErrorMsg}</span>
                      </div>
                    )}
                    {resetEmailSentMsg && (
                      <div className="py-2.5 px-3 border-l-2 border-[#0a84ff] bg-sky-50/70 dark:bg-sky-500/10 text-[#0a84ff] dark:text-sky-300 text-[13px] font-medium flex items-center gap-2">
                        <Mail className="w-4 h-4 shrink-0" />
                        <span>{resetEmailSentMsg}</span>
                      </div>
                    )}

                    <form onSubmit={handleChangePasswordSubmit} className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
                      {currentUser?.hasPassword && (
                        <div className="py-3.5">
                          <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Current password</label>
                          <div className="flex items-center">
                            <input
                              type={showCurrentPw ? 'text' : 'password'}
                              value={currentPw}
                              onChange={(e) => setCurrentPw(e.target.value)}
                              placeholder="Enter current password"
                              className="w-full text-[15px] text-slate-900 dark:text-white bg-transparent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurrentPw((v) => !v)}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                            >
                              {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="py-3.5">
                        <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">New password</label>
                        <div className="flex items-center">
                          <input
                            type={showNewPw ? 'text' : 'password'}
                            value={newPw}
                            onChange={(e) => setNewPw(e.target.value)}
                            placeholder="At least 6 characters"
                            className="w-full text-[15px] text-slate-900 dark:text-white bg-transparent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPw((v) => !v)}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                          >
                            {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="py-3.5">
                        <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Confirm new password</label>
                        <div className="flex items-center">
                          <input
                            type={showConfirmPw ? 'text' : 'password'}
                            value={confirmPw}
                            onChange={(e) => setConfirmPw(e.target.value)}
                            placeholder="Re-enter new password"
                            className="w-full text-[15px] text-slate-900 dark:text-white bg-transparent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPw((v) => !v)}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                          >
                            {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="pt-5 flex flex-wrap items-center gap-4">
                        <button
                          type="submit"
                          disabled={isChangingPw}
                          className="px-6 py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white font-medium text-[14px] rounded-xl transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                        >
                          {isChangingPw && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>{currentUser?.hasPassword ? 'Update Password' : 'Set Password'}</span>
                        </button>

                        {currentUser?.email && (
                          <button
                            type="button"
                            onClick={handleSendResetEmail}
                            disabled={isSendingResetEmail}
                            className="text-[13px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
                          >
                            {isSendingResetEmail ? 'Sending email...' : 'Send password reset email'}
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* 7. SECURITY & PERMISSIONS */}
              {effectiveScreen === 'security_permissions' && (
                <div>
                  <SubPageHeader
                    title="Security & passkey"
                    subtitle="Protect sign-ins with 2-step verification, device passkeys and active session controls"
                    onBack={handleBack}
                    backLabel="Back to Account"
                  />

                  <div className="py-5 space-y-6">
                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">
                            Two-step verification (2FA)
                          </span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Require extra verification when signing in from an unrecognized device
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.twoFactorAuth)}
                          onChange={() => toggleSetting('twoFactorAuth')}
                          label="Two-step verification"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="flex items-center gap-2 text-[14.5px] font-normal text-slate-900 dark:text-white">
                            <Fingerprint className="w-4 h-4 text-[#0a84ff]" />
                            <span>Device Passkey (Biometric / PIN)</span>
                          </span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            {isPasskeyEnabled
                              ? `Enabled on ${detectedDevice.os}`
                              : 'Register this device for passwordless sign-in'}
                          </span>
                        </div>
                        <FlatToggle
                          enabled={isPasskeyEnabled}
                          onChange={handleTogglePasskey}
                          label="Device Passkey"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">
                            Save login info
                          </span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Remember this account for faster one-tap switching on this browser
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.saveLoginInfo)}
                          onChange={() => toggleSetting('saveLoginInfo')}
                          label="Save login info"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setCurrentScreen('security_overview')}
                        className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Security alerts & overview</span>
                          <span className="block text-[12.5px] text-emerald-600 dark:text-emerald-400">No suspicious activity detected</span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setCurrentScreen('manage_devices')}
                        className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Manage active devices</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {devices.length} {devices.length === 1 ? 'device' : 'devices'} signed in
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 8. SECURITY OVERVIEW */}
              {effectiveScreen === 'security_overview' && (
                <div>
                  <SubPageHeader
                    title="Security overview"
                    subtitle="Live diagnostic summary for your Ennvo account"
                    onBack={() => setCurrentScreen('security_permissions')}
                    backLabel="Back to Security"
                  />

                  <div className="py-6 space-y-5">
                    <div className="flex items-center gap-3.5 pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div className="w-11 h-11 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-[16px] font-medium text-slate-900 dark:text-white">No security issues found</p>
                        <p className="text-[13px] text-slate-500 dark:text-slate-400">
                          Your account protection score is {securityScore.score}% ({securityScore.level}).
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowSecurityCheckupModal(true)}
                      className="px-5 py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white text-[13.5px] font-medium rounded-xl transition-colors cursor-pointer"
                    >
                      Run Full Security Checkup
                    </button>
                  </div>
                </div>
              )}

              {/* 9. MANAGE DEVICES */}
              {effectiveScreen === 'manage_devices' && (
                <div>
                  <SubPageHeader
                    title="Active devices"
                    subtitle="Review devices currently signed into your account"
                    onBack={() => setCurrentScreen('security_permissions')}
                    backLabel="Back to Security"
                  />

                  <div className="py-4 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                    {devices.map((device) => (
                      <div key={device.id} className="py-4 px-1 flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <Smartphone className="w-5 h-5 text-[#0a84ff] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-[14.5px] font-medium text-slate-900 dark:text-white flex items-center gap-2">
                              <span className="truncate">{device.name}</span>
                              {device.isCurrent && (
                                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                                  This device
                                </span>
                              )}
                            </p>
                            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                              {device.detail} · {device.method}
                            </p>
                            <p className="text-[11.5px] text-slate-400 mt-0.5">{device.date}</p>
                          </div>
                        </div>

                        {!device.isCurrent && (
                          confirmDeviceId === device.id ? (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setDevices((prev) => prev.filter((d) => d.id !== device.id));
                                  setConfirmDeviceId(null);
                                  showToast('ok', `Removed session: ${device.name}`);
                                }}
                                className="px-3 py-1 rounded-lg bg-rose-600 text-white text-[12px] font-medium cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeviceId(null)}
                                className="px-2.5 py-1 rounded-lg text-[12px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeviceId(device.id)}
                              className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[12.5px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                            >
                              Sign out
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 10. PRIVACY & ACTIVITY */}
              {effectiveScreen === 'private_account' && (
                <div>
                  <SubPageHeader
                    title="Privacy & activity"
                    subtitle="Control profile visibility, active presence status and discovery"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-6">
                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Private account</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Only approved followers can see your posts, reels and stories
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.isPrivate)}
                          onChange={() => toggleSetting('isPrivate')}
                          label="Private account"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Activity status (Online)</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Show friends when you are active or last seen in Messages
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.showActivity)}
                          onChange={() => toggleSetting('showActivity')}
                          label="Activity status"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Profile view history</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            See who viewed your profile when both users enable this setting
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.viewersEnabled)}
                          onChange={() => toggleSetting('viewersEnabled')}
                          label="Profile view history"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Suggest account to contacts</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Allow Ennvo to recommend your profile to mutual connections
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.suggestToContacts)}
                          onChange={() => toggleSetting('suggestToContacts')}
                          label="Suggest account"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setCurrentScreen('hidden_words')}
                        className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Hidden keywords filter</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {hiddenKeywords.length} custom {hiddenKeywords.length === 1 ? 'word' : 'words'} hidden
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setCurrentScreen('blocked_accounts')}
                        className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Blocked accounts</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">Manage people you have blocked</span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 11. HIDDEN KEYWORDS FILTER */}
              {effectiveScreen === 'hidden_words' && (
                <div>
                  <SubPageHeader
                    title="Hidden keywords"
                    subtitle="Automatically hide comments and messages containing muted words or phrases"
                    onBack={() => setCurrentScreen('private_account')}
                    backLabel="Back to Privacy"
                  />

                  <div className="py-5 space-y-5">
                    <div className="py-3.5 px-1 flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div>
                        <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Automatic offensive filter</span>
                        <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                          Hide spam, slurs and unwanted replies automatically
                        </span>
                      </div>
                      <FlatToggle
                        enabled={Boolean(userSettings.offensiveFilter)}
                        onChange={() => toggleSetting('offensiveFilter')}
                        label="Automatic offensive filter"
                      />
                    </div>

                    <form onSubmit={handleAddKeywords} className="pb-4 border-b border-slate-200/70 dark:border-white/[0.08]">
                      <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-2">
                        Add custom words or phrases (comma-separated)
                      </label>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="text"
                          value={keywordInput}
                          onChange={(e) => setKeywordInput(e.target.value)}
                          placeholder="e.g. spam, promo, spoiler"
                          className="flex-1 py-1.5 border-b border-slate-300 dark:border-white/20 focus:border-[#0a84ff] bg-transparent text-[14.5px] text-slate-900 dark:text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!keywordInput.trim()}
                          className="px-4 py-1.5 rounded-lg bg-[#0a84ff] hover:bg-[#0077e6] text-white text-[13px] font-medium disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </form>

                    <div>
                      <FlatSectionTitle>Muted keywords ({hiddenKeywords.length})</FlatSectionTitle>
                      {hiddenKeywords.length === 0 ? (
                        <p className="text-[13px] text-slate-400 py-3">
                          No custom keywords added yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                          {hiddenKeywords.map((word: string) => (
                            <div key={word} className="py-2.5 px-1 flex items-center justify-between">
                              <span className="text-[14px] text-slate-800 dark:text-slate-200">{word}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveKeyword(word)}
                                className="text-[12px] text-rose-500 hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 12. DIRECT MESSAGES & CALLING */}
              {effectiveScreen === 'direct_messages' && (
                <div>
                  <SubPageHeader
                    title="Messages & calling"
                    subtitle="Control message requests, keyboard send behavior, typing receipts and call preferences"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-7">
                    <section>
                      <FlatSectionTitle>Who can send you direct messages</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Everyone"
                          description="Anyone on Ennvo can send you a message request"
                          selected={userSettings.whoCanMessage === 'everyone'}
                          onSelect={() => updateSettingValue('whoCanMessage', 'everyone')}
                        />
                        <RadioChoiceRow
                          label="Friends"
                          description="Only followers you follow back can message you"
                          selected={userSettings.whoCanMessage === 'friends'}
                          onSelect={() => updateSettingValue('whoCanMessage', 'friends')}
                        />
                        <RadioChoiceRow
                          label="No one"
                          description="Disable incoming message requests from new people"
                          selected={userSettings.whoCanMessage === 'no_one'}
                          onSelect={() => updateSettingValue('whoCanMessage', 'no_one')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Chat behavior</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Enter key sends message</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              When off, press Ctrl+Enter (or Cmd+Enter) to send and Enter for new line
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(enterToSend)}
                            onChange={() => setEnterToSend(!enterToSend)}
                            label="Enter key sends message"
                          />
                        </div>

                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Typing indicators</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Show when you are actively typing in a chat
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(showTypingIndicator)}
                            onChange={() => setShowTypingIndicator(!showTypingIndicator)}
                            label="Typing indicators"
                          />
                        </div>

                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Read receipts (Seen)</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Show “Seen” status indicators on opened conversations
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(readReceipts)}
                            onChange={() => {
                              const next = !readReceipts;
                              setReadReceipts(next);
                              updateSettingValue('readReceipts', next);
                            }}
                            label="Read receipts"
                          />
                        </div>
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Voice & video calls</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div className="flex items-start gap-2.5">
                            <PhoneCall className="w-4 h-4 text-[#0a84ff] mt-0.5 shrink-0" />
                            <div>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Allow incoming calls</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                                Choose who can ring your audio or video line
                              </span>
                            </div>
                          </div>
                          <select
                            value={allowIncomingCalls}
                            onChange={(e) => setAllowIncomingCalls(e.target.value as any)}
                            aria-label="Allow incoming calls"
                            className="text-[13.5px] font-medium text-[#0a84ff] bg-transparent focus:outline-none cursor-pointer"
                          >
                            <option value="everyone" className="dark:bg-[#14171f]">Everyone</option>
                            <option value="friends" className="dark:bg-[#14171f]">Friends</option>
                            <option value="no_one" className="dark:bg-[#14171f]">No one</option>
                          </select>
                        </div>

                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Auto-mute microphone on join</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Start every outgoing or accepted call with your mic muted
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(autoMuteOnJoin)}
                            onChange={() => setAutoMuteOnJoin(!autoMuteOnJoin)}
                            label="Auto-mute microphone on join"
                          />
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 13. COMMENTS */}
              {effectiveScreen === 'comments' && (
                <div>
                  <SubPageHeader
                    title="Comments"
                    subtitle="Control who can comment on your posts and reels"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-6">
                    <section>
                      <FlatSectionTitle>Who can comment</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Everyone"
                          selected={userSettings.whoCanComment === 'everyone'}
                          onSelect={() => updateSettingValue('whoCanComment', 'everyone')}
                        />
                        <RadioChoiceRow
                          label="Followers you follow back"
                          selected={userSettings.whoCanComment === 'friends'}
                          onSelect={() => updateSettingValue('whoCanComment', 'friends')}
                        />
                        <RadioChoiceRow
                          label="No one"
                          selected={userSettings.whoCanComment === 'no_one'}
                          onSelect={() => updateSettingValue('whoCanComment', 'no_one')}
                        />
                      </div>
                    </section>

                    <div className="py-3.5 px-1 flex items-center justify-between gap-4 border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div>
                        <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Filter offensive comments</span>
                        <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                          Hide flagged replies and custom hidden keywords
                        </span>
                      </div>
                      <FlatToggle
                        enabled={Boolean(userSettings.offensiveFilter)}
                        onChange={() => toggleSetting('offensiveFilter')}
                        label="Filter offensive comments"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 14. MENTIONS */}
              {effectiveScreen === 'mentions' && (
                <div>
                  <SubPageHeader
                    title="Mentions & tags"
                    subtitle="Choose who can @mention you in captions, comments and stories"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                    <RadioChoiceRow
                      label="Everyone"
                      selected={userSettings.whoCanMention === 'everyone'}
                      onSelect={() => updateSettingValue('whoCanMention', 'everyone')}
                    />
                    <RadioChoiceRow
                      label="Friends"
                      selected={userSettings.whoCanMention === 'friends'}
                      onSelect={() => updateSettingValue('whoCanMention', 'friends')}
                    />
                    <RadioChoiceRow
                      label="No one"
                      selected={userSettings.whoCanMention === 'no_one'}
                      onSelect={() => updateSettingValue('whoCanMention', 'no_one')}
                    />
                  </div>
                </div>
              )}

              {/* 15. REUSE OF CONTENT */}
              {effectiveScreen === 'reuse_content' && (
                <div>
                  <SubPageHeader
                    title="Reuse of content"
                    subtitle="Manage Duet, Stitch, remix and media download permissions"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-6">
                    <section>
                      <FlatSectionTitle>Who can duet & remix your reels</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Everyone"
                          selected={userSettings.reuseOfContent === 'everyone'}
                          onSelect={() => updateSettingValue('reuseOfContent', 'everyone')}
                        />
                        <RadioChoiceRow
                          label="Friends"
                          selected={userSettings.reuseOfContent === 'friends'}
                          onSelect={() => updateSettingValue('reuseOfContent', 'friends')}
                        />
                        <RadioChoiceRow
                          label="Only you"
                          selected={userSettings.reuseOfContent === 'only_you'}
                          onSelect={() => updateSettingValue('reuseOfContent', 'only_you')}
                        />
                      </div>
                    </section>

                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Allow video downloads</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Let viewers save copies of your public reels
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.downloadsAllowed)}
                          onChange={() => toggleSetting('downloadsAllowed')}
                          label="Allow video downloads"
                        />
                      </div>

                      <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                        <div>
                          <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Show profile attribution when shared</span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Include your @username when links are shared off Ennvo
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(userSettings.displayProfileWhenSharing)}
                          onChange={() => toggleSetting('displayProfileWhenSharing')}
                          label="Show profile attribution"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 16. FOLLOWING LIST */}
              {effectiveScreen === 'following_list' && (
                <div>
                  <SubPageHeader
                    title="Following list"
                    subtitle="Choose who can see the list of accounts you follow"
                    onBack={handleBack}
                    backLabel="Back"
                  />
                  <div className="py-5 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                    <RadioChoiceRow
                      label="Everyone"
                      selected={userSettings.followingListPrivacy === 'everyone'}
                      onSelect={() => updateSettingValue('followingListPrivacy', 'everyone')}
                    />
                    <RadioChoiceRow
                      label="Only you"
                      selected={userSettings.followingListPrivacy === 'only_you'}
                      onSelect={() => updateSettingValue('followingListPrivacy', 'only_you')}
                    />
                  </div>
                </div>
              )}

              {/* 17. LIKED VIDEOS */}
              {effectiveScreen === 'liked_videos' && (
                <div>
                  <SubPageHeader
                    title="Liked videos"
                    subtitle="Choose who can see posts and reels you liked on your profile"
                    onBack={handleBack}
                    backLabel="Back"
                  />
                  <div className="py-5 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                    <RadioChoiceRow
                      label="Only you"
                      selected={userSettings.likedVideosPrivacy === 'only_you'}
                      onSelect={() => updateSettingValue('likedVideosPrivacy', 'only_you')}
                    />
                    <RadioChoiceRow
                      label="Everyone"
                      selected={userSettings.likedVideosPrivacy === 'everyone'}
                      onSelect={() => updateSettingValue('likedVideosPrivacy', 'everyone')}
                    />
                  </div>
                </div>
              )}

              {/* 18. PUSH NOTIFICATIONS */}
              {effectiveScreen === 'notifications' && (
                <div>
                  <SubPageHeader
                    title="Push notifications"
                    subtitle="Control lock-screen preview privacy, channels and quiet hours"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-7">
                    <section>
                      <FlatSectionTitle>Notification privacy mode</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="On — Full preview"
                          description="Show sender name and message preview on alerts"
                          selected={notifMode === 'on'}
                          onSelect={() => handleSelectNotifMode('on')}
                        />
                        <RadioChoiceRow
                          label="Secret — Discreet"
                          description="Show “Someone sent you a message” without exposing content or sender"
                          selected={notifMode === 'secret'}
                          onSelect={() => handleSelectNotifMode('secret')}
                        />
                        <RadioChoiceRow
                          label="Off — Muted"
                          description="Pause all push notifications on this device"
                          selected={notifMode === 'off'}
                          onSelect={() => handleSelectNotifMode('off')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Notification channels</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        {[
                          { key: 'messages', label: 'Direct messages & chat replies', desc: 'Alert on new incoming messages' },
                          { key: 'calls', label: 'Incoming audio & video calls', desc: 'Ring and display incoming call banner' },
                          { key: 'likes', label: 'Likes & story reactions', desc: 'Alert when friends react to posts or stories' },
                          { key: 'comments', label: 'Comments & @mentions', desc: 'Alert when someone replies or tags you' },
                          { key: 'followers', label: 'New followers', desc: 'Alert on new follow and follow-back activity' },
                          { key: 'quietHours', label: 'Quiet hours (11:00 PM – 7:00 AM)', desc: 'Silence non-urgent notifications overnight' },
                        ].map((ch) => (
                          <div key={ch.key} className="py-3.5 px-1 flex items-center justify-between gap-4">
                            <div>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">{ch.label}</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">{ch.desc}</span>
                            </div>
                            <FlatToggle
                              enabled={Boolean((notifChannels as any)[ch.key])}
                              onChange={() => toggleNotifChannel(ch.key as any)}
                              label={ch.label}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 19. MEDIA & PLAYBACK */}
              {effectiveScreen === 'media_playback' && (
                <div>
                  <SubPageHeader
                    title="Media & playback"
                    subtitle="Control reel autoplay, default audio mute, data saver and upload quality"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-7">
                    <section>
                      <FlatSectionTitle>Autoplay reels & videos</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Always autoplay"
                          description="Start playing reels automatically as they enter view"
                          selected={autoplayMedia === 'always'}
                          onSelect={() => setAutoplayMedia('always')}
                        />
                        <RadioChoiceRow
                          label="Wi-Fi only"
                          description="Only preload and autoplay smoothly on unmetered connections"
                          selected={autoplayMedia === 'wifi_only'}
                          onSelect={() => setAutoplayMedia('wifi_only')}
                        />
                        <RadioChoiceRow
                          label="Off — Tap to play"
                          description="Pause reels until you tap them manually"
                          selected={autoplayMedia === 'off'}
                          onSelect={() => setAutoplayMedia('off')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Sound & network</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div className="flex items-start gap-2.5">
                            <VolumeX className="w-4 h-4 text-[#0a84ff] mt-0.5 shrink-0" />
                            <div>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Start reels & videos muted</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                                Keep feed and reel sound muted by default until unmuted
                              </span>
                            </div>
                          </div>
                          <FlatToggle
                            enabled={Boolean(globalMuted)}
                            onChange={() => setGlobalMuted(!globalMuted)}
                            label="Start reels muted"
                          />
                        </div>

                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Data saver mode</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Reduce background preloading to conserve mobile data and bandwidth
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(dataSaverMode)}
                            onChange={() => setDataSaverMode(!dataSaverMode)}
                            label="Data saver mode"
                          />
                        </div>

                        <div className="py-3.5 px-1 flex items-center justify-between gap-4">
                          <div>
                            <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">High quality uploads</span>
                            <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                              Upload photos and reels at highest available resolution
                            </span>
                          </div>
                          <FlatToggle
                            enabled={Boolean(highQualityUploads)}
                            onChange={() => setHighQualityUploads(!highQualityUploads)}
                            label="High quality uploads"
                          />
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 20. DISPLAY THEME & ACCESSIBILITY */}
              {effectiveScreen === 'display_theme' && (
                <div>
                  <SubPageHeader
                    title="Theme & accessibility"
                    subtitle="Switch Light or Dark mode, adjust text scale and reduce animations"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-7">
                    <section>
                      <FlatSectionTitle>Color theme</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => {
                            setThemePreference('system');
                            updateSettingValue('appTheme', 'system');
                          }}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3">
                            <Monitor className="w-4 h-4 text-[#0a84ff]" />
                            <span>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">System (Auto)</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                                Automatically match your browser and device theme
                              </span>
                            </span>
                          </span>
                          {themePreference === 'system' ? (
                            <span className="w-5 h-5 rounded-full bg-[#0a84ff] text-white flex items-center justify-center">
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border border-slate-300 dark:border-white/25" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setThemePreference('light');
                            updateSettingValue('appTheme', 'light');
                          }}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3">
                            <Sun className="w-4 h-4 text-[#0a84ff]" />
                            <span>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Light theme</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">Clean bright daylight appearance</span>
                            </span>
                          </span>
                          {themePreference === 'light' ? (
                            <span className="w-5 h-5 rounded-full bg-[#0a84ff] text-white flex items-center justify-center">
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border border-slate-300 dark:border-white/25" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setThemePreference('dark');
                            updateSettingValue('appTheme', 'dark');
                          }}
                          className="w-full py-3.5 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3">
                            <Moon className="w-4 h-4 text-[#0a84ff]" />
                            <span>
                              <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Dark theme</span>
                              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">Deep OLED contrast for low-light viewing</span>
                            </span>
                          </span>
                          {themePreference === 'dark' ? (
                            <span className="w-5 h-5 rounded-full bg-[#0a84ff] text-white flex items-center justify-center">
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border border-slate-300 dark:border-white/25" />
                          )}
                        </button>
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Text size across app</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Compact"
                          description="Fit more messages, posts and rows on screen"
                          selected={fontScale === 'compact'}
                          onSelect={() => setFontScale('compact')}
                        />
                        <RadioChoiceRow
                          label="Standard (Recommended)"
                          description="Balanced Ennvo reading scale"
                          selected={fontScale === 'standard'}
                          onSelect={() => setFontScale('standard')}
                        />
                        <RadioChoiceRow
                          label="Comfortable"
                          description="Larger text scale for effortless readability"
                          selected={fontScale === 'comfortable'}
                          onSelect={() => setFontScale('comfortable')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Motion & performance</FlatSectionTitle>
                      <div className="py-3.5 px-1 flex items-center justify-between gap-4 border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <div>
                          <span className="flex items-center gap-2 text-[14.5px] font-normal text-slate-900 dark:text-white">
                            <Type className="w-4 h-4 text-[#0a84ff]" />
                            <span>Reduce motion & transitions</span>
                          </span>
                          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">
                            Minimize spring transitions and UI animations for zero-lag response
                          </span>
                        </div>
                        <FlatToggle
                          enabled={Boolean(reducedMotion)}
                          onChange={() => setReducedMotion(!reducedMotion)}
                          label="Reduce motion"
                        />
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 21. UI CUSTOMIZATION */}
              {effectiveScreen === 'ui_customize' && (
                <div>
                  <SubPageHeader
                    title="Navigation & layout"
                    subtitle="Customize mobile bar style, profile header and reels presentation"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-7">
                    <section>
                      <FlatSectionTitle>Navigation bar style</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Glass Navigation"
                          description="Translucent floating glass capsule with smooth drag gesture"
                          selected={navStyle === 'glass'}
                          onSelect={() => setNavStyle('glass')}
                        />
                        <RadioChoiceRow
                          label="Classic Navigation"
                          description="Standard pinned clean bottom navigation bar"
                          selected={navStyle === 'classic'}
                          onSelect={() => setNavStyle('classic')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Profile layout</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Standard Modern"
                          description="Full header banner, avatar ring and media tabs"
                          selected={profileStyle === 'design1'}
                          onSelect={() => setProfileStyle('design1')}
                        />
                        <RadioChoiceRow
                          label="Compact Minimal"
                          description="Centered avatar focus with compact stats strip"
                          selected={profileStyle === 'design2'}
                          onSelect={() => setProfileStyle('design2')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Appearance theme</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Light Mode"
                          description="Clean bright interface with crisp contrast"
                          selected={themePreference === 'light'}
                          onSelect={() => {
                            setThemePreference('light');
                            setAppTheme('light');
                          }}
                        />
                        <RadioChoiceRow
                          label="Dark Mode"
                          description="Smooth dark surface optimized for low-light viewing"
                          selected={themePreference === 'dark'}
                          onSelect={() => {
                            setThemePreference('dark');
                            setAppTheme('dark');
                          }}
                        />
                        <RadioChoiceRow
                          label="System Default"
                          description="Automatically match your device appearance"
                          selected={themePreference === 'system'}
                          onSelect={() => setThemePreference('system')}
                        />
                      </div>
                    </section>

                    <section>
                      <FlatSectionTitle>Reels feed layout</FlatSectionTitle>
                      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                        <RadioChoiceRow
                          label="Immersive Player (Classic Ennvo)"
                          description="Balanced edge-to-edge player with clean side controls"
                          selected={reelsStyle === 'design1'}
                          onSelect={() => setReelsStyle('design1')}
                        />
                        <RadioChoiceRow
                          label="Clean Minimal"
                          description="Minimal overlays focused on video content"
                          selected={reelsStyle === 'design2'}
                          onSelect={() => setReelsStyle('design2')}
                        />
                        <RadioChoiceRow
                          label="TikTok Style"
                          description="Right-side avatar ring with follow +, tight vertical actions, multi-color icons & clean bottom-left caption"
                          selected={reelsStyle === 'tiktok'}
                          onSelect={() => setReelsStyle('tiktok')}
                        />
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 22. STORAGE & CACHE ANALYZER */}
              {effectiveScreen === 'free_up_space' && (
                <div>
                  <SubPageHeader
                    title="Storage & cache"
                    subtitle="Real-time local storage breakdown — clear cached data without losing your account"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 space-y-6">
                    <div className="pb-5 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Total cached browser data</p>
                        <p className="text-[24px] font-medium text-slate-900 dark:text-white tabular-nums mt-0.5">
                          {storageSummary.formattedTotal}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={clearAllCache}
                        disabled={clearingCategory === 'all' || storageSummary.totalBytes === 0}
                        className="px-4 py-2 rounded-xl bg-[#0a84ff] hover:bg-[#0077e6] text-white text-[13px] font-medium disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                      >
                        {clearingCategory === 'all' ? 'Clearing...' : 'Clear All Cache'}
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                      {storageSummary.categories.map((cat) => (
                        <div key={cat.id} className="py-4 px-1 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-[14.5px] font-normal text-slate-900 dark:text-white">{cat.label}</p>
                            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {cat.formattedSize}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => clearStorageKeys(cat.keys, cat.label, cat.id)}
                            disabled={cat.bytes === 0 || clearingCategory === cat.id}
                            className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            {clearingCategory === cat.id ? 'Clearing...' : 'Clear'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 23. HELP CENTER & POLICIES */}
              {effectiveScreen === 'help_center' && (
                <div>
                  <SubPageHeader
                    title="Help center & policies"
                    subtitle="24/7 customer care contact, legal terms and community safety"
                    onBack={handleBack}
                    backLabel="Back"
                  />

                  <div className="py-5 divide-y divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]">
                    <div className="py-4 px-1 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[14.5px] font-normal text-slate-900 dark:text-white">Support Email</p>
                        <p className="text-[12.5px] text-slate-500 dark:text-slate-400">ennvoapp@gmail.com</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText('ennvoapp@gmail.com');
                          showToast('ok', 'Support email copied to clipboard.');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[12.5px] font-medium text-[#0a84ff] hover:bg-sky-50 dark:hover:bg-white/[0.05] cursor-pointer"
                      >
                        Copy Email
                      </button>
                    </div>

                    <div className="py-4 px-1 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[14.5px] font-normal text-slate-900 dark:text-white">24/7 Care Hotline</p>
                        <p className="text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums">+880 1700-000000</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText('+8801700000000');
                          showToast('ok', 'Support hotline copied to clipboard.');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[12.5px] font-medium text-[#0a84ff] hover:bg-sky-50 dark:hover:bg-white/[0.05] cursor-pointer"
                      >
                        Copy Number
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPrivacyModal(true)}
                      className="w-full py-4 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <div>
                        <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Terms & Privacy Policy</span>
                        <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">Review how Ennvo protects your account and data</span>
                      </div>
                      <FileText className="w-4 h-4 text-slate-400" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setCurrentScreen('verification')}
                      className="w-full py-4 px-1 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <div>
                        <span className="block text-[14.5px] font-normal text-slate-900 dark:text-white">Blue Badge Verification Status</span>
                        <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">Check or submit creator verification requests</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                  </div>
                </div>
              )}
            </main>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* MODALS                                                    */}
      {/* ========================================================= */}

      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#14171f] rounded-t-3xl sm:rounded-2xl p-5 space-y-4 border border-slate-200/80 dark:border-white/10">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-white/[0.08]">
              <h3 className="text-[15px] font-medium text-slate-900 dark:text-white">Share profile</h3>
              <button onClick={() => setShowShareModal(false)} className="text-slate-400 hover:text-slate-600 text-[13px] cursor-pointer">
                Close
              </button>
            </div>
            <div className="flex flex-col items-center py-2 space-y-1.5">
              <img
                src={currentUser?.avatar || 'https://picsum.photos/seed/myprofile/120/120'}
                alt="Avatar"
                className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-white/15"
              />
              <p className="text-[14px] font-medium text-slate-900 dark:text-white">{currentUser?.name || 'Ennvo User'}</p>
              <p className="text-[12px] text-slate-500 dark:text-slate-400">@{currentUser?.username || 'user'}</p>
            </div>
            <div className="space-y-2">
              <button
                onClick={() => {
                  const url = `${window.location.origin}/@${currentUser?.username || 'user'}`;
                  navigator.clipboard.writeText(url);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#0a84ff] text-white text-[13.5px] font-medium rounded-xl cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedLink ? 'Link copied' : 'Copy link'}</span>
              </button>
              <button
                onClick={() => {
                  const url = `${window.location.origin}/user/${encodeURIComponent(currentUser?.username || currentUser?.uid || 'user')}`;
                  shareContent({
                    title: `${currentUser?.name} on Ennvo`,
                    text: `Connect with ${currentUser?.name || 'me'} on Ennvo`,
                    url,
                  }).then((mode) => {
                    if (mode === 'copied') {
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }
                  });
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-200 text-[13.5px] font-medium rounded-xl cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Share via apps</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showBusinessModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#14171f] rounded-2xl p-6 space-y-4 border border-slate-200/80 dark:border-white/10">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-white/[0.08]">
              <h3 className="text-[16px] font-medium text-slate-900 dark:text-white">Business Account</h3>
              <button onClick={() => setShowBusinessModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
            </div>
            {businessUpgradeSuccess ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 rounded-xl text-emerald-700 dark:text-emerald-300 text-center font-medium text-[13.5px]">
                Account switched to Business mode.
              </div>
            ) : (
              <form onSubmit={handleUpgradeToBusiness} className="space-y-4">
                <p className="text-[13px] text-slate-500 dark:text-slate-400">
                  Switch to a Business Account to unlock creator analytics and business contact tools.
                </p>
                <div>
                  <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1">Business Category</label>
                  <select
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    className="w-full border border-slate-200 dark:border-white/15 rounded-xl p-2.5 text-[13.5px] bg-transparent text-slate-900 dark:text-white focus:outline-none"
                  >
                    <option value="Creator & Media" className="dark:bg-[#14171f]">Creator & Media</option>
                    <option value="Fashion & Apparel" className="dark:bg-[#14171f]">Fashion & Apparel</option>
                    <option value="Food & Beverage" className="dark:bg-[#14171f]">Food & Beverage</option>
                    <option value="Software & Tech" className="dark:bg-[#14171f]">Software & Tech</option>
                    <option value="Education" className="dark:bg-[#14171f]">Education</option>
                    <option value="E-commerce" className="dark:bg-[#14171f]">E-commerce</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1">Business Contact Email</label>
                  <input
                    type="email"
                    required
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="business@example.com"
                    className="w-full border border-slate-200 dark:border-white/15 rounded-xl p-2.5 text-[13.5px] bg-transparent text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isUpgradingBusiness}
                  className="w-full py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white text-[13.5px] font-medium rounded-xl cursor-pointer"
                >
                  {isUpgradingBusiness ? 'Upgrading...' : 'Switch to Business Account'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {showLegacyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#14171f] rounded-2xl p-6 space-y-4 border border-slate-200/80 dark:border-white/10">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-white/[0.08]">
              <h3 className="text-[16px] font-medium text-slate-900 dark:text-white">Account legacy</h3>
              <button onClick={() => setShowLegacyModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
            </div>
            {legacySuccess ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 rounded-xl text-emerald-700 dark:text-emerald-300 text-center font-medium text-[13.5px]">
                Legacy contact saved.
              </div>
            ) : (
              <form onSubmit={handleSaveLegacy} className="space-y-4">
                <p className="text-[13px] text-slate-500 dark:text-slate-400">
                  Choose a trusted contact to manage your memorialized account.
                </p>
                <div>
                  <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-1">Username or Email</label>
                  <input
                    type="text"
                    required
                    value={legacyContact}
                    onChange={(e) => setLegacyContact(e.target.value)}
                    placeholder="@trusted_friend or friend@gmail.com"
                    className="w-full border border-slate-200 dark:border-white/15 rounded-xl p-2.5 text-[13.5px] bg-transparent text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#0a84ff] hover:bg-[#0077e6] text-white text-[13.5px] font-medium rounded-xl cursor-pointer"
                >
                  Save Legacy Contact
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <AccountVerificationModal isOpen={showVerificationModal} onClose={() => setShowVerificationModal(false)} />
      <SecurityCheckupModal isOpen={showSecurityCheckupModal} onClose={() => setShowSecurityCheckupModal(false)} />
      <DeactivateDeleteModal isOpen={showDeactivateModal} onClose={() => setShowDeactivateModal(false)} />
      <BlockedUsersModal isOpen={showBlockedModal} onClose={() => setShowBlockedModal(false)} />
      <PrivacyPolicyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />

      {showLogoutModal && (
        <div
          className="fixed inset-0 z-[600] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowLogoutModal(false)}
        >
          <div
            className="bg-white dark:bg-[#14171f] rounded-2xl w-full max-w-sm p-6 space-y-4 border border-slate-200 dark:border-white/10 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <UserX className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-medium text-slate-900 dark:text-white">Log out of Ennvo?</h3>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
                You can always log back in anytime. Your account preferences stay saved.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="py-2.5 px-4 rounded-xl text-[13px] font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="py-2.5 px-4 rounded-xl text-[13px] font-medium bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}

      <CommunityGuidelinesModal
        open={showGuidelinesModal}
        onClose={() => setShowGuidelinesModal(false)}
      />
    </div>
  );
}
