import React, { memo, useRef, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Film, Image as ImageIcon, Music2, Sparkles } from 'lucide-react';
import { useAppStore } from '../store';
import {
  NavHomeIcon,
  NavFeedIcon,
  NavSearchIcon,
  NavMessageIcon,
  NavNotificationIcon,
  NavCreateIcon,
  NavProfileIcon,
  NavSettingsIcon,
} from './NavIcons';

/** Warm the page chunk on hover / touch-down so the click is instant. */
const prefetchPage = (id: string) => {
  switch (id) {
    case 'home': import('../pages/Reels').catch(() => {}); break;
    case 'reels': import('../pages/Home').catch(() => {}); break;
    case 'messages': import('../pages/Messages').catch(() => {}); break;
    case 'profile': import('../pages/Profile').catch(() => {}); break;
    case 'notifications': import('../pages/Notifications').catch(() => {}); break;
    case 'search': import('../pages/SearchPage').catch(() => {}); break;
    case 'settings': import('../pages/Settings').catch(() => {}); break;
    case 'song-lab': import('../pages/SongLab').catch(() => {}); break;
    case 'photo-lab': import('../pages/PhotoLab').catch(() => {}); break;
    default: break;
  }
};

const Sidebar = memo(({ currentPage }: { currentPage: string }) => {
  const currentUser = useAppStore((state) => state.currentUser);
  const pushPage = useAppStore((state) => state.pushPage);
  const notificationCount = useAppStore((state) => state.notificationCount);
  const messageCount = useAppStore((state) => state.messageCount);
  const setViewingUser = useAppStore((state) => state.setViewingUser);
  const setShowReelCamera = useAppStore((state) => state.setShowReelCamera);
  const setSelectedCreateMode = useAppStore((state) => state.setSelectedCreateMode);
  const appTheme = useAppStore((state) => state.appTheme);

  const dockRef = useRef<HTMLDivElement>(null);
  const lastClickRef = useRef<{ [key: string]: number }>({});
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const createBtnRef = useRef<HTMLButtonElement>(null);
  const [createMenuPos, setCreateMenuPos] = useState<{ top: number; left: number } | null>(null);

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const updateCreateMenuPos = useCallback(() => {
    if (!createBtnRef.current || typeof window === 'undefined') return;
    const rect = createBtnRef.current.getBoundingClientRect();
    const menuHeight = 196;
    const menuWidth = 196;
    const top = Math.max(12, Math.min(window.innerHeight - menuHeight - 12, rect.top + rect.height / 2 - menuHeight / 2));
    const left = Math.min(window.innerWidth - menuWidth - 12, rect.right + 12);
    setCreateMenuPos({ top: Math.round(top), left: Math.round(left) });
  }, []);

  useEffect(() => {
    if (!showCreateMenu) return;
    updateCreateMenuPos();
    const rafId = window.requestAnimationFrame(updateCreateMenuPos);
    const timerId = window.setTimeout(updateCreateMenuPos, 210);
    window.addEventListener('resize', updateCreateMenuPos);
    let observer: ResizeObserver | null = null;
    if (dockRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateCreateMenuPos);
      observer.observe(dockRef.current);
    }
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (createMenuRef.current && createMenuRef.current.contains(target)) ||
        (createBtnRef.current && createBtnRef.current.contains(target))
      ) {
        return;
      }
      setShowCreateMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', updateCreateMenuPos);
      observer?.disconnect();
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showCreateMenu, updateCreateMenuPos]);

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isPointerDownRef = useRef(false);
  const startYRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const navItems: Array<{
    id: string;
    label: string;
    icon: any;
    badge?: number;
    isLucide?: boolean;
    accentColor?: string;
  }> = [
    { id: 'home', label: 'Home', icon: NavHomeIcon },
    { id: 'reels', label: 'Feed', icon: NavFeedIcon },
    { id: 'song-lab', label: 'Song Lab', icon: Music2, isLucide: true, accentColor: '#0a84ff' },
    { id: 'photo-lab', label: 'Photo Lab', icon: ImageIcon, isLucide: true, accentColor: '#38bdf8' },
    { id: 'search', label: 'Search', icon: NavSearchIcon },
    { id: 'messages', label: 'Inbox', icon: NavMessageIcon, badge: messageCount },
    { id: 'notifications', label: 'Notifications', icon: NavNotificationIcon, badge: notificationCount },
    { id: 'create', label: 'Create', icon: NavCreateIcon },
    { id: 'profile', label: 'Profile', icon: NavProfileIcon },
  ];

  const handleNavigate = useCallback(
    (pageId: string) => {
      if (pageId === 'create') {
        setShowCreateMenu((prev) => !prev);
        return;
      }

      setShowCreateMenu(false);
      const now = Date.now();
      const lastClick = lastClickRef.current[pageId] || 0;
      const isDoubleClick = now - lastClick < 320;
      lastClickRef.current[pageId] = now;

      if (pageId === 'profile') setViewingUser(null);

      if (isDoubleClick) {
        if (pageId === 'home' && currentPage === 'home') {
          document.getElementById('global-reels-container')?.scrollTo({ top: 0, behavior: 'smooth' });
          window.dispatchEvent(new Event('refreshReels'));
        } else if (pageId === 'reels' && currentPage === 'reels') {
          const homeTarget = document.getElementById('home-scroll-container');
          if (homeTarget) homeTarget.scrollTo({ top: 0, behavior: 'smooth' });
          else window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }

      pushPage(pageId as any);
    },
    [currentPage, pushPage, setViewingUser]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    isPointerDownRef.current = true;
    startYRef.current = e.clientY;
    hasDraggedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current || !dockRef.current) return;
    const dy = e.clientY - startYRef.current;

    if (!hasDraggedRef.current && Math.abs(dy) > 7) {
      hasDraggedRef.current = true;
      setIsDragging(true);
      try {
        dockRef.current.setPointerCapture?.(e.pointerId);
      } catch {}
    }

    if (hasDraggedRef.current) {
      const itemsContainer = dockRef.current.querySelector('.ultra-glass-pc-items');
      if (itemsContainer) {
        const rect = itemsContainer.getBoundingClientRect();
        const totalItems = navItems.length;
        const itemHeight = rect.height / totalItems;
        const relativeY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
        const currentSlot = Math.min(totalItems - 1, Math.max(0, Math.floor(relativeY / itemHeight)));
        if (currentSlot !== hoverIndex) {
          setHoverIndex(currentSlot);
          try {
            window.navigator?.vibrate?.(6);
          } catch {}
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    try {
      if (dockRef.current?.hasPointerCapture?.(e.pointerId)) {
        dockRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {}
    if (hasDraggedRef.current && hoverIndex !== null) {
      const targetItem = navItems[hoverIndex];
      if (targetItem) handleNavigate(targetItem.id);
    }
    setIsDragging(false);
    setHoverIndex(null);
    hasDraggedRef.current = false;
  };

  const handlePointerCancel = () => {
    isPointerDownRef.current = false;
    setIsDragging(false);
    setHoverIndex(null);
    hasDraggedRef.current = false;
  };

  if (!isDesktop) return null;

  const isDarkDock = appTheme === 'dark';
  const expanded = isExpanded || showCreateMenu;

  return (
    <aside
      ref={dockRef}
      onMouseEnter={() => setIsExpanded(true)}
      onMouseLeave={() => setIsExpanded(false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className={`ultra-glass-pc-dock hidden md:flex flex-col justify-between ${
        isDarkDock ? 'dark-mode' : ''
      } ${expanded ? 'is-expanded' : ''}`}
      style={{ cursor: isDragging ? 'grabbing' : 'default' }}
      aria-label="Desktop Navigation"
    >
      {/* Top Ennvo Brand Logo */}
      <button
        type="button"
        onClick={() => handleNavigate('home')}
        className="ultra-glass-pc-item group shrink-0"
        title="Ennvo Home"
        aria-label="Ennvo Home"
      >
        <span className="relative w-11 h-11 flex items-center justify-center shrink-0">
          <span className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center bg-[#0a84ff]/10">
            <img
              src="/images/ennvo-circle-192.png?v=8"
              alt="Ennvo"
              loading="eager"
              decoding="async"
              className="w-full h-full object-contain scale-[0.94]"
            />
          </span>
        </span>
        <span className="ultra-glass-pc-label font-brand text-[20px] font-semibold tracking-[-0.04em] lowercase text-slate-900 dark:text-white">
          ennvo
        </span>
      </button>

      {/* Navigation Items (Expand smoothly on hover with labels) */}
      <div className="ultra-glass-pc-items flex flex-col w-full py-1.5 gap-1.5">
        {navItems.map((item, index) => {
          const isActive = currentPage === item.id;
          const isHoveredInDrag = isDragging && hoverIndex === index;
          const Icon = item.icon;
          const activeColor = item.accentColor || '#0a84ff';

          return (
            <div key={item.id} className="relative w-full">
              <button
                ref={item.id === 'create' ? createBtnRef : undefined}
                type="button"
                onClick={() => {
                  if (!hasDraggedRef.current) handleNavigate(item.id);
                }}
                onPointerEnter={() => prefetchPage(item.id)}
                onPointerDown={() => prefetchPage(item.id)}
                aria-expanded={item.id === 'create' ? showCreateMenu : undefined}
                aria-haspopup={item.id === 'create' ? 'menu' : undefined}
                className={`ultra-glass-pc-item group ${
                  isActive || (item.id === 'create' && showCreateMenu) ? 'active' : ''
                } ${isHoveredInDrag ? 'is-drag-hovered' : ''}`}
                aria-label={item.label}
              >
                <span className="relative w-11 h-11 flex items-center justify-center shrink-0">
                  {item.id === 'profile' && currentUser?.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt="Profile"
                      loading="lazy"
                      decoding="async"
                      className={`w-[28px] h-[28px] rounded-full object-cover border-2 transition-transform duration-200 ${
                        isActive ? 'border-[#0a84ff] scale-110 ring-2 ring-[#0a84ff]/25' : 'border-transparent'
                      }`}
                    />
                  ) : item.isLucide ? (
                    <Icon
                      size={22}
                      strokeWidth={isActive ? 2.3 : 1.9}
                      style={isActive ? { color: activeColor, stroke: activeColor } : undefined}
                      className={`ultra-glass-pc-icon ${
                        isActive
                          ? 'scale-105'
                          : isDarkDock
                          ? 'text-white/70 stroke-white/70 group-hover:text-white'
                          : 'text-slate-600 stroke-slate-600 group-hover:text-slate-900'
                      }`}
                    />
                  ) : (
                    <Icon
                      size={22}
                      filled={isActive || (item.id === 'create' && showCreateMenu)}
                      outlineOnly
                      className={`ultra-glass-pc-icon ${
                        isActive || (item.id === 'create' && showCreateMenu)
                          ? 'text-[#0a84ff] stroke-[#0a84ff] scale-105'
                          : isDarkDock
                          ? 'text-white/70 stroke-white/70 group-hover:text-white'
                          : 'text-slate-600 stroke-slate-600 group-hover:text-slate-900'
                      }`}
                    />
                  )}

                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute top-1.5 right-1.5 bg-[#0a84ff] text-white text-[9.5px] font-semibold min-w-[16px] h-[16px] rounded-full flex items-center justify-center border-2 border-white dark:border-[#181c24] shadow-xs px-0.5 pointer-events-none">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>

                <span
                  className={`ultra-glass-pc-label text-[13.5px] font-medium whitespace-nowrap ${
                    isActive
                      ? 'text-slate-950 dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-white/75 group-hover:text-slate-950 dark:group-hover:text-white'
                  }`}
                >
                  {item.label}
                </span>
              </button>

              {/* PC Create Options Flyout (portaled outside overflow-y dock so never clipped) */}
              {item.id === 'create' &&
                showCreateMenu &&
                createMenuPos &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    ref={createMenuRef}
                    role="menu"
                    aria-label="Create New"
                    style={{ top: createMenuPos.top, left: createMenuPos.left }}
                    className="fixed z-[9999] w-48 rounded-[22px] p-2 bg-white/95 dark:bg-[#141821]/95 backdrop-blur-2xl border border-slate-200/80 dark:border-white/15 shadow-[0_14px_36px_rgba(15,23,42,0.28)] flex flex-col space-y-1"
                  >
                    <div className="px-3 py-1.5 border-b border-gray-100/80 dark:border-white/10 mb-0.5">
                      <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wider">Create New</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCreateMenu(false);
                        setSelectedCreateMode('reel');
                        setShowReelCamera(true);
                      }}
                      className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium cursor-pointer text-left"
                    >
                      <div className="w-7 h-7 rounded-lg bg-purple-100/70 dark:bg-purple-500/20 text-purple-600 dark:text-purple-300 flex items-center justify-center">
                        <Film className="w-3.5 h-3.5" />
                      </div>
                      <span>Reel</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCreateMenu(false);
                        setSelectedCreateMode('post');
                        pushPage('create');
                      }}
                      className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium cursor-pointer text-left"
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-100/70 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 flex items-center justify-center">
                        <ImageIcon className="w-3.5 h-3.5" />
                      </div>
                      <span>Post</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCreateMenu(false);
                        setSelectedCreateMode('story');
                        setShowReelCamera(true);
                      }}
                      className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium cursor-pointer text-left"
                    >
                      <div className="w-7 h-7 rounded-lg bg-amber-100/70 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                      <span>Story</span>
                    </button>
                  </div>,
                  document.body
                )}
            </div>
          );
        })}
      </div>

      {/* Bottom Settings */}
      <div className="pt-1.5 mt-1 border-t border-black/5 dark:border-white/10 w-full shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('settings')}
          onPointerEnter={() => prefetchPage('settings')}
          className={`ultra-glass-pc-item group ${currentPage === 'settings' ? 'active' : ''}`}
          aria-label="Settings"
        >
          <span className="relative w-11 h-11 flex items-center justify-center shrink-0">
            <NavSettingsIcon
              size={22}
              filled={currentPage === 'settings'}
              outlineOnly
              className={`ultra-glass-pc-icon ${
                currentPage === 'settings'
                  ? 'text-[#0a84ff] stroke-[#0a84ff] scale-105'
                  : isDarkDock
                  ? 'text-white/70 stroke-white/70 group-hover:text-white'
                  : 'text-slate-600 stroke-slate-600 group-hover:text-slate-900'
              }`}
            />
          </span>
          <span
            className={`ultra-glass-pc-label text-[13.5px] font-medium whitespace-nowrap ${
              currentPage === 'settings'
                ? 'text-slate-950 dark:text-white font-semibold'
                : 'text-slate-600 dark:text-white/75 group-hover:text-slate-950 dark:group-hover:text-white'
            }`}
          >
            Settings
          </span>
        </button>
      </div>
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

export default Sidebar;
