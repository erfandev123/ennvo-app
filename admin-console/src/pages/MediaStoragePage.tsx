import React, { useState, useEffect } from 'react';
import { Trash2, ExternalLink, RefreshCw, Server, HardDrive } from 'lucide-react';
import { Language, i18n } from '../i18n';
import { deleteMedia } from '../../../src/services/githubStorage';
import {
  logAdminAction,
  fetchR2Status,
  fetchServerUploads,
  clearServerUploadsAction,
} from '../services/adminService';
import { formatFileSize } from '../../../src/utils';
import { collection, query, limit, getDocs } from 'firebase/firestore';
import { db } from '../../../src/firebase';

export const MediaStoragePage: React.FC<{ lang: Language }> = ({ lang }) => {
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [r2Status, setR2Status] = useState<any>(null);
  const [localStats, setLocalStats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [loading, setLoading] = useState(true);
  const [clearingLocal, setClearingLocal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const t = i18n[lang];

  useEffect(() => {
    loadRecentMedia();
  }, []);

  const loadRecentMedia = async () => {
    setLoading(true);
    try {
      const [status, serverUploads, postsSnap, storiesSnap] = await Promise.all([
        fetchR2Status(),
        fetchServerUploads(),
        getDocs(query(collection(db, 'posts'), limit(40))),
        getDocs(query(collection(db, 'stories'), limit(30))),
      ]);
      setR2Status(status);
      setLocalStats({
        count: Array.isArray(serverUploads?.files) ? serverUploads.files.length : 0,
        totalBytes: Number(serverUploads?.totalBytes || 0),
      });

      const items: any[] = [];
      postsSnap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        if (Array.isArray(d.media)) {
          d.media.forEach((url: string, idx: number) => {
            items.push({
              id: `post-${docSnap.id}-${idx}`,
              source: 'Post',
              authorName: d.authorName || 'User',
              url,
              type: url.includes('.mp4') || url.includes('video') ? 'video' : 'image',
            });
          });
        }
      });
      storiesSnap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.mediaUrl) {
          items.push({
            id: `story-${docSnap.id}`,
            source: 'Story',
            authorName: d.authorName || 'User',
            url: d.mediaUrl,
            type: d.mediaType === 'video' ? 'video' : 'image',
          });
        }
      });
      setMediaItems(items);
    } catch {
      // ignore
    }
    setLoading(false);
  };

  const handleDelete = async (item: any) => {
    if (!confirm('Are you sure you want to permanently delete this media file from storage?')) return;
    setDeletingId(item.id);
    try {
      await deleteMedia(item.url);
      await logAdminAction({
        action: 'media_file_purged',
        targetType: 'storage_file',
        targetId: item.url,
        reason: 'Staff purged orphaned/inappropriate storage asset',
      });
      setMediaItems((prev) => prev.filter((m) => m.id !== item.id));
    } catch (e: any) {
      alert(`Delete error: ${e.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearLocalUploads = async () => {
    if (!confirm('Delete all temporary files in server /uploads folder?')) return;
    setClearingLocal(true);
    try {
      await clearServerUploadsAction('Admin cleared server /uploads cache');
      await loadRecentMedia();
    } catch (e: any) {
      alert(`Failed: ${e.message}`);
    } finally {
      setClearingLocal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white">{t.media}</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Cloudflare R2 Edge Bucket &amp; Server Cache browser. Status:{' '}
            <strong>{r2Status?.r2Configured ? `Connected (${r2Status.bucket})` : 'Local Fallback Mode'}</strong> · Local Files: {localStats.count} ({formatFileSize(localStats.totalBytes)})
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={handleClearLocalUploads}
            disabled={clearingLocal}
            className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{clearingLocal ? 'Clearing...' : 'Clear /uploads'}</span>
          </button>
          <button
            onClick={loadRecentMedia}
            className="p-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-gray-700 dark:text-gray-200 rounded-xl cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-gray-400">Loading media library...</div>
        ) : mediaItems.length === 0 ? (
          <div className="col-span-full py-12 text-center text-gray-400">No media assets found</div>
        ) : (
          mediaItems.map((item) => (
            <div key={item.id} className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-white/5 overflow-hidden group shadow-xs flex flex-col justify-between">
              <div className="aspect-square bg-black relative flex items-center justify-center">
                {item.type === 'video' ? (
                  <video src={item.url} className="w-full h-full object-cover" />
                ) : (
                  <img src={item.url} alt="" className="w-full h-full object-cover" />
                )}
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-black/60 text-white">
                  {item.source} · {item.type}
                </span>
              </div>
              <div className="p-2.5 flex items-center justify-between text-xs">
                <span className="truncate text-gray-500 font-semibold text-[11px] max-w-[80px]">
                  {item.authorName}
                </span>
                <div className="flex items-center space-x-1">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 text-gray-400 hover:text-purple-600"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item)}
                    className="p-1 text-gray-400 hover:text-red-500 disabled:opacity-50 cursor-pointer"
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
