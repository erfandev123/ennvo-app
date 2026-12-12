import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, UserX, Search, Loader2, Check, Shield, AlertTriangle
} from 'lucide-react';
import { useAppStore } from '../../store';
import { db } from '../../firebase';
import { collection, query, where, getDocs, onSnapshot } from 'firebase/firestore';
import { blockUser, unblockUser, getBlockedUsersList } from '../../services/followService';
import { useShallow } from 'zustand/react/shallow';

interface BlockedAccountsScreenProps {
  onBack: () => void;
}

interface BlockedItem {
  uid: string;
  name?: string;
  username?: string;
  avatar?: string;
  blockedAt?: any;
}

const isDemoUid = (uid?: string | null) =>
  typeof uid === 'string' && (uid.startsWith('demo-') || uid.startsWith('demo_'));

export const BlockedAccountsScreen: React.FC<BlockedAccountsScreenProps> = ({ onBack }) => {
  const { currentUser } = useAppStore(useShallow((s: any) => ({ currentUser: s.currentUser })));

  const [blockedList, setBlockedList] = useState<BlockedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [blockInput, setBlockInput] = useState('');
  const [isBlocking, setIsBlocking] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setLoading(false);
      return;
    }

    const storageKey = `ennvo_blocked_${currentUser.uid}`;

    if (isDemoUid(currentUser.uid)) {
      try {
        const saved = localStorage.getItem(storageKey);
        setBlockedList(saved ? JSON.parse(saved) : []);
      } catch {
        setBlockedList([]);
      }
      setLoading(false);
      return;
    }

    const loadBlocked = async () => {
      try {
        const list = await getBlockedUsersList(currentUser.uid);
        if (list && list.length > 0) {
          setBlockedList(list);
        } else {
          try {
            const saved = localStorage.getItem(storageKey);
            setBlockedList(saved ? JSON.parse(saved) : []);
          } catch {
            setBlockedList([]);
          }
        }
      } catch (err) {
        console.error('Error fetching blocked accounts:', err);
      } finally {
        setLoading(false);
      }
    };

    loadBlocked();

    const unsub = onSnapshot(
      collection(db, 'users', currentUser.uid, 'blockedUsers'),
      (snap) => {
        const items = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
        setBlockedList(items);
        try {
          localStorage.setItem(storageKey, JSON.stringify(items));
        } catch {}
      },
      () => {}
    );

    return () => unsub();
  }, [currentUser]);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setActionNotice({ type, text });
    setTimeout(() => setActionNotice(null), 3200);
  };

  const handleUnblock = async (targetUid: string, targetName?: string) => {
    if (!currentUser) return;
    try {
      if (!isDemoUid(currentUser.uid)) {
        await unblockUser(currentUser.uid, targetUid);
      }
      const next = blockedList.filter((item) => item.uid !== targetUid);
      setBlockedList(next);
      try {
        localStorage.setItem(`ennvo_blocked_${currentUser.uid}`, JSON.stringify(next));
      } catch {}
      showNotice('ok', `Unblocked ${targetName || 'user'} successfully.`);
    } catch (err) {
      console.error('Failed to unblock user:', err);
      showNotice('err', 'Failed to unblock user. Please try again.');
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = blockInput.trim().toLowerCase().replace('@', '');
    if (!clean || !currentUser) return;

    if (clean === (currentUser.username || '').toLowerCase().replace('@', '')) {
      showNotice('err', 'You cannot block your own account.');
      return;
    }

    if (blockedList.some((u) => (u.username || '').toLowerCase().replace('@', '') === clean)) {
      showNotice('err', `@${clean} is already in your blocked list.`);
      return;
    }

    setIsBlocking(true);
    try {
      let targetUid = `blocked_${Date.now()}`;
      let targetName = `@${clean}`;
      let targetAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(clean)}&background=0a84ff&color=fff`;

      if (!isDemoUid(currentUser.uid)) {
        const q = query(collection(db, 'users'), where('username', '==', clean));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const docObj = snap.docs[0];
          targetUid = docObj.id;
          const d = docObj.data();
          targetName = d.name || targetName;
          targetAvatar = d.avatar || targetAvatar;
        }
        await blockUser(currentUser.uid, targetUid, {
          name: targetName,
          username: clean,
          avatar: targetAvatar,
        });
      }

      const next = [{ uid: targetUid, name: targetName, username: clean, avatar: targetAvatar, blockedAt: Date.now() }, ...blockedList];
      setBlockedList(next);
      try {
        localStorage.setItem(`ennvo_blocked_${currentUser.uid}`, JSON.stringify(next));
      } catch {}

      setBlockInput('');
      showNotice('ok', `Blocked @${clean}. They can no longer message you or view your content.`);
    } catch (err: any) {
      console.error('Failed to block user:', err);
      showNotice('err', err.message || 'Failed to block user.');
    } finally {
      setIsBlocking(false);
    }
  };

  const filteredList = blockedList.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (item.name || '').toLowerCase().includes(q) ||
      (item.username || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full flex flex-col pb-12">
      {/* Mobile Header */}
      <div className="md:hidden sticky top-0 z-20 bg-white/95 dark:bg-[#0b0d11]/95 backdrop-blur-md border-b border-slate-200/70 dark:border-white/[0.08] flex items-center px-4 pt-6 pb-3">
        <button
          onClick={onBack}
          type="button"
          className="p-1.5 -ml-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-full transition-colors cursor-pointer"
          title="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[16px] font-medium text-slate-900 dark:text-white ml-2">
          Blocked accounts
        </h1>
      </div>

      {/* Desktop Header */}
      <div className="hidden md:flex items-center justify-between pb-5 border-b border-slate-200/70 dark:border-white/[0.08]">
        <div>
          <h2 className="text-[20px] font-medium text-slate-900 dark:text-white tracking-tight">Blocked accounts</h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
            Blocked users cannot view your profile, posts, or message you
          </p>
        </div>
        <button
          onClick={onBack}
          type="button"
          className="text-[13px] font-medium text-[#0a84ff] hover:underline cursor-pointer"
        >
          Back to Privacy
        </button>
      </div>

      <div className="py-5 space-y-5 px-4 md:px-0">
        <div className="flex items-start gap-3 text-[13px] text-slate-500 dark:text-slate-400 pb-4 border-b border-slate-200/70 dark:border-white/[0.08]">
          <Shield className="w-4 h-4 text-[#0a84ff] shrink-0 mt-0.5" />
          <span>
            Once you block someone, they cannot find your profile, comment on your posts, or send you messages on Ennvo.
          </span>
        </div>

        {actionNotice && (
          <div
            className={`py-2.5 px-3 border-l-2 text-[13px] font-medium flex items-center gap-2 ${
              actionNotice.type === 'ok'
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            {actionNotice.type === 'ok' ? <Check className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{actionNotice.text}</span>
          </div>
        )}

        {/* Flat Quick Block Input */}
        <form onSubmit={handleAddBlock} className="pb-4 border-b border-slate-200/70 dark:border-white/[0.08]">
          <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400 mb-2">Block an Account</label>
          <div className="flex items-center gap-2.5">
            <div className="flex-1 flex items-center border-b border-slate-300 dark:border-white/20 focus-within:border-[#0a84ff] py-1.5 transition-colors">
              <span className="text-[14px] text-slate-400 mr-1">@</span>
              <input
                type="text"
                value={blockInput}
                onChange={(e) => setBlockInput(e.target.value)}
                placeholder="Enter username to block..."
                className="w-full text-[14px] font-normal text-slate-900 dark:text-white bg-transparent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isBlocking || !blockInput.trim()}
              className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[13px] font-medium transition-colors disabled:opacity-40 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {isBlocking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span>Block</span>}
            </button>
          </div>
        </form>

        {blockedList.length > 3 && (
          <div className="relative border-b border-slate-200/70 dark:border-white/[0.08] pb-3">
            <Search className="w-4 h-4 text-slate-400 absolute left-0 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search blocked accounts..."
              className="w-full pl-6 pr-2 py-1.5 bg-transparent text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        )}

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            <span className="text-[12.5px] text-slate-400">Loading blocked accounts...</span>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-400 flex items-center justify-center mx-auto">
              <UserX className="w-5 h-5" />
            </div>
            <p className="text-[14px] font-medium text-slate-900 dark:text-white">No blocked accounts</p>
            <p className="text-[12.5px] text-slate-400 max-w-xs mx-auto">
              {searchQuery ? 'No blocked users match your search.' : 'You have not blocked any accounts yet.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
            {filteredList.map((item) => (
              <div key={item.uid} className="flex items-center justify-between py-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.name || item.username || 'User')}&background=0a84ff&color=fff`}
                    alt={item.name || 'User'}
                    className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-slate-900 dark:text-white truncate">
                      {item.name || item.username || 'User'}
                    </p>
                    <p className="text-[12px] text-slate-400 truncate">
                      @{item.username || 'user'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleUnblock(item.uid, item.name || item.username)}
                  className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] font-medium text-[12.5px] transition-colors shrink-0 cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
