import { create } from 'zustand';
import type { SongLabTrack } from '../utils/songLab';
import { cacheSongForOffline, isSongCachedOffline, resolveFastAudioUrl } from '../utils/songOfflineCache';

export interface SongComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

const SAVED_KEY = 'ennvo_song_lab_saved_v4';
const LIKED_KEY = 'ennvo_song_lab_liked_v4';
const COMMENTS_KEY = 'ennvo_song_lab_comments_v4';
const BG_PLAY_KEY = 'ennvo_song_bg_play_v1';

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

let sharedAudio: HTMLAudioElement | null = null;
let listenersBound = false;
let activeLoadSeq = 0;

export function getSharedSongAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'auto';
  }
  if (!listenersBound && sharedAudio) {
    listenersBound = true;
    sharedAudio.addEventListener('timeupdate', () => {
      if (!sharedAudio) return;
      useSongPlayerStore.setState({ currentTime: sharedAudio.currentTime });
    });
    sharedAudio.addEventListener('loadedmetadata', () => {
      if (!sharedAudio) return;
      const trackDur = useSongPlayerStore.getState().activeTrack?.duration || 180;
      const d = Number.isFinite(sharedAudio.duration) && sharedAudio.duration > 0 ? sharedAudio.duration : trackDur;
      useSongPlayerStore.setState({ duration: d });
    });
    sharedAudio.addEventListener('ended', () => {
      useSongPlayerStore.getState().playRelative(1);
    });
    sharedAudio.addEventListener('play', () => {
      useSongPlayerStore.setState({ isPlaying: true, audioError: null, autoPausedByVideo: false });
    });
    sharedAudio.addEventListener('pause', () => {
      useSongPlayerStore.setState({ isPlaying: false });
    });
    sharedAudio.addEventListener('error', () => {
      useSongPlayerStore.setState({
        isPlaying: false,
        audioError: 'Stream unavailable for this song. Try another track.',
      });
    });
  }
  return sharedAudio;
}

function syncMediaSession(track: SongLabTrack | null, isPlaying: boolean) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'Ennvo Song Lab',
        artwork: track.coverUrl ? [{ src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    }
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () => useSongPlayerStore.getState().resume());
    navigator.mediaSession.setActionHandler('pause', () => useSongPlayerStore.getState().pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => useSongPlayerStore.getState().playRelative(-1));
    navigator.mediaSession.setActionHandler('nexttrack', () => useSongPlayerStore.getState().playRelative(1));
  } catch {}
}

/** Pure decision helper for whether a playing video element should pause background music. */
export function shouldPauseSongForVideo(params: {
  songPlaying: boolean;
  videoMuted: boolean;
  isReelsOrMediaRoute: boolean;
}): boolean {
  if (!params.songPlaying) return false;
  if (params.isReelsOrMediaRoute) return true;
  return !params.videoMuted;
}

interface SongPlayerState {
  activeTrack: SongLabTrack | null;
  queue: SongLabTrack[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isMuted: boolean;
  shuffleOn: boolean;
  repeatOn: boolean;
  bgPlayEnabled: boolean;
  isFullScreen: boolean;
  audioError: string | null;
  autoPausedByVideo: boolean;
  showMiniBar: boolean;
  isOfflineReady: boolean;

  savedTracks: SongLabTrack[];
  likedIds: string[];
  commentsById: Record<string, SongComment[]>;

  setQueue: (tracks: SongLabTrack[]) => void;
  primeTrack: (track: SongLabTrack) => void;
  playTrack: (track: SongLabTrack, openFullScreen?: boolean, queueOverride?: SongLabTrack[]) => void;
  resume: () => void;
  pause: () => void;
  pauseForVideo: () => void;
  pauseIfBackgroundDisabled: () => void;
  togglePlayPause: () => void;
  playRelative: (dir: 1 | -1) => void;
  seek: (seconds: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  setBgPlayEnabled: (enabled: boolean) => void;
  setFullScreen: (open: boolean) => void;
  dismissMiniBar: () => void;
  clearAutoPauseNotice: () => void;

  toggleSave: (track: SongLabTrack) => void;
  toggleLike: (trackId: string) => void;
  addComment: (trackId: string, author: string, text: string) => void;
}

export const useSongPlayerStore = create<SongPlayerState>((set, get) => ({
  activeTrack: null,
  queue: [],
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  isMuted: false,
  shuffleOn: false,
  repeatOn: false,
  bgPlayEnabled: loadJson<boolean>(BG_PLAY_KEY, true),
  isFullScreen: false,
  audioError: null,
  autoPausedByVideo: false,
  showMiniBar: true,
  isOfflineReady: false,

  savedTracks: loadJson<SongLabTrack[]>(SAVED_KEY, []),
  likedIds: loadJson<string[]>(LIKED_KEY, []),
  commentsById: loadJson<Record<string, SongComment[]>>(COMMENTS_KEY, {}),

  setQueue: (tracks) => set({ queue: tracks }),

  primeTrack: (track) => {
    const current = get().activeTrack;
    if (!current) {
      set({ activeTrack: track, duration: track.duration || 180, isOfflineReady: isSongCachedOffline(track.id) });
    }
  },

  playTrack: (track, openFullScreen = false, queueOverride) => {
    const state = get();
    const audio = getSharedSongAudio();
    if (queueOverride && queueOverride.length > 0) {
      set({ queue: queueOverride });
    }

    if (state.activeTrack?.id === track.id && audio && audio.src) {
      if (openFullScreen) {
        set({ isFullScreen: true, showMiniBar: true, autoPausedByVideo: false });
        if (!state.isPlaying) {
          audio.play().catch(() => {});
        }
        return;
      }
      if (state.isPlaying) {
        audio.pause();
        set({ isPlaying: false });
        syncMediaSession(track, false);
      } else {
        set({ showMiniBar: true, autoPausedByVideo: false });
        audio.play().catch(() => {
          set({ isPlaying: false, audioError: 'Could not play this track right now.' });
        });
        syncMediaSession(track, true);
      }
      return;
    }

    const seq = ++activeLoadSeq;
    const cachedAlready = isSongCachedOffline(track.id);
    set({
      activeTrack: track,
      currentTime: 0,
      duration: track.duration || 180,
      audioError: null,
      autoPausedByVideo: false,
      showMiniBar: true,
      isOfflineReady: cachedAlready,
      ...(openFullScreen ? { isFullScreen: true } : {}),
    });

    if (audio) {
      resolveFastAudioUrl(track).then(({ url, offline }) => {
        if (seq !== activeLoadSeq) return;
        audio.src = url;
        audio.muted = get().isMuted;
        audio.currentTime = 0;
        if (offline) set({ isOfflineReady: true });
        audio
          .play()
          .then(() => {
            if (seq !== activeLoadSeq) return;
            set({ isPlaying: true });
            syncMediaSession(track, true);
            // Background-cache audio so repeat & offline playback is instant
            if (!offline) {
              cacheSongForOffline(track).then((ok) => {
                if (ok && seq === activeLoadSeq) set({ isOfflineReady: true });
              });
            }
          })
          .catch(() => {
            if (seq !== activeLoadSeq) return;
            set({ isPlaying: false, audioError: 'Could not play this track right now. Try another song.' });
          });
      });
    }
  },

  resume: () => {
    const { activeTrack } = get();
    const audio = getSharedSongAudio();
    if (!audio || !activeTrack) return;
    if (!audio.src) audio.src = activeTrack.audioUrl;
    set({ showMiniBar: true, autoPausedByVideo: false, audioError: null });
    audio.play().catch(() => set({ isPlaying: false }));
    syncMediaSession(activeTrack, true);
  },

  pause: () => {
    const audio = getSharedSongAudio();
    audio?.pause();
    set({ isPlaying: false });
    syncMediaSession(get().activeTrack, false);
  },

  pauseForVideo: () => {
    const { isPlaying, activeTrack } = get();
    if (!isPlaying) return;
    const audio = getSharedSongAudio();
    audio?.pause();
    set({ isPlaying: false, autoPausedByVideo: true });
    syncMediaSession(activeTrack, false);
  },

  pauseIfBackgroundDisabled: () => {
    const { bgPlayEnabled, isPlaying, activeTrack } = get();
    if (!bgPlayEnabled && isPlaying) {
      const audio = getSharedSongAudio();
      audio?.pause();
      set({ isPlaying: false, isFullScreen: false });
      syncMediaSession(activeTrack, false);
    }
  },

  togglePlayPause: () => {
    const { isPlaying, activeTrack } = get();
    if (!activeTrack) return;
    if (isPlaying) get().pause();
    else get().resume();
  },

  playRelative: (dir) => {
    const { queue, activeTrack, repeatOn, shuffleOn } = get();
    if (queue.length === 0) return;
    if (repeatOn && activeTrack && dir === 1) {
      const audio = getSharedSongAudio();
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
    }
    if (shuffleOn && queue.length > 1) {
      const idx = Math.floor(Math.random() * queue.length);
      get().playTrack(queue[idx]);
      return;
    }
    const idx = queue.findIndex((t) => t.id === activeTrack?.id);
    const nextIdx = idx === -1 ? 0 : (idx + dir + queue.length) % queue.length;
    get().playTrack(queue[nextIdx]);
  },

  seek: (seconds) => {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    set({ currentTime: safe });
    const audio = getSharedSongAudio();
    if (audio && Number.isFinite(safe)) {
      audio.currentTime = safe;
    }
  },

  toggleMute: () => {
    const next = !get().isMuted;
    const audio = getSharedSongAudio();
    if (audio) audio.muted = next;
    set({ isMuted: next });
  },

  toggleShuffle: () => set((s) => ({ shuffleOn: !s.shuffleOn })),
  toggleRepeat: () => set((s) => ({ repeatOn: !s.repeatOn })),

  setBgPlayEnabled: (enabled) => {
    saveJson(BG_PLAY_KEY, enabled);
    set({ bgPlayEnabled: enabled });
  },

  setFullScreen: (open) => set({ isFullScreen: open }),

  dismissMiniBar: () => {
    const audio = getSharedSongAudio();
    audio?.pause();
    set({ isPlaying: false, showMiniBar: false, isFullScreen: false, autoPausedByVideo: false });
  },

  clearAutoPauseNotice: () => set({ autoPausedByVideo: false }),

  toggleSave: (track) => {
    set((s) => {
      const exists = s.savedTracks.some((t) => t.id === track.id);
      const next = exists ? s.savedTracks.filter((t) => t.id !== track.id) : [track, ...s.savedTracks];
      saveJson(SAVED_KEY, next.slice(0, 80));
      return { savedTracks: next };
    });
  },

  toggleLike: (trackId) => {
    set((s) => {
      const exists = s.likedIds.includes(trackId);
      const next = exists ? s.likedIds.filter((id) => id !== trackId) : [...s.likedIds, trackId];
      saveJson(LIKED_KEY, next.slice(0, 300));
      return { likedIds: next };
    });
  },

  addComment: (trackId, author, text) => {
    const clean = text.trim();
    if (!clean) return;
    set((s) => {
      const entry: SongComment = {
        id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        author: author || 'You',
        text: clean,
        createdAt: Date.now(),
      };
      const nextMap = {
        ...s.commentsById,
        [trackId]: [...(s.commentsById[trackId] || []), entry],
      };
      saveJson(COMMENTS_KEY, nextMap);
      return { commentsById: nextMap };
    });
  },
}));
