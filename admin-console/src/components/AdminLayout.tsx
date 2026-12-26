import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  Users,
  Video,
  Flag,
  ShieldAlert,
  Scale,
  Smartphone,
  Bell,
  Sliders,
  ShieldCheck,
  HardDrive,
  TrendingUp,
  UserCog,
  Activity,
  FileText,
  Moon,
  Sun,
  Menu,
  X,
  ArrowLeft,
  Clock,
  Lock,
  Search,
  Music2,
  AlertTriangle,
  Copy,
  Check,
  KeyRound,
  Cpu,
  ChevronRight,
  Command,
  Radio,
  CreditCard,
  Globe,
  Settings,
  Loader2,
  History,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../../../src/firebase';
import { ADMIN_STAFF_EMAILS } from '../../../src/utils/adminTelemetry';
import { hasRolePermission, type AdminPermission, type EnnvoAdminRole } from '../../../src/utils/adminRbac';
import { Language, i18n } from '../i18n';
import type { AdminSession } from '../types';
import { useAdminFeedback } from './AdminFeedback';
import {
  runGlobalAdminSearch,
  subscribeLiveQueueCounts,
  type GlobalSearchResult,
} from '../services/adminService';

export type AdminPageTab =
  | 'dashboard'
  | 'liveActivity'
  | 'analytics'
  | 'algorithm'
  | 'users'
  | 'content'
  | 'labs'
  | 'reports'
  | 'monetization'
  | 'cms'
  | 'blocks'
  | 'legal'
  | 'appVersions'
  | 'push'
  | 'flags'
  | 'settings'
  | 'support'
  | 'media'
  | 'staff'
  | 'health'
  | 'auditLogs';

interface AdminLayoutProps {
  currentTab: AdminPageTab;
  onTabChange: (tab: AdminPageTab) => void;
  lang: Language;
  onLangChange: (lang: Language) => void;
  isDark: boolean;
  onThemeToggle: () => void;
  onExitAdmin: () => void;
  onLockConsole?: () => void;
  adminSession?: AdminSession | null;
  children: React.ReactNode;
}

const RECENT_SEARCH_KEY = 'ennvo_admin_recent_searches';

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  currentTab,
  onTabChange,
  lang,
  onLangChange,
  isDark,
  onThemeToggle,
  onExitAdmin,
  onLockConsole,
  adminSession,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [idleMinutesLeft, setIdleMinutesLeft] = useState(30);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [searchingRecords, setSearchingRecords] = useState(false);
  const [recordResults, setRecordResults] = useState<GlobalSearchResult[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCH_KEY);
      return raw ? JSON.parse(raw).slice(0, 5) : [];
    } catch {
      return [];
    }
  });
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(auth.currentUser?.email || null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [queueCounts, setQueueCounts] = useState({ openReports: 0, pendingVerifications: 0, pendingTickets: 0 });
  const searchDebounceRef = useRef<number | null>(null);
  const { notify } = useAdminFeedback();
  const t = i18n[lang];

  const activeRole = (adminSession?.role || 'superadmin') as EnnvoAdminRole;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseEmail(u?.email || null);
    });
    const unsubQueues = subscribeLiveQueueCounts((counts) => setQueueCounts(counts));
    return () => {
      unsub();
      unsubQueues();
    };
  }, []);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
        setCommandQuery('');
        setRecordResults([]);
      } else if (e.key === 'Escape' && commandOpen) {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen]);

  // Debounced live Firestore Global Search across users, posts, reports, tickets, blogs, staff
  useEffect(() => {
    if (!commandOpen) return;
    if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    const q = commandQuery.trim();
    if (q.length < 2) {
      setRecordResults([]);
      setSearchingRecords(false);
      return;
    }
    setSearchingRecords(true);
    searchDebounceRef.current = window.setTimeout(() => {
      runGlobalAdminSearch(q)
        .then((res) => {
          setRecordResults(res);
          setSearchingRecords(false);
        })
        .catch(() => {
          setRecordResults([]);
          setSearchingRecords(false);
        });
    }, 260);
    return () => {
      if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    };
  }, [commandQuery, commandOpen]);

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const next = [clean, ...recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    setRecentSearches(next);
    try {
      localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
    } catch {}
  };

  const isFirebaseStaffAuthed = Boolean(
    firebaseEmail && ADMIN_STAFF_EMAILS.has(firebaseEmail.toLowerCase().trim())
  );

  const handleConnectStaffGoogle = async () => {
    setConnectingGoogle(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = cred.user?.email || '';
      setFirebaseEmail(email || null);
      if (ADMIN_STAFF_EMAILS.has(email.toLowerCase().trim())) {
        notify(`Connected Firebase staff account (${email})`, 'success');
      } else {
        notify(`Signed in as ${email}. Add this email to staff rules if permissions fail.`, 'info');
      }
    } catch (err: any) {
      notify(err?.message || 'Google sign-in cancelled', 'error');
    } finally {
      setConnectingGoogle(false);
    }
  };

  const firestoreRulesSnippet = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAuthenticated() { return request.auth != null; }
    function isOwner(userId) { return isAuthenticated() && request.auth.uid == userId; }
    function isBootstrapOwner() {
      return isAuthenticated() &&
        request.auth.token.email_verified == true &&
        request.auth.token.email in ['darkerfanx@gmail.com', 'erfanalltime@gmail.com'];
    }
    function hasUserDoc() { return isAuthenticated() && exists(/databases/$(database)/documents/users/$(request.auth.uid)); }
    function userDoc() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data; }
    function hasActiveStaffDoc() {
      return isAuthenticated() &&
        exists(/databases/$(database)/documents/adminStaff/$(request.auth.uid)) &&
        get(/databases/$(database)/documents/adminStaff/$(request.auth.uid)).data.status != 'suspended' &&
        get(/databases/$(database)/documents/adminStaff/$(request.auth.uid)).data.status != 'disabled';
    }
    function hasAdminClaim() {
      return isBootstrapOwner() || (isAuthenticated() && (
        request.auth.token.role in ['superadmin', 'platform_admin', 'admin', 'user_manager', 'moderator', 'finance_manager', 'website_manager', 'notification_manager', 'support', 'analyst'] ||
        request.auth.token.isAdmin == true || request.auth.token.admin == true ||
        (hasUserDoc() && (userDoc().isAdmin == true || userDoc().role in ['superadmin', 'platform_admin', 'admin', 'user_manager', 'moderator', 'finance_manager', 'website_manager', 'notification_manager', 'support', 'analyst'])) ||
        hasActiveStaffDoc()
      ));
    }
    function isSuperAdmin() {
      return isBootstrapOwner() || (isAuthenticated() && (
        request.auth.token.role == 'superadmin' ||
        (hasUserDoc() && userDoc().role == 'superadmin') ||
        (hasActiveStaffDoc() && get(/databases/$(database)/documents/adminStaff/$(request.auth.uid)).data.role == 'superadmin')
      ));
    }
    function isModeratorOrAdmin() {
      return isBootstrapOwner() || (isAuthenticated() && (
        request.auth.token.role in ['superadmin', 'admin', 'moderator'] ||
        request.auth.token.isAdmin == true || request.auth.token.admin == true ||
        (hasUserDoc() && (userDoc().isAdmin == true || userDoc().role in ['superadmin', 'admin', 'moderator'])) ||
        (hasActiveStaffDoc() && get(/databases/$(database)/documents/adminStaff/$(request.auth.uid)).data.role in ['superadmin', 'admin', 'moderator'])
      ));
    }
    match /users/{userId} {
      allow read: if true;
      allow create: if (isOwner(userId) && !request.resource.data.keys().hasAny(['status', 'bannedUntil', 'banReason', 'isAdmin', 'role', 'roles'])) || hasAdminClaim();
      allow update: if (isOwner(userId) && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['status', 'bannedUntil', 'banReason', 'isAdmin', 'role', 'roles'])) || (isAuthenticated() && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['followersCount', 'followingCount', 'postsCount'])) || hasAdminClaim();
      allow delete: if hasAdminClaim();
      match /{subcollection}/{docId} { allow read, write: if isOwner(userId) || hasAdminClaim(); }
    }
    match /posts/{postId} {
      allow read: if true;
      allow create: if (isAuthenticated() && (request.auth.uid == request.resource.data.authorId || request.auth.uid == request.resource.data.userId || request.auth.uid == request.resource.data.authorUID)) || isModeratorOrAdmin();
      allow update: if (isAuthenticated() && (resource.data.authorId == request.auth.uid || resource.data.userId == request.auth.uid || resource.data.authorUID == request.auth.uid || request.resource.data.diff(resource.data).affectedKeys().hasOnly(['likesCount', 'commentsCount', 'repostsCount', 'viewsCount', 'favoritesCount']))) || isModeratorOrAdmin();
      allow delete: if (isAuthenticated() && (resource.data.authorId == request.auth.uid || resource.data.userId == request.auth.uid || resource.data.authorUID == request.auth.uid)) || isModeratorOrAdmin();
      match /{sub}/{docId=**} { allow read: if true; allow write: if isAuthenticated() || isModeratorOrAdmin(); }
    }
    match /reports/{reportId} { allow create: if (isAuthenticated() && request.auth.uid == request.resource.data.reporterId) || hasAdminClaim(); allow read, update: if hasAdminClaim(); allow delete: if isModeratorOrAdmin(); }
    match /supportTickets/{ticketId} { allow read: if (isAuthenticated() && resource.data.userId == request.auth.uid) || hasAdminClaim(); allow create: if isAuthenticated() || hasAdminClaim(); allow update, delete: if hasAdminClaim(); }
    match /verification_requests/{reqId} { allow read: if (isAuthenticated() && resource.data.userId == request.auth.uid) || hasAdminClaim(); allow create: if (isAuthenticated() && request.resource.data.userId == request.auth.uid) || hasAdminClaim(); allow update, delete: if hasAdminClaim(); }
    match /appConfig/{configDoc} { allow read: if true; allow write: if hasAdminClaim(); match /{sub}/{docId} { allow read: if true; allow write: if hasAdminClaim(); } }
    match /stats/{statDoc} { allow read: if true; allow write: if hasAdminClaim(); match /daily/{dateDoc} { allow read: if true; allow write: if hasAdminClaim(); } }
    match /cmsPages/{pageId} { allow read: if resource.data.status == 'published' || hasAdminClaim(); allow write: if hasAdminClaim(); }
    match /blogPosts/{postId} { allow read: if resource.data.status == 'published' || hasAdminClaim(); allow write: if hasAdminClaim(); }
    match /subscriptionPlans/{planId} { allow read: if true; allow write: if hasAdminClaim(); }
    match /subscriptionRecords/{subId} { allow read: if (isAuthenticated() && resource.data.userId == request.auth.uid) || hasAdminClaim(); allow write: if hasAdminClaim(); }
    match /paymentReviews/{paymentId} { allow read: if (isAuthenticated() && resource.data.userId == request.auth.uid) || hasAdminClaim(); allow create: if (isAuthenticated() && request.auth.uid == request.resource.data.userId) || hasAdminClaim(); allow update, delete: if hasAdminClaim(); }
    match /configSnapshots/{snapshotId} { allow read: if hasAdminClaim(); allow write: if isSuperAdmin(); }
    match /adminStaff/{staffId} { allow read: if hasAdminClaim(); allow write: if isSuperAdmin(); }
    match /adminLogs/{logId} { allow read, create: if hasAdminClaim(); allow update, delete: if false; }
    match /{collection}/{docId=**} { allow read, write: if collection != 'adminLogs' && isSuperAdmin(); }
  }
}`;

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesSnippet);
      setCopiedRules(true);
      notify('Firestore rules copied! Paste in Firebase Console -> Firestore -> Rules.', 'success');
      setTimeout(() => setCopiedRules(false), 2500);
    } catch {
      notify('Select and copy rules manually from the box.', 'info');
    }
  };

  useEffect(() => {
    let lastActive = Date.now();
    const resetTimer = () => {
      lastActive = Date.now();
    };
    window.addEventListener('mousemove', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    window.addEventListener('touchstart', resetTimer, { passive: true });

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActive) / 60000);
      const remaining = Math.max(0, 30 - elapsed);
      setIdleMinutesLeft(remaining);
      if (remaining <= 0) {
        notify('Admin session locked after 30 minutes of inactivity.', 'info');
        onLockConsole?.();
      }
    }, 30000);

    return () => {
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
      clearInterval(interval);
    };
  }, [onLockConsole, notify]);

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: AdminPageTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      count?: number;
      keywords?: string;
      requiredPerm?: AdminPermission;
    }>;
  }> = useMemo(() => {
    const raw: Array<{
      groupLabel: string;
      items: Array<{
        id: AdminPageTab;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
        count?: number;
        keywords?: string;
        requiredPerm?: AdminPermission;
      }>;
    }> = [
      {
        groupLabel: lang === 'bn' ? 'রিয়েল-টাইম ও ইনসাইটস' : 'Insights',
        items: [
          { id: 'dashboard', label: t.dashboard, icon: LayoutDashboard, keywords: 'overview home live traffic' },
          { id: 'liveActivity', label: t.liveActivity, icon: Radio, keywords: 'stream live events velocity real time', requiredPerm: 'analytics.read' },
          { id: 'analytics', label: t.analytics, icon: TrendingUp, keywords: 'telemetry export csv opens clicks', requiredPerm: 'analytics.read' },
          { id: 'algorithm', label: t.algorithm, icon: Cpu, keywords: 'ranking feed reels boost ocr search', requiredPerm: 'algorithm.manage' },
        ],
      },
      {
        groupLabel: lang === 'bn' ? 'কমিউনিটি ও মডারেশন' : 'Trust & Safety',
        items: [
          { id: 'users', label: t.users, icon: Users, keywords: 'accounts ban verify inspect', requiredPerm: 'users.read' },
          { id: 'content', label: t.content, icon: Video, keywords: 'posts reels stories comments moderate', requiredPerm: 'posts.read' },
          { id: 'labs', label: t.labs, icon: Music2, keywords: 'photo lab song lab home pick audio', requiredPerm: 'posts.read' },
          { id: 'reports', label: t.reports, icon: Flag, count: queueCounts.openReports, keywords: 'flags abuse queue', requiredPerm: 'reports.read' },
          {
            id: 'support',
            label: t.support,
            icon: ShieldCheck,
            count: queueCounts.pendingVerifications + queueCounts.pendingTickets,
            keywords: 'verification badge tickets faq',
            requiredPerm: 'users.read',
          },
        ],
      },
      {
        groupLabel: lang === 'bn' ? 'বিজনেস ও ওয়েবসাইট' : 'Business & Web',
        items: [
          { id: 'monetization', label: t.monetization, icon: CreditCard, keywords: 'store premium plans payments revenue', requiredPerm: 'subscriptions.read' },
          { id: 'cms', label: t.cms, icon: Globe, keywords: 'website blog landing about seo pages', requiredPerm: 'website.read' },
        ],
      },
      {
        groupLabel: lang === 'bn' ? 'প্ল্যাটফর্ম কন্ট্রোল' : 'Controls',
        items: [
          { id: 'push', label: t.push, icon: Bell, keywords: 'notice modal popup broadcast', requiredPerm: 'notifications.create' },
          { id: 'flags', label: t.flags, icon: Sliders, keywords: 'pause stop pages switches', requiredPerm: 'settings.read' },
          { id: 'settings', label: t.settings, icon: Settings, keywords: 'maintenance backup snapshot limits config', requiredPerm: 'settings.read' },
          { id: 'appVersions', label: t.appVersions, icon: Smartphone, keywords: 'ota android apk version', requiredPerm: 'settings.read' },
          { id: 'blocks', label: t.blocks, icon: ShieldAlert, keywords: 'spam banned words ip reserved', requiredPerm: 'reports.read' },
        ],
      },
      {
        groupLabel: lang === 'bn' ? 'সিস্টেম ও সিকিউরিটি' : 'Operations',
        items: [
          { id: 'media', label: t.media, icon: HardDrive, keywords: 'storage r2 uploads disk', requiredPerm: 'settings.read' },
          { id: 'legal', label: t.legal, icon: Scale, keywords: 'calls messages audit', requiredPerm: 'reports.read' },
          { id: 'staff', label: t.staff, icon: UserCog, keywords: 'team roles permissions rbac matrix', requiredPerm: 'admins.manage' },
          { id: 'health', label: t.health, icon: Activity, keywords: 'status api latency', requiredPerm: 'analytics.read' },
          { id: 'auditLogs', label: t.auditLogs, icon: FileText, keywords: 'history logs immutable', requiredPerm: 'audit.read' },
        ],
      },
    ];

    return raw
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.requiredPerm || activeRole === 'superadmin' || hasRolePermission(activeRole, item.requiredPerm)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [lang, t, queueCounts, activeRole]);

  const allItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const currentGroup = navGroups.find((g) => g.items.some((i) => i.id === currentTab));
  const currentItem = allItems.find((i) => i.id === currentTab);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    const pages = allItems.filter(
      (i) => !q || i.label.toLowerCase().includes(q) || (i.keywords || '').includes(q)
    );
    const quickActions = [
      {
        id: 'act-rules',
        label: lang === 'bn' ? 'Firestore রুলস দেখুন ও কপি করুন' : 'View & Copy Firestore Rules',
        action: () => {
          setCommandOpen(false);
          setShowRulesModal(true);
        },
        keywords: 'rules permission firebase',
      },
      {
        id: 'act-theme',
        label: isDark
          ? lang === 'bn'
            ? 'লাইট মোড চালু করুন'
            : 'Switch to Light Mode'
          : lang === 'bn'
          ? 'ডার্ক মোড চালু করুন'
          : 'Switch to Dark Mode',
        action: () => {
          onThemeToggle();
          setCommandOpen(false);
        },
        keywords: 'theme dark light',
      },
      {
        id: 'act-lang',
        label: lang === 'bn' ? 'Switch language to English' : 'ভাষা বাংলায় পরিবর্তন করুন',
        action: () => {
          onLangChange(lang === 'bn' ? 'en' : 'bn');
          setCommandOpen(false);
        },
        keywords: 'language bangla english',
      },
    ].filter((a) => !q || a.label.toLowerCase().includes(q) || a.keywords.includes(q));

    return { pages, quickActions };
  }, [allItems, commandQuery, isDark, lang, onLangChange, onThemeToggle]);

  return (
    <div className="admin-console-root min-h-screen flex bg-[#f5f7fa] dark:bg-[#080a0f] text-slate-900 dark:text-slate-100 font-sans antialiased">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
        />
      )}

      {/* Spacious, Clean Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 h-screen w-[280px] shrink-0 bg-white dark:bg-[#0f1218] border-r border-slate-200/80 dark:border-white/[0.08] z-50 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          <div className="h-16 px-5 border-b border-slate-200/70 dark:border-white/[0.07] flex items-center justify-between">
            <button
              type="button"
              onClick={() => onTabChange('dashboard')}
              className="flex items-center gap-3 cursor-pointer min-w-0"
            >
              <img
                src="/icon-192.png?v=8"
                alt="Ennvo"
                className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-white/10 shrink-0"
              />
              <span className="font-bold text-[17px] tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                Ennvo Admin
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 pt-4 pb-2">
            <button
              type="button"
              onClick={() => {
                setCommandOpen(true);
                setCommandQuery('');
                setRecordResults([]);
              }}
              className="w-full h-11 flex items-center justify-between gap-2 px-3.5 text-sm text-slate-500 dark:text-slate-400 bg-slate-100/90 dark:bg-white/[0.05] hover:bg-slate-200/70 dark:hover:bg-white/[0.09] border border-slate-200/70 dark:border-white/[0.08] rounded-xl transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Search className="w-4 h-4 shrink-0" />
                <span className="truncate">{lang === 'bn' ? 'সবকিছু খুঁজুন...' : 'Search everything...'}</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-0.5 text-xs font-medium text-slate-400 tabular-nums shrink-0">
                <Command className="w-3 h-3" />K
              </span>
            </button>
          </div>

          <nav className="flex-1 px-3 py-3 space-y-6 overflow-y-auto no-scrollbar">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-3.5 pb-1.5 text-xs font-semibold text-slate-400 dark:text-slate-500">
                  {group.groupLabel}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onTabChange(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[42px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-[14.5px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-sky-600/12 dark:bg-sky-500/18 text-sky-700 dark:text-sky-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-white font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'}`} />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span className="text-xs font-bold tabular-nums text-rose-600 dark:text-rose-400 shrink-0">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Clean Footer Account Area */}
          <div className="p-4 border-t border-slate-200/70 dark:border-white/[0.07] space-y-3">
            <div className="flex items-center gap-3 px-1">
              <div className="w-10 h-10 rounded-full bg-sky-600/12 dark:bg-sky-500/18 text-sky-700 dark:text-sky-300 flex items-center justify-center text-sm font-bold shrink-0">
                {(adminSession?.email || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {adminSession?.email || 'Admin'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums">
                  <span className="capitalize">{String(adminSession?.role || 'superadmin').replace(/_/g, ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {idleMinutesLeft}m
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExitAdmin}
                className="h-10 px-3 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>App</span>
              </button>
              {onLockConsole && (
                <button
                  type="button"
                  onClick={onLockConsole}
                  className="h-10 px-3 bg-rose-50 dark:bg-rose-500/12 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>Lock</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Spacious Top Header */}
        <header className="h-16 bg-white/95 dark:bg-[#0f1218]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] sticky top-0 z-30 px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[15.5px] min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                {currentGroup?.groupLabel || 'Admin'}
              </span>
              <ChevronRight className="hidden sm:inline w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white truncate whitespace-nowrap">
                {currentItem?.label || t.dashboard}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCommandOpen(true);
                setCommandQuery('');
                setRecordResults([]);
              }}
              className="hidden md:inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/80 dark:hover:bg-white/10 text-sm text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ইউজার/পোস্ট খুঁজুন' : 'Global Search'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="hidden xl:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              <span>Rules</span>
            </button>

            <div className="flex items-center bg-slate-100 dark:bg-white/[0.06] p-1 rounded-xl text-xs font-semibold h-10">
              <button
                type="button"
                onClick={() => onLangChange('bn')}
                className={`px-3 h-8 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  lang === 'bn'
                    ? 'bg-white dark:bg-[#1a202c] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`px-3 h-8 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-white dark:bg-[#1a202c] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={onThemeToggle}
              title="Toggle Light / Dark Mode"
              className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-600" />}
            </button>
          </div>
        </header>

        {/* Quiet Hairline Staff Connection Bar */}
        {!isFirebaseStaffAuthed && (
          <div className="bg-amber-50/90 dark:bg-amber-500/[0.08] border-b border-amber-200/70 dark:border-amber-500/20 px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate font-medium">
                {firebaseEmail
                  ? `Connected as ${firebaseEmail} (non-staff). Connect authorized staff Google for write permissions.`
                  : 'Connect your Staff Google account to enable live Firestore edit and delete actions.'}
              </span>
            </div>
            <button
              type="button"
              disabled={connectingGoogle}
              onClick={handleConnectStaffGoogle}
              className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{connectingGoogle ? 'Connecting...' : 'Connect Staff Google'}</span>
            </button>
          </div>
        )}

        <main className="p-5 sm:p-8 lg:p-10 flex-1 max-w-[1540px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Global Search & Command Palette (Pages + Actions + Live Firestore Records) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-[9995] bg-black/50 backdrop-blur-xs flex items-start justify-center pt-[10vh] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
        >
          <div className="w-full max-w-2xl bg-white dark:bg-[#12161f] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.07]">
              {searchingRecords ? (
                <Loader2 className="w-5 h-5 text-sky-600 animate-spin shrink-0" />
              ) : (
                <Search className="w-5 h-5 text-slate-400 shrink-0" />
              )}
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && commandQuery.trim().length >= 2) {
                    saveRecentSearch(commandQuery);
                  }
                }}
                placeholder={
                  lang === 'bn'
                    ? 'ইউজার, পোস্ট, রিপোর্ট, টিকেট, ব্লগ বা পেজ খুঁজুন...'
                    : 'Search users, posts, reports, tickets, blogs, staff, or pages...'
                }
                className="flex-1 bg-transparent text-base text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="text-xs font-medium text-slate-400 hover:text-slate-700 dark:hover:text-white px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
              >
                Esc
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-3 space-y-4">
              {!commandQuery.trim() && recentSearches.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'সাম্প্রতিক সার্চ' : 'Recent Searches'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2 px-3">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setCommandQuery(term)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {recordResults.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                    {lang === 'bn' ? 'লাইভ ডাটাবেস ফলাফল' : 'Live Platform Records'}
                  </div>
                  <div className="space-y-1">
                    {recordResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          saveRecentSearch(commandQuery);
                          onTabChange(r.targetTab);
                          setCommandOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {r.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {r.category.toUpperCase()} · {r.subtitle}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredCommands.pages.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
                    {lang === 'bn' ? 'পেজসমূহ' : 'Pages'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {filteredCommands.pages.map((p) => {
                      const Icon = p.icon;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onTabChange(p.id);
                            setCommandOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="truncate">{p.label}</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredCommands.quickActions.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
                    {lang === 'bn' ? 'দ্রুত অ্যাকশন' : 'Quick Actions'}
                  </div>
                  <div className="space-y-1">
                    {filteredCommands.quickActions.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={a.action}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <span>{a.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!searchingRecords &&
                recordResults.length === 0 &&
                filteredCommands.pages.length === 0 &&
                filteredCommands.quickActions.length === 0 && (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No matching records, pages, or commands.
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Firestore Rules Modal */}
      {showRulesModal && (
        <div
          className="fixed inset-0 z-[9990] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRulesModal(false);
          }}
        >
          <div className="w-full max-w-3xl bg-white dark:bg-[#12161f] border border-slate-200 dark:border-white/10 rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                  Firestore Security Rules
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Copy and publish in Firebase Console (Project: ennvo-6c01c → Firestore Database → Rules).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-sky-200 text-xs rounded-xl overflow-auto max-h-96 font-mono leading-relaxed">
              {firestoreRulesSnippet}
            </pre>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleCopyRules}
                className="h-11 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                {copiedRules ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedRules ? 'Copied' : 'Copy Rules'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="h-11 px-5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
