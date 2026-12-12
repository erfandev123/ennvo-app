import React, { memo, useRef, useState, useCallback, useEffect } from 'react';
import { Film, Image as ImageIcon, Sparkles } from 'lucide-react';
import { useAppStore } from '../store';
import { 
  NavHomeIcon, 
  NavFeedIcon, 
  NavSearchIcon, 
  NavMessageIcon, 
  NavNotificationIcon, 
  NavCreateIcon, 
  NavProfileIcon, 
  NavSettingsIcon 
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
    default: break;
  }
};

const Sidebar = memo(({ currentPage }: { currentPage: string }) => {
  const currentUser = useAppStore(state => state.currentUser);
  const pushPage = useAppStore(state => state.pushPage);
  const notificationCount = useAppStore(state => state.notificationCount);
  const messageCount = useAppStore(state => state.messageCount);
  const setViewingUser = useAppStore(state => state.setViewingUser);
  const setShowCreatePost = useAppStore(state => state.setShowCreatePost);
  const setShowReelCamera = useAppStore(state => state.setShowReelCamera);
  const setSelectedCreateMode = useAppStore(state => state.setSelectedCreateMode);
  const appTheme = useAppStore(state => state.appTheme);

  const dockRef = useRef<HTMLDivElement>(null);
  const lastClickRef = useRef<{ [key: string]: number }>({});
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);

  // Responsive desktop detection - strictly never render on mobile viewports
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' ? window.innerWidth >= 768 : true);

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close create menu when clicking outside
  useEffect(() => {
    if (!showCreateMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setShowCreateMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showCreateMenu]);
  
  // Drag-to-navigate state & refs (smooth vertical drag pointer tracking)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isPointerDownRef = useRef(false);
  const startYRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const navItems = [
    { id: 'home', label: 'Home', icon: NavHomeIcon },
    { id: 'reels', label: 'Feed', icon: NavFeedIcon },
    { id: 'search', label: 'Search', icon: NavSearchIcon },
    { id: 'messages', label: 'Inbox', icon: NavMessageIcon, badge: messageCount },
    { id: 'notifications', label: 'Notifications', icon: NavNotificationIcon, badge: notificationCount },
    { id: 'create', label: 'Create', icon: NavCreateIcon },
    { id: 'profile', label: 'Profile', icon: NavProfileIcon },
  ];

  const handleNavigate = useCallback((pageId: string) => {
    if (pageId === 'create') {
      setShowCreateMenu(prev => !prev);
      return;
    }

    setShowCreateMenu(false);
    const now = Date.now();
    const lastClick = lastClickRef.current[pageId] || 0;
    const isDoubleClick = now - lastClick < 320;
    lastClickRef.current[pageId] = now;

    if (pageId === 'profile') {
      setViewingUser(null);
    }

    if (isDoubleClick) {
      if (pageId === 'home' && currentPage === 'home') {
        document.getElementById('global-reels-container')?.scrollTo({ top: 0, behavior: 'smooth' });
        window.dispatchEvent(new Event('refreshReels'));
      } else if (pageId === 'reels' && currentPage === 'reels') {
        const homeTarget = document.getElementById('home-scroll-container');
        if (homeTarget) {
          homeTarget.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }

    pushPage(pageId as any);
  }, [currentPage, pushPage, setViewingUser]);

  // Pointer drag gestures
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
      if (dockRef.current.setPointerCapture) {
        try {
          dockRef.current.setPointerCapture(e.pointerId);
        } catch (err) {}
      }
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
          if (typeof window !== 'undefined' && window.navigator?.vibrate) {
            try { window.navigator.vibrate(6); } catch (err) {}
          }
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;

    if (dockRef.current && dockRef.current.hasPointerCapture && dockRef.current.hasPointerCapture(e.pointerId)) {
      try {
        dockRef.current.releasePointerCapture(e.pointerId);
      } catch (err) {}
    }

    if (hasDraggedRef.current && hoverIndex !== null) {
      const targetItem = navItems[hoverIndex];
      if (targetItem) {
        handleNavigate(targetItem.id);
      }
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

  return (
    <aside
      ref={dockRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      className={`ultra-glass-pc-dock hidden md:flex flex-col items-center justify-between ${isDarkDock ? 'dark-mode' : ''}`}
      style={{
        cursor: isDragging ? 'grabbing' : 'default',
      }}
      aria-label="Desktop Navigation"
    >
      {/* Top Ennvo Brand Logo */}
      <div 
        onClick={() => handleNavigate('home')}
        className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-transform duration-200 mb-1 group relative"
        title="Ennvo Home"
      >
        <img 
          src="/icon-192.png?v=5" 
          alt="Ennvo" 
          loading="eager" 
          decoding="async" 
          className="w-10 h-10 rounded-full object-cover shadow-xs ring-1 ring-white/80 bg-white" 
        />
        <span className="absolute left-full ml-3 px-2.5 py-1 bg-slate-900/90 text-white text-[11px] font-medium rounded-xl pointer-events-none opacity-0 group-hover:opacity-100 -translate-x-1 group-hover:translate-x-0 transition-all duration-200 shadow-md backdrop-blur-md whitespace-nowrap z-50">
          Ennvo
        </span>
      </div>

      {/* Navigation Items (Vertical Stack) */}
      <div className="ultra-glass-pc-items flex flex-col items-center w-full py-1">
        {navItems.map((item, index) => {
          const isActive = currentPage === item.id;
          const isHoveredInDrag = isDragging && hoverIndex === index;
          const Icon = item.icon;

          return (
            <div key={item.id} className="relative flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  if (!hasDraggedRef.current) {
                    handleNavigate(item.id);
                  }
                }}
                onPointerEnter={() => prefetchPage(item.id)}
                onPointerDown={() => prefetchPage(item.id)}
                className={`ultra-glass-pc-item group ${isActive || (item.id === 'create' && showCreateMenu) ? 'active' : ''} ${isHoveredInDrag ? 'is-drag-hovered' : ''}`}
                aria-label={item.label}
                style={{
                  // Explicitly no background behind active icon
                  backgroundColor: 'transparent',
                  border: 'none',
                }}
              >
                {/* Profile Avatar or Vector Icon */}
                {item.id === 'profile' && currentUser?.avatar ? (
                  <div className="relative">
                    <img
                      src={currentUser.avatar}
                      alt="Profile"
                      loading="lazy"
                      decoding="async"
                      className={`w-[25px] h-[25px] rounded-full object-cover border-2 transition-all duration-200 ${
                        isActive 
                          ? 'border-[#0a84ff] scale-110 ring-2 ring-[#0a84ff]/25'
                          : 'border-transparent'
                      }`}
                    />
                  </div>
                ) : (
                  <Icon
                    size={22}
                    filled={isActive || (item.id === 'create' && showCreateMenu)}
                    outlineOnly
                    className={`ultra-glass-pc-icon ${
                      isActive || (item.id === 'create' && showCreateMenu)
                        ? 'text-[#0a84ff] stroke-[#0a84ff] scale-110'
                        : (isDarkDock ? 'text-white/65 stroke-white/65 group-hover:text-neutral-200' : 'text-slate-500 stroke-slate-500 group-hover:text-slate-900')
                    }`}
                  />
                )}

                {/* Notification / Message Badge */}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-1.5 right-1.5 bg-[#0a84ff] text-white text-[10px] font-medium min-w-[17px] h-[17px] rounded-full flex items-center justify-center border-2 border-white shadow-xs px-0.5 pointer-events-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}

                {/* Liquid Glass Floating Tooltip */}
                {!showCreateMenu && (
                  <span className="absolute left-full ml-3 px-2.5 py-1 bg-slate-900/85 text-white text-[12px] font-normal rounded-xl pointer-events-none opacity-0 group-hover:opacity-100 -translate-x-1 group-hover:translate-x-0 transition-all duration-200 shadow-sm backdrop-blur-md whitespace-nowrap z-50">
                    {item.label}
                  </span>
                )}
              </button>

              {/* PC Create Options Flyout (Reels, Post, Story) */}
              {item.id === 'create' && showCreateMenu && (
                <div
                  ref={createMenuRef}
                  className="absolute left-full ml-4 top-1/2 -translate-y-1/2 z-[100] w-48 rounded-[24px] p-2 bg-white/85 dark:bg-neutral-900/85 backdrop-blur-2xl border border-white/80 dark:border-white/15 shadow-[0_12px_32px_rgba(15,23,42,0.12)] flex flex-col space-y-1 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-3 py-1.5 border-b border-gray-100/80 dark:border-white/10 mb-0.5">
                    <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wider">Create New</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setSelectedCreateMode('reel');
                      setShowReelCamera(true);
                    }}
                    className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium group/item cursor-pointer text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-purple-100/70 dark:bg-purple-500/20 text-purple-600 dark:text-purple-300 flex items-center justify-center group-hover/item:scale-110 transition-transform">
                      <Film className="w-3.5 h-3.5" />
                    </div>
                    <span>Reel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setSelectedCreateMode('post');
                      pushPage('create');
                    }}
                    className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium group/item cursor-pointer text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-blue-100/70 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 flex items-center justify-center group-hover/item:scale-110 transition-transform">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </div>
                    <span>Post</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setSelectedCreateMode('story');
                      setShowReelCamera(true);
                    }}
                    className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-sky-50 dark:hover:bg-white/10 text-gray-700 dark:text-neutral-200 hover:text-[#0a84ff] transition-all text-xs font-medium group/item cursor-pointer text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100/70 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center group-hover/item:scale-110 transition-transform">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <span>Story</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Settings Button */}
      <div className="pt-1 mt-1 border-t border-black/5 dark:border-white/10 w-full flex justify-center">
        <button
          type="button"
          onClick={() => handleNavigate('settings')}
          className={`ultra-glass-pc-item group ${currentPage === 'settings' ? 'active' : ''}`}
          aria-label="Settings"
          style={{ backgroundColor: 'transparent', border: 'none' }}
        >
          <NavSettingsIcon 
            size={22}
            filled={currentPage === 'settings'}
            outlineOnly
            className={`ultra-glass-pc-icon ${
              currentPage === 'settings'
                ? 'text-[#0a84ff] stroke-[#0a84ff] scale-110'
                : (isDarkDock ? 'text-white/65 stroke-white/65 group-hover:text-neutral-200' : 'text-slate-500 stroke-slate-500 group-hover:text-slate-900')
            }`} 
          />
          <span className="absolute left-full ml-3 px-2.5 py-1 bg-slate-900/85 text-white text-[12px] font-normal rounded-xl pointer-events-none opacity-0 group-hover:opacity-100 -translate-x-1 group-hover:translate-x-0 transition-all duration-200 shadow-sm backdrop-blur-md whitespace-nowrap z-50">
            Settings
          </span>
        </button>
      </div>
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

export default Sidebar;
