import React, { useState, useEffect, useMemo } from 'react';
import { Trash2, ExternalLink, RefreshCw, HardDrive, Search, Music2, Video, Image as ImageIcon } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { deleteMedia } from '../../../src/services/githubStorage';
import {
  logAdminAction,
  fetchR2Status,
  fetchR2ObjectsAdmin,
  fetchServerUploads,
  clearServerUploadsAction,
  formatAdminError,
} from '../services/adminService';
import { formatFileSize } from '../../../src/utils';
import { collection, query, limit, getDocs } from 'firebase/firestore';
import { db } from '../../../src/firebase';
import { useAdminFeedback } from '../components/AdminFeedback';

export const MediaStoragePage: React.FC<{ lang: Language }> = ({ lang }) => {
  const { notify, askConfirm } = useAdminFeedback();
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [r2Status, setR2Status] = useState<any>(null);
  const [r2Stats, setR2Stats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [localStats, setLocalStats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [sourceFilter, setSourceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [clearingLocal, setClearingLocal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const t = i18n[lang];

  useEffect(() => {
    loadAllMedia();
  }, []);

  const loadAllMedia = async () => {
    setLoading(true);
    try {
      const [status, r2Objs, serverUploads, postsSnap, storiesSnap, photoLabSnap, songLabSnap, usersSnap] =
        await Promise.all([
          fetchR2Status(),
          fetchR2ObjectsAdmin(120).catch(() => ({ configured: false, objects: [], count: 0, totalBytes: 0 })),
          fetchServerUploads(),
          getDocs(query(collection(db, 'posts'), limit(80))).catch(() => ({ docs: [] } as any)),
          getDocs(query(collection(db, 'stories'), limit(50))).catch(() => ({ docs: [] } as any)),
          getDocs(query(collection(db, 'photo_lab_items'), limit(60))).catch(() => ({ docs: [] } as any)),
          getDocs(query(collection(db, 'song_lab_tracks'), limit(60))).catch(() => ({ docs: [] } as any)),
          getDocs(query(collection(db, 'users'), limit(100))).catch(() => ({ docs: [] } as any)),
        ]);

      setR2Status(status);
      setR2Stats({ count: Number(r2Objs?.count || 0), totalBytes: Number(r2Objs?.totalBytes || 0) });
      setLocalStats({
        count: Number(serverUploads?.count || serverUploads?.files?.length || 0),
        totalBytes: Number(serverUploads?.totalBytes || 0),
      });

      const items: any[] = [];
      const pushUnique = new Set<string>();
      const addItem = (entry: any) => {
        if (!entry.url || pushUnique.has(entry.url)) return;
        pushUnique.add(entry.url);
        items.push(entry);
      };

      postsSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        const src = d.type === 'reel' ? 'Reel' : 'Post';
        if (Array.isArray(d.media)) {
          d.media.forEach((url: string, idx: number) => {
            if (typeof url === 'string' && url.length > 0) {
              addItem({
                id: `post-${docSnap.id}-${idx}`,
                source: src,
                authorName: d.authorName || 'User',
                url,
                type: /\.(mp4|mov|webm)(\?|$)/i.test(url) || url.includes('/video') ? 'video' : 'image',
              });
            }
          });
        }
      });

      storiesSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        if (d.mediaUrl) {
          addItem({
            id: `story-${docSnap.id}`,
            source: 'Story',
            authorName: d.authorName || 'User',
            url: d.mediaUrl,
            type: d.mediaType === 'video' ? 'video' : 'image',
          });
        }
      });

      photoLabSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        const url = d.isVideo ? d.videoUrl || d.url : d.url;
        if (url) {
          addItem({
            id: `photolab-${docSnap.id}`,
            source: 'Photo Lab',
            authorName: d.uploadedByName || d.photographer || 'User',
            url,
            type: d.isVideo ? 'video' : 'image',
          });
        }
      });

      songLabSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        if (d.audioUrl) {
          addItem({
            id: `songlab-${docSnap.id}`,
            source: 'Song Lab',
            authorName: d.uploadedByName || d.artist || 'Artist',
            url: d.audioUrl,
            thumb: d.coverUrl,
            label: d.title,
            type: 'audio',
          });
        }
      });

      usersSnap.docs.forEach((docSnap: any) => {
        const d = docSnap.data();
        if (d.avatar && !String(d.avatar).includes('ui-avatars.com')) {
          addItem({
            id: `avatar-${docSnap.id}`,
            source: 'Avatar',
            authorName: d.name || d.username || 'User',
            url: d.avatar,
            type: 'image',
          });
        }
      });

      if (Array.isArray(r2Objs?.objects)) {
        r2Objs.objects.forEach((obj: any, i: number) => {
          addItem({
            id: `r2-${i}`,
            source: 'R2 Bucket',
            authorName: obj.key,
            url: obj.url,
            size: obj.size,
            type: /\.(mp4|mov|webm)$/i.test(obj.key)
              ? 'video'
              : /\.(mp3|m4a|wav|ogg)$/i.test(obj.key)
              ? 'audio'
              : 'image',
          });
        });
      }

      if (Array.isArray(serverUploads?.files)) {
        serverUploads.files.forEach((f: any, i: number) => {
          const fileUrl = f.url || (f.name ? `/uploads/${f.name}` : '');
          addItem({
            id: `local-${i}`,
            source: 'Local Disk',
            authorName: f.name || f.path || 'upload',
            url: fileUrl,
            size: Number(f.size || 0),
            type: /\.(mp4|mov|webm)$/i.test(fileUrl)
              ? 'video'
              : /\.(mp3|m4a|wav|ogg)$/i.test(fileUrl)
              ? 'audio'
              : 'image',
          });
        });
      }

      setMediaItems(items);
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mediaItems.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (q && !`${item.authorName} ${item.url} ${item.label || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mediaItems, sourceFilter, search]);

  const handleDelete = async (item: any) => {
    const res = await askConfirm({
      title: 'Delete Storage Object?',
      description: 'Permanently delete this asset from storage?',
      confirmLabel: 'Delete File',
      danger: true,
      requireReason: true,
      defaultReason: 'Staff purged storage asset',
    });
    if (!res.confirmed) return;

    setDeletingId(item.id);
    try {
      await deleteMedia(item.url);
      await logAdminAction({
        action: 'media_file_purged',
        targetType: 'storage_file',
        targetId: item.url,
        reason: res.reason,
      });
      setMediaItems((prev) => prev.filter((m) => m.id !== item.id));
      notify('Media file removed cleanly', 'success');
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearLocalUploads = async () => {
    const res = await askConfirm({
      title: 'Clear Server /uploads Cache?',
      description: `Delete all ${localStats.count} cached file(s) (${formatFileSize(localStats.totalBytes)}) from server /uploads?`,
      confirmLabel: 'Clear Cache',
      danger: true,
      requireReason: true,
      defaultReason: 'Cleared server temporary uploads directory',
    });
    if (!res.confirmed) return;

    setClearingLocal(true);
    try {
      await clearServerUploadsAction(res.reason);
      notify('Server /uploads cache cleared', 'success');
      await loadAllMedia();
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setClearingLocal(false);
    }
  };

  const sourceTabs = ['all', 'Post', 'Reel', 'Story', 'Photo Lab', 'Song Lab', 'Avatar', 'R2 Bucket', 'Local Disk'];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t.media}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live scan across Firestore media, Cloudflare R2, and server disk — zero placeholder items.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClearLocalUploads}
            disabled={clearingLocal}
            className="px-3.5 py-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{clearingLocal ? 'Clearing...' : 'Clear /uploads'}</span>
          </button>
          <button
            type="button"
            onClick={loadAllMedia}
            className="p-2.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-xl cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Real Storage KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="text-xs text-slate-500 font-medium">Total Real Assets</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">{mediaItems.length}</div>
        </div>
        <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="text-xs text-slate-500 font-medium">Cloudflare R2</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
            {r2Status?.r2Configured ? `${r2Stats.count} files · ${formatFileSize(r2Stats.totalBytes)}` : 'Not Connected'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="text-xs text-slate-500 font-medium">Server /uploads Disk</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {localStats.count} files · {formatFileSize(localStats.totalBytes)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="text-xs text-slate-500 font-medium">Photos / Videos / Audio</div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-1.5 flex items-center gap-2 tabular-nums">
            <span className="inline-flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5 text-sky-500" /> {mediaItems.filter((i) => i.type === 'image').length}</span>
            <span className="inline-flex items-center gap-1"><Video className="w-3.5 h-3.5 text-indigo-500" /> {mediaItems.filter((i) => i.type === 'video').length}</span>
            <span className="inline-flex items-center gap-1"><Music2 className="w-3.5 h-3.5 text-emerald-500" /> {mediaItems.filter((i) => i.type === 'audio').length}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {sourceTabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setSourceFilter(tab)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                sourceFilter === tab
                  ? 'bg-sky-600 text-white'
                  : 'bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by author or URL..."
            className="w-full pl-8 pr-3 py-2 bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/10 rounded-xl text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-slate-400 text-xs">Scanning real storage sources...</div>
        ) : filteredItems.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 text-xs">No matching media assets found</div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-[#11151d] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col justify-between"
            >
              <div className="aspect-square bg-slate-950 relative flex items-center justify-center overflow-hidden">
                {item.type === 'video' ? (
                  <video src={item.url} className="w-full h-full object-cover" />
                ) : item.type === 'audio' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-2 text-white bg-gradient-to-br from-sky-700 to-indigo-900">
                    <Music2 className="w-8 h-8" />
                    <span className="text-[10px] font-bold text-center line-clamp-2">{item.label || item.authorName}</span>
                  </div>
                ) : (
                  <img src={item.url} alt="" className="w-full h-full object-cover" />
                )}
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-black/70 text-white">
                  {item.source}
                </span>
                {typeof item.size === 'number' && item.size > 0 && (
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-black/70 text-white tabular-nums">
                    {formatFileSize(item.size)}
                  </span>
                )}
              </div>
              <div className="p-2.5 flex items-center justify-between text-xs gap-1">
                <span className="truncate text-slate-500 font-semibold text-[11px]">{item.authorName}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 text-slate-400 hover:text-sky-600"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item)}
                    className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
