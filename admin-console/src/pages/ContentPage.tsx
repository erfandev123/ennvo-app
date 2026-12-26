import React, { useState, useEffect, useMemo } from 'react';
import {
  EyeOff,
  Eye,
  Trash2,
  Pin,
  Sparkles,
  Sliders,
  Rocket,
  Edit3,
  Search,
  RefreshCw,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  fetchContentList,
  moderateContentAction,
  editContentAction,
  fetchStoriesAdminList,
  deleteStoryAdminAction,
  fetchCommentsAdminList,
  deleteCommentAdminAction,
  formatAdminError,
} from '../services/adminService';
import { Language } from '../i18n';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { useAdminFeedback } from '../components/AdminFeedback';

export const ContentPage: React.FC<{ lang: Language }> = () => {
  const { notify, askConfirm } = useAdminFeedback();
  const [activeTab, setActiveTab] = useState<'all' | 'reels' | 'posts' | 'stories' | 'comments' | 'ranking'>('all');
  const [items, setItems] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [actionReason, setActionReason] = useState('');
  const [targetAction, setTargetAction] = useState<{
    id: string;
    postId?: string;
    kind?: 'post' | 'story' | 'comment';
    action: 'hide' | 'restore' | 'delete' | 'pin' | 'feature' | 'sensitive' | 'promote';
  } | null>(null);

  const [editingPost, setEditingPost] = useState<any | null>(null);
  const [editPostForm, setEditPostForm] = useState({
    text: '',
    privacy: 'public',
    category: '',
    reason: '',
  });

  const [rankingWeights, setRankingWeights] = useState({
    recencyWeight: 0.35,
    likesWeight: 0.25,
    commentsWeight: 0.25,
    sharesWeight: 0.15,
    boostList: '',
  });
  const [savingWeights, setSavingWeights] = useState(false);

  const loadContent = async () => {
    setLoading(true);
    try {
      if (activeTab === 'stories') {
        setStories(await fetchStoriesAdminList());
      } else if (activeTab === 'comments') {
        setComments(await fetchCommentsAdminList());
      } else {
        const filter = activeTab === 'reels' ? 'reel' : activeTab === 'posts' ? 'post' : 'all';
        setItems(await fetchContentList(filter as any));
      }
      setSelectedIds(new Set());
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadRankingConfig = async () => {
    try {
      const snap = await getDoc(doc(db, 'appConfig', 'ranking'));
      if (snap.exists()) {
        const d = snap.data();
        setRankingWeights({
          recencyWeight: d.recencyWeight ?? 0.35,
          likesWeight: d.likesWeight ?? 0.25,
          commentsWeight: d.commentsWeight ?? 0.25,
          sharesWeight: d.sharesWeight ?? 0.15,
          boostList: Array.isArray(d.boostList) ? d.boostList.join(', ') : '',
        });
      }
    } catch {}
  };

  useEffect(() => {
    if (activeTab === 'ranking') {
      loadRankingConfig();
    } else {
      loadContent();
    }
  }, [activeTab]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return items;
    return items.filter(
      (i) =>
        String(i.text || '').toLowerCase().includes(q) ||
        String(i.authorName || '').toLowerCase().includes(q) ||
        String(i.id || '').toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const handleExecuteAction = async () => {
    if (!targetAction || !actionReason.trim()) return;
    try {
      if (targetAction.kind === 'story') {
        await deleteStoryAdminAction(targetAction.id, actionReason);
      } else if (targetAction.kind === 'comment' && targetAction.postId) {
        await deleteCommentAdminAction(targetAction.postId, targetAction.id, actionReason);
      } else {
        await moderateContentAction(targetAction.id, targetAction.action, actionReason);
      }
      notify(`Executed ${targetAction.action} successfully`, 'success');
      setTargetAction(null);
      setActionReason('');
      await loadContent();
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    }
  };

  const handleTogglePromote = async (item: any) => {
    try {
      const next = !item.isPromoted;
      await moderateContentAction(
        item.id,
        'promote',
        next ? 'Admin promoted content to #1 Top position' : 'Removed from fast-promotion'
      );
      setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, isPromoted: next } : p)));
      notify(next ? 'Promoted post to #1' : 'Removed promotion', 'success');
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    }
  };

  const handleSaveEditPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || !editPostForm.reason.trim()) return;
    try {
      await editContentAction(
        editingPost.id,
        {
          text: editPostForm.text,
          privacy: editPostForm.privacy,
          category: editPostForm.category,
        },
        editPostForm.reason
      );
      notify('Post updated cleanly', 'success');
      setEditingPost(null);
      await loadContent();
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleBulkModerate = async (action: 'hide' | 'restore' | 'delete') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const res = await askConfirm({
      title: `Bulk ${action.toUpperCase()} (${ids.length} posts)`,
      description:
        action === 'delete'
          ? 'Permanently delete selected posts and clean R2 media objects?'
          : `Apply "${action}" to ${ids.length} selected posts?`,
      confirmLabel: `Execute on ${ids.length}`,
      danger: action === 'delete',
      requireReason: true,
    });
    if (!res.confirmed) return;

    let ok = 0;
    for (const id of ids) {
      try {
        await moderateContentAction(id, action, res.reason);
        ok += 1;
      } catch {}
    }
    notify(`Applied ${action} to ${ok}/${ids.length} items`, ok > 0 ? 'success' : 'error');
    await loadContent();
  };

  const handleSaveRanking = async () => {
    setSavingWeights(true);
    try {
      const boosts = rankingWeights.boostList
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await setDoc(
        doc(db, 'appConfig', 'ranking'),
        {
          recencyWeight: Number(rankingWeights.recencyWeight),
          likesWeight: Number(rankingWeights.likesWeight),
          commentsWeight: Number(rankingWeights.commentsWeight),
          sharesWeight: Number(rankingWeights.sharesWeight),
          boostList: boosts,
          updatedAt: new Date(),
        },
        { merge: true }
      );
      notify('Ranking algorithm weights updated', 'success');
    } catch (e: any) {
      notify(e?.message || 'Error saving weights', 'error');
    } finally {
      setSavingWeights(false);
    }
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  return (
    <div className="space-y-5">
      {/* Navigation Tabs + Search */}
      <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap bg-slate-100 dark:bg-white/5 p-1 rounded-xl gap-1">
            {(['all', 'reels', 'posts', 'stories', 'comments'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-colors cursor-pointer capitalize ${
                  activeTab === tab
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All Feed' : tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setActiveTab('ranking')}
              className={`py-2 px-3 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'ranking'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Ranking</span>
            </button>
          </div>

          {activeTab !== 'ranking' && (
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filter caption, author, ID..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={loadContent}
                className="p-2 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {selectedIds.size > 0 && ['all', 'reels', 'posts'].includes(activeTab) && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60">
            <span className="text-xs font-bold text-sky-900 dark:text-sky-200">
              {selectedIds.size} item(s) selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleBulkModerate('hide')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Bulk Hide
              </button>
              <button
                type="button"
                onClick={() => handleBulkModerate('restore')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Bulk Restore
              </button>
              <button
                type="button"
                onClick={() => handleBulkModerate('delete')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Bulk Delete
              </button>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'stories' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <div className="col-span-full py-12 text-center text-slate-400 text-xs">Loading stories...</div>
          ) : stories.length === 0 ? (
            <div className="col-span-full py-12 text-center text-slate-400 text-xs">No active stories found</div>
          ) : (
            stories.map((story) => (
              <div
                key={story.id}
                className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 p-4 flex flex-col justify-between space-y-3"
              >
                <div className="relative aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center">
                  {story.mediaUrl ? (
                    story.mediaType === 'video' ? (
                      <video src={story.mediaUrl} className="w-full h-full object-cover" />
                    ) : (
                      <img src={story.mediaUrl} alt="" className="w-full h-full object-cover" />
                    )
                  ) : (
                    <div className="text-white text-xs p-3 text-center">{story.caption || 'Text Story'}</div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-black/60 text-white">
                    {story.mediaType || 'story'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={story.authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(story.authorName || 'User')}`}
                      alt=""
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                    <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                      {story.authorName || 'Unknown'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTargetAction({ id: story.id, kind: 'story', action: 'delete' })}
                    className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-rose-500 cursor-pointer"
                    title="Delete Story"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'comments' ? (
        <div className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5">
          {loading ? (
            <div className="py-12 text-center text-slate-400 text-xs">Loading comments...</div>
          ) : comments.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">No comments found</div>
          ) : (
            comments.map((c) => (
              <div key={`${c.postId}-${c.id}`} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">
                      {c.authorName || c.authorId || 'User'}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">post/{c.postId}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 break-words">
                    {c.text || '(Media/Sticker comment)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTargetAction({ id: c.id, postId: c.postId, kind: 'comment', action: 'delete' })}
                  className="p-2 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl text-rose-500 cursor-pointer shrink-0"
                  title="Delete Comment"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'ranking' ? (
        <div className="bg-white dark:bg-[#11151d] p-6 rounded-2xl border border-slate-200 dark:border-white/10 max-w-xl space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Feed & Reels Ranking Weights</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tune discovery ranking priority in real time across web and mobile feeds.
            </p>
          </div>

          <div className="space-y-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
            {[
              { key: 'recencyWeight', label: 'Recency Weight' },
              { key: 'likesWeight', label: 'Likes Weight' },
              { key: 'commentsWeight', label: 'Comments Weight' },
              { key: 'sharesWeight', label: 'Shares Weight' },
            ].map((w) => (
              <div key={w.key}>
                <div className="flex justify-between mb-1">
                  <span>{w.label}</span>
                  <span className="font-mono text-sky-600 dark:text-sky-400">
                    {(rankingWeights as any)[w.key]}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={(rankingWeights as any)[w.key]}
                  onChange={(e) => setRankingWeights({ ...rankingWeights, [w.key]: Number(e.target.value) })}
                  className="w-full accent-sky-600"
                />
              </div>
            ))}

            <div>
              <label className="block mb-1 font-semibold text-slate-500">
                Boosted Post IDs (comma-separated)
              </label>
              <input
                type="text"
                value={rankingWeights.boostList}
                onChange={(e) => setRankingWeights({ ...rankingWeights, boostList: e.target.value })}
                placeholder="post_123, reel_456"
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveRanking}
            disabled={savingWeights}
            className="w-full py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs cursor-pointer"
          >
            {savingWeights ? 'Saving Weights...' : 'Save Algorithm Weights'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <div className="col-span-full py-12 text-center text-slate-400 text-xs">Loading content items...</div>
          ) : filteredItems.length === 0 ? (
            <div className="col-span-full py-12 text-center text-slate-400 text-xs">No content items found</div>
          ) : (
            filteredItems.map((item) => {
              const isVideo =
                item.type === 'reel' || item.media?.[0]?.includes('.mp4') || item.media?.[0]?.includes('video');
              const mediaUrl = item.media?.[0] || item.thumbnailUrl;
              const isHidden = item.status === 'hidden';
              const isSelected = selectedIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className={`bg-white dark:bg-[#11151d] rounded-2xl border ${
                    isSelected
                      ? 'border-sky-500 ring-2 ring-sky-500/20'
                      : isHidden
                      ? 'border-rose-300 dark:border-rose-900/60 opacity-80'
                      : 'border-slate-200 dark:border-white/10'
                  } p-4 flex flex-col justify-between space-y-3`}
                >
                  <div className="relative aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center">
                    {mediaUrl ? (
                      isVideo ? (
                        <video src={mediaUrl} className="w-full h-full object-cover" />
                      ) : (
                        <img src={mediaUrl} alt="" className="w-full h-full object-cover" />
                      )
                    ) : (
                      <div className="text-slate-400 text-xs">Text-only Post</div>
                    )}

                    <label className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-black/70 text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        className="rounded text-sky-500"
                      />
                      <span>{item.type || 'post'}</span>
                    </label>

                    {item.isPromoted && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500 text-white flex items-center gap-1">
                        <Rocket className="w-3 h-3" />
                        <span>TOP #1</span>
                      </span>
                    )}

                    {isHidden && !item.isPromoted && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-rose-600 text-white">
                        Hidden
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={item.authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.authorName || 'User')}`}
                          alt=""
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {item.authorName || 'Unknown'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 uppercase">{item.privacy || 'public'}</span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {item.text || 'No caption'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5 text-xs text-slate-500">
                    <button
                      type="button"
                      onClick={() => handleTogglePromote(item)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        item.isPromoted
                          ? 'bg-amber-500 text-white'
                          : 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400'
                      }`}
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      <span>{item.isPromoted ? 'Promoted #1' : 'Promote Top'}</span>
                    </button>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPost(item);
                          setEditPostForm({
                            text: item.text || '',
                            privacy: item.privacy || 'public',
                            category: item.category || '',
                            reason: '',
                          });
                        }}
                        title="Edit Caption / Visibility"
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-slate-500 hover:text-sky-600 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTargetAction({ id: item.id, action: isHidden ? 'restore' : 'hide' })}
                        title={isHidden ? 'Restore to feed' : 'Hide from feed'}
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer"
                      >
                        {isHidden ? <Eye className="w-4 h-4 text-emerald-500" /> : <EyeOff className="w-4 h-4 text-amber-500" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setTargetAction({ id: item.id, action: 'pin' })}
                        title="Pin or Unpin"
                        className={`p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer ${item.isPinned ? 'text-sky-600' : ''}`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTargetAction({ id: item.id, action: 'feature' })}
                        title="Feature on Discovery"
                        className={`p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer ${item.isFeatured ? 'text-amber-500' : ''}`}
                      >
                        <Sparkles className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTargetAction({ id: item.id, action: 'sensitive' })}
                        title="Mark / Unmark Sensitive"
                        className={`p-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg cursor-pointer ${item.isSensitive ? 'text-orange-500' : ''}`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTargetAction({ id: item.id, action: 'delete' })}
                        title="Permanently Delete"
                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Edit Post Modal */}
      {editingPost && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditPost}
            className="w-full max-w-md bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Edit Post Content</h3>
              <button type="button" onClick={() => setEditingPost(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Caption Text</label>
                <textarea
                  value={editPostForm.text}
                  onChange={(e) => setEditPostForm({ ...editPostForm, text: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-24 resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Privacy</label>
                  <select
                    value={editPostForm.privacy}
                    onChange={(e) => setEditPostForm({ ...editPostForm, privacy: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  >
                    <option value="public">Public</option>
                    <option value="followers">Followers</option>
                    <option value="private">Only Author</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Category</label>
                  <input
                    type="text"
                    value={editPostForm.category}
                    onChange={(e) => setEditPostForm({ ...editPostForm, category: e.target.value })}
                    placeholder="e.g. music, tech"
                    className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Audit Reason (Required)</label>
                <input
                  type="text"
                  required
                  value={editPostForm.reason}
                  onChange={(e) => setEditPostForm({ ...editPostForm, reason: e.target.value })}
                  placeholder="Reason for modifying post metadata..."
                  className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!editPostForm.reason.trim()}
                className="px-4 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                Save Post
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Moderation Reason Dialog */}
      {targetAction && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#141821] rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              Action: {targetAction.action.toUpperCase()}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter the audit reason for this moderation action:
            </p>
            <textarea
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="e.g. Policy violation or editorial highlight..."
              className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl text-xs border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white h-20 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTargetAction(null)}
                className="px-3 py-1.5 text-xs text-slate-500 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!actionReason.trim()}
                onClick={handleExecuteAction}
                className="px-4 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl cursor-pointer"
              >
                Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
