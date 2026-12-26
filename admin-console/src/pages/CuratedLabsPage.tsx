import React, { useEffect, useState } from 'react';
import {
  Music2,
  Image as ImageIcon,
  Search,
  CheckSquare,
  Square,
  Trash2,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  TrendingUp,
  Play,
  Pause,
  Edit3,
  X,
} from 'lucide-react';
import { Language } from '../i18n';
import {
  deleteAdminPhotoLabItem,
  deleteAdminSearchTrend,
  deleteAdminSongLabTrack,
  fetchAdminPhotoLabItems,
  fetchAdminSearchTrends,
  fetchAdminSongLabTracks,
  fetchCuratedFeedConfig,
  fetchSongLabHomeConfig,
  formatAdminError,
  runBatchContentOcrIndex,
  saveCuratedFeedConfig,
  saveSongLabHomeConfig,
  updateAdminPhotoLabItem,
  type AdminCuratedFeedConfig,
} from '../services/adminService';
import { useAdminFeedback } from '../components/AdminFeedback';
import { getApiEndpoint } from '../../../src/utils';

export const CuratedLabsPage: React.FC<{ lang: Language }> = () => {
  const { notify, askConfirm } = useAdminFeedback();
  const [subTab, setSubTab] = useState<'songs' | 'photos' | 'curated' | 'search'>('songs');

  // Song Lab State
  const [communitySongs, setCommunitySongs] = useState<any[]>([]);
  const [apiSongQuery, setApiSongQuery] = useState('');
  const [apiSongs, setApiSongs] = useState<any[]>([]);
  const [searchingApi, setSearchingApi] = useState(false);
  const [featuredIds, setFeaturedIds] = useState<string[]>([]);
  const [featuredTracksMap, setFeaturedTracksMap] = useState<Record<string, any>>({});
  const [heroLabel, setHeroLabel] = useState('Admin Pick');
  const [savingSongs, setSavingSongs] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  // Photo Lab State
  const [photoItems, setPhotoItems] = useState<any[]>([]);
  const [editingPhoto, setEditingPhoto] = useState<any | null>(null);
  const [photoEditForm, setPhotoEditForm] = useState({ title: '', category: 'bangladesh', tags: '' });

  // Curated Feed & Stories State
  const [curatedCfg, setCuratedCfg] = useState<AdminCuratedFeedConfig>({
    enabled: true,
    injectEveryNPosts: 4,
    curatedFeedPosts: [],
    curatedStories: [],
  });
  const [curatedQuery, setCuratedQuery] = useState('aesthetic anime');
  const [curatedSearchResults, setCuratedSearchResults] = useState<any[]>([]);
  const [searchingCurated, setSearchingCurated] = useState(false);
  const [savingCurated, setSavingCurated] = useState(false);

  // Search Trends & OCR State
  const [searchTerms, setSearchTerms] = useState<Array<{ term: string; count: number; lastSearchedAt: number }>>([]);
  const [indexingTarget, setIndexingTarget] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [songs, cfg, photos, trends, curated] = await Promise.all([
        fetchAdminSongLabTracks().catch(() => []),
        fetchSongLabHomeConfig().catch(() => ({ featuredSongIds: [], featuredTracks: [], heroLabel: 'Admin Pick' })),
        fetchAdminPhotoLabItems().catch(() => []),
        fetchAdminSearchTrends().catch(() => ({ terms: [] })),
        fetchCuratedFeedConfig().catch(() => ({ enabled: true, injectEveryNPosts: 4, curatedFeedPosts: [], curatedStories: [] })),
      ]);
      setCommunitySongs(songs);
      setFeaturedIds(cfg.featuredSongIds || []);
      setHeroLabel(cfg.heroLabel || 'Admin Pick');
      const map: Record<string, any> = {};
      (cfg.featuredTracks || []).forEach((t: any) => {
        if (t?.id) map[t.id] = t;
      });
      songs.forEach((s: any) => {
        if (s?.id) map[s.id] = s;
      });
      setFeaturedTracksMap(map);
      setPhotoItems(photos);
      setCuratedCfg(curated);
      setSearchTerms(Array.isArray(trends?.terms) ? trends.terms : []);
    } catch (e: any) {
      notify(formatAdminError(e), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleFeaturedSong = (track: any) => {
    const id = track.id;
    setFeaturedTracksMap((prev) => ({ ...prev, [id]: track }));
    setFeaturedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));
  };

  const handleSaveSongPicks = async () => {
    setSavingSongs(true);
    try {
      const selectedTracks = featuredIds
        .map((id) => featuredTracksMap[id])
        .filter(Boolean)
        .map((t: any) => ({
          id: t.id,
          title: t.title || 'Untitled',
          artist: t.artist || 'Artist',
          coverUrl: t.coverUrl || '',
          audioUrl: t.audioUrl || '',
          album: t.album || 'Ennvo',
          duration: Number(t.duration || 180),
          category: t.category || 'bangla',
          source: t.source || 'uploaded',
          accentColor: t.accentColor || '#0a84ff',
          genre: t.genre || 'Featured',
        }));

      await saveSongLabHomeConfig(
        { featuredSongIds: featuredIds, featuredTracks: selectedTracks, heroLabel: heroLabel.trim() || 'Admin Pick' },
        `Admin selected ${featuredIds.length} Song Lab home pick(s)`
      );
      notify(`Published ${selectedTracks.length} featured song(s) to Song Lab home!`, 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingSongs(false);
    }
  };

  const handleSearchApiSongs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiSongQuery.trim()) return;
    setSearchingApi(true);
    try {
      const res = await fetch(getApiEndpoint(`/api/song-lab/search?q=${encodeURIComponent(apiSongQuery.trim())}`));
      const data = await res.json();
      setApiSongs(Array.isArray(data?.tracks) ? data.tracks.slice(0, 20) : []);
    } catch {
      notify('Failed to search Song Lab API', 'error');
    } finally {
      setSearchingApi(false);
    }
  };

  const handleDeleteSong = async (song: any) => {
    const res = await askConfirm({
      title: 'Delete Uploaded Song?',
      description: `Permanently delete "${song.title}" by ${song.artist}?`,
      confirmLabel: 'Delete Track',
      danger: true,
      requireReason: true,
      defaultReason: 'Removed Song Lab track via Admin Console',
    });
    if (!res.confirmed) return;
    try {
      await deleteAdminSongLabTrack(song.id, song.audioUrl, res.reason);
      setCommunitySongs((prev) => prev.filter((s) => s.id !== song.id));
      setFeaturedIds((prev) => prev.filter((id) => id !== song.id));
      notify('Song deleted from Song Lab', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleDeletePhoto = async (item: any) => {
    const res = await askConfirm({
      title: 'Delete Photo Lab Upload?',
      description: `Permanently remove "${item.title}" from Photo Lab?`,
      confirmLabel: 'Delete Item',
      danger: true,
      requireReason: true,
      defaultReason: 'Removed Photo Lab item via Admin Console',
    });
    if (!res.confirmed) return;
    try {
      await deleteAdminPhotoLabItem(item.id, item.videoUrl || item.url, res.reason);
      setPhotoItems((prev) => prev.filter((p) => p.id !== item.id));
      notify('Photo Lab item deleted', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleSavePhotoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhoto) return;
    try {
      const tags = photoEditForm.tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      await updateAdminPhotoLabItem(
        editingPhoto.id,
        {
          title: photoEditForm.title.trim(),
          category: photoEditForm.category,
          tags,
        },
        'Admin edited Photo Lab metadata'
      );
      setPhotoItems((prev) =>
        prev.map((p) =>
          p.id === editingPhoto.id ? { ...p, title: photoEditForm.title.trim(), category: photoEditForm.category, tags } : p
        )
      );
      setEditingPhoto(null);
      notify('Photo Lab item updated', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleRunOcrBatch = async (col: 'posts' | 'photo_lab_items' | 'song_lab_tracks') => {
    setIndexingTarget(col);
    try {
      const res = await runBatchContentOcrIndex(col);
      notify(`Indexed ${res.indexed}/${res.total} items in ${col} for smart OCR search!`, 'success');
      if (col === 'photo_lab_items') {
        setPhotoItems(await fetchAdminPhotoLabItems());
      }
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setIndexingTarget(null);
    }
  };

  const handleDeleteSearchTerm = async (term?: string) => {
    try {
      await deleteAdminSearchTrend(term);
      setSearchTerms((prev) => (term ? prev.filter((t) => t.term !== term) : []));
      notify(term ? `Removed "${term}" from trending searches` : 'Cleared all tracked search words', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    }
  };

  const handleSearchCuratedMedia = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = curatedQuery.trim() || 'aesthetic anime';
    setSearchingCurated(true);
    try {
      const res = await fetch(getApiEndpoint(`/api/photo-lab/search?q=${encodeURIComponent(q)}&limit=18`));
      const data = await res.json();
      setCuratedSearchResults(Array.isArray(data?.items) ? data.items : []);
    } catch {
      notify('Failed to search Photo Lab media', 'error');
    } finally {
      setSearchingCurated(false);
    }
  };

  const toggleCuratedPick = (item: any, target: 'feed' | 'story') => {
    const normalized = {
      id: String(item.id),
      title: String(item.title || 'Ennvo Aesthetic'),
      mediaType: ((item.isVideo || item.mediaType === 'video') ? 'video' : 'image') as 'image' | 'video',
      imageUrl: String(item.url || item.thumbUrl || ''),
      thumbUrl: String(item.thumbUrl || item.url || ''),
      videoUrl: item.videoUrl || '',
      videoHlsUrl: item.videoHlsUrl || '',
      category: String(item.category || 'aesthetic'),
      authorName: target === 'story' ? 'Ennvo Aesthetic' : 'Ennvo Curated',
    };
    setCuratedCfg((prev) => {
      const listKey = target === 'feed' ? 'curatedFeedPosts' : 'curatedStories';
      const exists = prev[listKey].some((x) => x.id === normalized.id);
      return {
        ...prev,
        [listKey]: exists
          ? prev[listKey].filter((x) => x.id !== normalized.id)
          : [normalized, ...prev[listKey]],
      };
    });
  };

  const handleSaveCuratedCfg = async () => {
    setSavingCurated(true);
    try {
      await saveCuratedFeedConfig(curatedCfg, 'Updated curated Feed & Stories from Admin Console');
      notify('Published curated Feed & Stories picks live!', 'success');
    } catch (err: any) {
      notify(formatAdminError(err), 'error');
    } finally {
      setSavingCurated(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-[#11151d] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Photo Lab, Song Lab &amp; Search OCR
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tick songs to feature on Song Lab Home, moderate real user uploads (shown first above API), and manage smart OCR search indexing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 dark:bg-white/5 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setSubTab('songs')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                subTab === 'songs' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>Song Lab ({communitySongs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('photos')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                subTab === 'photos' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photo Lab ({photoItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('curated')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                subTab === 'curated' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Feed &amp; Stories ({curatedCfg.curatedFeedPosts.length + curatedCfg.curatedStories.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('search')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                subTab === 'search' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Search &amp; OCR</span>
            </button>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="p-2 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {previewAudioUrl && (
        <div className="bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 rounded-2xl p-3 flex items-center justify-between gap-3">
          <audio src={previewAudioUrl} controls autoPlay className="w-full h-9" />
          <button
            type="button"
            onClick={() => setPreviewAudioUrl(null)}
            className="p-2 rounded-xl bg-white dark:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {subTab === 'songs' && (
        <div className="space-y-6">
          {/* Save Picks Bar */}
          <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-slate-900 dark:text-white">
                Home Page Featured Picks: <strong className="text-sky-600">{featuredIds.length}</strong> ticked
              </span>
              <input
                type="text"
                value={heroLabel}
                onChange={(e) => setHeroLabel(e.target.value)}
                placeholder="Badge label (e.g. Admin Pick)"
                className="px-3 py-1.5 bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 rounded-xl text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveSongPicks}
              disabled={savingSongs}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{savingSongs ? 'Publishing...' : 'Publish Ticked Home Songs'}</span>
            </button>
          </div>

          {/* Community Uploaded Songs */}
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Real User-Uploaded Songs (Always Shown First in Song Lab)
            </h2>
            {communitySongs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No user-uploaded songs found in Firestore yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {communitySongs.map((song) => {
                  const checked = featuredIds.includes(song.id);
                  return (
                    <div
                      key={song.id}
                      className={`p-3 rounded-2xl border flex items-center gap-3 transition-colors ${
                        checked
                          ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFeaturedSong(song)}
                        className="text-sky-600 shrink-0 cursor-pointer"
                        title="Tick to feature on Song Lab Home"
                      >
                        {checked ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-slate-400" />}
                      </button>
                      <img
                        src={song.coverUrl || '/images/photo-lab/studio-audio.jpg'}
                        alt=""
                        className="w-11 h-11 rounded-xl object-cover shrink-0 bg-slate-200"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{song.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {song.artist} · Uploaded by {song.uploadedByName || 'User'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewAudioUrl(previewAudioUrl === song.audioUrl ? null : song.audioUrl)}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {previewAudioUrl === song.audioUrl ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSong(song)}
                        className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Search API Songs to Feature on Home */}
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Search API Songs to Tick &amp; Feature on Song Lab Home
            </h2>
            <form onSubmit={handleSearchApiSongs} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={apiSongQuery}
                  onChange={(e) => setApiSongQuery(e.target.value)}
                  placeholder="Search Tahsan, Arijit Singh, Pritom Hasan, Lo-fi..."
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 rounded-xl text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={searchingApi}
                className="px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold cursor-pointer"
              >
                {searchingApi ? 'Searching...' : 'Search'}
              </button>
            </form>

            {apiSongs.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {apiSongs.map((track) => {
                  const checked = featuredIds.includes(track.id);
                  return (
                    <div
                      key={track.id}
                      className={`p-3 rounded-2xl border flex items-center gap-3 ${
                        checked ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10' : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFeaturedSong(track)}
                        className="text-sky-600 shrink-0 cursor-pointer"
                      >
                        {checked ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-slate-400" />}
                      </button>
                      <img src={track.coverUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{track.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">{track.artist} · API</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewAudioUrl(previewAudioUrl === track.audioUrl ? null : track.audioUrl)}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-white/10 cursor-pointer"
                      >
                        {previewAudioUrl === track.audioUrl ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'photos' && (
        <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Real User-Uploaded Photo Lab Items (Always Shown First Above API)
            </h2>
            <button
              type="button"
              disabled={indexingTarget === 'photo_lab_items'}
              onClick={() => handleRunOcrBatch('photo_lab_items')}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{indexingTarget === 'photo_lab_items' ? 'Analyzing...' : 'Run OCR & Tag Index'}</span>
            </button>
          </div>

          {photoItems.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No user-uploaded Photo Lab items found yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {photoItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col bg-slate-50 dark:bg-black/20"
                >
                  <div className="aspect-square bg-black relative">
                    {item.isVideo && item.videoUrl ? (
                      <video src={item.videoUrl} poster={item.thumbUrl} className="w-full h-full object-cover" />
                    ) : (
                      <img src={item.thumbUrl || item.url} alt="" className="w-full h-full object-cover" />
                    )}
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold uppercase">
                      {item.isVideo ? 'video' : item.category}
                    </span>
                  </div>
                  <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">By {item.uploadedByName || item.photographer}</div>
                      {item.ocrText && (
                        <div className="text-[10px] text-indigo-600 dark:text-indigo-400 truncate mt-0.5">
                          OCR: {item.ocrText}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPhoto(item);
                          setPhotoEditForm({
                            title: item.title || '',
                            category: item.category || 'bangladesh',
                            tags: Array.isArray(item.tags) ? item.tags.join(', ') : '',
                          });
                        }}
                        className="p-1.5 rounded-lg bg-white dark:bg-white/10 text-slate-600 dark:text-slate-200 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePhoto(item)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'search' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Top Searched Words (Auto-Suggested in App)
              </h2>
              {searchTerms.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDeleteSearchTerm()}
                  className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
            {searchTerms.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No tracked searches yet. As users search in Ennvo, top words appear here automatically.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {searchTerms.map((entry, idx) => (
                  <div
                    key={entry.term}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-slate-400 font-bold tabular-nums">#{idx + 1}</span>
                      <span className="font-semibold text-slate-900 dark:text-white truncate">{entry.term}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold tabular-nums">
                        {entry.count}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSearchTerm(entry.term)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Database OCR &amp; Keyword Batch Analyzer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Automatically analyzes titles, captions, tags, and image text (OCR via server Vision when enabled) and writes searchable keywords straight into Firestore so Ennvo Search finds everything fast.
            </p>
            <div className="space-y-2.5">
              {([
                { key: 'posts', label: 'Posts & Reels (latest 50)' },
                { key: 'photo_lab_items', label: 'Photo Lab Uploads (latest 50)' },
                { key: 'song_lab_tracks', label: 'Song Lab Tracks (latest 50)' },
              ] as const).map((row) => (
                <div
                  key={row.key}
                  className="p-3 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{row.label}</span>
                  <button
                    type="button"
                    disabled={Boolean(indexingTarget)}
                    onClick={() => handleRunOcrBatch(row.key)}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{indexingTarget === row.key ? 'Indexing...' : 'Analyze & Save'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'curated' && (
        <div className="space-y-5">
          {/* Controls bar */}
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={curatedCfg.enabled}
                  onChange={(e) => setCuratedCfg((p) => ({ ...p, enabled: e.target.checked }))}
                  className="rounded accent-sky-600"
                />
                <span>Enable Feed &amp; Story Aesthetic Fill</span>
              </label>
              <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span>Insert every</span>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={curatedCfg.injectEveryNPosts}
                  onChange={(e) =>
                    setCuratedCfg((p) => ({
                      ...p,
                      injectEveryNPosts: Math.max(2, Math.min(12, Number(e.target.value) || 4)),
                    }))
                  }
                  className="w-16 px-2 py-1 rounded-lg bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-center font-bold"
                />
                <span>posts</span>
              </label>
            </div>
            <button
              type="button"
              onClick={handleSaveCuratedCfg}
              disabled={savingCurated}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{savingCurated ? 'Publishing...' : 'Publish Feed & Story Picks'}</span>
            </button>
          </div>

          {/* Search Photo Lab API */}
          <div className="bg-white dark:bg-[#11151d] p-5 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <form onSubmit={handleSearchCuratedMedia} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={curatedQuery}
                  onChange={(e) => setCuratedQuery(e.target.value)}
                  placeholder="Search Photo Lab (e.g. aesthetic anime, sweet pastel, sunrise)..."
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 rounded-xl text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={searchingCurated}
                className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {searchingCurated ? 'Searching...' : 'Search Media'}
              </button>
            </form>

            {curatedSearchResults.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {curatedSearchResults.map((item) => {
                  const inFeed = curatedCfg.curatedFeedPosts.some((x) => x.id === item.id);
                  const inStory = curatedCfg.curatedStories.some((x) => x.id === item.id);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 flex flex-col"
                    >
                      <div className="aspect-[4/5] bg-slate-200 dark:bg-slate-800 relative overflow-hidden">
                        <img
                          src={item.thumbUrl || item.url}
                          alt={item.title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        {(item.isVideo || item.mediaType === 'video') && (
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold">
                            VIDEO
                          </span>
                        )}
                      </div>
                      <div className="p-2 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.title || 'Aesthetic Item'}
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => toggleCuratedPick(item, 'feed')}
                            className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                              inFeed ? 'bg-sky-600 text-white' : 'bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {inFeed ? '✓ Feed' : '+ Feed'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCuratedPick(item, 'story')}
                            className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                              inStory ? 'bg-pink-600 text-white' : 'bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {inStory ? '✓ Story' : '+ Story'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Selections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Selected Feed Posts ({curatedCfg.curatedFeedPosts.length})
              </h3>
              {curatedCfg.curatedFeedPosts.length === 0 ? (
                <p className="text-xs text-slate-400">Auto-uses aesthetic Photo Lab items when empty.</p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {curatedCfg.curatedFeedPosts.map((c) => (
                    <div key={c.id} className="relative rounded-lg overflow-hidden aspect-[4/5] group">
                      <img src={c.thumbUrl || c.imageUrl} alt={c.title} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => toggleCuratedPick(c, 'feed')}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#11151d] p-4 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Selected Aesthetic Stories ({curatedCfg.curatedStories.length})
              </h3>
              {curatedCfg.curatedStories.length === 0 ? (
                <p className="text-xs text-slate-400">Auto-shows aesthetic Photo Lab stories when real stories are empty.</p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {curatedCfg.curatedStories.map((c) => (
                    <div key={c.id} className="relative rounded-lg overflow-hidden aspect-[4/5] group">
                      <img src={c.thumbUrl || c.imageUrl} alt={c.title} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => toggleCuratedPick(c, 'story')}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {editingPhoto && (
        <div className="fixed inset-0 z-[9990] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePhotoEdit}
            className="w-full max-w-md bg-white dark:bg-[#11151d] rounded-3xl p-6 border border-slate-200 dark:border-white/10 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Edit Photo Lab Item</h3>
              <button type="button" onClick={() => setEditingPhoto(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Title</label>
              <input
                type="text"
                value={photoEditForm.title}
                onChange={(e) => setPhotoEditForm({ ...photoEditForm, title: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Category</label>
              <input
                type="text"
                value={photoEditForm.category}
                onChange={(e) => setPhotoEditForm({ ...photoEditForm, category: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={photoEditForm.tags}
                onChange={(e) => setPhotoEditForm({ ...photoEditForm, tags: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-black/30 rounded-xl border border-slate-200 dark:border-white/10"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingPhoto(null)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
