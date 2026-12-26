import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Headphones,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { fetchCommunitySongLabTracks } from '../services/labService';
import { useSongPlayerStore } from '../stores/songPlayerStore';
import { formatTrackDuration, type SongLabTrack } from '../utils/songLab';
import { mergeUploadFirstSongs } from '../utils/songOfflineCache';
import { matchesSearchIndexItem } from '../utils/searchIndex';

interface ChatSongPickerModalProps {
  open: boolean;
  onClose: () => void;
  friendName: string;
  onInviteListenTogether: (track: SongLabTrack) => void;
}

export const ChatSongPickerModal: React.FC<ChatSongPickerModalProps> = ({
  open,
  onClose,
  friendName,
  onInviteListenTogether,
}) => {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [uploadedTracks, setUploadedTracks] = useState<SongLabTrack[]>([]);
  const [apiTracks, setApiTracks] = useState<SongLabTrack[]>([]);
  const [loading, setLoading] = useState(false);

  const activeTrack = useSongPlayerStore((s) => s.activeTrack);
  const isPlaying = useSongPlayerStore((s) => s.isPlaying);
  const playTrack = useSongPlayerStore((s) => s.playTrack);
  const setBgPlayEnabled = useSongPlayerStore((s) => s.setBgPlayEnabled);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchCommunitySongLabTracks()
      .then((list) => {
        if (!cancelled) setUploadedTracks(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const endpoint = submitted
      ? `/api/song-lab/search?q=${encodeURIComponent(submitted)}&page=1`
      : '/api/song-lab/featured?category=all&page=1';
    fetch(endpoint)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setApiTracks(Array.isArray(d?.items) ? d.items.slice(0, 25) : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, submitted]);

  const combinedTracks = useMemo(() => {
    const q = query.trim();
    const filteredUploads = uploadedTracks.filter((t) => !q || matchesSearchIndexItem(t as any, q));
    return mergeUploadFirstSongs([], filteredUploads, apiTracks);
  }, [uploadedTracks, apiTracks, query]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[500] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[82vh] bg-white dark:bg-[#111722] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0a84ff]/15 text-[#0a84ff] flex items-center justify-center">
              <Music2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white leading-tight">
                Song &amp; Listen Together
              </h3>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                Play in chat or invite {friendName || 'your friend'} with permission
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(query.trim());
          }}
          className="px-4 py-2.5 border-b border-slate-100 dark:border-white/5 flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search user uploads first, then Song Lab..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-[13px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#0a84ff] text-white text-[12.5px] font-semibold cursor-pointer shrink-0"
          >
            Search
          </button>
        </form>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
          {loading && combinedTracks.length === 0 ? (
            <div className="py-12 flex items-center justify-center text-slate-400 gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading songs...</span>
            </div>
          ) : combinedTracks.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No songs found. Try a different title or artist.
            </div>
          ) : (
            combinedTracks.map((track) => {
              const isActive = activeTrack?.id === track.id;
              const isUpload = track.source === 'uploaded';
              return (
                <div
                  key={track.id}
                  className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.05] flex items-center gap-2.5 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setBgPlayEnabled(true);
                      playTrack(track, false, combinedTracks);
                    }}
                    className="relative w-11 h-11 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 cursor-pointer"
                    title="Play in background"
                  >
                    {track.coverUrl ? (
                      <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Music2 className="w-4 h-4" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                      {isActive && isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </div>
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {track.title}
                      </p>
                      {isUpload && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-[#0a84ff] shrink-0">
                          Ennvo
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                      {track.artist} · {formatTrackDuration(track.duration)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setBgPlayEnabled(true);
                        playTrack(track, false, combinedTracks);
                        onClose();
                      }}
                      title="Play just for me"
                      className="p-2 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
                    >
                      <Headphones className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onInviteListenTogether(track);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0a84ff] hover:bg-[#0070e0] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Radio className="w-3 h-3" />
                      <span>Together</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 bg-slate-50 dark:bg-white/[0.03] border-t border-slate-100 dark:border-white/5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-[#0a84ff] shrink-0" />
          <span>Ennvo user-uploaded songs appear first. Friends always approve before listening starts.</span>
        </div>
      </div>
    </div>,
    document.body
  );
};
