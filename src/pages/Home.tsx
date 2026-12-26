import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { 
  Image as ImageIcon, 
  Video, 
  Smile, 
  MoreHorizontal, 
  Heart, 
  MessageCircle, 
  Send, 
  Bookmark, 
  Plus, 
  Search, 
  X, 
  ChevronDown, 
  ChevronRight, 
  Type, 
  Play, 
  Pause,
  UserPlus, 
  Globe, 
  Share2, 
  Music, 
  Settings2, 
  MoreVertical, 
  ArrowLeft, 
  Bell, 
  Camera,
  Check,
  CheckCheck,
  UserCheck,
  Phone,
  ExternalLink,
  Mic,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { useAppStore } from '../store';
import { db } from '../firebase';
import { subscribeFeed, createPost, subscribeReels } from '../services/postService';
import { subscribeStories, uploadStory, Story } from '../services/storyService';
import { followUser, unfollowUser } from '../services/followService';
import { 
  sendMessage, 
  subscribeMessages, 
  createConversation, 
  markConversationRead, 
  compressChatImageBase64,
  createClientMessageId
} from '../services/chatService';
import { subscribePresence, setTyping, subscribeTyping } from '../services/presenceService';
import { initiateCall } from '../services/callService';
import { playMessageSentSound } from '../services/soundService';
import { formatTime } from '../utils';
import { Post, Comment, User as AppUser, Message } from '../types';
import { PostItem } from '../components/PostItem';
import { PhotoLabFeedCard } from '../components/PhotoLabFeedCard';
import { fetchCommunityPhotoLabItems } from '../services/labService';
import type { PhotoLabItem } from '../utils/photoLab';
import { getCachedAppConfig, subscribeAppConfig, type CuratedFeedConfig } from '../services/appConfigService';
import { rankFeedPosts } from '../utils/feedAlgorithm';
import { CreatePostModal } from '../components/CreatePostModal';
import { PullToRefresh } from '../components/PullToRefresh';
import { FacebookStorySkeleton, FacebookPostSkeleton } from '../components/Skeletons';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { StoryPreviewCard } from '../components/StoryPreviewCard';
import { StickerPickerModal } from '../components/StickerPickerModal';
import { useShallow } from 'zustand/react/shallow';
import { formatMediaUrl } from '../utils';
import { filterUsersFast, isStoryReplyAttachment } from '../utils/pcUiUtils';

// Warm module-level directory cache for zero-lag synchronous search filtering
let cachedSearchDirectory: AppUser[] | null = null;
let cachedSearchFetchedAt = 0;
let inflightSearchLoad: Promise<AppUser[]> | null = null;

async function ensureSearchDirectory(): Promise<AppUser[]> {
  const now = Date.now();
  if (cachedSearchDirectory && now - cachedSearchFetchedAt < 90_000) {
    return cachedSearchDirectory;
  }
  if (inflightSearchLoad) return inflightSearchLoad;

  inflightSearchLoad = (async () => {
    try {
      const { collection, getDocs, query: fsQuery, limit } = await import('firebase/firestore');
      const snap = await getDocs(fsQuery(collection(db, 'users'), limit(120)));
      const list = snap.docs.map(d => ({ uid: d.id, ...d.data() } as AppUser));
      cachedSearchDirectory = list;
      cachedSearchFetchedAt = Date.now();
      return list;
    } finally {
      inflightSearchLoad = null;
    }
  })();

  return inflightSearchLoad;
}

// --- Dedicated 2D User Search Bar with Zero-Lag Cached Filtering ---
export const FeedUserSearchBar: React.FC<{ className?: string; placeholder?: string }> = React.memo(({ 
  className = '', 
  placeholder = 'Search by User ID, name, @...' 
}) => {
  const { pushPage, setViewingUser } = useAppStore(useShallow((s: any) => ({ pushPage: s.pushPage, setViewingUser: s.setViewingUser })));
  const [queryText, setQueryText] = useState('');
  const [searchResults, setSearchResults] = useState<AppUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Directory loads lazily on search focus or typing (zero blocking on Feed mount)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsDropdownOpen(false);
      setIsSearching(false);
      return;
    }

    // Immediate synchronous hit when cache is warm (lag-free typing)
    if (cachedSearchDirectory) {
      setSearchResults(filterUsersFast(cachedSearchDirectory, trimmed, 6));
      setIsDropdownOpen(true);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    setIsDropdownOpen(true);
    ensureSearchDirectory()
      .then((users) => {
        if (cancelled) return;
        setSearchResults(filterUsersFast(users, trimmed, 6));
      })
      .catch((e) => {
        console.error('Search error:', e);
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [queryText]);

  const handleSelectUser = (user: AppUser) => {
    setViewingUser({ uid: user.uid, name: user.name, avatar: user.avatar });
    pushPage('profile');
    setIsDropdownOpen(false);
    setQueryText('');
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3.5 pointer-events-none" strokeWidth={1.9} />
        <input 
          type="text" 
          placeholder={placeholder}
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          onFocus={() => {
            ensureSearchDirectory().catch(() => {});
            if (queryText.trim()) setIsDropdownOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (searchResults.length > 0) {
                handleSelectUser(searchResults[0]);
              } else if (queryText.trim()) {
                pushPage('search');
              }
            } else if (e.key === 'Escape') {
              setIsDropdownOpen(false);
            }
          }}
          className="w-full bg-white/90 dark:bg-white/[0.06] border border-neutral-200/90 dark:border-white/15 rounded-xl pl-9.5 pr-8 py-2 text-[13px] font-normal text-neutral-900 dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:bg-white dark:focus:bg-neutral-950 focus:border-[#0a84ff] transition-colors select-text shadow-none"
        />
        {queryText && (
          <button 
            type="button"
            onClick={() => { setQueryText(''); setIsDropdownOpen(false); }}
            className="absolute right-2.5 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white rounded-full cursor-pointer transition-colors"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Flat 2D Live Search Dropdown */}
      {isDropdownOpen && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-neutral-950 border border-neutral-200/90 dark:border-white/15 rounded-xl shadow-none overflow-hidden z-50 py-1">
          {isSearching ? (
            <div className="p-3 text-center text-xs font-normal text-neutral-400">Searching...</div>
          ) : searchResults.length === 0 ? (
            <div className="p-3 text-center text-xs font-normal text-neutral-400">No user found</div>
          ) : (
            searchResults.map(u => (
              <div 
                key={u.uid}
                onClick={() => handleSelectUser(u)}
                className="flex items-center space-x-3 px-3.5 py-2 hover:bg-neutral-50 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                <img 
                  src={u.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&background=random`} 
                  className="w-8.5 h-8.5 rounded-full object-cover border border-neutral-200/80 dark:border-white/15 shrink-0" 
                  alt={u.name}
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-1 truncate">
                    <span className="text-[13px] font-medium text-neutral-900 dark:text-white truncate">{u.name}</span>
                    {u.isVerified && <VerifiedBadge className="w-3 h-3 shrink-0" />}
                  </div>
                  <div className="flex items-center space-x-1.5 text-[11px] font-normal text-neutral-400 truncate">
                    <span>@{u.username || u.name.toLowerCase().replace(/\s+/g, '')}</span>
                    <span>•</span>
                    <span className="font-mono text-[10px] text-neutral-400">ID: {u.uid.slice(0, 6)}...</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
});

// --- Memoized Elongated Squircle Story Item matching Screen 3 (Enlarged) ---
const StoryItem = React.memo(({ story, onClick }: { story: any, onClick: () => void }) => {
  if (story.isUser) {
    const rawBg = formatMediaUrl(story.bg) || '';
    const isInitialsAvatar = !rawBg || rawBg.includes('ui-avatars.com');
    const avatarSrc = rawBg || `https://ui-avatars.com/api/?name=${encodeURIComponent(story.name || 'User')}&background=0a84ff&color=fff&size=128`;
    return (
      <div 
        onClick={onClick} 
        className={`relative shrink-0 cursor-pointer group transition-all select-none w-[96px] h-[142px] sm:w-[110px] sm:h-[162px] rounded-[24px] sm:rounded-[26px] overflow-hidden flex flex-col justify-between p-2.5 shadow-xs ring-1 ring-black/5 dark:ring-white/10 ${
          isInitialsAvatar
            ? 'bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600'
            : 'bg-neutral-100 dark:bg-white/[0.06]'
        }`}
      >
        {isInitialsAvatar ? (
          <div className="absolute inset-0 flex items-center justify-center pb-2 pointer-events-none">
            <img
              src={avatarSrc}
              alt="My Story"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover ring-2 ring-white/80 shadow-md"
            />
          </div>
        ) : (
          <img 
            src={avatarSrc} 
            alt="My Story" 
            loading="lazy" 
            decoding="async" 
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300" 
          />
        )}
        {/* Top Plus Badge - positioned on the left */}
        <div className="relative z-10 self-start w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 flex items-center justify-center shadow-md ring-2 ring-white/90 dark:ring-black/90 transition-transform">
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
        </div>
        {/* Bottom Label */}
        <div className="relative z-10 w-full text-center px-1 pb-0.5">
          <span className="inline-block max-w-full text-[11px] sm:text-[12px] font-medium text-white tracking-tight leading-tight drop-shadow-[0_1.5px_4px_rgba(0,0,0,0.65)] truncate">
            Add Story
          </span>
        </div>
      </div>
    );
  }

  const avatarImg = story.authorAvatar || story.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(story.authorName || story.name || 'User')}&background=random`;
  const mediaImg = story.thumbnailUrl || story.thumbnail || story.mediaUrl || story.bg || avatarImg;

  return (
    <div 
      onClick={onClick} 
      className="relative shrink-0 cursor-pointer group transition-all select-none w-[96px] h-[142px] sm:w-[110px] sm:h-[162px] rounded-[24px] sm:rounded-[26px] overflow-hidden bg-neutral-100 dark:bg-white/[0.06] flex flex-col justify-between p-2.5 shadow-xs ring-1 ring-black/5 dark:ring-white/10"
    >
      <img 
        src={formatMediaUrl(mediaImg)} 
        alt="Story" 
        loading="lazy" 
        decoding="async" 
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover transition-transform duration-300" 
        onError={(e) => { (e.currentTarget as HTMLImageElement).src = avatarImg; }}
      />
      {/* Top author mini avatar */}
      <div className="relative z-10 self-start w-8 h-8 rounded-full overflow-hidden ring-2 ring-white/95 dark:ring-black/90 shadow-sm shrink-0">
        <img 
          src={formatMediaUrl(avatarImg)} 
          alt="" 
          className="w-full h-full object-cover"
        />
      </div>
      {/* Bottom author name */}
      <div className="relative z-10 w-full text-center px-1 pb-0.5">
        <span className="inline-block max-w-full text-[11px] sm:text-[12px] font-medium text-white tracking-tight leading-tight drop-shadow-[0_1.5px_4px_rgba(0,0,0,0.95)] truncate">
          {story.authorName || story.name || 'User'}
        </span>
      </div>
    </div>
  );
});

// --- Suggested Account Card in Right Panel ---
const SuggestedRightItem: React.FC<{ user: AppUser }> = React.memo(({ user }) => {
  const { setViewingUser, currentUser, pushPage, followingIds, followerIds } = useAppStore(useShallow((s: any) => ({ setViewingUser: s.setViewingUser, currentUser: s.currentUser, pushPage: s.pushPage, followingIds: s.followingIds, followerIds: s.followerIds })));
  const [optimisticFollowing, setOptimisticFollowing] = useState<boolean | null>(null);
  const isFollowing = optimisticFollowing !== null ? optimisticFollowing : (followingIds || []).includes(user.uid);
  const isFollowedBy = (followerIds || []).includes(user.uid);

  const handleFollow = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) return;
    try {
      if (isFollowing) {
        setOptimisticFollowing(false);
        await unfollowUser(currentUser.uid, user.uid);
      } else {
        setOptimisticFollowing(true);
        await followUser(currentUser, user);
      }
    } catch (err) {
      console.error(err);
      setOptimisticFollowing(null);
    }
  };

  return (
    <div 
      className="flex items-center justify-between py-2 px-2.5 hover:bg-neutral-100/75 dark:hover:bg-white/[0.05] rounded-2xl transition-colors cursor-pointer select-none group"
      onClick={() => { 
        setViewingUser({ uid: user.uid, name: user.name, avatar: user.avatar }); 
        pushPage('profile'); 
      }}
    >
      <div className="flex items-center space-x-3 min-w-0 flex-1 pr-2">
        <div className="relative shrink-0">
          <img 
            src={user.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=random`} 
            className="w-10 h-10 rounded-full object-cover ring-1 ring-black/8 dark:ring-white/15" 
            alt={user.name} 
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="truncate min-w-0">
          <div className="flex items-center space-x-1 truncate">
            <h4 className="font-medium text-[13.5px] text-neutral-900 dark:text-white group-hover:text-[#0a84ff] transition-colors truncate">{user.name}</h4>
            {user.isVerified && <VerifiedBadge className="w-3.5 h-3.5 shrink-0" />}
          </div>
          <p className="text-[11.5px] font-normal text-neutral-500 dark:text-neutral-400 truncate">
            @{user.username || user.name.toLowerCase().replace(/\s+/g, '')}
          </p>
        </div>
      </div>

      <button 
        type="button"
        onClick={handleFollow}
        className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer border-0 transition-colors ${
          isFollowing 
            ? 'bg-neutral-200/80 dark:bg-white/10 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300/70' 
            : 'bg-[#0a84ff] hover:bg-[#007aff] text-white'
        }`}
      >
        {isFollowing ? (isFollowedBy ? 'Friends' : 'Following') : (isFollowedBy ? 'Follow back' : 'Follow')}
      </button>
    </div>
  );
});

// --- Suggested Accounts Feed Inset ---
const SuggestedAccountItem: React.FC<{ user: AppUser }> = React.memo(({ user }) => {
  const { setViewingUser, currentUser, pushPage, followingIds, followerIds } = useAppStore(useShallow((s: any) => ({ setViewingUser: s.setViewingUser, currentUser: s.currentUser, pushPage: s.pushPage, followingIds: s.followingIds, followerIds: s.followerIds })));
  const [optimisticFollowing, setOptimisticFollowing] = useState<boolean | null>(null);
  const isFollowing = optimisticFollowing !== null ? optimisticFollowing : (followingIds || []).includes(user.uid);
  const isFollowedBy = (followerIds || []).includes(user.uid);

  const handleFollow = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) return;
    try {
      if (isFollowing) {
        setOptimisticFollowing(false);
        await unfollowUser(currentUser.uid, user.uid);
      } else {
        setOptimisticFollowing(true);
        await followUser(currentUser, user);
      }
    } catch (err) {
      console.error(err);
      setOptimisticFollowing(null);
    }
  };

  return (
    <div 
      className="w-[126px] shrink-0 bg-white/80 dark:bg-white/[0.05] backdrop-blur-md hover:bg-white dark:hover:bg-white/[0.08] rounded-[24px] p-3.5 flex flex-col items-center text-center cursor-pointer transition-colors border border-neutral-200/70 dark:border-white/10 select-none group" 
      onClick={() => { setViewingUser({ uid: user.uid, name: user.name, avatar: user.avatar }); pushPage('profile'); }}
    >
      <div className="relative mb-2">
        <img 
          src={user.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=random`} 
          className="w-12 h-12 rounded-full object-cover ring-2 ring-white/90 dark:ring-white/15 shadow-xs" 
          alt={user.name} 
          referrerPolicy="no-referrer"
        />
        {user.isVerified && (
          <div className="absolute -bottom-0.5 -right-0.5">
            <VerifiedBadge className="w-3.5 h-3.5" />
          </div>
        )}
      </div>
      <h4 className="font-medium text-[12.5px] text-neutral-900 dark:text-white truncate w-full mb-0.5">{user.name}</h4>
      <p className="text-[10.5px] font-normal text-neutral-400 dark:text-neutral-500 mb-2.5 truncate w-full">Suggested for you</p>
      <button 
        type="button"
        onClick={handleFollow}
        className={`w-full font-medium py-1.5 rounded-full text-[11.5px] whitespace-nowrap transition-colors cursor-pointer border-0 ${
          isFollowing 
            ? 'bg-neutral-200/80 dark:bg-white/15 text-neutral-700 dark:text-neutral-200' 
            : 'bg-[#0a84ff] hover:bg-[#007aff] text-white'
        }`}
      >
        {isFollowing ? (isFollowedBy ? 'Friends' : 'Following') : (isFollowedBy ? 'Follow back' : 'Follow')}
      </button>
    </div>
  );
});

const SuggestedAccounts = React.memo(() => {
  const { currentUser, pushPage } = useAppStore(useShallow((s: any) => ({ currentUser: s.currentUser, pushPage: s.pushPage })));
  const [suggested, setSuggested] = useState<AppUser[]>([]);

  useEffect(() => {
    const fetchSuggested = async () => {
      if (!currentUser) return;
      try {
        const { collection, query, limit, getDocs } = await import('firebase/firestore');
        const q = query(collection(db, 'users'), limit(50));
        const snapshot = await getDocs(q);
        const allUsers = snapshot.docs
          .map(d => ({ uid: d.id, ...d.data() } as AppUser))
          .filter(u => u.uid !== currentUser.uid);

        setSuggested(allUsers.slice(0, 10));
      } catch (e) {
        console.error(e);
        setSuggested([]);
      }
    };
    fetchSuggested();
  }, [currentUser]);

  if (suggested.length === 0) return null;

  return (
    <div className="w-full my-3 select-none p-3 sm:p-3.5 rounded-[28px] bg-neutral-100/70 dark:bg-white/[0.04] backdrop-blur-md border-0">
      <div className="flex items-center justify-between mb-2.5 px-1.5">
        <div className="flex items-center space-x-2">
          <UserPlus className="w-4 h-4 text-neutral-800 dark:text-neutral-200 stroke-[2]" />
          <h3 className="font-medium text-[14px] text-neutral-900 dark:text-white tracking-tight">Suggested for you</h3>
        </div>
        <button onClick={() => pushPage('search')} className="text-[#0a84ff] font-normal text-xs hover:underline transition-colors cursor-pointer">
          See all
        </button>
      </div>
      <div className="flex space-x-2.5 overflow-x-auto no-scrollbar pb-0.5">
        {suggested.map(user => (
          <SuggestedAccountItem key={user.uid} user={user} />
        ))}
      </div>
    </div>
  );
});

// --- Right Panel Square Real-Chat Mini View (1:1 real chat page styling inside crisp square frame) ---
const RightPanelInlineChat: React.FC<{
  contact: any;
  onBack: () => void;
}> = React.memo(({ contact, onBack }) => {
  const { currentUser, pushPage, setActiveChat, setActiveCallState, setViewingUser } = useAppStore(
    useShallow((s: any) => ({
      currentUser: s.currentUser,
      pushPage: s.pushPage,
      setActiveChat: s.setActiveChat,
      setActiveCallState: s.setActiveCallState,
      setViewingUser: s.setViewingUser,
    }))
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [isOnline, setIsOnline] = useState(false);
  const [lastSeen, setLastSeen] = useState<number>(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [showStickerModal, setShowStickerModal] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const recordingIntervalRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOptimisticMessages([]);
    if (contact && currentUser) {
      const isAutostart = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';
      if (isAutostart && String(contact.uid || '').startsWith('demo-')) {
        setConversationId(`demo-conv-${contact.uid}`);
        setIsOnline(true);
        return;
      }
      const initChat = async () => {
        try {
          const id = await createConversation(
            [currentUser.uid, contact.uid],
            {
              [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
              [contact.uid]: { name: contact.name, avatar: contact.avatar },
            }
          );
          setConversationId(id);
        } catch (e) {
          console.error('Failed to init inline chat:', e);
        }
      };
      initChat();

      const unsubPresence = subscribePresence(contact.uid, (data) => {
        setIsOnline(data.isOnline);
        setLastSeen(data.lastSeen);
      });
      return () => unsubPresence();
    }
  }, [contact, currentUser?.uid]);

  useEffect(() => {
    if (conversationId && currentUser) {
      const unsubMsgs = subscribeMessages(
        conversationId,
        (msgs) => {
          setMessages(msgs);
          const committedClientIds = new Set(msgs.map((m: any) => m.clientMessageId).filter(Boolean));
          setOptimisticMessages((prev) =>
            prev.filter((opt: any) => !opt.clientMessageId || !committedClientIds.has(opt.clientMessageId))
          );
          markConversationRead(conversationId, currentUser.uid);
        },
        20,
        currentUser.uid
      );
      const unsubTyping = subscribeTyping(conversationId, (users) => {
        setTypingUsers(users.filter((uid) => uid !== currentUser.uid));
      });
      return () => {
        unsubMsgs();
        unsubTyping();
      };
    }
  }, [conversationId, currentUser?.uid]);

  const displayMessages = useMemo(() => {
    const committedClientIds = new Set(messages.map((m: any) => m.clientMessageId).filter(Boolean));
    const pending = optimisticMessages.filter(
      (opt: any) => !opt.clientMessageId || !committedClientIds.has(opt.clientMessageId)
    );
    return [...messages, ...pending];
  }, [messages, optimisticMessages]);

  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [displayMessages, typingUsers]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (!isTyping && conversationId && currentUser) {
      setIsTyping(true);
      setTyping(conversationId, currentUser.uid, true);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      if (conversationId && currentUser) setTyping(conversationId, currentUser.uid, false);
    }, 2000);
  };

  const handleStartCall = async (type: 'audio' | 'video') => {
    if (!currentUser || !contact) return;
    try {
      const { callId } = await initiateCall(
        { uid: currentUser.uid, name: currentUser.name, avatar: currentUser.avatar },
        { uid: contact.uid, name: contact.name, avatar: contact.avatar },
        type,
        () => {},
        () => {}
      );
      setActiveCallState({
        callId,
        otherUid: contact.uid,
        otherName: contact.name,
        otherAvatar: contact.avatar,
        type,
        status: 'ringing',
        isCaller: true,
      });
    } catch (err) {
      console.error('Call failed:', err);
    }
  };

  const startRecording = () => {
    setIsRecording(true);
    setRecordingDuration(0);
    recordingIntervalRef.current = setInterval(() => {
      setRecordingDuration((prev) => prev + 1);
    }, 1000);
  };

  const cancelRecording = () => {
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    setRecordingDuration(0);
  };

  const finishRecording = async () => {
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    if (!conversationId || !currentUser) return;
    const dur = recordingDuration;
    setRecordingDuration(0);
    playMessageSentSound();
    const clientMessageId = createClientMessageId(currentUser.uid);
    const optimisticVoice: any = {
      id: `opt-${clientMessageId}`,
      clientMessageId,
      senderId: currentUser.uid,
      type: 'voice',
      content: `Voice message (${dur}s)`,
      duration: dur,
      createdAt: Date.now(),
      status: 'sent',
    };
    setOptimisticMessages((prev) => [...prev, optimisticVoice]);
    try {
      await sendMessage(conversationId, currentUser.uid, 'voice', `Voice message (${dur}s)`, undefined, undefined, undefined, {
        duration: dur,
        clientMessageId,
      });
    } catch (err) {
      console.error('Failed to send voice:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !conversationId || !currentUser) return;
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const rawBase64 = reader.result as string;
        const compressed = await compressChatImageBase64(rawBase64);
        playMessageSentSound();
        const clientMessageId = createClientMessageId(currentUser.uid);
        setOptimisticMessages((prev) => [
          ...prev,
          {
            id: `opt-${clientMessageId}`,
            clientMessageId,
            senderId: currentUser.uid,
            type: 'image',
            content: 'Photo',
            mediaUrl: compressed,
            createdAt: Date.now(),
            status: 'sent',
          } as any,
        ]);
        await sendMessage(conversationId, currentUser.uid, 'image', 'Photo', compressed, undefined, undefined, {
          clientMessageId,
        });
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Failed to send image:', err);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSendSticker = async (stickerUrl: string, stickerType?: 'image' | 'video' | 'animated') => {
    if (!conversationId || !currentUser) return;
    playMessageSentSound();
    const clientMessageId = createClientMessageId(currentUser.uid);
    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: `opt-${clientMessageId}`,
        clientMessageId,
        senderId: currentUser.uid,
        type: 'sticker',
        content: 'Sticker',
        stickerUrl,
        mediaUrl: stickerUrl,
        stickerType: stickerType || 'image',
        createdAt: Date.now(),
        status: 'sent',
      } as any,
    ]);
    try {
      await sendMessage(conversationId, currentUser.uid, 'sticker', 'Sticker', stickerUrl, undefined, undefined, {
        clientMessageId,
      });
    } catch (err) {
      console.error('Failed to send sticker:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  const handleSend = async () => {
    if (!inputText.trim() || !conversationId || !currentUser) return;
    playMessageSentSound();
    const text = inputText.trim();
    const clientMessageId = createClientMessageId(currentUser.uid);
    setInputText('');
    setIsTyping(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    setTyping(conversationId, currentUser.uid, false);

    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: `opt-${clientMessageId}`,
        clientMessageId,
        senderId: currentUser.uid,
        type: 'text',
        content: text,
        createdAt: Date.now(),
        status: 'sent',
      } as any,
    ]);

    if (conversationId.startsWith('demo-conv-')) {
      return;
    }

    try {
      await sendMessage(conversationId, currentUser.uid, 'text', text, undefined, undefined, undefined, {
        clientMessageId,
      });
    } catch (err) {
      console.error('Failed to send message:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  return (
    <>
      <div
        data-testid="right-panel-square-chat"
        className="mini-chat-container relative w-full h-[min(calc(100dvh-44px),640px)] min-h-[480px] flex flex-col bg-white dark:bg-[#0b0f17] border border-neutral-200/90 dark:border-white/12 rounded-2xl overflow-hidden shadow-none select-none"
      >
        {/* Real Chat Wallpaper Layer matching Messages.tsx */}
        <img
          src="/chat-background.jpg"
          alt=""
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none z-0 opacity-95 dark:opacity-15"
        />
        <div className="hidden dark:block absolute inset-0 bg-[#070b12]/75 pointer-events-none z-0" />

        {/* Real Chat Header */}
        <div className="relative z-20 shrink-0 px-3 py-2 bg-white/88 dark:bg-[#0e1420]/90 backdrop-blur-md border-b border-neutral-200/70 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center space-x-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-neutral-800 dark:text-slate-200 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              title="Back to friends"
              aria-label="Back to friends"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={2.2} />
            </button>

            <div
              className="relative shrink-0 cursor-pointer"
              onClick={() => {
                setViewingUser({ uid: contact.uid, name: contact.name, avatar: contact.avatar });
                pushPage('profile');
              }}
            >
              <img
                src={contact.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=random`}
                className="w-8.5 h-8.5 rounded-full object-cover border border-white/80 dark:border-white/15"
                alt={contact.name}
                referrerPolicy="no-referrer"
              />
              {isOnline && (
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#0e1420] bg-emerald-500" />
              )}
            </div>

            <div className="truncate min-w-0">
              <div className="flex items-center space-x-1 truncate">
                <h4 className="font-medium text-[13.5px] text-neutral-900 dark:text-white truncate leading-tight">
                  {contact.name}
                </h4>
                {contact.isVerified && <VerifiedBadge className="w-3 h-3 shrink-0" />}
              </div>
              <p className="text-[10.5px] font-normal leading-none mt-0.5 truncate">
                {typingUsers.length > 0 ? (
                  <span className="text-sky-600 dark:text-sky-400">typing...</span>
                ) : isOnline ? (
                  <span className="text-emerald-600 dark:text-emerald-400">Active now</span>
                ) : (
                  <span className="text-neutral-500 dark:text-slate-400">
                    {lastSeen ? `Active ${formatTime({ toMillis: () => lastSeen } as any)}` : 'Tap profile'}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-0.5 shrink-0 text-neutral-700 dark:text-slate-300">
            <button
              type="button"
              onClick={() => handleStartCall('audio')}
              title="Audio Call"
              aria-label="Audio Call"
              className="w-7.5 h-7.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-full text-neutral-700 dark:text-slate-300 hover:text-[#0a84ff] transition-colors cursor-pointer flex items-center justify-center"
            >
              <Phone className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => handleStartCall('video')}
              title="Video Call"
              aria-label="Video Call"
              className="w-7.5 h-7.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-full text-neutral-700 dark:text-slate-300 hover:text-[#0a84ff] transition-colors cursor-pointer flex items-center justify-center"
            >
              <Video className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveChat(conversationId);
                pushPage('messages');
              }}
              title="Open Full Messages"
              aria-label="Open Full Messages"
              className="w-7.5 h-7.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-full text-neutral-700 dark:text-slate-300 hover:text-[#0a84ff] transition-colors cursor-pointer flex items-center justify-center"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Real Chat Scrollable Canvas */}
        <div
          ref={messagesContainerRef}
          className="relative z-10 flex-1 overflow-y-auto px-3 py-3 space-y-2 no-scrollbar"
        >
          {/* Centered Profile Intro Hero matching Messages.tsx */}
          <div className="flex flex-col items-center justify-center pt-2 pb-3 text-center">
            <img
              src={contact.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=random`}
              alt={contact.name}
              onClick={() => {
                setViewingUser({ uid: contact.uid, name: contact.name, avatar: contact.avatar });
                pushPage('profile');
              }}
              className="w-14 h-14 rounded-full object-cover border-2 border-white dark:border-white/15 shadow-sm mb-2 cursor-pointer"
              referrerPolicy="no-referrer"
            />
            <h4 className="font-normal text-[14.5px] text-neutral-900 dark:text-white leading-tight">{contact.name}</h4>
            <button
              type="button"
              onClick={() => {
                setViewingUser({ uid: contact.uid, name: contact.name, avatar: contact.avatar });
                pushPage('profile');
              }}
              className="mt-2 bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-neutral-900 dark:text-slate-200 font-normal px-3 py-1 rounded-lg transition-colors text-[11.5px] cursor-pointer"
            >
              View Profile
            </button>
          </div>

          {displayMessages.map((msg, idx) => {
            const isMe = msg.senderId === currentUser?.uid;
            const isLastMsg = idx === displayMessages.length - 1;
            const isSticker = msg.type === 'sticker' || Boolean((msg as any).stickerUrl);
            const stickerSrc = (msg as any).stickerUrl || msg.mediaUrl;

            return (
              <div key={msg.id || idx} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                {isStoryReplyAttachment((msg as any).replyTo) && (
                  <StoryPreviewCard
                    replyTo={(msg as any).replyTo}
                    isMe={isMe}
                    authorLabel={(msg as any).replyTo?.authorName}
                    compact
                  />
                )}

                {isSticker && stickerSrc ? (
                  <img
                    src={stickerSrc}
                    alt="Sticker"
                    className="w-20 h-20 object-contain select-none"
                    loading="lazy"
                  />
                ) : (
                  <div
                    className={`max-w-[82%] px-3 py-1.5 text-[13px] font-normal leading-relaxed break-words shadow-none ${
                      isMe
                        ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white rounded-[18px] rounded-br-sm'
                        : 'bg-[#F2F4F7] dark:bg-[#1e2633] text-neutral-900 dark:text-slate-100 border border-transparent dark:border-white/8 rounded-[18px] rounded-bl-sm'
                    }`}
                  >
                    {msg.type === 'voice' ? (
                      <div className="flex items-center space-x-2 py-0.5 min-w-[120px]">
                        <button
                          type="button"
                          onClick={() => setPlayingVoiceId(playingVoiceId === msg.id ? null : (msg.id || 'voice'))}
                          className={`p-1.5 rounded-full shrink-0 ${isMe ? 'bg-white/20 text-white' : 'bg-sky-50 dark:bg-sky-500/20 text-[#0a84ff] dark:text-sky-400'}`}
                        >
                          {playingVoiceId === msg.id ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </button>
                        <div className="flex-1 flex flex-col justify-center">
                          <div className={`h-1.5 rounded-full overflow-hidden ${isMe ? 'bg-white/30' : 'bg-neutral-300 dark:bg-white/15'}`}>
                            <div className={`h-full ${playingVoiceId === msg.id ? 'w-2/3 animate-pulse' : 'w-1/3'} ${isMe ? 'bg-white' : 'bg-[#0a84ff]'}`} />
                          </div>
                          <span className={`text-[9.5px] mt-0.5 ${isMe ? 'text-sky-100' : 'text-neutral-500 dark:text-slate-400'}`}>
                            0:{(msg as any).replyTo?.duration || (msg as any).duration || '04'}s
                          </span>
                        </div>
                      </div>
                    ) : msg.mediaUrl ? (
                      <div className="rounded-xl overflow-hidden my-0.5">
                        <img
                          src={msg.mediaUrl}
                          alt="attachment"
                          className="max-w-full max-h-[140px] object-cover rounded-lg"
                        />
                        {msg.content && msg.content !== 'Photo' && (
                          <p className="mt-1 text-[12.5px] font-normal">{msg.content}</p>
                        )}
                      </div>
                    ) : (
                      <span>{msg.content}</span>
                    )}
                  </div>
                )}

                {isMe && isLastMsg && (
                  <div className="flex items-center space-x-1 mt-0.5 mr-1 text-[10px] font-normal text-neutral-500 dark:text-slate-400">
                    {msg.status === 'seen' ? (
                      <>
                        <CheckCheck className="w-3 h-3 text-[#0a84ff]" />
                        <span>Seen</span>
                      </>
                    ) : msg.status === 'delivered' ? (
                      <>
                        <CheckCheck className="w-3 h-3 text-neutral-400 dark:text-slate-500" />
                        <span>Delivered</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3 h-3 text-neutral-400 dark:text-slate-500" />
                        <span>Sent</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {typingUsers.length > 0 && (
            <div className="flex justify-start">
              <div className="bg-[#F2F4F7] dark:bg-[#1e2633] rounded-[18px] rounded-bl-sm px-3 py-2 flex items-center space-x-1">
                <span className="w-1.5 h-1.5 bg-neutral-400 dark:bg-slate-400 rounded-full animate-bounce" />
                <span className="w-1.5 h-1.5 bg-neutral-400 dark:bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }} />
                <span className="w-1.5 h-1.5 bg-neutral-400 dark:bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }} />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Real Chat Bottom Composer matching Messages.tsx (#f0f2f5 pill & dark #161e2b pill) */}
        <div className="relative z-20 shrink-0 px-2.5 py-2 bg-white/88 dark:bg-[#0e1420]/90 backdrop-blur-md border-t border-neutral-200/70 dark:border-white/10 flex items-center space-x-1.5">
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleImageSelect}
          />

          {isRecording ? (
            <div className="w-full flex items-center justify-between px-2 py-1">
              <div className="flex items-center space-x-2 text-rose-500 animate-pulse">
                <Mic className="w-4 h-4" />
                <span className="font-normal text-xs">
                  0:{recordingDuration.toString().padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="p-1.5 text-neutral-500 dark:text-slate-400 hover:text-rose-500 rounded-full transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={finishRecording}
                  className="px-3 py-1 bg-[#0a84ff] text-white rounded-full text-xs font-normal cursor-pointer"
                >
                  Send
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Send Photo"
                aria-label="Send Photo"
                className="w-8 h-8 rounded-full bg-sky-500/10 dark:bg-sky-500/15 hover:bg-sky-500/15 dark:hover:bg-sky-500/25 text-[#0a84ff] transition-colors shrink-0 cursor-pointer flex items-center justify-center"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <div className="flex-1 bg-[#f0f2f5] dark:bg-[#161e2b] rounded-full flex items-center pl-3 pr-1.5 py-1 border border-neutral-200/70 dark:border-white/10 focus-within:border-[#0a84ff] transition-colors min-w-0">
                <input
                  type="text"
                  placeholder="Message..."
                  value={inputText}
                  onChange={handleInputChange}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  className="w-full bg-transparent outline-none text-[12.5px] font-normal text-neutral-900 dark:text-white placeholder-neutral-500 dark:placeholder-slate-400 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setShowStickerModal(true)}
                  title="Stickers"
                  aria-label="Stickers"
                  className="p-1 text-neutral-500 dark:text-slate-400 hover:text-[#0a84ff] transition-colors cursor-pointer shrink-0"
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>

              {inputText.trim() ? (
                <button
                  type="button"
                  onClick={handleSend}
                  title="Send"
                  aria-label="Send Message"
                  className="w-8 h-8 rounded-full bg-[#0a84ff] hover:bg-[#0077e6] text-white transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onMouseDown={startRecording}
                  title="Hold to record voice"
                  aria-label="Voice Message"
                  className="w-8 h-8 rounded-full bg-sky-500/10 dark:bg-sky-500/15 hover:bg-sky-500/15 dark:hover:bg-sky-500/25 text-[#0a84ff] transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <StickerPickerModal
        isOpen={showStickerModal}
        onClose={() => setShowStickerModal(false)}
        onSelectSticker={(url, stkType) => handleSendSticker(url, stkType)}
        currentUser={currentUser}
      />
    </>
  );
});

// --- PC Right Side Panel (NO background box, Mini Chat List, Suggested Friends below it, or Inline Chat on click) ---
const RightPanel = React.memo(() => {
  const { currentUser, setMiniChatUser, pushPage, followingIds, userCache, setShowCreatePost } = useAppStore(
    useShallow((s: any) => ({
      currentUser: s.currentUser,
      setMiniChatUser: s.setMiniChatUser,
      pushPage: s.pushPage,
      followingIds: s.followingIds || [],
      userCache: s.userCache || {},
      setShowCreatePost: s.setShowCreatePost,
    }))
  );
  const [contacts, setContacts] = useState<any[]>([]);
  const [suggested, setSuggested] = useState<AppUser[]>([]);
  const [presences, setPresences] = useState<{[uid: string]: boolean}>({});
  const [loading, setLoading] = useState(true);
  const [chatSearch, setChatSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const directoryUsersRef = useRef<AppUser[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        const [{ getFollowing }, { subscribePresence }, { collection, query, limit, getDocs }] = await Promise.all([
          import('../services/followService'),
          import('../services/presenceService'),
          import('firebase/firestore'),
        ]);

        const [following, snap] = await Promise.all([
          currentUser ? getFollowing(currentUser.uid).catch(() => []) : Promise.resolve([]),
          getDocs(query(collection(db, 'users'), limit(30))).catch(() => null),
        ]);
        if (cancelled) return;

        const users = snap
          ? snap.docs.map(d => ({ uid: d.id, ...d.data() } as AppUser))
          : [];
        directoryUsersRef.current = users;

        const mergedMap = new Map<string, any>();
        following.forEach((c: any) => {
          if (c?.uid && c.uid !== currentUser?.uid) mergedMap.set(c.uid, c);
        });
        followingIds.forEach((fid: string) => {
          if (!fid || fid === currentUser?.uid || mergedMap.has(fid)) return;
          const fromDir = users.find(u => u.uid === fid) || userCache[fid];
          if (fromDir) mergedMap.set(fid, fromDir);
        });

        const isAutostart = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('ennvo_autostart') === '1';
        let mergedContacts = Array.from(mergedMap.values());
        if (mergedContacts.length === 0 && isAutostart) {
          mergedContacts = [
            {
              uid: 'demo-friend-1',
              name: 'Nadia Rahman',
              username: 'nadiarahman',
              avatar: 'https://ui-avatars.com/api/?name=Nadia+Rahman&background=0a84ff&color=fff',
              isVerified: true,
            },
            {
              uid: 'demo-friend-2',
              name: 'Tariq Aziz',
              username: 'tariqaziz',
              avatar: 'https://ui-avatars.com/api/?name=Tariq+Aziz&background=0284c7&color=fff',
            },
          ];
          setPresences({ 'demo-friend-1': true, 'demo-friend-2': false });
        }

        setContacts(mergedContacts);
        setLoading(false);

        mergedContacts.forEach((contact: any) => {
          subscribePresence(contact.uid, (data) => {
            setPresences(prev => ({ ...prev, [contact.uid]: data.isOnline }));
          });
        });

        const followingSet = new Set(Array.from(mergedMap.keys()));
        let nextSuggested = users.filter(u => u.uid !== currentUser?.uid && !followingSet.has(u.uid)).slice(0, 5);
        if (nextSuggested.length === 0 && isAutostart) {
          nextSuggested = [
            {
              uid: 'demo-suggest-1',
              name: 'Sadia Karim',
              username: 'sadiakarim',
              avatar: 'https://ui-avatars.com/api/?name=Sadia+Karim&background=38bdf8&color=fff',
            } as AppUser,
            {
              uid: 'demo-suggest-2',
              name: 'Zayan Ahmed',
              username: 'zayanahmed',
              avatar: 'https://ui-avatars.com/api/?name=Zayan+Ahmed&background=2563eb&color=fff',
            } as AppUser,
          ];
        }
        setSuggested(nextSuggested);
      } catch (err) {
        console.error('Error in RightPanel data fetch:', err);
        setLoading(false);
      }
    };
    fetchData();
    return () => { cancelled = true; };
  }, [currentUser, followingIds.length]);

  const filteredContacts = useMemo(() => {
    if (!chatSearch.trim()) return contacts;
    const term = chatSearch.toLowerCase();
    return contacts.filter(c => (c.name || '').toLowerCase().includes(term) || (c.username || '').toLowerCase().includes(term));
  }, [contacts, chatSearch]);

  const onlineCount = useMemo(() => {
    return Object.values(presences).filter(Boolean).length;
  }, [presences]);

  return (
    <aside
      data-testid="feed-right-panel"
      className="hidden lg:flex flex-col w-[340px] xl:w-[375px] shrink-0 sticky top-4 max-h-[calc(100dvh-32px)] space-y-5 pt-2 overflow-y-auto no-scrollbar pb-10 select-none border-0 bg-transparent z-20"
    >
      {selectedContact ? (
        /* Full-Column Clean Mini Chat Inside PC Right Panel (No Suggested Friends Below) */
        <div className="flex flex-col w-full">
          <RightPanelInlineChat
            key={selectedContact.uid}
            contact={selectedContact}
            onBack={() => setSelectedContact(null)}
          />
        </div>
      ) : (
        /* Always-Visible Friends List & Suggested Friends (NO hidden initial opacity stall) */
        <div className="flex flex-col space-y-5 w-full opacity-100">
          {/* 1. Top Search Bar + Create Post Button */}
          <div className="flex items-center gap-2 pt-0.5">
            <FeedUserSearchBar placeholder="Search user ID, username..." className="flex-1 min-w-0" />
            <button
              type="button"
              onClick={() => setShowCreatePost(true)}
              title="Create Post"
              aria-label="Create Post"
              className="h-[38px] px-3 rounded-xl bg-[#0a84ff] hover:bg-[#0077ed] text-white inline-flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 stroke-[2.3]" />
              <span>Post</span>
            </button>
          </div>

          {/* 2. Mini Chat List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center space-x-2">
                <h3 className="font-normal text-[15px] text-neutral-900 dark:text-white tracking-tight">Chats</h3>
                <span className="flex items-center space-x-1 text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{onlineCount} Online</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => pushPage('messages')}
                className="text-xs font-normal text-[#0a84ff] hover:underline cursor-pointer"
              >
                Open All
              </button>
            </div>

            {contacts.length > 4 && (
              <div className="px-1">
                <input
                  type="text"
                  placeholder="Filter chats..."
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  className="w-full bg-white/80 dark:bg-white/[0.05] border border-neutral-200/80 dark:border-white/12 rounded-xl px-3.5 py-2 text-xs font-normal text-neutral-900 dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#0a84ff] transition-colors"
                />
              </div>
            )}

            <div className="space-y-1">
              {loading ? (
                <div className="space-y-2 py-2">
                  {[1, 2, 3].map(i => (
                    <div key={i} className="flex items-center space-x-3 p-2.5 animate-pulse">
                      <div className="w-10 h-10 bg-neutral-200 dark:bg-white/10 rounded-full" />
                      <div className="h-3.5 w-32 bg-neutral-200 dark:bg-white/10 rounded" />
                    </div>
                  ))}
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="py-5 text-center text-xs font-normal text-neutral-400">
                  <p>No contacts yet</p>
                  <button
                    type="button"
                    onClick={() => pushPage('search')}
                    className="text-[#0a84ff] font-normal mt-1 hover:underline cursor-pointer"
                  >
                    Find friends
                  </button>
                </div>
              ) : (
                filteredContacts.map(contact => {
                  const isUserOnline = presences[contact.uid];
                  return (
                    <button
                      type="button"
                      key={contact.uid}
                      className="w-full text-left group flex items-center justify-between p-2.5 px-3 hover:bg-neutral-100/75 dark:hover:bg-white/[0.05] rounded-xl cursor-pointer transition-colors border-0 select-none"
                      onClick={() => {
                        setMiniChatUser(null);
                        setSelectedContact(contact);
                      }}
                    >
                      <div className="flex items-center space-x-3 min-w-0 flex-1 pr-2">
                        <div className="relative shrink-0">
                          <img
                            src={contact.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}&background=random`}
                            alt={contact.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover ring-1 ring-black/5 dark:ring-white/10"
                          />
                          <div className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-black ${
                            isUserOnline ? 'bg-emerald-500' : 'bg-neutral-400'
                          }`} />
                        </div>
                        <div className="truncate min-w-0">
                          <h4 className="text-[13.5px] font-normal text-neutral-900 dark:text-white group-hover:text-[#0a84ff] transition-colors truncate">
                            {contact.name}
                          </h4>
                          <p className="text-[11px] font-normal text-neutral-400 dark:text-neutral-400 truncate mt-0.5">
                            {isUserOnline ? <span className="text-emerald-500">Active now</span> : 'Tap to chat'}
                          </p>
                        </div>
                      </div>
                      <div className="p-1 text-neutral-400 group-hover:text-[#0a84ff] transition-colors">
                        <MessageCircle className="w-4 h-4 stroke-[1.8]" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. Suggested Friends Section */}
          <div className="space-y-2 pt-2 border-t border-neutral-200/70 dark:border-white/10">
            <div className="flex items-center justify-between px-1 mb-1">
              <div className="flex items-center space-x-1.5">
                <UserPlus className="w-4 h-4 text-[#0a84ff] stroke-[1.9]" />
                <h3 className="font-normal text-[14.5px] text-neutral-900 dark:text-white tracking-tight">Suggested Friends</h3>
              </div>
              <button
                type="button"
                onClick={() => pushPage('search')}
                className="text-xs font-normal text-[#0a84ff] hover:underline transition-colors cursor-pointer"
              >
                See all
              </button>
            </div>

            <div className="space-y-1">
              {suggested.length === 0 ? (
                <p className="text-xs font-normal text-neutral-400 px-1 py-2">No suggestions right now</p>
              ) : (
                suggested.map(user => (
                  <SuggestedRightItem key={user.uid} user={user} />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});

export default function Home() {
  const initialCached = (() => {
    try {
      const storeCache = useAppStore.getState().cachedFeed;
      if (storeCache && storeCache.length > 0) return storeCache;
      const local = localStorage.getItem('cached_posts');
      if (local) return JSON.parse(local);
    } catch (e) {}
    return [];
  })();

  const [posts, setPosts] = useState<Post[]>(initialCached);
  const [stories, setStories] = useState<any[]>([]);
  const [isStoriesLoading, setIsStoriesLoading] = useState(true);
  const [fallbackReels, setFallbackReels] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);
  const [isFeedLoading, setIsFeedLoading] = useState(initialCached.length === 0);
  const [photoLabFeedItems, setPhotoLabFeedItems] = useState<PhotoLabItem[]>([]);
  const [curatedFeedCfg, setCuratedFeedCfg] = useState<CuratedFeedConfig>(() => getCachedAppConfig().curatedFeed);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' ? !navigator.onLine : false);

  // Lazily load aesthetic & anime Photo Lab items to enrich the feed below real posts
  useEffect(() => {
    let active = true;
    const loadFeedPhotoLab = async () => {
      try {
        const [uploads, resA, resB] = await Promise.all([
          fetchCommunityPhotoLabItems().catch(() => []),
          fetch('/api/photo-lab/featured?category=aesthetic&limit=10').then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/photo-lab/search?q=anime+aesthetic&limit=10').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!active) return;
        const apiItems: PhotoLabItem[] = [
          ...(Array.isArray(resA?.items) ? resA.items : []),
          ...(Array.isArray(resB?.items) ? resB.items : []),
        ];
        const seen = new Set<string>();
        const merged: PhotoLabItem[] = [];
        for (const item of [...uploads, ...apiItems]) {
          if (item?.id && (item.url || item.videoUrl) && !seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        setPhotoLabFeedItems(merged.slice(0, 18));
      } catch {}
    };
    const timer = window.setTimeout(loadFeedPhotoLab, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const { 
    setViewingStory, 
    showCreatePost, 
    setShowCreatePost, 
    pushPage, 
    currentUser, 
    notificationCount, 
    cachedFeed, 
    setCachedFeed, 
    setViewingUser, 
    setIsBottomNavHidden,
    appTheme,
  } = useAppStore(useShallow((s: any) => ({ setViewingStory: s.setViewingStory, showCreatePost: s.showCreatePost, setShowCreatePost: s.setShowCreatePost, pushPage: s.pushPage, currentUser: s.currentUser, notificationCount: s.notificationCount, cachedFeed: s.cachedFeed, setCachedFeed: s.setCachedFeed, setViewingUser: s.setViewingUser, setIsBottomNavHidden: s.setIsBottomNavHidden, appTheme: s.appTheme })));

  const feedScrollY = useAppStore(state => state.feedScrollY);
  const [showCreateStory, setShowCreateStory] = useState(false);

  useEffect(() => {
    if (showCreateStory) {
      setIsBottomNavHidden(true);
      return () => setIsBottomNavHidden(false);
    } else {
      setIsBottomNavHidden(false);
    }
  }, [showCreateStory, setIsBottomNavHidden]);

  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [showHeader, setShowHeader] = useState(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(feedScrollY);

  useEffect(() => {
    if (scrollContainerRef.current && feedScrollY > 0 && !isFeedLoading) {
      setTimeout(() => {
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTo(0, feedScrollY);
      }, 50);
    }
  }, [isFeedLoading]); // Scroll after loading is done, omit feedScrollY to avoid loop

  // Local Caching: Run strictly once on mount
  useEffect(() => {
    const storeCache = useAppStore.getState().cachedFeed;
    if (storeCache && storeCache.length > 0) {
      setPosts(storeCache);
      setIsFeedLoading(false);
    } else {
      const local = localStorage.getItem('cached_posts');
      if (local) {
        try {
          const parsed = JSON.parse(local);
          setPosts(parsed);
          useAppStore.getState().setCachedFeed(parsed);
          setIsFeedLoading(false);
        } catch (e) {}
      }
    }
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) return;
    const unsubscribeFeed = subscribeFeed((newPosts) => {
      const filtered = newPosts.filter(p => p.type !== 'reel');
      // Deduplicate posts by ID so same content is never repeated
      const map = new Map<string, any>();
      filtered.forEach(p => {
        if (!map.has(p.id)) map.set(p.id, p);
      });
      const deduplicated = Array.from(map.values());
      const weights = getCachedAppConfig().rankingConfig;
      const followed = useAppStore.getState().followingIds || [];
      const ranked = rankFeedPosts(deduplicated, weights, followed);
      setPosts(ranked);
      useAppStore.getState().setCachedFeed(ranked);
      setIsFeedLoading(false);
      try {
        localStorage.setItem('cached_posts', JSON.stringify(ranked.slice(0, 20)));
      } catch (e) {}
    });
    const unsubscribeStories = subscribeStories((newStories) => {
      setStories(newStories);
      setIsStoriesLoading(false);
    });
    const handleStoryDeleted = (event: Event) => {
      const storyId = (event as CustomEvent)?.detail?.storyId;
      if (!storyId) return;
      setStories((prev) => prev.filter((s) => s.id !== storyId));
    };
    window.addEventListener('ennvo:story-deleted', handleStoryDeleted);
    const cached = useAppStore.getState().cachedReels;
    if (cached && cached.length > 0) {
      setFallbackReels(cached.slice(0, 4));
      setIsStoriesLoading(false);
    }
    const unsubConfig = subscribeAppConfig((cfg) => {
      if (cfg?.curatedFeed) {
        setCuratedFeedCfg(cfg.curatedFeed);
      }
      if (!cfg?.rankingConfig) return;
      const followed = useAppStore.getState().followingIds || [];
      setPosts((prev) => (prev.length > 0 ? rankFeedPosts(prev, cfg.rankingConfig, followed) : prev));
    });
    return () => {
      unsubscribeFeed();
      unsubscribeStories();
      unsubConfig();
      window.removeEventListener('ennvo:story-deleted', handleStoryDeleted);
    };
  }, [currentUser?.uid]);

  const handleRefreshFeed = async () => {
    if (!currentUser) return;
    try {
      const { getFeed } = await import('../services/postService');
      const feedData = await getFeed();
      const freshPosts = feedData.posts || [];
      const filtered = freshPosts.filter((p) => p.type !== 'reel');
      const map = new Map<string, any>();
      filtered.forEach(p => {
        if (!map.has(p.id)) map.set(p.id, p);
      });
      const deduplicated = Array.from(map.values());
      const weights = getCachedAppConfig().rankingConfig;
      const followed = useAppStore.getState().followingIds || [];
      const ranked = rankFeedPosts(deduplicated, weights, followed);
      setPosts(ranked);
      setCachedFeed(ranked);
    } catch (e) {
      console.error(e);
    }
  };

  const [visiblePostsCount, setVisiblePostsCount] = useState(5);
  const isHeaderVisibleRef = useRef(true);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const currentScrollY = target.scrollTop;
    const delta = currentScrollY - lastScrollY.current;
    
    if (currentScrollY <= 10) {
      isHeaderVisibleRef.current = true;
      setShowHeader(true);
    } else if (delta > 8 && currentScrollY > 40 && isHeaderVisibleRef.current) {
      isHeaderVisibleRef.current = false;
      setShowHeader(false);
    } else if (delta < -8 && !isHeaderVisibleRef.current) {
      isHeaderVisibleRef.current = true;
      setShowHeader(true);
    }

    if (target.scrollHeight - currentScrollY <= target.clientHeight * 1.5) {
      setVisiblePostsCount((prev) => (prev < posts.length ? Math.min(prev + 5, posts.length) : prev));
    }

    lastScrollY.current = currentScrollY;
  }, [posts.length]);

  const handleCreateStory = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    setStoryFile(file);
    setStoryPreview(URL.createObjectURL(file));
  };

  const confirmCreateStory = async () => {
    if (!storyFile || !currentUser) return;
    setLoading(true);
    try {
      await uploadStory(currentUser.uid, currentUser.name, currentUser.avatar, storyFile);
      setStoryFile(null);
      setStoryPreview(null);
      setShowCreateStory(false);
    } catch (error: any) {
      console.error('Story upload error:', error);
      alert(`Failed to upload story: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PullToRefresh onRefresh={handleRefreshFeed} className="h-full w-full">
      {/* Offline Alert */}
      {isOffline && (
        <div className="fixed top-0 left-0 right-0 bg-amber-500 text-white text-xs font-semibold py-1.5 px-4 text-center z-[70] shadow-none flex items-center justify-center space-x-1.5">
          <span>📡 Offline Mode — Showing cached feed</span>
        </div>
      )}

      <div 
        ref={scrollContainerRef} 
        id="home-scroll-container" 
        className="h-full w-full overflow-y-auto overflow-x-hidden bg-white dark:bg-[#080b12] flex flex-col items-center px-0 md:px-4 md:pl-24 relative" 
        onScroll={handleScroll}
      >
        {/* Unified, subtle, lag-free ambient soft blue glow from top fading down - FIXED so scrolling down stays in place */}
        <div 
          className="pointer-events-none fixed top-0 left-0 right-0 h-[260px] sm:h-[300px] bg-gradient-to-b from-sky-400/[0.14] via-blue-500/[0.05] to-transparent dark:from-sky-500/[0.12] dark:via-blue-800/[0.04] dark:to-transparent z-0" 
          aria-hidden="true" 
        />

        {/* Mobile Top Header: Song Lab & Photo Lab (Left) • ennvo brand (Center) • Search & Create (Right) */}
        <header className="lg:hidden sticky top-0 left-0 right-0 z-50 w-full max-w-[560px] mx-auto bg-transparent border-0 shadow-none px-3.5 pt-[max(calc(var(--app-safe-top)+8px),12px)] pb-2 flex items-center justify-between gap-2 select-none">
          {/* Left: Song Lab + Photo Lab circular icon buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => pushPage('song-lab')}
              className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-emerald-50 dark:hover:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 cursor-pointer border border-black/[0.04] dark:border-white/10 transition-transform active:scale-95"
              title="Song Lab"
              aria-label="Song Lab"
            >
              <Music className="w-[18px] h-[18px] stroke-[2.2]" />
            </button>
            <button
              type="button"
              onClick={() => pushPage('photo-lab')}
              className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-rose-50 dark:hover:bg-rose-500/20 flex items-center justify-center text-rose-500 dark:text-rose-400 cursor-pointer border border-black/[0.04] dark:border-white/10 transition-transform active:scale-95"
              title="Photo Lab"
              aria-label="Photo Lab"
            >
              <ImageIcon className="w-[18px] h-[18px] stroke-[2.2]" />
            </button>
          </div>

          {/* Center: Circular Logo + ennvo brand */}
          <div className="flex-1 flex items-center justify-center min-w-0">
            <h1
              onClick={() => {
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="font-brand text-[25px] sm:text-[28px] font-medium tracking-[-0.04em] text-neutral-900 dark:text-white lowercase select-none cursor-pointer text-center leading-none inline-flex items-center gap-1.5"
            >
              <img src="/images/ennvo-circle-64.png?v=8" alt="Ennvo logo" className="w-7 h-7 rounded-full object-cover shadow-[0_2px_8px_rgba(14,165,233,0.35)] shrink-0" />
              <span>ennvo</span>
            </h1>
          </div>

          {/* Right: Search Icon + Create Post Plus Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => pushPage('search')}
              className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 hover:bg-neutral-100 dark:hover:bg-white/15 flex items-center justify-center text-neutral-800 dark:text-neutral-100 cursor-pointer border border-black/[0.04] dark:border-white/10 transition-transform active:scale-95"
              title="Search"
              aria-label="Search"
            >
              <Search className="w-[18px] h-[18px] stroke-[2.2]" />
            </button>
            <button
              type="button"
              onClick={() => pushPage('create')}
              className="w-9 h-9 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 flex items-center justify-center relative cursor-pointer shadow-sm hover:opacity-95 transition-transform active:scale-95"
              title="Create Post"
              aria-label="Create Post"
            >
              <Plus className="w-[19px] h-[19px] stroke-[2.6]" />
            </button>
          </div>
        </header>

        {/* Main Feed Container with Right-Aligned Sticky Sidebar */}
        <div className="w-full max-w-[1260px] flex items-start justify-center lg:justify-between lg:gap-8 xl:gap-14 pt-1 pb-24 px-2 sm:px-4 lg:pl-10 lg:pr-4 xl:pr-6 box-border relative z-10">
          <div className="flex-1 min-w-0 w-full max-w-[560px] mx-auto lg:pt-6 flex flex-col space-y-4 sm:space-y-5">
            
            {/* 1. TOP: Stories Section - Clean Vertical Squircle Cards */}
            <div className="w-full py-1 overflow-x-auto no-scrollbar select-none">
              {isStoriesLoading && stories.length === 0 ? (
                <FacebookStorySkeleton dark={appTheme === 'dark'} />
              ) : (
                <div className="flex items-center space-x-3 sm:space-x-3.5 px-1 overflow-x-auto no-scrollbar">
                  <StoryItem 
                    story={{ 
                      isUser: true, 
                      bg: currentUser?.avatar || 'https://picsum.photos/seed/myprofile/200/300', 
                      name: 'Add Story' 
                    }} 
                    onClick={() => {
                      const { setSelectedCreateMode, setShowReelCamera } = useAppStore.getState();
                      setSelectedCreateMode('story');
                      setShowReelCamera(true);
                    }} 
                  />
                  {(() => {
                    // Group stories by author so each user has only ONE story box in the feed tray
                    const seenAuthors = new Set<string>();
                    const uniqueStories: typeof stories = [];
                    for (const st of stories) {
                      const authorKey = (st as any).authorId || (st as any).authorUID || (st as any).userId || st.id;
                      if (!seenAuthors.has(authorKey)) {
                        seenAuthors.add(authorKey);
                        uniqueStories.push(st);
                      }
                    }
                    return uniqueStories.map(story => (
                      <StoryItem key={story.id} story={story} onClick={() => setViewingStory(story)} />
                    ));
                  })()}

                  {/* Fallback stories from reels only if empty */}
                  {stories.length < 1 && (() => {
                    const seenReelAuthors = new Set<string>();
                    const uniqueReels: typeof fallbackReels = [];
                    for (const r of fallbackReels) {
                      const aKey = r.authorId || r.id;
                      if (!seenReelAuthors.has(aKey)) {
                        seenReelAuthors.add(aKey);
                        uniqueReels.push(r);
                      }
                    }
                    return uniqueReels.map((reel) => {
                      const storyObj = {
                        id: reel.id,
                        authorId: reel.authorId,
                        authorName: reel.authorName,
                        authorAvatar: reel.authorAvatar,
                        mediaUrl: reel.media?.[0],
                        thumbnailUrl: reel.thumbnailUrl || reel.thumbnail,
                        type: 'video' as const,
                        text: reel.text,
                        songTitle: reel.songTitle,
                        songArtist: reel.songArtist,
                        songUrl: reel.songUrl
                      };
                      return (
                        <StoryItem 
                          key={`fallback-story-${reel.id}`} 
                          story={storyObj}
                          onClick={() => setViewingStory(storyObj)} 
                        />
                      );
                    });
                  })()}
                  {/* Fallback aesthetic stories from Admin Curated Picks or Photo Lab when empty */}
                  {stories.length < 1 && (() => {
                    const curatedStories = (curatedFeedCfg?.curatedStories || []).map((cs) => ({
                      id: `curated-st-${cs.id}`,
                      authorId: 'ennvo_aesthetic',
                      authorName: cs.authorName || cs.category || 'Ennvo Aesthetic',
                      authorAvatar: cs.thumbUrl || cs.imageUrl,
                      mediaUrl: cs.mediaType === 'video' ? cs.videoUrl || cs.imageUrl : cs.imageUrl,
                      thumbnailUrl: cs.thumbUrl || cs.imageUrl,
                      type: cs.mediaType === 'video' ? ('video' as const) : ('image' as const),
                      text: cs.title,
                    }));
                    const photoFallbackStories = curatedStories.length > 0
                      ? curatedStories
                      : photoLabFeedItems
                          .filter((p) => !p.isVideo && (p.url || p.thumbUrl))
                          .slice(0, 6)
                          .map((p) => ({
                            id: `pl-st-${p.id}`,
                            authorId: 'ennvo_aesthetic',
                            authorName: (p.category || 'Aesthetic').replace(/^\w/, (c) => c.toUpperCase()),
                            authorAvatar: p.thumbUrl || p.url,
                            mediaUrl: p.url || p.thumbUrl,
                            thumbnailUrl: p.thumbUrl || p.url,
                            type: 'image' as const,
                            text: p.title,
                          }));
                    return photoFallbackStories.map((st) => (
                      <StoryItem
                        key={st.id}
                        story={st}
                        onClick={() => setViewingStory(st)}
                      />
                    ));
                  })()}
                </div>
              )}
            </div>



            {/* 2. Feed Posts List (matching Screen 3) */}
            <div className="flex flex-col space-y-6 sm:space-y-7 pb-20">
              {isFeedLoading && posts.length === 0 ? (
                <div className="space-y-6 sm:space-y-7">
                  <FacebookPostSkeleton dark={appTheme === 'dark'} hasMedia={true} />
                  <FacebookPostSkeleton dark={appTheme === 'dark'} hasMedia={true} />
                  <FacebookPostSkeleton dark={appTheme === 'dark'} hasMedia={false} />
                </div>
              ) : (
                <div className="space-y-6 sm:space-y-7">
                  {(() => {
                    const adminItems: PhotoLabItem[] = (curatedFeedCfg?.curatedFeedPosts || []).map((c) => ({
                      id: c.id,
                      title: c.title,
                      description: c.title,
                      photographer: c.authorName || 'Ennvo Curated',
                      url: c.imageUrl,
                      thumbUrl: c.thumbUrl || c.imageUrl,
                      width: 1080,
                      height: 1350,
                      color: '#0a84ff',
                      isVideo: c.mediaType === 'video',
                      videoUrl: c.videoUrl || '',
                      videoHlsUrl: c.videoHlsUrl || '',
                      aspect: '4 / 5',
                      category: (c.category as any) || 'aesthetic',
                      source: 'curated',
                      tags: [c.category || 'aesthetic'],
                    }));
                    const weavePool = curatedFeedCfg?.enabled === false
                      ? []
                      : [...adminItems, ...photoLabFeedItems];
                    const interval = Math.max(2, curatedFeedCfg?.injectEveryNPosts || 4);

                    return (
                      <>
                        {posts.slice(0, visiblePostsCount).map((post, index) => {
                          const shouldWeavePhotoLab =
                            weavePool.length > 0 && (index + 1) % interval === 0;
                          const wovenItem = shouldWeavePhotoLab
                            ? weavePool[Math.floor(index / interval) % weavePool.length]
                            : null;
                          return (
                            <React.Fragment key={post.id}>
                              <PostItem post={post} />
                              {index === 1 && <SuggestedAccounts />}
                              {wovenItem && <PhotoLabFeedCard item={wovenItem} />}
                            </React.Fragment>
                          );
                        })}

                        {/* Aesthetic Photo Lab & Admin-Curated discovery continuation below real posts */}
                        {visiblePostsCount >= posts.length && weavePool.length > 0 && (
                          <div className="space-y-6 sm:space-y-7 pt-2">
                            {weavePool.slice(0, Math.min(10, Math.max(4, weavePool.length))).map((item) => (
                              <PhotoLabFeedCard key={`tail-pl-${item.id}`} item={item} />
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Infinite scroll bottom loader when user reaches bottom of feed */}
                  {visiblePostsCount < posts.length && (
                    <div className="pt-1">
                      <FacebookPostSkeleton dark={appTheme === 'dark'} hasMedia={true} />
                    </div>
                  )}

                  {posts.length === 0 && photoLabFeedItems.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-20 text-gray-400 dark:text-gray-500">
                      <Globe className="w-12 h-12 mb-3 opacity-30" />
                      <p className="font-medium text-sm">No posts yet. Share something with your friends!</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* PC Right Side Panel */}
          <RightPanel />
        </div>

        {/* Create Post Modal */}
        <CreatePostModal
          isOpen={showCreatePost}
          onClose={() => setShowCreatePost(false)}
        />

        {/* Story Camera Overlay */}
        {showCreateStory && (
          <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col items-center justify-center p-4">
            {storyPreview ? (
              <div className="relative w-full max-w-sm max-h-[85vh] h-full overflow-hidden flex flex-col bg-black rounded-3xl border border-white/20">
                <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start z-10 bg-gradient-to-b from-black/50 to-transparent">
                  <button onClick={() => { setStoryPreview(null); setStoryFile(null); }} className="p-2 text-white bg-black/40 rounded-full cursor-pointer">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <div className="flex-1 flex items-center justify-center min-h-0 bg-black">
                  {storyFile?.type.startsWith('video') ? (
                    <video src={storyPreview} poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" className="max-w-full max-h-full" autoPlay loop muted playsInline />
                  ) : (
                    <img src={storyPreview} className="max-w-full max-h-full object-contain" alt="Story preview" />
                  )}
                </div>
                <div className="p-4 bg-black flex justify-between items-center shrink-0 z-10 border-t border-white/10">
                  <button onClick={() => { setStoryPreview(null); setStoryFile(null); }} className="px-6 py-2.5 bg-gray-800 text-white rounded-full font-medium cursor-pointer">
                    Discard
                  </button>
                  <button onClick={confirmCreateStory} disabled={loading} className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-full font-semibold flex items-center space-x-2 transition-colors cursor-pointer">
                    {loading ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>Post</span>
                        <ChevronRight className="w-5 h-5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative w-full max-w-sm max-h-[85vh] h-full overflow-hidden bg-black rounded-3xl border border-white/20">
                <video 
                  autoPlay 
                  playsInline 
                  muted 
                  poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" 
                  className="absolute inset-0 w-full h-full object-cover" 
                  ref={(ref) => { 
                    if (ref && !ref.srcObject) { 
                      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true })
                        .then(stream => { ref.srcObject = stream; })
                        .catch(err => console.error("Camera access denied:", err)); 
                    } 
                  }} 
                />
                <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start z-10 bg-gradient-to-b from-black/50 to-transparent pt-safe">
                  <button onClick={() => setShowCreateStory(false)} className="p-2 text-white cursor-pointer"><X className="w-7 h-7" /></button>
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-col items-center z-10 bg-gradient-to-t from-black/80 via-black/40 to-transparent pb-safe">
                  <div className="flex items-center justify-between w-full px-4">
                    <div className="flex flex-col items-center">
                      <div className="w-10 h-10 rounded-xl bg-gray-800 border border-gray-600 overflow-hidden relative">
                        <input type="file" accept="image/*,video/*" className="absolute inset-0 opacity-0 cursor-pointer z-10" onChange={handleCreateStory} />
                        <img src="https://picsum.photos/seed/gallery/100/100" className="w-full h-full object-cover" alt="Gallery" />
                      </div>
                      <span className="text-white text-[11px] font-normal mt-2">Upload</span>
                    </div>
                    <div className="relative">
                      <input type="file" accept="image/*,video/*" className="absolute inset-0 opacity-0 cursor-pointer z-10" onChange={handleCreateStory} />
                      <button className="w-18 h-18 rounded-full border-4 border-white/50 flex items-center justify-center transition-transform bg-white/20 cursor-pointer">
                        <div className="w-14 h-14 bg-white rounded-full"></div>
                      </button>
                    </div>
                    <div className="w-10 h-10 opacity-0" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
